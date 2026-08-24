import { describe, expect, it } from "vitest";
import { evaluateAgentPolicy } from "@/domain/policy/evaluate-agent-policy";

const base = {
  requestDate: "2026-08-22", departureDate: "2026-10-20", regionType: "regional" as const,
  purpose: "Customer meeting" as const, preferredMode: "train" as const, selectedMode: "train" as const,
  cabinClass: null, optionCost: 200, optionEmissionsKg: 10, railDoorToDoorMinutes: 180,
  flightDurationMinutes: 80, remainingFinancialBudget: 1000, remainingCarbonBudgetKg: 500,
  budgetAsOf: "2026-08-22", dataStatus: "current" as const,
};

describe("agent policy decision", () => {
  it("returns a structured compliant decision", () => {
    expect(evaluateAgentPolicy(base)).toMatchObject({ policyOutcome: "COMPLIANT", approvalRoute: "standard_submission", triggeredRuleIds: [] });
  });
  it("requires review when flight is preferred over feasible rail", () => {
    expect(evaluateAgentPolicy({ ...base, preferredMode: "flight", selectedMode: "flight", cabinClass: "economy" })).toMatchObject({ policyOutcome: "REVIEW_REQUIRED", triggeredRuleIds: ["RF-01"], requiredEvidenceIds: ["RF-01", "AP-01"] });
  });
  it("uses the strictest outcome across cabin, financial and carbon rules", () => {
    const decision = evaluateAgentPolicy({ ...base, selectedMode: "flight", preferredMode: "flight", cabinClass: "business", optionCost: 2000, optionEmissionsKg: 800 });
    expect(decision.policyOutcome).toBe("EXCEPTION_REQUIRED");
    expect(decision.triggeredRuleIds).toEqual(expect.arrayContaining(["RF-01", "CC-01", "CB-01", "CB-02"]));
    expect(decision.reasons.every((reason) => reason.policyId && reason.version && reason.matchedRule && reason.reason)).toBe(true);
  });
  it("routes missing budget data to review without mixing it with execution status", () => {
    expect(evaluateAgentPolicy({ ...base, remainingFinancialBudget: null, remainingCarbonBudgetKg: null, budgetAsOf: null, dataStatus: "missing" })).toMatchObject({ policyOutcome: "REVIEW_REQUIRED", approvalRoute: "manager_review" });
  });
});
