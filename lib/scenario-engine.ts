export interface ScenarioCohort {
  businessOnly: { trips: number; emissionsKg: number };
  virtualOnly: { trips: number; emissionsKg: number };
  overlap: { trips: number; emissionsKg: number };
}

export function calculateScenario(
  cohorts: ScenarioCohort,
  businessConversionRate: number,
  virtualizationRate: number,
  economyResidualFactor = 0.55,
) {
  const businessRate = businessConversionRate / 100;
  const virtualRate = virtualizationRate / 100;
  const cabinSavingsFactor = 1 - economyResidualFactor;

  const businessOnlySavings =
    cohorts.businessOnly.emissionsKg * businessRate * cabinSavingsFactor;
  const virtualOnlySavings = cohorts.virtualOnly.emissionsKg * virtualRate;
  const overlapAfterCabin =
    cohorts.overlap.emissionsKg * (1 - businessRate * cabinSavingsFactor);
  const overlapSavings =
    cohorts.overlap.emissionsKg * businessRate * cabinSavingsFactor +
    overlapAfterCabin * virtualRate;

  const affectedTrips =
    cohorts.businessOnly.trips * businessRate +
    cohorts.virtualOnly.trips * virtualRate +
    cohorts.overlap.trips * (businessRate + virtualRate - businessRate * virtualRate);

  return {
    reductionKg: businessOnlySavings + virtualOnlySavings + overlapSavings,
    affectedTrips: Math.round(affectedTrips),
  };
}
