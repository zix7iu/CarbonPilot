import { z } from "zod";

export const evalRouteFixtureSchema = z.object({
  id: z.string().min(1), syntheticDemoData: z.literal(true), origin: z.string().min(1), destination: z.string().min(1),
  regionType: z.enum(["domestic", "regional", "intercontinental"]), distanceKm: z.number().nonnegative(),
  recommendedMode: z.enum(["train", "flight", "virtual"]), recommendedCabin: z.enum(["economy", "business", "first"]).nullable(),
  optionCost: z.number().nonnegative(), optionEmissionsKg: z.number().nonnegative(),
  railDoorToDoorMinutes: z.number().nonnegative().nullable(), flightDurationMinutes: z.number().nonnegative().nullable(),
  hasLowerCarbonAlternative: z.boolean(),
});
export const evalBudgetFixtureSchema = z.object({
  id: z.string().min(1), syntheticDemoData: z.literal(true),
  remainingFinancialBudget: z.number().nonnegative().nullable(), remainingCarbonBudgetKg: z.number().nonnegative().nullable(),
  budgetAsOf: z.iso.date().nullable(), dataStatus: z.enum(["current", "missing", "stale"]),
});
export const evalEmployeeFixtureSchema = z.object({ id: z.string().min(1), sourceEmployeeId: z.string().min(1), syntheticDemoData: z.literal(true) });
export const agentEvalFixturesSchema = z.object({
  schemaVersion: z.literal("1.0"), label: z.literal("Synthetic demo evaluation fixtures"),
  routes: z.array(evalRouteFixtureSchema), budgets: z.array(evalBudgetFixtureSchema), employees: z.array(evalEmployeeFixtureSchema),
});
export type AgentEvalFixtures = z.output<typeof agentEvalFixturesSchema>;
