// Offline checks for lib.mjs getJson: single-flight, LRU bound, TTL expiry and
// errors not cached. Stubs globalThis.fetch; makes no network calls.
import assert from 'node:assert/strict';
import { getJson, ToolError } from '../lib.mjs';

const calls = new Map();
const realFetch = globalThis.fetch;

const stub = (handler) => {
  globalThis.fetch = async (url) => {
    calls.set(url, (calls.get(url) ?? 0) + 1);
    return handler(url);
  };
};

const jsonResponse = (url) => {
  const chunk = Buffer.from(JSON.stringify({ url }));
  return {
    status: 200,
    body: (async function* () { yield chunk; })(),
  };
};

stub(jsonResponse);

try {
  // 1) concurrent calls for one URL share a single fetch and parsed value.
  const coalesced = 'https://cache.test/coalesce';
  const [a, b] = await Promise.all([getJson(coalesced), getJson(coalesced)]);
  assert.equal(calls.get(coalesced), 1);
  assert.deepEqual(a, { url: coalesced });
  assert.equal(a, b);

  // 2) 101 distinct URLs evict the oldest; newest stays cached.
  for (let i = 0; i < 101; i += 1) await getJson(`https://cache.test/lru/${i}`);
  const oldest = 'https://cache.test/lru/0';
  assert.equal(calls.get(oldest), 1);
  await getJson(oldest);
  assert.equal(calls.get(oldest), 2);
  const newest = 'https://cache.test/lru/100';
  const newestCalls = calls.get(newest);
  await getJson(newest);
  assert.equal(calls.get(newest), newestCalls);

  // 3) an expired entry is treated as a miss and refetched.
  const ttlUrl = 'https://cache.test/ttl';
  await getJson(ttlUrl);
  assert.equal(calls.get(ttlUrl), 1);
  await getJson(ttlUrl);
  assert.equal(calls.get(ttlUrl), 1);
  await new Promise((resolve) => setTimeout(resolve, 25));
  await getJson(ttlUrl, { ttlMs: 10 });
  assert.equal(calls.get(ttlUrl), 2);

  // 4) a rejected fetch is not cached; a later call retries.
  const failUrl = 'https://cache.test/fail';
  stub((url) => {
    if (url === failUrl && calls.get(url) === 1) throw new Error('boom');
    return jsonResponse(url);
  });
  await assert.rejects(
    () => getJson(failUrl),
    (err) => err instanceof ToolError && err.code === 'fetch_failure',
  );
  assert.deepEqual(await getJson(failUrl), { url: failUrl });
  assert.equal(calls.get(failUrl), 2);
} finally {
  globalThis.fetch = realFetch;
}

console.log('cache ok');
