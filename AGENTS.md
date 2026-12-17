# AGENTS.md — editing this hosted repo

This repo is a hosted Openoid stand-in server, not a from-scratch build. Facts live in `BRIEF.md` (hosting contract + discovery metadata), `UPSTREAM.md` (historical reverse-engineering brief and input specs) and `README.md` (quickstart, measured gaps).

## Commands
- `node --check handler.mjs server.mjs lib.mjs` and `node --check endpoints/*.mjs`
- `node test/budget.mjs` — offline timeout/budget checks; must exit 0 and print `budget ok`
- `node test/cache.mjs` — offline cache checks (stubbed fetch, no network); prints `cache ok`
- `node test/smoke.mjs` — live NHTSA + local HTTP front smoke test; must exit 0 and print `51 ok`
- contract check on a running server: `GET /health`, `GET /openapi.json`, one `POST /v1/run` fixture (see `BRIEF.md`)

## Never change
- Endpoint ids (`edmunds--<operation>`): they are the `ENDPOINTS`/`HANDLERS` keys and the gateway registry derives canonical ids from them. Do not rename or reorder without coordinating the gateway rebuild.
- `PROVIDER.id` (`edmunds`) and the provider row fields; `input` schemas and input field names (the gateway registry copies them verbatim).
- Response envelope `{ok:true,endpoint,data}` / `{ok:false,error:{code,message}}` and the `/health`, `/openapi.json` shapes.
- Upstream provenance: keyless NHTSA vPIC only, no Edmunds scraping/impersonation, no keys, no payment, no new upstream origins without updating `BRIEF.md`.

## Rules
- Node 22 built-ins only; zero npm dependencies; no install step.
- Keep the 5-minute bounded 100-entry LRU single-flight in-process memo, 20 s upstream timeout, 22 s handler timeout and 2 MB response cap enforced while streaming; never return raw HTML or invent missing fields.
- Keep the input parameter names from `UPSTREAM.md`; update `BRIEF.md`'s generated endpoint table and metadata when an endpoint is added or described differently.
- `search_inventory` stays an honest empty page (no keyless listings source exists); do not add partner-keyed sources.
- Do not edit gateway or sibling-repo files from here.

## Done means
- `node --check` clean, `node test/smoke.mjs` exits 0 with `51 ok`, `BRIEF.md` still accurate, and a clean commit (no stray artifacts).
