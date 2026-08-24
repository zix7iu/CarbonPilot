import { z } from "zod";

export const EMISSION_FACTOR_VERSION = "demo-emissions-1.0";

export const travelModeSchema = z.enum(["train", "economy", "business", "virtual"]);

export const calculateEmissionsInputSchema = z.object({
  distanceKm: z.number().finite().nonnegative(),
  mode: travelModeSchema,
  travelers: z.number().int().min(1).max(20),
});

export const calculateEmissionsOutputSchema = z.object({
  emissionsKg: z.number().finite().nonnegative(),
  factorKgPerPassengerKm: z.number().finite().nonnegative().nullable(),
  factorVersion: z.string().min(1),
});

const FACTORS_KG_PER_PASSENGER_KM = {
  train: 0.014,
  economy: 0.132,
  business: 0.132 * 2.9,
} as const;

export function calculateEmissions(
  rawInput: z.input<typeof calculateEmissionsInputSchema>,
): z.output<typeof calculateEmissionsOutputSchema> {
  const input = calculateEmissionsInputSchema.parse(rawInput);
  const result = input.mode === "virtual"
    ? {
        emissionsKg: Number((0.2 * input.travelers).toFixed(1)),
        factorKgPerPassengerKm: null,
        factorVersion: EMISSION_FACTOR_VERSION,
      }
    : {
        emissionsKg: Number(
          (input.distanceKm * FACTORS_KG_PER_PASSENGER_KM[input.mode] * input.travelers).toFixed(1),
        ),
        factorKgPerPassengerKm: FACTORS_KG_PER_PASSENGER_KM[input.mode],
        factorVersion: EMISSION_FACTOR_VERSION,
      };
  return calculateEmissionsOutputSchema.parse(result);
}
