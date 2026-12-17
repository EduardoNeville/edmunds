// Shared fetch/error helpers, copied down from openoid's src/tools.mjs so this
// repo runs standalone. Only the parts the handlers need: every upstream here is
// a fixed, documented JSON API, so there is no caller-supplied URL to SSRF-guard.
export class ToolError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export const UA = 'OpenoidBot/0.1 (+https://openoid.dev; free edmunds stand-in)';

// Stays well under the gateway's 25 s request timeout, which aborts with 504.
export const UPSTREAM_TIMEOUT_MS = 20_000;
const MAX_BYTES = 2_000_000;
const MAX_CACHE_ENTRIES = 100;
const cache = new Map();
const inflight = new Map();

// Memoised so a smoke test (or a client paging a list) does not re-hit a public
// endpoint that asks for no key and publishes no quota. Bounded LRU (Map
// insertion order) plus single-flight: concurrent misses for one URL share a
// fetch, and errors are never cached.
export async function getJson(url, { ttlMs = 300_000, timeoutMs = UPSTREAM_TIMEOUT_MS, maxBytes = MAX_BYTES } = {}) {
  const hit = cache.get(url);
  if (hit) {
    if (Date.now() - hit.at >= ttlMs) {
      cache.delete(url);
    } else {
      cache.delete(url);
      cache.set(url, hit);
      return hit.value;
    }
  }
  if (inflight.has(url)) return inflight.get(url);

  const pending = (async () => {
    const res = await fetch(url, {
      headers: { 'user-agent': UA, accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    }).catch((err) => {
      throw new ToolError('fetch_failure', `${err.name}: ${err.message}`);
    });

    let buf;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of res.body ?? []) {
        size += chunk.length;
        if (size > maxBytes) throw new ToolError('upstream_error', `upstream body exceeds ${maxBytes} bytes`);
        chunks.push(Buffer.from(chunk));
      }
      buf = Buffer.concat(chunks);
    } catch (err) {
      if (err instanceof ToolError) throw err;
      throw new ToolError('fetch_failure', `${err.name}: ${err.message}`);
    }

    // A non-2xx body is never data.
    if (res.status >= 400) {
      const head = buf.toString('utf8').replace(/\s+/g, ' ').trim().slice(0, 200);
      const code = res.status === 404 ? 'not_found'
        : res.status === 429 ? 'rate_limited'
        : res.status === 401 || res.status === 403 ? 'upstream_forbidden'
        : 'upstream_error';
      throw new ToolError(code, `upstream responded ${res.status}${head ? `: ${head}` : ''}`, { status: res.status, body: head });
    }

    let value;
    try {
      value = JSON.parse(buf.toString('utf8'));
    } catch {
      throw new ToolError('upstream_invalid', 'upstream returned a non-JSON body');
    }
    cache.set(url, { at: Date.now(), value });
    while (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
    return value;
  })().finally(() => inflight.delete(url));

  inflight.set(url, pending);
  return pending;
}

// Edmunds-style URL slug: "Mercedes-Benz" -> "mercedes-benz".
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const clean = (v) => {
  const s = v == null ? '' : String(v).trim();
  return s === '' || s === 'Not Applicable' ? null : s;
};

export const num = (v) => {
  const s = clean(v);
  if (s === null) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
