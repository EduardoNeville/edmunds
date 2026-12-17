# edmunds — hosted server brief

Brief v1, 2026-12-15. Hosted service `edmunds` on phalanx, registered at `https://gateway.openoid.dev` as provider `edmunds`.

## Identity
- provider id: `edmunds`
- directory: `~/projects/openoid-servers/edmunds`
- display name: Edmunds (free stand-in)
- replaces: the paid `edmunds` catalog listing (3 endpoints, $0.01/call, x402)
- category: automotive

## Agent metadata
- keywords: car makes, car make list, vehicle specs, vin specs, edmunds, car inventory, used car search, new car search, nhtsa vpic, vehicle trim, model year, car models, make and model
- aliases: edmunds api, car makes list, vehicle identification number, nhtsa vehicle specs, inventory search
- not_for: no live inventory listings, prices, MSRP, dealer stock, mileage, financing or vehicle history; no dealer details; no Edmunds trim/style catalog beyond VIN decode

## Endpoints
3 endpoints, canonical ids `<provider>--<operation>` (`edmunds--<operation>`; operation is the repo handler id lowercased with `-` mapped to `_`). Example: `edmunds--get_vehicle_details`. Repo ids match the canonical ids here, so no raw-id alias is needed (the gateway still accepts normalized spellings that resolve to the same ids).

Table generated from `handler.mjs`:

| canonical id | name | one-line |
|---|---|---|
| `edmunds--get_makes` | List makes | Car makes from NHTSA vPIC (195 passenger-car makes), each with a display name and an Edmunds-style niceName slug. |
| `edmunds--get_vehicle_details` | Get vehicle detail | Decode a VIN to typed specs: make, model, model year, trim, body class, engine, transmission, drive type and plant, from the public NHTSA vPIC decoder. |
| `edmunds--search_inventory` | Search inventory | Search Edmunds inventory near a ZIP code. |

## Runtime contract
- `PORT` env (server defaults 8787; container sets 8080 explicitly); bind `0.0.0.0` via `HOST` (default `0.0.0.0`)
- `GET /health` → `{"ok":true,"provider":"edmunds","endpoints":3}`
- `GET /openapi.json` → OpenAPI 3.1.0: `/health`, `/v1/run` with the endpoint enum, `components.schemas` per row
- `POST /v1/run` `{"endpoint":"edmunds--<operation>","input":{…}}` → `{"ok":true,"endpoint","data"}` or `{"ok":false,"error":{"code","message"}}`; status 400 `invalid_input` (including malformed or non-object JSON and non-object `input`), 404 `not_found`/unknown endpoint, 413 body over 64 KiB (`invalid_input`), 429 `rate_limited`, 502 `fetch_failure`/`upstream_*`, 500 otherwise
- upstream fetch timeout 20 s, handler deadline 22 s (safely under the gateway 25 s request timeout), response body cap 2 MB enforced while streaming; 5-minute bounded LRU in-process memo (100 keys, single-flight) keyed by upstream URL; at most one upstream request per handler call (concurrent calls for the same URL share one fetch; `search_inventory` makes no upstream request)

## Upstream
- keyless NHTSA vPIC API: `https://vpic.nhtsa.dot.gov/api/vehicles/GetMakesForVehicleType/car?format=json` and `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/{vin}?format=json`
- sends `User-Agent: OpenoidBot/0.1 (+https://openoid.dev; free edmunds stand-in)`
- Edmunds' `robots.txt` disallows `/api/` and `/inventory/srp.html?*` for `*`, Edmunds HTML pages answer 403 to an honest bot (Akamai), and the Inventory API is partner-only, so no Edmunds page is scraped and no browser is impersonated; NHTSA public data terms apply, no resale
- quirks: NHTSA lists ~195 makes (ALL CAPS) against Edmunds' 69; the Edmunds-style `niceName` slug is generated here, not scraped; VIN not-found semantics are NHTSA's (an undecodable VIN is `not_found`); vPIC's empty and `Not Applicable` placeholders are dropped (numbers parse as numbers, including 0); `search_inventory` requires `zip` in the handler even though the published schema has no `required` list (missing/wrong `zip` returns `invalid_input`), and returns an empty typed page (`listings: []`, `total: 0`, `source: "unavailable"`, `note`) because no keyless listings source exists

## Secrets
None. Keyless.

## Hosting
- compose service `edmunds` in `openoid-gateway/deploy/docker-compose.yml` (project `openoid-gateway`), internal port 8080, `HOST=0.0.0.0`, `PORT=8080`, healthcheck `/health`
- image `ghcr.io/eduardoneville/openoid-servers:${OPENOID_GW_TAG:-latest}`, `restart: unless-stopped`, 192 MiB RAM / 0.5 CPU cap
- backend URL `http://edmunds:8080` on `openoid-gw-net`; gateway route `https://gateway.openoid.dev` (`/v1/run`, `/mcp`), keyless
- update: `openoid-gateway/.github/workflows/deploy.yml` builds the shared `openoid-servers` image locally on phalanx with tag `sha-<commit>` (no registry push/pull) and recreates the service; manual roll/update with `OPENOID_GW_TAG=<tag> docker compose -f deploy/docker-compose.yml up -d edmunds`

## Verification
- `node test/smoke.mjs` → live NHTSA plus local HTTP front, prints `51 ok` and exits 0
- contract check: `/health` reports 3 endpoints; `/openapi.json` documents `POST /v1/run` and 3 component schemas; `POST /v1/run` with `{"endpoint":"edmunds--get_vehicle_details","input":{"vin":"1HGCM82633A004352"}}` returns `data.vin === "1HGCM82633A004352"` and `data.source === "nhtsa-vpic"`
- the gateway registers the provider from `/health` + `/openapi.json`; both pass before deploy

## Pointers
`UPSTREAM.md` (reverse-engineering brief, input specs), `README.md` (run it, measured gaps vs paid), `AGENTS.md` (rules for editing this repo).
