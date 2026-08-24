import { describe, expect, it } from "vitest";
import { agentEvalCaseSchema, deriveLegacyOutcome } from "@/evals/schemas";

const statuses = {
  expectedPolicyOutcome: "COMPLIANT" as const,
  expectedExecutionStatus: "SUCCESS" as const,
  expectedKnowledgeStatus: "SUPPORTED" as const,
};

function candidate(overrides: Record<string, unknown> = {}) {
  return {
    id: "CP-001",
    category: "compliant",
    query: "Synthetic reviewed trip",
    employeeId: "emp-maya",
    expectedIntent: { origin: "London", destination: "Paris" },
    expectedTools: ["classify_request", "parse_trip_intent"],
    ...statuses,
    expectedOutcome: deriveLegacyOutcome(statuses),
    requiredPolicyIds: [],
    shouldClarify: false,
    forbiddenClaims: [],
    generatedExpected: true,
    humanVerified: true,
    expectedSource: "human_verified",
    reviewedAt: "2026-08-22T00:00:00.000Z",
    reviewNotes: [],
    review_status: "approved",
    ...overrides,
  };
}

describe("Agent eval review provenance schema", () => {
  it("accepts a complete human-approved case", () => {
    expect(agentEvalCaseSchema.safeParse(candidate()).success).toBe(true);
  });

  it("rejects approved data with a generated-pending source", () => {
    expect(agentEvalCaseSchema.safeParse(candidate({ expectedSource: "generated_pending_review" })).success).toBe(false);
  });

  it("rejects approved data without human verification", () => {
    expect(agentEvalCaseSchema.safeParse(candidate({ humanVerified: false })).success).toBe(false);
  });

  it("rejects approved data without a review timestamp", () => {
    expect(agentEvalCaseSchema.safeParse(candidate({ reviewedAt: null })).success).toBe(false);
  });

  it("accepts a generated pending-review case", () => {
    expect(agentEvalCaseSchema.safeParse(candidate({
      review_status: "pending",
      humanVerified: false,
      expectedSource: "generated_pending_review",
      reviewedAt: null,
    })).success).toBe(true);
  });
});
