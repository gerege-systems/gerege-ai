import { z } from 'zod';
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { Request, RequestHandler, Response, Router } from 'express';

/**
 * Computer control for the Gerege Work desktop app.
 *
 * The agent reaches the user's Mac through an MCP server served here (`POST /mcp`), which
 * librechat.yaml registers as a streamable-http server on this same process. Each tool call
 * becomes a job for that user; the app's page long-polls `GET /next`, runs the job through
 * `window.geregeNative`, and posts the outcome to `POST /result/:id`. The approval card
 * (toolApproval `ask`) and the app's own confirmation both stand before any action runs.
 *
 * ponytail: jobs live in this process's memory, so this needs a single API replica; move them to
 * Redis pub/sub if the API is ever scaled out.
 */

/**
 * The MCP server entry in librechat.yaml sends this as a bearer token; `${GEREGE_COMPUTER_TOKEN}`
 * resolves from the environment. Set at import, before any MCP connection reads it, unless the
 * operator pinned one.
 */
process.env.GEREGE_COMPUTER_TOKEN ||= randomBytes(32).toString('hex');

/** Native bridge methods a job may name. */
type Method = 'computer.screenshot' | 'computer.click' | 'computer.type' | 'computer.key';

interface Job {
  id: string;
  user: string;
  method: Method;
  params: Record<string, unknown>;
  settle: (outcome: { result?: unknown; error?: string }) => void;
}

export interface ComputerOptions {
  /** Authenticates the app's page (`req.user`). */
  requireJwtAuth: RequestHandler;
  /** How long one action may wait for the app, including the user's confirmation. */
  timeoutMs?: number;
  /** How long a long-poll stays open. */
  pollMs?: number;
}

/** macOS virtual key codes for the names the `key` tool accepts. */
const KEYS: Record<string, number> = {
  return: 36, enter: 36, tab: 48, space: 49, delete: 51, backspace: 51, escape: 53,
  left: 123, right: 124, down: 125, up: 126, home: 115, end: 119, pageup: 116, pagedown: 121,
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14,
  r: 15, y: 16, t: 17, '1': 18, '2': 19, '3': 20, '4': 21, '6': 22, '5': 23, '9': 25, '7': 26,
  '8': 28, '0': 29, o: 31, u: 32, i: 34, p: 35, l: 37, j: 38, k: 40, n: 45, m: 46,
}; // prettier-ignore

const screenshot = z.object({
  mimeType: z.enum(['image/jpeg', 'image/png']),
  base64: z.string().min(1),
  width: z.number(),
  height: z.number(),
});

/** Bridge errors are short codes (`denied_by_user`, `missing_permission:accessibility`). */
const safeError = (error: unknown) =>
  typeof error === 'string' && /^[a-z_:]{1,64}$/.test(error) ? error : 'failed';

const fail = (text: string): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text }],
});

