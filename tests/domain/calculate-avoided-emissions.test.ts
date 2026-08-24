import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { calculateAvoidedEmissions } from "@/domain/scenario/calculate-avoided-emissions";

const cohorts = {
  businessOnly: { trips: 100, emissionsKg: 100_000 },
  virtualOnly: { trips: 80, emissionsKg: 40_000 },
  overlap: { trips: 20, emissionsKg: 20_000 },
};

describe("calculateAvoidedEmissions", () => {
  it("applies overlapping strategies sequentially", () => {
    expect(calculateAvoidedEmissions({
      cohorts,
      businessConversionRate: 100,
      virtualizationRate: 100,
      economyResidualFactor: 0.55,
    })).toEqual({ reductionKg: 105_000, affectedTrips: 200, version: "demo-scenario-1.0" });
  });

  it("returns zero reduction at zero-rate boundaries", () => {
    expect(calculateAvoidedEmissions({
      cohorts,
      businessConversionRate: 0,
      virtualizationRate: 0,
    })).toMatchObject({ reductionKg: 0, affectedTrips: 0 });
  });

  it("rejects rates above 100 percent", () => {
    expect(() => calculateAvoidedEmissions({
      cohorts,
      businessConversionRate: 101,
      virtualizationRate: 0,
    })).toThrow(ZodError);
  });
});
