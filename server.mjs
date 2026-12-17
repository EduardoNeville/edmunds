// Minimal HTTP front door: node:http only, no framework, no dependencies.
import { createServer as createHttpServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { PROVIDER, ENDPOINTS, HANDLERS } from './handler.mjs';
import { ToolError } from './lib.mjs';

// Safely under the gateway's 25 s request timeout.
export const HANDLER_TIMEOUT_MS = 22_000;
const MAX_BODY = 64 * 1024;
const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST || '0.0.0.0';

const STATUS = { invalid_input: 400, not_found: 404, rate_limited: 429, fetch_failure: 502 };
const statusFor = (code) => STATUS[code] ?? (String(code).startsWith('upstream_') ? 502 : 500);

function openapi() {
  const ids = ENDPOINTS.map((e) => e.id);
  return {
    openapi: '3.1.0',
    info: { title: PROVIDER.name, version: '0.1.0', description: PROVIDER.description },
    servers: [{ url: 'http://localhost:' + PORT }],
    paths: {
      '/health': {
        get: {
          operationId: 'health',
          summary: 'Liveness probe',
          responses: { 200: { description: 'Provider id and endpoint count' } },
        },
      },
      '/v1/run': {
        post: {
          operationId: 'run',
          summary: 'Run one catalog endpoint',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['endpoint'],
                  properties: {
                    endpoint: { type: 'string', enum: ids },
                    input: { type: 'object', default: {} },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: '{ ok: true, endpoint, data }' },
            400: { description: 'invalid input or malformed JSON' },
            404: { description: 'unknown endpoint' },
            413: { description: 'body over 64 KiB (invalid_input)' },
            429: { description: 'rate_limited' },
            502: { description: 'fetch_failure or upstream_*' },
            500: { description: 'internal_error' },
          },
        },
      },
    },
    components: { schemas: Object.fromEntries(ENDPOINTS.map((e) => [e.id, e.input])) },
  };
}

function send(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text) });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        settled = true;
        reject(Object.assign(new Error('body exceeds 64 KB'), { status: 413 }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!settled) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

async function runHandler(handler, input) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new ToolError('upstream_timeout', 'handler timed out after 22 s')), HANDLER_TIMEOUT_MS);
    timer.unref();
  });
  try {
    return await Promise.race([handler(input), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export function createServer() {
  return createHttpServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && pathname === '/health') return send(res, 200, { ok: true, provider: PROVIDER.id, endpoints: ENDPOINTS.length });
      if (req.method === 'GET' && pathname === '/openapi.json') return send(res, 200, openapi());
      if (req.method !== 'POST' || pathname !== '/v1/run') return send(res, 404, { ok: false, error: { code: 'not_found', message: 'no such route' } });

      let payload;
      try {
        payload = JSON.parse(await readBody(req));
      } catch (err) {
        return send(res, err.status === 413 ? 413 : 400, {
          ok: false,
          error: { code: 'invalid_input', message: err.status === 413 ? err.message : 'body must be JSON' },
        });
      }

      if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
        return send(res, 400, { ok: false, error: { code: 'invalid_input', message: 'body must be a JSON object' } });
      }

      const endpoint = payload.endpoint;
      const handler = HANDLERS[endpoint];
      if (typeof endpoint !== 'string' || !handler) {
        return send(res, 404, { ok: false, error: { code: 'not_found', message: `unknown endpoint: ${endpoint}` } });
      }

      if (payload.input != null && (typeof payload.input !== 'object' || Array.isArray(payload.input))) {
        return send(res, 400, { ok: false, error: { code: 'invalid_input', message: 'input must be a JSON object' } });
      }

      const data = await runHandler(handler, payload.input ?? {});
      return send(res, 200, { ok: true, endpoint, data });
    } catch (err) {
      if (err instanceof ToolError) {
        return send(res, statusFor(err.code), { ok: false, error: { code: err.code, message: err.message } });
      }
      console.error('handler error:', err);
      return send(res, 500, { ok: false, error: { code: 'internal_error', message: 'internal error' } });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createServer().listen(PORT, HOST, () => console.log(`edmunds free stand-in listening on http://${HOST}:${PORT}`));
}
