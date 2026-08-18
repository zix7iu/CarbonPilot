import { describe, expect, it } from "vitest";
import { calculateScenario } from "@/lib/scenario-engine";

describe("scenario engine", () => {
  const cohorts = {
    businessOnly: { trips: 100, emissionsKg: 100_000 },
    virtualOnly: { trips: 80, emissionsKg: 40_000 },
    overlap: { trips: 20, emissionsKg: 20_000 },
  };

  it("does not simply add overlapping policy savings", () => {
    const combined = calculateScenario(cohorts, 100, 100);
    const separate =
      calculateScenario(cohorts, 100, 0).reductionKg +
      calculateScenario(cohorts, 0, 100).reductionKg;
    expect(combined.reductionKg).toBeLessThan(separate);
    expect(combined.affectedTrips).toBe(200);
  });
});