export function createComputerRouter({
  requireJwtAuth,
  timeoutMs = 120_000,
  pollMs = 25_000,
}: ComputerOptions): Router {
  const queued = new Map<string, Job[]>();
  const taken = new Map<string, Job>();
  const parked = new Map<string, Response>();
  const seen = new Map<string, number>();
  const token = Buffer.from(`Bearer ${process.env.GEREGE_COMPUTER_TOKEN}`);

  const deliver = (job: Job, res: Response) => {
    taken.set(job.id, job);
    res.json({ id: job.id, method: job.method, params: job.params });
  };

  /** Hands one action to the user's app and waits for its outcome. */
  const relay = (user: string, method: Method, params: Record<string, unknown> = {}) =>
    new Promise<{ result?: unknown; error?: string }>((resolve) => {
      if (Date.now() - (seen.get(user) ?? 0) > pollMs * 2) {
        resolve({ error: 'app_not_connected' });
        return;
      }
      const job: Job = { id: randomUUID(), user, method, params, settle: () => undefined };
      const timer = setTimeout(() => job.settle({ error: 'timeout' }), timeoutMs);
      job.settle = (outcome) => {
        clearTimeout(timer);
        taken.delete(job.id);
        const list = queued.get(user)?.filter((other) => other !== job);
        if (list?.length) queued.set(user, list);
        else queued.delete(user);
        resolve(outcome);
      };
      const res = parked.get(user);
      if (res) {
        parked.delete(user);
        deliver(job, res);
      } else {
        queued.set(user, [...(queued.get(user) ?? []), job]);
      }
    });

  const notDone = (error: string) =>
    error === 'app_not_connected'
      ? fail('The Gerege Work desktop app is not open for this user. Ask them to open it.')
      : fail(`Not done: ${safeError(error)}`);

  const run = async (user: string, method: Method, params?: Record<string, unknown>) => {
    const { error } = await relay(user, method, params);
    if (error) return notDone(error);
    return { content: [{ type: 'text', text: 'Done.' }] } satisfies CallToolResult;
  };

  const server = (user: string) => {
    const mcp = new McpServer({ name: 'gerege-computer', version: '1.0.0' });
    mcp.registerTool(
      'screenshot',
      {
        description:
          "Take a screenshot of the user's Mac main display. Coordinates in the image are the ones click uses.",
      },
      async () => {
        const { result, error } = await relay(user, 'computer.screenshot');
        if (error) return notDone(error);
        const shot = screenshot.safeParse(result);
        if (!shot.success) return fail('Not done: bad_screenshot');
        const { mimeType, base64, width, height } = shot.data;
        return {
          content: [
            { type: 'image', data: base64, mimeType },
            { type: 'text', text: `Screen is ${width}x${height} points.` },
          ],
        };
      },
    );
    mcp.registerTool(
      'click',
      {
        description: 'Click at a point on the screen, in screenshot coordinates.',
        inputSchema: { x: z.number().min(0), y: z.number().min(0), double: z.boolean().optional() },
      },
      ({ x, y, double }) => run(user, 'computer.click', { x, y, double: double === true }),
    );
    mcp.registerTool(
      'type',
      {
        description: 'Type text at the current keyboard focus.',
        inputSchema: { text: z.string().min(1).max(2000) },
      },
      ({ text }) => run(user, 'computer.type', { text }),
    );
    mcp.registerTool(
      'key',
      {
        description: `Press one key, optionally with modifiers. Keys: ${Object.keys(KEYS).join(', ')}.`,
        inputSchema: {
          key: z.enum(Object.keys(KEYS) as [string, ...string[]]),
          modifiers: z
            .array(z.enum(['cmd', 'shift', 'alt', 'ctrl']))
            .max(4)
            .optional(),
        },
      },
      ({ key, modifiers }) =>
        run(user, 'computer.key', { code: KEYS[key], modifiers: modifiers ?? [] }),
    );
    return mcp;
  };

  const router = express.Router();

  router.post('/mcp', async (req: Request, res: Response) => {
    const auth = Buffer.from(req.headers.authorization ?? '');
    const user = req.headers['x-gerege-user'];
    if (auth.length !== token.length || !timingSafeEqual(auth, token)) {
      res.sendStatus(401);
      return;
    }
    if (typeof user !== 'string' || !/^[a-f0-9]{24}$/.test(user)) {
      res.sendStatus(400);
      return;
    }
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    const mcp = server(user);
    res.on('close', () => {
      void transport.close();
      void mcp.close();
    });
    await mcp.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  router.all('/mcp', (_req, res) => {
    res.sendStatus(405);
  });

  router.get('/next', requireJwtAuth, (req: Request, res: Response) => {
    const user = (req.user as { id?: string } | undefined)?.id;
    if (!user) {
      res.sendStatus(401);
      return;
    }
    seen.set(user, Date.now());
    const job = queued.get(user)?.[0];
    if (job) {
      queued.set(user, queued.get(user)!.slice(1));
      deliver(job, res);
      return;
    }
    parked.get(user)?.sendStatus(204);
    parked.set(user, res);
    const timer = setTimeout(() => {
      if (parked.get(user) === res) parked.delete(user);
      if (!res.headersSent) res.sendStatus(204);
    }, pollMs);
    res.on('close', () => {
      clearTimeout(timer);
      if (parked.get(user) === res) parked.delete(user);
    });
  });

  router.post('/result/:id', requireJwtAuth, (req: Request, res: Response) => {
    const user = (req.user as { id?: string } | undefined)?.id;
    const job = taken.get(String(req.params.id));
    if (!job || job.user !== user) {
      res.sendStatus(404);
      return;
    }
    const body = (req.body ?? {}) as { result?: unknown; error?: unknown };
    job.settle(body.error != null ? { error: safeError(body.error) } : { result: body.result });
    res.sendStatus(204);
  });

  return router;
}
