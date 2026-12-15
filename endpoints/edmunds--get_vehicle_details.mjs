// Source: NHTSA vPIC VIN decode — the documented keyless stand-in for Edmunds'
// listing lookup. Edmunds sells price/history/dealer with this row; NHTSA has none.
import { ToolError, getJson, clean, num } from '../lib.mjs';

export const id = 'edmunds--get_vehicle_details';

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
const pick = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));
const round2 = (n) => (n === null ? null : Math.round(n * 100) / 100);

export default async function (input = {}) {
  const vin = String(input.vin ?? '').trim().toUpperCase();
  if (!vin) throw new ToolError('invalid_input', 'vin is required');
  if (!VIN_RE.test(vin)) {
    throw new ToolError('invalid_input', 'vin must be 17 characters from A-HJ-NPR-Z0-9 (I, O and Q are excluded)');
  }

  const body = await getJson(
    `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`,
  );
  const d = body?.Results?.[0];
  if (!d) throw new ToolError('upstream_invalid', 'NHTSA returned no Results row');

  const make = clean(d.Make);
  const codes = String(d.ErrorCode ?? '').split(/\D+/).filter(Boolean);
  if (codes.includes('400') || codes.includes('7') || !make) {
    throw new ToolError('not_found', 'NHTSA cannot decode this VIN');
  }

  const transmission = pick({ style: clean(d.TransmissionStyle), speeds: num(d.TransmissionSpeeds) });
  const engine = pick({
    model: clean(d.EngineModel),
    cylinders: num(d.EngineCylinders),
    displacementL: round2(num(d.DisplacementL)),
    fuelType: clean(d.FuelTypePrimary),
    configuration: clean(d.EngineConfiguration),
    valveTrain: clean(d.ValveTrainDesign),
    horsepower: num(d.EngineHP),
  });
  const plant = pick({ city: clean(d.PlantCity), state: clean(d.PlantState), country: clean(d.PlantCountry) });

  return {
    vin,
    valid: String(d.ErrorCode ?? '').trim() === '0',
    source: 'nhtsa-vpic',
    errorText: clean(d.ErrorText),
    ...pick({
      make,
      model: clean(d.Model),
      modelYear: num(d.ModelYear),
      trim: clean(d.Trim),
      series: clean(d.Series),
      bodyClass: clean(d.BodyClass),
      vehicleType: clean(d.VehicleType),
      doors: num(d.Doors),
      seats: num(d.Seats),
      driveType: clean(d.DriveType),
    }),
    ...(Object.keys(transmission).length ? { transmission } : {}),
    ...(Object.keys(engine).length ? { engine } : {}),
    ...(Object.keys(plant).length ? { plant } : {}),
    ...pick({ manufacturer: clean(d.Manufacturer), gvwr: clean(d.GVWR) }),
  };
}
