import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { rankTravelOptions } from "@/domain/ranking/rank-travel-options";

const policyCheck = {
  policyId: "carbon-budget",
  version: "1.0",
  matchedRule: "remainingKg >= 0",
  reason: "Budget remains available.",
  ruleId: "carbon-budget",
  label: "Carbon budget",
  status: "Compliant" as const,
  detail: "Budget remains available.",
};

function candidate(overrides: Partial<Parameters<typeof rankTravelOptions>[0]["options"][number]>) {
  return {
    id: "train",
    mode: "train" as const,
    label: "Train",
    cost: 100,
    durationMin: 180,
    emissionKg: 10,
    policyStatus: "Compliant" as const,
    policyChecks: [policyCheck],
    score: 0,
    reason: "",
    tradeoff: "",
    source: "Curated demo estimate" as const,
    ...overrides,
  };
}

describe("rankTravelOptions", () => {
  it("prioritizes policy status before the weighted score", () => {
    const result = rankTravelOptions({
      options: [
        candidate({ id: "review", mode: "economy", label: "Economy", cost: 50, durationMin: 60, emissionKg: 5, policyStatus: "Review" }),
        candidate({ id: "compliant", cost: 200, durationMin: 240, emissionKg: 20 }),
      ],
    });
    expect(result.options[0].id).toBe("compliant");
    expect(result.rankingVersion).toBe("demo-ranking-1.0");
  });

  it("returns an empty ranked set for the empty boundary", () => {
    expect(rankTravelOptions({ options: [] }).options).toEqual([]);
  });

  it("rejects negative candidate costs", () => {
    expect(() => rankTravelOptions({ options: [candidate({ cost: -1 })] })).toThrow(ZodError);
  });
});
