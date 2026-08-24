import { calculateAvoidedEmissions } from "@/domain/scenario/calculate-avoided-emissions";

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
  return calculateAvoidedEmissions({
    cohorts,
    businessConversionRate,
    virtualizationRate,
    economyResidualFactor,
  });
}
