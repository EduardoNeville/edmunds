# edmunds

Free stand-in for the paid `edmunds` listing in the Openoid catalog (3 endpoints,
`access: x402`, $0.01/call). It serves the same endpoint ids, names and input
schemas at price 0, anonymously, with no key.

## What this replaces

| endpoint | paid version | here |
| --- | --- | --- |
| `edmunds--get_makes` | Edmunds' 69 used-car makes with niceName slugs | NHTSA vPIC passenger-car makes (195) with the same slug shape |
| `edmunds--get_vehicle_details` | listing lookup by VIN: price, specs, history, dealer | NHTSA vPIC VIN decode: typed specs only |
| `edmunds--search_inventory` | one page of up to 21 live listings near a ZIP | validates the query, returns an empty typed results page marked `source: "unavailable"` |

`BRIEF.md` holds the measured origin data. Edmunds' `robots.txt` disallows `/api/`
and `/inventory/srp.html?*` for `*`, so no Edmunds page is scraped and no browser is
impersonated.

## How to run

Node 22, no dependencies, nothing to install.

```sh
npm start        # node server.mjs — listens on $PORT or 8787
npm test         # node test/smoke.mjs — live calls to NHTSA, prints "N ok"
```

```sh
curl -s localhost:8787/health
# {"ok":true,"provider":"edmunds","endpoints":3}

curl -s localhost:8787/openapi.json | head -c 200

curl -s localhost:8787/v1/run -H 'content-type: application/json' \
  -d '{"endpoint":"edmunds--get_vehicle_details","input":{"vin":"1HGCM82633A004352"}}'

curl -s localhost:8787/v1/run -H 'content-type: application/json' \
  -d '{"endpoint":"edmunds--search_inventory","input":{"zip":"90210","condition":"used"}}'
```

`handler.mjs` exports `{ PROVIDER, ENDPOINTS, HANDLERS }` in the shape of Openoid's
`src/free-data.mjs`; `server.mjs` is the HTTP front door (`GET /health`,
`GET /openapi.json`, `POST /v1/run {endpoint, input}`).

## Sources used

- Makes — `https://vpic.nhtsa.dot.gov/api/vehicles/GetMakesForVehicleType/car?format=json`.
  Public, keyless, one request per call.
- VIN specs — `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/{vin}?format=json`.
  Public, keyless, one request per call.
- Inventory search — no source: it makes no upstream request by design.

Each handler call is one request, memoised in `lib.mjs` for 5 minutes (300 s TTL) so
a smoke test or a repeated query does not re-hit a public endpoint that publishes no
quota. Requests carry a descriptive `User-Agent`:
`OpenoidBot/0.1 (+https://openoid.eduardoneville.com; free edmunds stand-in)`.

## Missing versus the paid version

- **No inventory listings at all.** `robots.txt` disallows `/api/` and
  `/inventory/srp.html?*`, every Edmunds HTML page answers 403 to an honest bot
  (Akamai), and the Inventory API is partner-only. Keyed replacements exist
  (MarketCheck, Zyla, vehicleAPI.dev) and are deliberately not used. So
  `search_inventory` returns `listings: []`, `total: 0`, `has_more: false`,
  `source: "unavailable"` — an empty answer, never invented rows. The published
  schema has no `required`, so the handler itself rejects a missing `zip` with
  `invalid_input`.
- **No price, deal rating, vehicle history, dealer or distance.** Those only come
  from the partner Inventory API. VIN decode gives specs, nothing commercial.
- **195 NHTSA makes vs 69 Edmunds makes**, and NHTSA casing is ALL CAPS
  (`HONDA`, not `Honda`). The `niceName` slug is generated here, not scraped from
  Edmunds, so it is Edmunds-*style* but not guaranteed to match their catalog.
- **No Edmunds trim/style catalog.** There is no `/styles` list endpoint; trim comes
  from whatever the VIN decode reports.
- **No pagination through Edmunds results.** `page` is validated and echoed, but
  there are no pages to walk.
- **VIN not-found semantics are NHTSA's**, not Edmunds' listing check: a VIN NHTSA
  cannot decode (bad check digit, unregistered manufacturer) is `not_found` even if
  it is a real vehicle sitting on a dealer lot.
