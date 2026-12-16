// Offline budget test: timeouts stay under the gateway 25 s ceiling and the
// streaming body cap / error mapping hold without touching the network.
import assert from 'node:assert/strict';
import { UPSTREAM_TIMEOUT_MS, getJson, ToolError } from '../lib.mjs';
import { HANDLER_TIMEOUT_MS } from '../server.mjs';

const realFetch = globalThis.fetch;
const realTimeout = AbortSignal.timeout;

async function expectToolError(fn, code) {
  try {
    await fn();
  } catch (err) {
    assert.ok(err instanceof ToolError, `expected ToolError, got ${err}`);
    assert.equal(err.code, code);
    return err;
  }
  throw new Error(`expected ToolError ${code}, nothing was thrown`);
}

try {
  assert.equal(UPSTREAM_TIMEOUT_MS, 20_000);
  assert.equal(HANDLER_TIMEOUT_MS, 22_000);
  assert.ok(UPSTREAM_TIMEOUT_MS < HANDLER_TIMEOUT_MS && HANDLER_TIMEOUT_MS < 25_000);

  // Default getJson timeout is UPSTREAM_TIMEOUT_MS.
  let capturedMs;
  AbortSignal.timeout = (ms) => {
    capturedMs = ms;
    return realTimeout.call(AbortSignal, ms);
  };
  globalThis.fetch = async () => new Response('{"ok":1}', { status: 200 });
  const value = await getJson('https://budget.invalid/default-timeout');
  assert.deepEqual(value, { ok: 1 });
  assert.equal(capturedMs, UPSTREAM_TIMEOUT_MS);
  AbortSignal.timeout = realTimeout;

  // Streaming cap: stops as soon as accumulated bytes exceed maxBytes.
  let yielded = 0;
  globalThis.fetch = async () => ({
    status: 200,
    body: {
      async *[Symbol.asyncIterator]() {
        for (let i = 0; i < 100; i += 1) {
          yielded += 1;
          yield Buffer.alloc(10, 0x61);
        }
      },
    },
  });
  await expectToolError(() => getJson('https://budget.invalid/too-big', { maxBytes: 20 }), 'upstream_error');
  assert.ok(yielded <= 3, `stream kept reading after cap: ${yielded} chunks`);

  // A null body is an empty buffer (fails JSON parsing, not reading).
  globalThis.fetch = async () => ({ status: 200, body: null });
  await expectToolError(() => getJson('https://budget.invalid/null-body'), 'upstream_invalid');

  // Body-read errors become fetch_failure.
  globalThis.fetch = async () => ({
    status: 200,
    body: {
      async *[Symbol.asyncIterator]() {
        throw new DOMException('The operation was aborted.', 'TimeoutError');
      },
    },
  });
  await expectToolError(() => getJson('https://budget.invalid/body-abort'), 'fetch_failure');

  // fetch rejections become fetch_failure.
  globalThis.fetch = async () => {
    throw new DOMException('The operation was aborted.', 'TimeoutError');
  };
  await expectToolError(() => getJson('https://budget.invalid/fetch-abort'), 'fetch_failure');
} finally {
  globalThis.fetch = realFetch;
  AbortSignal.timeout = realTimeout;
}

console.log('budget ok');
