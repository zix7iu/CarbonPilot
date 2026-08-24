import { z } from "zod";
import { agentEvalFixturesSchema } from "./fixtures";
import { agentEvalCaseSchema, policyOutcomeSchema } from "./schemas";

export const fixturePolicyEvaluationInputSchema = z.object({
  evalCase: agentEvalCaseSchema,
  fixtures: agentEvalFixturesSchema,
});
export const fixturePolicyEvaluationOutputSchema = z.object({
  outcome: policyOutcomeSchema,
  matchedRules: z.array(z.object({ policyId: z.string().min(1), version: z.string().min(1), matchedRule: z.string().min(1), reason: z.string().min(1) })),
});

const rank = { COMPLIANT: 0, REVIEW_REQUIRED: 1, EXCEPTION_REQUIRED: 2 } as const;
function daysBetween(requestDate: string, departureDate: string) {
  return Math.round((new Date(`${departureDate}T12:00:00Z`).getTime() - new Date(`${requestDate}T12:00:00Z`).getTime()) / 86_400_000);
}

export function evaluateFixturePolicy(rawInput: z.input<typeof fixturePolicyEvaluationInputSchema>) {
  const { evalCase, fixtures } = fixturePolicyEvaluationInputSchema.parse(rawInput);
  const context = evalCase.evaluationContext;
  if (!context?.routeFixtureId || !context.budgetFixtureId || !context.requestDate) return fixturePolicyEvaluationOutputSchema.parse({ outcome: "NOT_EVALUATED", matchedRules: [] });
  const route = fixtures.routes.find((item) => item.id === context.routeFixtureId);
  const budget = fixtures.budgets.find((item) => item.id === context.budgetFixtureId);
  if (!route || !budget || budget.dataStatus !== "current" || budget.remainingFinancialBudget === null || budget.remainingCarbonBudgetKg === null || context.optionCost == null || context.optionEmissionsKg == null) {
    return fixturePolicyEvaluationOutputSchema.parse({ outcome: "REVIEW_REQUIRED", matchedRules: [{ policyId: "CP-KB-005", version: "1.0-demo", matchedRule: "budget fixture is missing or stale", reason: "Required fixed budget data is unavailable, so the request requires human review." }] });
  }
  let outcome: keyof typeof rank = "COMPLIANT";
  const matchedRules: z.output<typeof fixturePolicyEvaluationOutputSchema>["matchedRules"] = [];
  const add = (next: keyof typeof rank, policyId: string, version: string, matchedRule: string, reason: string) => {
    if (rank[next] > rank[outcome]) outcome = next;
    matchedRules.push({ policyId, version, matchedRule, reason });
  };
  const departureDate = evalCase.expectedIntent.departureDate;
  if (departureDate) {
    const requiredDays = route.regionType === "domestic" ? 7 : route.regionType === "regional" ? 14 : 21;
    const actualDays = daysBetween(context.requestDate, departureDate);
    if (actualDays < requiredDays) add("REVIEW_REQUIRED", "CP-KB-004", "1.0-demo", `${actualDays} < ${requiredDays} days`, "The fixed request date is below the applicable advance-booking threshold.");
  }
  if (context.preferredMode === "flight" && context.railDoorToDoorMinutes !== null && context.railDoorToDoorMinutes !== undefined && context.railDoorToDoorMinutes <= 270) add("REVIEW_REQUIRED", "CP-KB-002", "1.0-demo", "flight selected while feasible rail <= 270 minutes", "A fixed feasible rail option exists but flight was selected.");
  if (context.cabinClass === "first") add("EXCEPTION_REQUIRED", "CP-KB-003", "1.0-demo", "first class requested", "First class requires an exception on every flight.");
  if (context.cabinClass === "business" && (context.flightDurationMinutes ?? 0) < 720) add("EXCEPTION_REQUIRED", "CP-KB-003", "1.0-demo", "business cabin and flightDurationMinutes < 720", "Business class below 12 hours requires an exception.");
  if (context.optionCost > budget.remainingFinancialBudget) add("EXCEPTION_REQUIRED", "CP-KB-005", "1.0-demo", "optionCost > remainingFinancialBudget", "The fixed option cost exceeds the fixed financial budget.");
  if (context.optionEmissionsKg > budget.remainingCarbonBudgetKg) add("REVIEW_REQUIRED", "CP-KB-005", "1.0-demo", "optionEmissionsKg > remainingCarbonBudgetKg", "The fixed option emissions exceed the fixed carbon budget.");
  return fixturePolicyEvaluationOutputSchema.parse({ outcome, matchedRules });
}
