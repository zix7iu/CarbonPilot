import { z } from "zod";

export const AVOIDED_EMISSIONS_VERSION = "demo-scenario-1.0";

const cohortSchema = z.object({
  trips: z.number().int().nonnegative(),
  emissionsKg: z.number().finite().nonnegative(),
});

export const calculateAvoidedEmissionsInputSchema = z.object({
  cohorts: z.object({
    businessOnly: cohortSchema,
    virtualOnly: cohortSchema,
    overlap: cohortSchema,
  }),
  businessConversionRate: z.number().finite().min(0).max(100),
  virtualizationRate: z.number().finite().min(0).max(100),
  economyResidualFactor: z.number().finite().min(0).max(1).default(0.55),
});

export const calculateAvoidedEmissionsOutputSchema = z.object({
  reductionKg: z.number().finite().nonnegative(),
  affectedTrips: z.number().int().nonnegative(),
  version: z.string().min(1),
});

export function calculateAvoidedEmissions(
  rawInput: z.input<typeof calculateAvoidedEmissionsInputSchema>,
): z.output<typeof calculateAvoidedEmissionsOutputSchema> {
  const input = calculateAvoidedEmissionsInputSchema.parse(rawInput);
  const businessRate = input.businessConversionRate / 100;
  const virtualRate = input.virtualizationRate / 100;
  const cabinSavingsFactor = 1 - input.economyResidualFactor;

  const businessOnlySavings =
    input.cohorts.businessOnly.emissionsKg * businessRate * cabinSavingsFactor;
  const virtualOnlySavings = input.cohorts.virtualOnly.emissionsKg * virtualRate;
  const overlapAfterCabin =
    input.cohorts.overlap.emissionsKg * (1 - businessRate * cabinSavingsFactor);
  const overlapSavings =
    input.cohorts.overlap.emissionsKg * businessRate * cabinSavingsFactor +
    overlapAfterCabin * virtualRate;

  const affectedTrips =
    input.cohorts.businessOnly.trips * businessRate +
    input.cohorts.virtualOnly.trips * virtualRate +
    input.cohorts.overlap.trips * (businessRate + virtualRate - businessRate * virtualRate);

  return calculateAvoidedEmissionsOutputSchema.parse({
    reductionKg: businessOnlySavings + virtualOnlySavings + overlapSavings,
    affectedTrips: Math.round(affectedTrips),
    version: AVOIDED_EMISSIONS_VERSION,
  });
}
