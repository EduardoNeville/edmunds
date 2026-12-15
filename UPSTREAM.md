# Edmunds (`edmunds`) — UPSTREAM — reverse-engineering brief (historical)

Generated 2026-12-14 from `~/projects/openoid/data/catalog.json` and
`data/harvest/details.jsonl`. Everything below was measured from this host; re-verify before trusting it.

## What the paid listing sells

New and used car inventory search by make, model, year and location, with specifications and pricing.

- catalog: **3 endpoints**, `access: x402`, billed x402 on eip155:8453, eip155:143
- price range: 0.01 – 0.01 USD per call
- the marketplace documents it at `https://parse.bot/marketplace/edmunds-com-api` — a generated scraper page, not an API

## The origin

- base URLs: `https://www.edmunds.com`
- wall: none — /api/vehicle/v3 answers

| url | measured 2026-12-14 | note |
|---|---|---|
| `https://www.edmunds.com/api/vehicle/v3/tesla/model-3/year/2024/styles` | 200 application/json 2B | {} — route exists, needs the right shape |
| `https://www.edmunds.com/robots.txt` | 200 text/plain AkamaiNetStorage | 201 disallows |

## What the workspace already verified

- verdict: **none** — Vehicle specs, inventory search, pricing, makes/models/trims
- no-route reason: Edmunds API requires partnership. Public inventory search blocked.
- `keyless` NHTSA Vehicle Makes API — https://vpic.nhtsa.dot.gov/api/vehicles/GetMakesForVehicleType/car (200, 18152B) Authoritative make list (195 makes).
- `keyless` NHTSA VIN Decoder — https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVin/ (200, 11831B) Decode VIN to model/trim/engine. No pricing.

## The specification you must reproduce

### `edmunds--~get_makes`
- **List makes** — `GET /get_makes`
- price: $0.0100 (fixed), category `automotive`, tags `data`
- Retrieves the full list of car makes available in Edmunds used car inventory. Each make includes a display name and a URL-friendly slug (niceName). The list includes both current and discontinued brands (69 total). No pagination or filtering — returns all makes in a single response.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": true,
  "type": "object",
  "properties": {}
 }
}
```
### `edmunds--~get_vehicle_details`
- **Get vehicle detail** — `GET /get_vehicle_details`
- price: $0.0100 (fixed), category `automotive`, tags `data`
- Get detailed information for a specific vehicle listing by its VIN. Returns pricing, specs, vehicle history, and dealer information. Searches across used, new, and CPO inventory. Returns input_not_found if the VIN is not currently listed.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "vin": {
    "description": "17-character Vehicle Identification Number.",
    "type": "string"
   }
  },
  "required": [
   "vin"
  ]
 }
}
```
### `edmunds--~search_inventory`
- **Search inventory** — `GET /search_inventory`
- price: $0.0100 (fixed), category `automotive`, tags `data`
- Search Edmunds used or new car inventory near a US ZIP code, optionally narrowed by make, model, model year, trim and a search radius in miles. Each call makes one request (one results page) and returns one page of up to 21 listings; pass page to continue while has_more is true (page defaults to 1). total is the site's count of matching vehicles for the whole search, count is the number of listings in this page. Each listing carries VIN, price, mileage, specs, deal rating, vehicle history and the selling dealer with its distance in miles from the ZIP. Results are in the site's default Best Match order. A ZIP the site cannot resolve returns input_not_found; a search with no matches returns an empty listings array.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "zip": {
    "description": "5-digit US ZIP code the search is centered on; dealer distances are measured from it.",
    "type": "string"
   },
   "condition": {
    "description": "Vehicle condition: used or new.",
    "type": "string"
   },
   "trim": {
    "description": "Trim level name as shown on the site's listings (one shape: Long Range). Matched by the site; a trim the model does not have yields an empty result.",
    "type": "string"
   },
   "year": {
    "description": "Model year (e.g. 2020, 2021).",
    "type": "string"
   },
   "model": {
    "description": "Car model niceName slug (e.g. civic, camry, 3-series).",
    "type": "string"
   },
   "page": {
    "description": "1-based results page number; each page holds up to 21 listings.",
    "type": "integer"
   },
   "radius": {
    "description": "Search radius in miles around the ZIP. When omitted the site applies its own default radius.",
    "type": "integer"
   },
   "make": {
    "description": "Car make niceName slug (e.g. honda, toyota, bmw). Use values from get_makes endpoint.",
    "type": "string"
   }
  }
 }
}
```
