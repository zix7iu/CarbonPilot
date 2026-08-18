import { describe, expect, it } from "vitest";
import insights from "@/data/insights.json";

describe("aggregated insights data", () => {
  it("matches the source workbook reconciliation", () => {
    expect(insights.summary.totalTrips).toBe(87_053);
    expect(insights.summary.outOfPolicyTrips).toBe(16_043);
    expect(insights.summary.outOfPolicyRate).toBeCloseTo(16_043 / 87_053, 8);
    expect(insights.summary.totalEmissionsKg).toBeCloseTo(112_525_859.048, 3);
  });

  it("contains the repaired São Paulo route label and no row-level identifiers", () => {
    expect(insights.topRoutes.some((route) => route.name.includes("São Paulo"))).toBe(true);
    expect(JSON.stringify(insights)).not.toMatch(/EmployeeNumber|TripID|M1000-M/);
  });
});
