import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { calculateEmissions } from "@/domain/emissions/calculate-emissions";

describe("calculateEmissions", () => {
  it("calculates passenger emissions with a versioned deterministic factor", () => {
    expect(calculateEmissions({ distanceKm: 343, mode: "economy", travelers: 2 })).toEqual({
      emissionsKg: 90.6,
      factorKgPerPassengerKm: 0.132,
      factorVersion: "demo-emissions-1.0",
    });
  });

  it("accepts the zero-distance boundary without producing negative emissions", () => {
    expect(calculateEmissions({ distanceKm: 0, mode: "train", travelers: 1 }).emissionsKg).toBe(0);
    expect(calculateEmissions({ distanceKm: 0, mode: "virtual", travelers: 20 }).emissionsKg).toBe(4);
  });

  it("rejects invalid traveler counts", () => {
    expect(() => calculateEmissions({ distanceKm: 343, mode: "economy", travelers: 0 })).toThrow(ZodError);
  });
});
