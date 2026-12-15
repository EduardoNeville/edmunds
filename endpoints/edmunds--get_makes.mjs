import { ToolError, getJson, slug } from '../lib.mjs';

export const id = 'edmunds--get_makes';

// Source is NHTSA's vPIC make list: Edmunds' own robots.txt disallows /api/ and
// serves 403 to any honest bot, so it cannot be used. NHTSA publishes ~195 makes,
// Edmunds lists 69 — README covers the difference.
const URL = 'https://vpic.nhtsa.dot.gov/api/vehicles/GetMakesForVehicleType/car?format=json';

export default async function () {
  const body = await getJson(URL);
  const results = Array.isArray(body?.Results) ? body.Results : [];
  if (results.length === 0) throw new ToolError('upstream_invalid', 'NHTSA returned no makes');

  const byName = new Map();
  for (const row of results) {
    const name = String(row?.MakeName ?? '').trim();
    if (name === '' || byName.has(name)) continue;
    byName.set(name, { id: Number(row.MakeId), name, niceName: slug(name) });
  }

  const makes = [...byName.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { count: makes.length, makes };
}
