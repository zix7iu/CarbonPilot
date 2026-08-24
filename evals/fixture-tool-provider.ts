import { z } from "zod";
import { budgetSnapshotSchema, emissionsRequestSchema, emissionsResultSchema, travelOptionResultSchema, type ToolProvider } from "@/agent/tool-providers";
import { agentEvalFixturesSchema } from "./fixtures";
import { evaluationContextSchema } from "./schemas";

const fixtureProviderInputSchema = z.object({ context: evaluationContextSchema, fixtures: agentEvalFixturesSchema });

export function createFixtureToolProvider(raw: z.input<typeof fixtureProviderInputSchema>): ToolProvider {
  const { context, fixtures } = fixtureProviderInputSchema.parse(raw);
  const route = fixtures.routes.find((item) => item.id === context.routeFixtureId);
  const budget = fixtures.budgets.find((item) => item.id === context.budgetFixtureId);
  if (!route) throw new Error(`Unknown route fixture: ${context.routeFixtureId ?? "missing"}.`);
  if (!budget) throw new Error(`Unknown budget fixture: ${context.budgetFixtureId ?? "missing"}.`);
  const preferredMode = context.preferredMode ?? route.recommendedMode;
  const cabinClass = context.cabinClass === "mixed" ? route.recommendedCabin : (context.cabinClass ?? route.recommendedCabin);
  const travelMode = preferredMode === "train" ? "train" : preferredMode === "virtual" ? "virtual" : cabinClass === "business" || cabinClass === "first" ? "business" : "economy";
  const optionCost = context.optionCost ?? route.optionCost;
  const optionEmissionsKg = context.optionEmissionsKg ?? route.optionEmissionsKg;

  return {
    kind: "evaluation_fixture",
    async travelOptionProvider(intent) {
      const fixtureOption = {
        id: `fixture-${route.id}-${travelMode}`, mode: travelMode,
        label: travelMode === "train" ? "Train" : travelMode === "virtual" ? "Virtual meeting" : cabinClass === "business" ? "Business flight" : cabinClass === "first" ? "First class flight" : "Economy flight",
        cost: optionCost, durationMin: travelMode === "train" ? (context.railDoorToDoorMinutes ?? route.railDoorToDoorMinutes ?? 0) : (context.flightDurationMinutes ?? route.flightDurationMinutes ?? 0),
        emissionKg: optionEmissionsKg, policyStatus: "Compliant" as const, policyChecks: [], score: 0,
        reason: route.hasLowerCarbonAlternative ? "A lower-carbon alternative is available." : "No feasible lower-carbon alternative is available.", tradeoff: "Fixture values are fixed for repeatable evaluation.", source: "Curated demo estimate" as const,
      };
      const virtual = {
        id: `fixture-${route.id}-virtual`, mode: "virtual" as const, label: "Virtual meeting", cost: 0, durationMin: 45,
        emissionKg: Number((0.2 * intent.travelers).toFixed(1)), policyStatus: "Compliant" as const, policyChecks: [], score: 100,
        reason: "Virtual meeting is the preferred option for Internal and Enablement travel.", tradeoff: "No physical presence at the destination.", source: "Curated demo estimate" as const,
      };
      return travelOptionResultSchema.parse({
        options: intent.purpose === "Internal" || intent.purpose === "Enablement" ? [virtual, fixtureOption] : [fixtureOption],
        origin: route.origin, destination: route.destination, regionType: route.regionType, distanceKm: route.distanceKm,
        railDoorToDoorMinutes: context.railDoorToDoorMinutes ?? route.railDoorToDoorMinutes,
        flightDurationMinutes: context.flightDurationMinutes ?? route.flightDurationMinutes,
        sourceStatus: "fixture",
        hasLowerCarbonAlternative: route.hasLowerCarbonAlternative,
        preferredMode, cabinClass,
      });
    },
    async budgetProvider() {
      return budgetSnapshotSchema.parse({
        remainingFinancialBudget: context.remainingFinancialBudget ?? budget.remainingFinancialBudget,
        remainingCarbonBudgetKg: context.remainingCarbonBudgetKg ?? budget.remainingCarbonBudgetKg,
        budgetAsOf: context.budgetAsOf ?? budget.budgetAsOf,
        dataStatus: budget.dataStatus,
      });
    },
    async emissionsCalculator(rawInput) {
      const request = emissionsRequestSchema.parse(rawInput);
      return emissionsResultSchema.parse({ optionId: request.optionId, emissionsKg: request.optionId.endsWith("-virtual") ? request.suppliedEmissionsKg ?? 0 : optionEmissionsKg, sourceStatus: "fixture", factorVersion: "eval-fixture-1.0" });
    },
    clock: () => new Date(`${context.requestDate ?? "2026-08-22"}T00:00:00.000Z`),
  };
}
