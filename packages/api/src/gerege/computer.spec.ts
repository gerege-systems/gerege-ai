import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Server } from 'node:http';
import { createComputerRouter } from './computer';

const USER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER = 'bbbbbbbbbbbbbbbbbbbbbbbb';

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(
    '/c',
    createComputerRouter({
      // The page's user comes from a test header instead of a JWT.
      requireJwtAuth: (req, _res, next) => {
        (req as { user?: { id: string } }).user = { id: String(req.headers['x-test-user']) };
        next();
      },
      timeoutMs: 1500,
      pollMs: 300,
    }),
  );
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/c`;
});

afterAll(() => server.close());

async function connect(user = USER, token = process.env.GEREGE_COMPUTER_TOKEN) {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${token}`, 'x-gerege-user': user } },
    }),
  );
  return client;
}

/** Plays the desktop app's page: takes one job and answers it. */
async function app(user: string, answer: (job: { method: string; params: object }) => object) {
  const headers = { 'x-test-user': user, 'content-type': 'application/json' };
  for (;;) {
    const res = await fetch(`${base}/next`, { headers });
    if (res.status === 204) continue;
    const job = await res.json();
    const posted = await fetch(`${base}/result/${job.id}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(answer(job)),
    });
    return { job, posted: posted.status };
  }
}

const text = (result: object) =>
  (result as { content: Array<{ type: string; text?: string }> }).content
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join(' ');

test('rejects a caller without the token', async () => {
  await expect(connect(USER, 'wrong')).rejects.toThrow();
});

test('lists the four tools', async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual(['click', 'key', 'screenshot', 'type']);
  await client.close();
});

test('fails fast when the app is not polling', async () => {
  const client = await connect(OTHER);
  const started = Date.now();
  const result = await client.callTool({ name: 'click', arguments: { x: 1, y: 2 } });
  expect(result.isError).toBe(true);
  expect(text(result)).toMatch(/not open/);
  expect(Date.now() - started).toBeLessThan(1000);
  await client.close();
});

test('relays a click, a key and a screenshot to the app', async () => {
  const client = await connect();
  // A first poll marks the app as connected.
  await fetch(`${base}/next`, { headers: { 'x-test-user': USER } });

  const clicked = app(USER, () => ({ result: { ok: true } }));
  const click = await client.callTool({ name: 'click', arguments: { x: 10, y: 20 } });
  expect((await clicked).job).toMatchObject({
    method: 'computer.click',
    params: { x: 10, y: 20, double: false },
  });
  expect(text(click)).toBe('Done.');

  const pressed = app(USER, () => ({ result: { ok: true } }));
  await client.callTool({ name: 'key', arguments: { key: 'c', modifiers: ['cmd'] } });
  expect((await pressed).job.params).toEqual({ code: 8, modifiers: ['cmd'] });

  const shot = app(USER, () => ({
    result: { mimeType: 'image/jpeg', base64: 'AAAA', width: 1512, height: 982 },
  }));
  const image = await client.callTool({ name: 'screenshot', arguments: {} });
  await shot;
  expect(image.content).toEqual([
    { type: 'image', data: 'AAAA', mimeType: 'image/jpeg' },
    { type: 'text', text: 'Screen is 1512x982 points.' },
  ]);
  await client.close();
});

test("a denial comes back as a safe error; another user's page cannot answer", async () => {
  const client = await connect();
  await fetch(`${base}/next`, { headers: { 'x-test-user': USER } });

  const call = client.callTool({ name: 'type', arguments: { text: 'hi' } });
  const res = await fetch(`${base}/next`, { headers: { 'x-test-user': USER } });
  const job = await res.json();
  const stranger = await fetch(`${base}/result/${job.id}`, {
    method: 'POST',
    headers: { 'x-test-user': OTHER, 'content-type': 'application/json' },
    body: JSON.stringify({ result: { ok: true } }),
  });
  expect(stranger.status).toBe(404);
  await fetch(`${base}/result/${job.id}`, {
    method: 'POST',
    headers: { 'x-test-user': USER, 'content-type': 'application/json' },
    body: JSON.stringify({ error: 'denied_by_user' }),
  });
  const result = await call;
  expect(result.isError).toBe(true);
  expect(text(result)).toBe('Not done: denied_by_user');

  const bad = app(USER, () => ({ error: '<script>secret stack' }));
  const second = await client.callTool({ name: 'type', arguments: { text: 'x' } });
  await bad;
  expect(text(second)).toBe('Not done: failed');
  await client.close();
});

test('times out when the app takes the job but never answers', async () => {
  const client = await connect();
  await fetch(`${base}/next`, { headers: { 'x-test-user': USER } });
  const call = client.callTool({ name: 'click', arguments: { x: 1, y: 1 } });
  await fetch(`${base}/next`, { headers: { 'x-test-user': USER } });
  expect(text(await call)).toBe('Not done: timeout');
  await client.close();
});
