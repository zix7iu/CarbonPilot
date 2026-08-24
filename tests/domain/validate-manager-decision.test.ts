import { describe, expect, it } from "vitest";
import { validateManagerDecision } from "@/domain/approval/validate-manager-decision";

describe("manager decision validation", () => {
  it("allows approval of the Agent recommendation without an override reason", () => {
    expect(validateManagerDecision({ action: "Approved", agentRecommendedOptionId: "train", reviewedOptionId: "train" })).toEqual({
      allowed: true,
      requiresOverrideReason: false,
      errors: [],
    });
  });

  it("requires a reason when a human chooses a different option", () => {
    const result = validateManagerDecision({ action: "Approved", agentRecommendedOptionId: "train", reviewedOptionId: "flight" });
    expect(result.allowed).toBe(false);
    expect(result.requiresOverrideReason).toBe(true);
    expect(result.errors[0]).toContain("override reason");
  });

  it("allows a documented human override", () => {
    expect(validateManagerDecision({ action: "Approved", agentRecommendedOptionId: "train", reviewedOptionId: "flight", overrideReason: "Required arrival constraint." }).allowed).toBe(true);
  });

  it.each(["Rejected", "More information requested"] as const)("requires a manager note for %s", (action) => {
    expect(validateManagerDecision({ action, agentRecommendedOptionId: "train", reviewedOptionId: "train" }).allowed).toBe(false);
    expect(validateManagerDecision({ action, agentRecommendedOptionId: "train", reviewedOptionId: "train", managerComment: "Please provide the client schedule." }).allowed).toBe(true);
  });

  it("rejects malformed decision input", () => {
    expect(() => validateManagerDecision({ action: "Approved", agentRecommendedOptionId: "", reviewedOptionId: "train" })).toThrow();
  });
});
