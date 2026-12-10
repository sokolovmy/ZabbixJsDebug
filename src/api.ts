import { encodingApi } from './crypto.ts';
import { createRequestType, authFlags } from './http.ts';
import { XML } from './xml.ts';

export type Naming = 'legacy' | 'modern';
export type LogSink = (level: number, message: string) => void;

/** Each execution gets independent request and log budgets. */
export function api(naming: Naming = 'modern', sink: LogSink) {
  if (!['legacy', 'modern'].includes(naming)) throw new Error('Unknown API naming profile.');
  const legacy = naming === 'legacy';
  let loggedBytes = 0;

  function log(level: number, message: unknown): void {
    const text =
      typeof message === 'string' ? message : (JSON.stringify(message) ?? String(message));
    loggedBytes += Buffer.byteLength(text);
    if (loggedBytes > 8 * 1024 * 1024) throw new Error('Log budget exceeded.');
    sink(level, text);
  }

  function sleep(delay: unknown): void {
    const milliseconds = +(delay as number);
    if (!Number.isFinite(milliseconds) || milliseconds < 0) {
      throw new RangeError('Expected a delay in milliseconds.');
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
  }

  return {
    ...authFlags,
    ...encodingApi(legacy),
    XML,
    console: {
      log: (message: unknown) => log(4, message),
      warn: (message: unknown) => log(3, message),
      error: (message: unknown) => log(2, message),
    },
    Zabbix: { [legacy ? 'Log' : 'log']: log, sleep },
    [legacy ? 'CurlHttpRequest' : 'HttpRequest']: createRequestType(legacy),
  };
}
