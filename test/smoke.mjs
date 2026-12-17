// Smoke test: hits the live NHTSA origin for each handler group, then the HTTP
// server on an ephemeral port. Fails fast and exits 1 on the first bad shape.
import { PROVIDER, ENDPOINTS, HANDLERS } from '../handler.mjs';
import { createServer } from '../server.mjs';

let passed = 0;
const ok = (cond, msg) => {
  if (!cond) throw new Error(msg);
  passed += 1;
};

async function check(name, fn) {
  try {
    await fn();
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exit(1);
  }
}

async function expectCode(fn, code) {
  try {
    await fn();
  } catch (err) {
    return ok(err.code === code, `expected ${code}, got ${err.code}: ${err.message}`);
  }
  throw new Error(`expected ${code}, nothing was thrown`);
}

const getMakes = HANDLERS['edmunds--get_makes'];
const decodeVin = HANDLERS['edmunds--get_vehicle_details'];
const searchInventory = HANDLERS['edmunds--search_inventory'];

await check('makes (live NHTSA)', async () => {
  const d = await getMakes({});
  ok(Number.isInteger(d.count) && d.count >= 150, `count ${d.count} is not >= 150`);
  ok(Array.isArray(d.makes) && d.makes.length === d.count, 'makes.length !== count');
  ok(d.makes.every((m) => Number.isInteger(m.id) && m.id > 0), 'every make must have a positive integer id');
  ok(d.makes.every((m) => typeof m.name === 'string' && m.name.trim() !== ''), 'every make must have a non-empty name');
  ok(d.makes.every((m) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.niceName)), 'every niceName must be a slug');
  const slugs = new Set(d.makes.map((m) => m.niceName));
  for (const want of ['honda', 'toyota', 'bmw', 'tesla', 'mercedes-benz']) ok(slugs.has(want), `missing make slug ${want}`);
  const sorted = [...d.makes].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  ok(sorted.every((m, i) => m === d.makes[i]), 'makes are not sorted by name');
});

await check('vehicle details (live NHTSA)', async () => {
  const d = await decodeVin({ vin: '1hgcm82633a004352' });
  ok(d.vin === '1HGCM82633A004352', `vin echo ${d.vin}`);
  ok(d.valid === true, `valid ${d.valid}`);
  ok(d.make === 'HONDA', `make ${d.make}`);
  ok(d.model === 'Accord', `model ${d.model}`);
  ok(d.modelYear === 2003, `modelYear ${d.modelYear}`);
  ok(d.trim === 'EX-V6', `trim ${d.trim}`);
  ok(d.bodyClass === 'Coupe', `bodyClass ${d.bodyClass}`);
  ok(d.engine?.cylinders === 6, `engine.cylinders ${d.engine?.cylinders}`);
  ok(d.plant?.state === 'OHIO', `plant.state ${d.plant?.state}`);
  ok(d.source === 'nhtsa-vpic', `source ${d.source}`);
});

await check('vehicle details errors', async () => {
  await expectCode(() => decodeVin({ vin: 'not-a-vin' }), 'invalid_input');
  await expectCode(() => decodeVin({ vin: 'ZZZZZZZZZZZZZZZZZ' }), 'not_found');
});

await check('search inventory', async () => {
  const d = await searchInventory({ zip: '90210' });
  ok(Array.isArray(d.listings) && d.listings.length === 0, 'listings must be an empty array');
  ok(d.count === 0 && d.total === 0 && d.has_more === false, 'count/total/has_more must be 0/0/false');
  ok(d.page === 1 && d.source === 'unavailable', `page ${d.page} source ${d.source}`);
  ok(typeof d.note === 'string' && d.note.length > 0, 'note must explain the gap');
  await expectCode(() => searchInventory({ zip: 'abc' }), 'invalid_input');
  await expectCode(() => searchInventory({ zip: '90210', page: true }), 'invalid_input');
  await expectCode(() => searchInventory({ zip: '90210', radius: true }), 'invalid_input');
  const p2 = await searchInventory({ zip: '90210', page: 2, condition: 'used' });
  ok(p2.page === 2 && p2.filters?.condition === 'used', 'page and condition must echo back');
});

