import { useEffect } from 'react';
import { request } from 'librechat-data-provider';

const BASE = '/api/gerege/computer';
const METHODS = ['computer.screenshot', 'computer.click', 'computer.type', 'computer.key'];

type Native = { call: (method: string, params: object) => Promise<unknown> };
type Job = { id: string; method: string; params: object };

/**
 * Inside the Gerege Work desktop app, carries the agent's computer-control actions
 * (`packages/api/src/gerege/computer.ts`) to `window.geregeNative` and posts the outcome back.
 * Does nothing in an ordinary browser.
 */
export default function useGeregeComputer(isAuthenticated: boolean) {
  useEffect(() => {
    const native = (window as { geregeNative?: Native }).geregeNative;
    if (!isAuthenticated || !native) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    (async () => {
      while (!signal.aborted) {
        let job: Job | '' = '';
        try {
          job = await request.get<Job | ''>(`${BASE}/next`, { signal });
        } catch {
          await pause(5000);
          continue;
        }
        if (!job || !METHODS.includes(job.method)) {
          continue;
        }
        let outcome: { result?: unknown; error?: string };
        try {
          outcome = { result: await native.call(job.method, job.params) };
        } catch (error) {
          outcome = { error: error instanceof Error ? error.message : String(error) };
        }
        await request
          .post(`${BASE}/result/${encodeURIComponent(job.id)}`, outcome)
          .catch(() => undefined);
      }
    })();

    return () => controller.abort();
  }, [isAuthenticated]);
}
