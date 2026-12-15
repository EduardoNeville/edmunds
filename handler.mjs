// Reconciled free stand-in for the paid `edmunds` catalog rows. Shape matches
// openoid's src/free-data.mjs: PROVIDER, ENDPOINTS rows and a HANDLERS map.
import * as getMakes from './endpoints/edmunds--get_makes.mjs';
import * as getVehicleDetails from './endpoints/edmunds--get_vehicle_details.mjs';
import * as searchInventory from './endpoints/edmunds--search_inventory.mjs';

const lanes = [getMakes, getVehicleDetails, searchInventory];

export const HANDLERS = Object.fromEntries(lanes.map((lane) => [lane.id, lane.default]));

export const PROVIDER = {
  id: 'edmunds',
  name: 'Edmunds (free stand-in)',
  description:
    'Keyless stand-in for the paid Edmunds listing: makes and VIN specs from NHTSA vPIC. ' +
    'Edmunds itself disallows /api/ in robots.txt, so live inventory listings and pricing are not reproducible.',
  url: 'https://www.edmunds.com',
  docs_url: 'https://vpic.nhtsa.dot.gov/api/',
};

const tags = ['free', 'no-markup', 'automotive'];

export const ENDPOINTS = [
  {
    id: getMakes.id,
    provider: 'edmunds',
    name: 'List makes',
    description:
      'Car makes from NHTSA vPIC (195 passenger-car makes), each with a display name and an Edmunds-style niceName slug. ' +
      'The paid listing returns 69 Edmunds makes; NHTSA also lists coachbuilders and discontinued marques.',
    price_micros: 0,
    category: 'automotive',
    tags,
    handler: getMakes.id,
    input: { type: 'object', additionalProperties: true, properties: {} },
  },
  {
    id: getVehicleDetails.id,
    provider: 'edmunds',
    name: 'Get vehicle detail',
    description:
      'Decode a VIN to typed specs: make, model, model year, trim, body class, engine, transmission, drive type and plant, ' +
      'from the public NHTSA vPIC decoder. No price, vehicle history or dealer: those are partner-only on Edmunds.',
    price_micros: 0,
    category: 'automotive',
    tags,
    handler: getVehicleDetails.id,
    input: {
      type: 'object',
      additionalProperties: false,
      required: ['vin'],
      properties: {
        vin: {
          type: 'string',
          pattern: '^[A-HJ-NPR-Za-hj-npr-z0-9]{17}$',
          description: '17-character Vehicle Identification Number.',
        },
      },
    },
  },
  {
    id: searchInventory.id,
    provider: 'edmunds',
    name: 'Search inventory',
    description:
      'Search Edmunds inventory near a ZIP code. Live listings are not reproducible anonymously (robots.txt disallows /api/ and ' +
      '/inventory/srp.html?*; the Inventory API is partner-only), so this endpoint validates the query and returns an empty, typed results page with source unavailable.',
    price_micros: 0,
    category: 'automotive',
    tags,
    handler: searchInventory.id,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        zip: {
          type: 'string',
          description: '5-digit US ZIP code the search is centered on; dealer distances are measured from it.',
        },
        condition: { type: 'string', description: 'Vehicle condition: used or new.' },
        trim: {
          type: 'string',
          description:
            "Trim level name as shown on the site's listings (one shape: Long Range). Matched by the site; a trim the model does not have yields an empty result.",
        },
        year: { type: 'string', description: 'Model year (e.g. 2020, 2021).' },
        model: { type: 'string', description: 'Car model niceName slug (e.g. civic, camry, 3-series).' },
        page: { type: 'integer', description: '1-based results page number; each page holds up to 21 listings.' },
        radius: {
          type: 'integer',
          description: 'Search radius in miles around the ZIP. When omitted the site applies its own default radius.',
        },
        make: {
          type: 'string',
          description: 'Car make niceName slug (e.g. honda, toyota, bmw). Use values from get_makes endpoint.',
        },
      },
    },
  },
];
