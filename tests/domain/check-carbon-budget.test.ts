import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { checkCarbonBudget } from "@/domain/budget/check-carbon-budget";

describe("checkCarbonBudget", () => {
  it("calculates remaining budget and utilization", () => {
    expect(checkCarbonBudget({ annualBudgetKg: 3200, usedKg: 1120, committedKg: 360, additionalKg: 500 })).toMatchObject({
      remainingKg: 1220,
      utilization: 61.875,
      exceeded: false,
      version: "demo-carbon-budget-1.0",
    });
  });

  it("treats exactly zero remaining budget as within budget", () => {
    expect(checkCarbonBudget({ annualBudgetKg: 100, usedKg: 40, committedKg: 10, additionalKg: 50 })).toMatchObject({
      remainingKg: 0,
      utilization: 100,
      exceeded: false,
    });
  });

  it("rejects a zero annual budget", () => {
    expect(() => checkCarbonBudget({ annualBudgetKg: 0, usedKg: 0, committedKg: 0, additionalKg: 0 })).toThrow(ZodError);
  });
});
