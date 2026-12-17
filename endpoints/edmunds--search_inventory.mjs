import { ToolError } from '../lib.mjs';

export const id = 'edmunds--search_inventory';

// Documented gap, not a scrape. www.edmunds.com/robots.txt (User-agent: *) disallows
// /api/ and /inventory/srp.html?*, and every Edmunds HTML page answers 403 to our
// descriptive UA (Akamai) — we do not impersonate a browser. The Inventory API itself
// is partner-only (developer.edmunds.com) and no keyless listing API exists (MarketCheck,
// Zyla, vehicleAPI.dev all require keys). So this handler makes no upstream request and
// says so: an empty typed page is the honest answer, never invented listings.
const NOTE =
  'Edmunds inventory is unavailable: robots.txt disallows /api/ and /inventory/srp.html?* ' +
  'and the site 403s honest bots, while the Inventory API is partner-only — so no listings ' +
  'can be fetched and this page is empty by design.';

const str = (v) => {
  const s = v == null ? '' : String(v).trim();
  return s === '' ? null : s;
};

const int = (v, bad, min, max) => {
  if (v == null) return null;
  if (typeof v === 'boolean' || typeof v === 'object') throw new ToolError('invalid_input', bad);
  if (String(v).trim() === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new ToolError('invalid_input', bad);
  return n;
};

export default async function (input = {}) {
  const zip = str(input.zip);
  if (zip === null) throw new ToolError('invalid_input', 'zip is required to search inventory');
  if (!/^\d{5}$/.test(zip)) throw new ToolError('invalid_input', 'zip must be a 5-digit US ZIP code');

  let condition = str(input.condition);
  if (condition !== null) {
    condition = condition.toLowerCase();
    if (condition !== 'used' && condition !== 'new') {
      throw new ToolError('invalid_input', "condition must be 'used' or 'new'");
    }
  }

  const page = int(input.page, 'page must be a positive integer', 1, Infinity) ?? 1;
  const radius = int(input.radius, 'radius must be an integer between 1 and 1000', 1, 1000);

  let year = str(input.year);
  if (year !== null) {
    if (!/^\d{4}$/.test(year)) throw new ToolError('invalid_input', 'year must be a 4-digit model year');
  }

  const filters = {};
  for (const [k, v] of Object.entries({
    condition,
    make: str(input.make),
    model: str(input.model),
    year,
    trim: str(input.trim),
  })) {
    if (v !== null) filters[k] = v;
  }

  return {
    zip,
    page,
    radius,
    filters,
    listings: [],
    count: 0,
    total: 0,
    has_more: false,
    source: 'unavailable',
    note: NOTE,
  };
}
