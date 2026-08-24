import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { evaluatePolicy } from "@/domain/policy/evaluate-policy";

const baseInput = {
  route: {
    regionType: "domestic" as const,
    flightDurationMin: 90,
    estimateType: "curated" as const,
    options: [{ mode: "economy" as const, durationMin: 220, earliestArrival: "10:00" }],
  },
  intent: {
    departureDate: "2026-08-23",
    arriveBy: "10:00",
    purpose: "Customer meeting" as const,
  },
  mode: "economy" as const,
  emissionsKg: 100,
  employee: { annualBudgetKg: 1000, usedKg: 100, committedKg: 100 },
  now: "2026-08-17T00:00:00.000Z",
};

describe("evaluatePolicy", () => {
  it("returns versioned, explainable conclusions", () => {
    const result = evaluatePolicy(baseInput);
    expect(result.overallStatus).toBe("Compliant");
    expect(result.conclusions).toHaveLength(2);
    expect(result.conclusions.every((item) => item.policyId && item.version && item.matchedRule && item.reason)).toBe(true);
    expect(result.conclusions.map((item) => item.policyId)).toEqual(["advance-booking", "carbon-budget"]);
  });

  it("handles exact cabin and rail thresholds deterministically", () => {
    const result = evaluatePolicy({
      ...baseInput,
      route: {
        ...baseInput.route,
        flightDurationMin: 720,
        options: [{ mode: "train", durationMin: 270, earliestArrival: "10:00" }],
      },
      mode: "business",
    });
    expect(result.conclusions.find((item) => item.policyId === "cabin-class")?.status).toBe("Compliant");
    expect(result.conclusions.find((item) => item.policyId === "rail-first")?.status).toBe("Review");
    expect(result.overallStatus).toBe("Review");
  });

  it("rejects invalid calendar dates before evaluating rules", () => {
    expect(() => evaluatePolicy({
      ...baseInput,
      intent: { ...baseInput.intent, departureDate: "2026-99-99" },
    })).toThrow(ZodError);
  });
});
