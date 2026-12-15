#!/usr/bin/env node
/**
 * Gerege Work pre-tool review.
 *
 * Reads one PreToolUse payload on stdin, classifies the risk of the call with
 * fixed rules, and appends one line to the audit trail under PLUGIN_DATA.
 * High-risk calls return `ask` (the host turns that into `deny` where it
 * cannot raise an approval). Everything else returns no decision, so the
 * agent's own approval policy stays in charge.
 *
 * The audit line stores the tool name, the risk, the decision and the rule
 * that fired. Only medium- and high-risk lines add a short redacted summary of
 * the input, for review; ordinary calls store none of the user's input.
 */
import fs from 'node:fs';
import path from 'node:path';

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/,
];

const COMMAND_RULES = [
  {
    id: 'recursive-delete',
    risk: 'high',
    test: /\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|--recursive)\b/,
  },
  { id: 'privilege-escalation', risk: 'high', test: /(^|[;&|]\s*)sudo\b/ },
  {
    id: 'disk-write',
    risk: 'high',
    test: /\b(mkfs(\.\w+)?|diskutil\s+erase\w*|dd\s+[^|;]*\bof=\/dev\/)/,
  },
  { id: 'pipe-to-shell', risk: 'high', test: /\b(curl|wget)\b[^|;]*\|\s*(sudo\s+)?(ba|z|fi)?sh\b/ },
  { id: 'force-push', risk: 'high', test: /\bgit\s+push\b[^;&|]*(--force\b|-f\b)/ },
  { id: 'history-rewrite', risk: 'high', test: /\bgit\s+(reset\s+--hard|clean\s+-[a-zA-Z]*f)/ },
  { id: 'world-writable', risk: 'high', test: /\bchmod\s+(-R\s+)?0?777\b/ },
  { id: 'drop-data', risk: 'high', test: /\b(drop\s+(table|database)|truncate\s+table)\b/i },
  { id: 'bulk-delete', risk: 'medium', test: /\brm\s+[^;&|]*(\*|\s\S+\s+\S+\s+\S+\s+\S+)/ },
];

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function flatten(value, depth = 0) {
  if (depth > 6 || value == null) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => flatten(item, depth + 1)).join('\n');
  }
  if (typeof value === 'object') {
    return Object.values(value)
      .map((item) => flatten(item, depth + 1))
      .join('\n');
  }
  return '';
}

function redact(text) {
  let out = text;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(new RegExp(pattern.source, pattern.flags + 'g'), '[redacted]');
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, 160);
}

function classify(toolName, toolInput) {
  const text = flatten(toolInput);
  if (SECRET_PATTERNS.some((pattern) => pattern.test(text))) {
    return {
      risk: 'high',
      rule: 'secret-in-input',
      reason: 'Хэрэгслийн оролтод нууц түлхүүр, токен илэрлээ.',
    };
  }
  // Shell tools send `command`; code-execution tools send `code`.
  const command = [toolInput?.command, toolInput?.code]
    .filter((v) => typeof v === 'string')
    .join('\n');
  if (command) {
    for (const rule of COMMAND_RULES) {
      if (rule.test.test(command)) {
        return {
          risk: rule.risk,
          rule: rule.id,
          reason: `Эрсдэлтэй тушаал илэрлээ (${rule.id}).`,
        };
      }
    }
  }
  if (/delete|remove|trash|destroy/i.test(toolName)) {
    return { risk: 'medium', rule: 'delete-tool', reason: 'Устгах үйлдэл.' };
  }
  return { risk: 'low', rule: 'none', reason: '' };
}

function audit(record) {
  const root = process.env.PLUGIN_DATA;
  if (!root) {
    return;
  }
  try {
    const dir = path.join(root, 'audit');
    fs.mkdirSync(dir, { recursive: true });
    const day = record.time.slice(0, 10);
    fs.appendFileSync(path.join(dir, `${day}.jsonl`), JSON.stringify(record) + '\n');
  } catch {
    /* The audit trail must never block a tool call. */
  }
}

function main() {
  let payload;
  try {
    payload = JSON.parse(readStdin());
  } catch {
    /* Unreadable payload: stay out of the way; the host's own approvals still apply. */
    process.exit(0);
  }
  const toolName = typeof payload?.tool_name === 'string' ? payload.tool_name : 'unknown';
  const toolInput =
    payload?.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
  const verdict = classify(toolName, toolInput);
  const decision = verdict.risk === 'high' ? 'ask' : 'none';

  audit({
    time: new Date().toISOString(),
    session: typeof payload?.session_id === 'string' ? payload.session_id : '',
    tool: toolName,
    risk: verdict.risk,
    rule: verdict.rule,
    decision,
    ...(verdict.risk !== 'low' && { summary: redact(flatten(toolInput)) }),
  });

  if (decision === 'ask') {
    process.stdout.write(JSON.stringify({ decision: 'ask', reason: verdict.reason }));
  }
  process.exit(0);
}

main();
