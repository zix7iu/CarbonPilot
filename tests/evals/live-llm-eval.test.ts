import { describe, expect, it } from "vitest";
import {
  assertCheckpointCompatible, calculateLiveMetrics, estimateGroqCost,
  liveEvalCheckpointSchema, liveEvalRecordSchema, mergeCheckpointRecord, recordCompletedSuccessfully, remainingWaitMs,
} from "@/evals/live-llm-eval";

function record(overrides: Record<string, unknown> = {}) {
  return liveEvalRecordSchema.parse({
    caseId: "CP-001", category: "compliant", query: "London to Paris",
    expectedPolicyOutcome: "COMPLIANT", actualPolicyOutcome: "COMPLIANT", policyOutcomeCorrect: true,
    llmEligible: true, llmCalled: true, llmSucceeded: true, intentSource: "llm",
    fallbackUsed: false, fallbackReason: null, failureStage: null,
    attemptCount: 1, intentAttemptCount: 1, explanationAttemptCount: 0, httpStatuses: [200],
    providerErrorType: null, providerErrorCode: null, schemaValidationPassed: true,
    responseCount: 1, schemaValidationAttemptCount: 1, schemaValidationSuccessCount: 1,
    validationIssues: [], retryAttempted: false, repairAttempted: false, shortCircuited: false,
    rateLimits: [], waits: [], postCaseWait: null, status: "READY_TO_SUBMIT", unsupportedClaim: false,
    citations: [], inputTokens: 300, outputTokens: 50, totalTokens: 350, cachedTokens: 10,
    cumulativeTokens: 350, estimatedCost: 0.00004, latencyMs: 900,
    ...overrides,
  });
}

describe("live LLM evaluation metrics", () => {
  it("does not count a provider 429 as a schema validation failure", () => {
    const recovered = record({
      attemptCount: 2, httpStatuses: [429, 200], responseCount: 1,
      retryAttempted: true, repairAttempted: false,
    });
    const metrics = calculateLiveMetrics([recovered]);
    expect(metrics.providerRequestSuccessRate).toBe(0.5);
    expect(metrics.schemaValidationGivenResponse).toBe(1);
    expect(metrics.rateLimitedCaseCount).toBe(1);
    expect(metrics.retryRecoveredCaseCount).toBe(1);
  });

  it("excludes a short circuit from LLM-eligible denominators", () => {
    const shortCircuit = record({
      caseId: "CP-046", category: "unsupported_question", llmEligible: false, llmCalled: false,
      llmSucceeded: false, intentSource: null, shortCircuited: true, failureStage: "short_circuit",
      attemptCount: 0, intentAttemptCount: 0, httpStatuses: [], responseCount: 0,
      schemaValidationAttemptCount: 0, schemaValidationSuccessCount: 0,
      schemaValidationPassed: false, inputTokens: 0, outputTokens: 0, totalTokens: 0, cachedTokens: 0,
      cumulativeTokens: 0, estimatedCost: 0,
    });
    const metrics = calculateLiveMetrics([record(), shortCircuit]);
    expect(metrics.llmEligibleCaseCount).toBe(1);
    expect(metrics.averageAttemptsPerEligibleCase).toBe(1);
    expect(metrics.shortCircuitRate).toBe(0.5);
  });

  it("aggregates token usage and model-specific estimated cost", () => {
    const cost = estimateGroqCost("openai/gpt-oss-20b", { inputTokens: 1_000, cachedTokens: 200, outputTokens: 100 });
    expect(cost).toBeCloseTo(0.0000974, 8);
    const metrics = calculateLiveMetrics([record({ estimatedCost: cost })]);
    expect(metrics).toMatchObject({ totalInputTokens: 300, totalOutputTokens: 50, totalTokens: 350, averageTokensPerCase: 350 });
  });
});

describe("live LLM checkpoint and resume", () => {
  const identity = {
    datasetHash: "a".repeat(64), model: "openai/gpt-oss-20b", promptVersion: "agent-system-v2",
    evaluationScope: "intent", selectedCaseIds: ["CP-001"],
  };

  it("deduplicates replaced cases and recognizes successful resume records", () => {
    const failed = record({ llmSucceeded: false, intentSource: "deterministic_fallback", fallbackUsed: true });
    const succeeded = record();
    const merged = mergeCheckpointRecord([failed], succeeded);
    expect(merged).toHaveLength(1);
    expect(recordCompletedSuccessfully(merged[0])).toBe(true);
    expect(recordCompletedSuccessfully(failed)).toBe(false);
  });

  it("rejects resume when dataset, model, prompt, scope, or case selection changes", () => {
    const checkpoint = liveEvalCheckpointSchema.parse({
      schemaVersion: "1.0", identity, updatedAt: "2026-08-23T00:00:00.000Z", records: [record()],
    });
    expect(() => assertCheckpointCompatible(checkpoint, identity)).not.toThrow();
    expect(() => assertCheckpointCompatible(checkpoint, { ...identity, model: "different-model" })).toThrow(/does not match/);
  });

  it("carries only the unelapsed portion of a prior run's throttle window", () => {
    expect(remainingWaitMs(10_000, "2026-08-23T00:00:00.000Z", Date.parse("2026-08-23T00:00:03.500Z"))).toBe(6_500);
    expect(remainingWaitMs(10_000, "2026-08-23T00:00:00.000Z", Date.parse("2026-08-23T00:00:12.000Z"))).toBe(0);
  });
});
