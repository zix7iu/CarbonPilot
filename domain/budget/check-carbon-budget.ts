import { z } from "zod";

export const CARBON_BUDGET_VERSION = "demo-carbon-budget-1.0";

export const checkCarbonBudgetInputSchema = z.object({
  annualBudgetKg: z.number().finite().positive(),
  usedKg: z.number().finite().nonnegative(),
  committedKg: z.number().finite().nonnegative(),
  additionalKg: z.number().finite().nonnegative().default(0),
});

export const checkCarbonBudgetOutputSchema = z.object({
  annualKg: z.number().finite().positive(),
  usedKg: z.number().finite().nonnegative(),
  committedKg: z.number().finite().nonnegative(),
  additionalKg: z.number().finite().nonnegative(),
  remainingKg: z.number().finite(),
  utilization: z.number().finite().min(0).max(100),
  exceeded: z.boolean(),
  version: z.string().min(1),
});

export function checkCarbonBudget(
  rawInput: z.input<typeof checkCarbonBudgetInputSchema>,
): z.output<typeof checkCarbonBudgetOutputSchema> {
  const input = checkCarbonBudgetInputSchema.parse(rawInput);
  const usedAndCommitted = input.usedKg + input.committedKg;
  const remainingKg = input.annualBudgetKg - usedAndCommitted - input.additionalKg;
  return checkCarbonBudgetOutputSchema.parse({
    annualKg: input.annualBudgetKg,
    usedKg: input.usedKg,
    committedKg: input.committedKg,
    additionalKg: input.additionalKg,
    remainingKg,
    utilization: Math.min(
      100,
      ((usedAndCommitted + input.additionalKg) / input.annualBudgetKg) * 100,
    ),
    exceeded: remainingKg < 0,
    version: CARBON_BUDGET_VERSION,
  });
}
