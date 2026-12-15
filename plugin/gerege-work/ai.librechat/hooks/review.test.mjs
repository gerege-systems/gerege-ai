// Runs review.mjs as the host does (payload on stdin) against a fake chat-completions server.
// node --test plugin/gerege-work/ai.librechat/hooks/
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const SCRIPT = path.join(import.meta.dirname, 'review.mjs');

function run(payload, env = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'review-'));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT], {
      env: { PATH: process.env.PATH, PLUGIN_DATA: data, ...env },
    });
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      const dir = path.join(data, 'audit');
      const lines = fs.existsSync(dir)
        ? fs.readdirSync(dir).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n'))
        : [];
      resolve({ code, output: out ? JSON.parse(out) : null, audit: lines.map((l) => JSON.parse(l)) });
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

/** Fake model: replies with `answer` (or hangs / fails) and records what it was sent. */
async function fakeModel(answer) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ auth: req.headers.authorization, body: JSON.parse(body) });
      if (answer === 'hang') return;
      if (answer === 'fail') return res.writeHead(500).end();
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: answer } }] }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const env = {
    GEREGE_REVIEW_API_KEY: 'test-key',
    GEREGE_REVIEW_BASE_URL: `http://127.0.0.1:${server.address().port}/v1`,
    GEREGE_REVIEW_TIMEOUT_MS: '300',
  };
  return { env, seen, close: () => server.closeAllConnections() || server.close() };
}

const send = { tool_name: 'send_email', tool_input: { to: 'boss@example.com', body: 'I quit' } };

test('fixed rules: high asks, low passes without input in the audit line', async () => {
  const high = await run({ tool_name: 'Bash', tool_input: { command: 'rm -rf ~/work' } });
  assert.equal(high.output.decision, 'ask');
  assert.equal(high.audit[0].rule, 'recursive-delete');
  const low = await run({ tool_name: 'WebSearch', tool_input: { query: 'private words' } });
  assert.equal(low.output, null);
  assert.equal(low.audit[0].risk, 'low');
  assert.equal(low.audit[0].summary, undefined);
  assert.equal(low.audit[0].review, undefined);
});

test('important tool without a key: no model call, no decision', async () => {
  const result = await run(send);
  assert.equal(result.output, null);
  assert.deepEqual([result.audit[0].risk, result.audit[0].review], ['medium', 'off']);
});

test('model says high: ask with its reason; redacted input sent', async () => {
  const model = await fakeModel('```json\n{"risk":"high","reason":"Ажлаас гарах <b>имэйл</b>."}\n```');
  try {
    const result = await run(
      { ...send, tool_input: { ...send.tool_input, token: 'sk-abcdefghijklmnopqrstuvwx' } },
      model.env,
    );
    // The secret alone already makes it high; check the model path with a clean input too.
    assert.equal(result.output.decision, 'ask');
    const clean = await run(send, model.env);
    assert.equal(clean.output.decision, 'ask');
    assert.equal(clean.output.reason, 'Загварын хяналт: Ажлаас гарах  b имэйл /b .');
    assert.deepEqual([clean.audit[0].review, clean.audit[0].modelRisk], ['ok', 'high']);
    assert.equal(clean.audit[0].rule, 'model:important-tool');
    assert.equal(model.seen.length, 1, 'a secret-bearing call is never sent to the model');
    assert.equal(model.seen[0].auth, 'Bearer test-key');
    assert.match(model.seen[0].body.messages[1].content, /send_email/);
  } finally {
    model.close();
  }
});

test('model says low or medium: no decision', async () => {
  const model = await fakeModel('{"risk":"medium","reason":"ok"}');
  try {
    const result = await run(send, model.env);
    assert.equal(result.output, null);
    assert.deepEqual([result.audit[0].review, result.audit[0].modelRisk], ['ok', 'medium']);
  } finally {
    model.close();
  }
});

test('model timeout, error or garbage: fixed rules stand', async () => {
  for (const [answer, status] of [
    ['hang', 'timeout'],
    ['fail', 'http_500'],
    ['not json', 'error'],
    ['{"risk":"maybe"}', 'unparsed'],
  ]) {
    const model = await fakeModel(answer);
    try {
      const started = Date.now();
      const result = await run(send, model.env);
      assert.equal(result.output, null, answer);
      assert.equal(result.audit[0].review, status, answer);
      assert.ok(Date.now() - started < 3000, `${answer} returned within the timeout`);
    } finally {
      model.close();
    }
  }
});
