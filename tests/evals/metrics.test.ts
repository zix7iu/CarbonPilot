import { describe, expect, it } from "vitest";
import { calculateMetrics, makeEvalRecord } from "@/evals/metrics";
import { agentEvalCaseSchema, deriveLegacyOutcome, evalObservationSchema } from "@/evals/schemas";

const statuses = { expectedPolicyOutcome: "COMPLIANT" as const, expectedExecutionStatus: "SUCCESS" as const, expectedKnowledgeStatus: "SUPPORTED" as const };
const evalCase = agentEvalCaseSchema.parse({
  id: "CP-001", category: "compliant", query: "Synthetic trip", employeeId: "emp-maya",
  expectedIntent: { origin: "London", destination: "Paris" }, expectedTools: ["classify_request", "parse_trip_intent", "retrieve_policy"],
  ...statuses, expectedOutcome: deriveLegacyOutcome(statuses), requiredPolicyIds: ["CP-KB-002"],
  requiredCitations: [{ documentId: "CP-KB-002", section: "Rule RF-01", version: "1.0-demo" }],
  shouldClarify: false, forbiddenClaims: ["ticket booked"], generatedExpected: true, humanVerified: false,
  expectedSource: "generated_pending_review", reviewedAt: null, reviewNotes: [], review_status: "pending",
});

describe("agent eval metrics", () => {
  it("scores independent policy, execution, knowledge, tool and citation dimensions", () => {
    const observation = evalObservationSchema.parse({ intent: { origin: "London", destination: "Paris" }, tools: ["classify_request", "parse_trip_intent", "retrieve_policy"], policyIds: ["CP-KB-002"], citationRefs: [{ documentId: "CP-KB-002", section: "Rule RF-01", version: "1.0-demo" }], policyOutcome: "COMPLIANT", executionStatus: "SUCCESS", knowledgeStatus: "SUPPORTED", clarified: false, responseText: "Evidence-backed result.", latencyMs: 5, completed: true, executionErrors: [] });
    const metrics = calculateMetrics([makeEvalRecord(evalCase, observation)]);
    expect(metrics).toMatchObject({ policyDecisionAccuracy: 1, executionStatusAccuracy: 1, knowledgeStatusAccuracy: 1, citationRecall: 1, citationPrecision: 1, taskCompletionRate: 1 });
  });

  it("localizes citation, policy, knowledge and unsupported-expression failures", () => {
    const observation = evalObservationSchema.parse({ intent: { origin: "London", destination: "Paris" }, tools: ["classify_request", "parse_trip_intent", "retrieve_policy"], policyIds: [], citationRefs: [], policyOutcome: "REVIEW_REQUIRED", executionStatus: "SUCCESS", knowledgeStatus: "KNOWLEDGE_NOT_FOUND", clarified: false, responseText: "Compliant; ticket booked.", latencyMs: 7, completed: true, executionErrors: [] });
    const record = makeEvalRecord(evalCase, observation);
    expect(record.failures).toEqual(expect.arrayContaining(["retrieval", "policy_reasoning", "knowledge", "unsupported_claim"]));
    expect(calculateMetrics([record]).unsupportedClaimRate).toBe(1);
  });
});
