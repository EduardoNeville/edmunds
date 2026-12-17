# edmunds

Free stand-in for the paid `edmunds` listing in the Openoid catalog (3 endpoints, `access: x402`, $0.01/call), served through the Openoid gateway. It answers the same endpoint ids, names and input schemas at price 0, anonymously, with no key.

The hosted contract, canonical endpoint ids and agent metadata are in [`BRIEF.md`](BRIEF.md); the endpoint list is generated there from `handler.mjs`. Input specs and origin measurements are in [`UPSTREAM.md`](UPSTREAM.md).

## What this replaces

- **`edmunds--get_makes`** — Edmunds' 69 used-car makes with niceName slugs → NHTSA vPIC passenger-car makes (195) with the same slug shape.
- **`edmunds--get_vehicle_details`** — listing lookup by VIN with price, specs, history, dealer → NHTSA vPIC VIN decode: typed specs only.
- **`edmunds--search_inventory`** — one page of up to 21 live listings near a ZIP → validates the query and returns an empty typed results page marked `source: "unavailable"`.

Edmunds' `robots.txt` disallows `/api/` and `/inventory/srp.html?*` for `*`, so no Edmunds page is scraped and no browser is impersonated.

## How to run

Node 22, no dependencies, nothing to install.

```sh
npm start        # node server.mjs — listens on $PORT or 8787
npm test         # node test/smoke.mjs — live calls to NHTSA, prints "51 ok"
```

```sh
curl -s localhost:8787/v1/run -H 'content-type: application/json' \
  -d '{"endpoint":"edmunds--get_vehicle_details","input":{"vin":"1HGCM82633A004352"}}'
# {"ok":true,"endpoint":"edmunds--get_vehicle_details","data":{"vin":"1HGCM82633A004352","make":"HONDA",…}}
```

`GET /health` → `{"ok":true,"provider":"edmunds","endpoints":3}`; `GET /openapi.json` describes the endpoints. Errors are `{"ok":false,"error":{"code","message"}}`: `invalid_input` (400), `not_found`/unknown endpoint (404), body over 64 KiB (413), `rate_limited` (429), `fetch_failure`/`upstream_*` (502), other (500).

Source calls are one request per handler call against `https://vpic.nhtsa.dot.gov/api/` (makes and `DecodeVinValues`), memoised in `lib.mjs` for 5 minutes in a bounded 100-entry LRU with single-flight coalescing, with a descriptive `User-Agent`: `OpenoidBot/0.1 (+https://openoid.dev; free edmunds stand-in)`. Upstream fetches time out at 20 s, handlers have a 22 s deadline (under the gateway's 25 s ceiling), and the 2 MB response cap is enforced while streaming. Inventory search makes no upstream request by design.

## Missing versus the paid version

- **No inventory listings at all.** `robots.txt` disallows `/api/` and `/inventory/srp.html?*`, every Edmunds HTML page answers 403 to an honest bot (Akamai), and the Inventory API is partner-only. Keyed replacements exist (MarketCheck, Zyla, vehicleAPI.dev) and are deliberately not used. So `search_inventory` returns `listings: []`, `total: 0`, `has_more: false`, `source: "unavailable"` — an empty answer, never invented rows. The published schema has no `required`, so the handler itself rejects a missing `zip` with `invalid_input`.
- **No price, deal rating, vehicle history, dealer or distance.** Those only come from the partner Inventory API. VIN decode gives specs, nothing commercial.
- **195 NHTSA makes vs 69 Edmunds makes**, and NHTSA casing is ALL CAPS (`HONDA`, not `Honda`). The `niceName` slug is generated here, not scraped from Edmunds, so it is Edmunds-*style* but not guaranteed to match their catalog.
- **No Edmunds trim/style catalog.** There is no `/styles` list endpoint; trim comes from whatever the VIN decode reports.
- **No pagination through Edmunds results.** `page` is validated and echoed, but there are no pages to walk.
- **VIN not-found semantics are NHTSA's**, not Edmunds' listing check: a VIN NHTSA cannot decode (bad check digit, unregistered manufacturer) is `not_found` even if it is a real vehicle sitting on a dealer lot.