await check('catalog', async () => {
  ok(PROVIDER.id === 'edmunds', `provider id ${PROVIDER.id}`);
  ok(ENDPOINTS.length === 3, `${ENDPOINTS.length} endpoints`);
  ok(ENDPOINTS.every((e) => e.price_micros === 0 && e.provider === 'edmunds'), 'free provider rows only');
  ok(ENDPOINTS.every((e) => typeof HANDLERS[e.handler] === 'function'), 'every handler id must be wired');
});

await check('server', async () => {
  const srv = createServer();
  await new Promise((resolve) => srv.listen(0, resolve));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const raw = (body) =>
    fetch(`${base}/v1/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
  const post = (body) => raw(JSON.stringify(body));
  try {
    const health = await fetch(`${base}/health`).then((r) => r.json());
    ok(health.ok === true && health.provider === 'edmunds' && health.endpoints === 3, `health ${JSON.stringify(health)}`);

    const specRes = await fetch(`${base}/openapi.json`);
    ok(specRes.status === 200, `openapi status ${specRes.status}`);
    const spec = await specRes.json();
    ok(spec.openapi === '3.1.0', `openapi ${spec.openapi}`);
    ok(Boolean(spec.paths?.['/health']) && Boolean(spec.paths?.['/v1/run']), 'openapi paths missing');
    const enumIds = spec.paths?.['/v1/run']?.post?.requestBody?.content?.['application/json']?.schema?.properties?.endpoint?.enum;
    ok(Array.isArray(enumIds) && enumIds.length === 3 && ENDPOINTS.every((e) => enumIds.includes(e.id)), `endpoint enum ${JSON.stringify(enumIds)}`);
    ok(Object.keys(spec.components?.schemas ?? {}).length === 3, 'components.schemas must have 3 entries');

    const run = await post({ endpoint: 'edmunds--get_makes' }).then((r) => r.json());
    ok(run.ok === true && run.data?.count >= 150, `run ${JSON.stringify(run).slice(0, 120)}`);

    const missing = await post({ endpoint: 'edmunds--nope' });
    ok(missing.status === 404 && (await missing.json()).ok === false, `unknown endpoint status ${missing.status}`);

    const vinRes = await post({ endpoint: 'edmunds--get_vehicle_details', input: { vin: '1HGCM82633A004352' } });
    ok(vinRes.status === 200, `vehicle details status ${vinRes.status}`);
    const vin = await vinRes.json();
    ok(
      vin.ok === true && vin.data?.vin === '1HGCM82633A004352' && vin.data?.source === 'nhtsa-vpic',
      `vehicle details ${JSON.stringify(vin).slice(0, 120)}`,
    );

    const malformed = await raw('{');
    ok(
      malformed.status === 400 && (await malformed.json()).error?.code === 'invalid_input',
      `malformed JSON status ${malformed.status}`,
    );

    const nonObject = await raw('[]');
    ok(
      nonObject.status === 400 && (await nonObject.json()).error?.code === 'invalid_input',
      `non-object JSON status ${nonObject.status}`,
    );

    const badInput = await post({ endpoint: 'edmunds--get_makes', input: [] });
    ok(
      badInput.status === 400 && (await badInput.json()).error?.code === 'invalid_input',
      `non-object input status ${badInput.status}`,
    );

    const oversize = await raw(JSON.stringify({ endpoint: 'edmunds--get_makes', input: { pad: 'x'.repeat(70 * 1024) } }));
    ok(
      oversize.status === 413 && (await oversize.json()).error?.code === 'invalid_input',
      `oversize status ${oversize.status}`,
    );

    const badVin = await post({ endpoint: 'edmunds--get_vehicle_details', input: { vin: 'not-a-vin' } });
    ok(
      badVin.status === 400 && (await badVin.json()).error?.code === 'invalid_input',
      `invalid VIN status ${badVin.status}`,
    );

    const invRes = await post({ endpoint: 'edmunds--search_inventory', input: { zip: '90210' } });
    const inv = await invRes.json();
    ok(
      invRes.status === 200 && inv.ok === true && Array.isArray(inv.data?.listings) && inv.data.listings.length === 0 &&
        inv.data?.source === 'unavailable',
      `inventory ${JSON.stringify(inv).slice(0, 120)}`,
    );
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

console.log(`${passed} ok`);
