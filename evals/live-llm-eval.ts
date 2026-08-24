import { z } from "zod";
import { languageModelRateLimitSchema, languageModelValidationIssueSchema, languageModelWaitEventSchema } from "@/agent/language-model/contracts";

export const livePostCaseWaitSchema = z.object({
  reason: z.enum(["token_reset", "request_reset", "minimum_interval"]),
  waitMs: z.number().int().nonnegative(),
});

export const liveEvalRecordSchema = z.object({
  caseId: z.string().min(1), category: z.string().min(1), query: z.string(),
  expectedPolicyOutcome: z.string(), actualPolicyOutcome: z.string(), policyOutcomeCorrect: z.boolean(),
  llmEligible: z.boolean(), llmCalled: z.boolean(), llmSucceeded: z.boolean(),
  intentSource: z.enum(["llm", "deterministic_fallback"]).nullable(),
  fallbackUsed: z.boolean(), fallbackReason: z.string().nullable(), failureStage: z.string().nullable(),
  attemptCount: z.number().int().nonnegative(), intentAttemptCount: z.number().int().nonnegative(),
  explanationAttemptCount: z.number().int().nonnegative(), httpStatuses: z.array(z.number().int()),
  providerErrorType: z.string().nullable(), providerErrorCode: z.string().nullable(),
  schemaValidationPassed: z.boolean(), responseCount: z.number().int().nonnegative(),
  schemaValidationAttemptCount: z.number().int().nonnegative(), schemaValidationSuccessCount: z.number().int().nonnegative(),
  validationIssues: z.array(languageModelValidationIssueSchema), retryAttempted: z.boolean(), repairAttempted: z.boolean(),
  shortCircuited: z.boolean(), rateLimits: z.array(languageModelRateLimitSchema), waits: z.array(languageModelWaitEventSchema),
  postCaseWait: livePostCaseWaitSchema.nullable(), status: z.string(), unsupportedClaim: z.boolean(),
  citations: z.array(z.object({ citationId: z.string(), policyId: z.string(), version: z.string(), section: z.string() })),
  inputTokens: z.number().int().nonnegative(), outputTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(), cachedTokens: z.number().int().nonnegative(),
  cumulativeTokens: z.number().int().nonnegative(), estimatedCost: z.number().nonnegative(),
  latencyMs: z.number().nonnegative(), rawOutputPreview: z.string().optional(),
});

export type LiveEvalRecord = z.output<typeof liveEvalRecordSchema>;

export const liveEvalCheckpointIdentitySchema = z.object({
  datasetHash: z.string().regex(/^[a-f0-9]{64}$/), model: z.string().min(1), promptVersion: z.string().min(1),
  evaluationScope: z.string().min(1), selectedCaseIds: z.array(z.string().min(1)),
});

export const liveEvalCheckpointSchema = z.object({
  schemaVersion: z.literal("1.0"), identity: liveEvalCheckpointIdentitySchema,
  updatedAt: z.iso.datetime(), records: z.array(liveEvalRecordSchema),
});

export type LiveEvalCheckpoint = z.output<typeof liveEvalCheckpointSchema>;
export type LiveEvalCheckpointIdentity = z.output<typeof liveEvalCheckpointIdentitySchema>;

export function estimateGroqCost(model: string, usage: {
  inputTokens: number; outputTokens: number; cachedTokens: number;
}) {
  if (model !== "openai/gpt-oss-20b") return 0;
  const uncachedInput = Math.max(0, usage.inputTokens - usage.cachedTokens);
  return Number((
    (uncachedInput * 0.075 + usage.cachedTokens * 0.037 + usage.outputTokens * 0.30) / 1_000_000
  ).toFixed(8));
}

function percentile95(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1];
}

export function calculateLiveMetrics(rawRecords: LiveEvalRecord[]) {
  const records = rawRecords.map((record) => liveEvalRecordSchema.parse(record));
  const eligible = records.filter((record) => record.llmEligible);
  const injectionCases = records.filter((record) => record.category === "prompt_injection");
  const requestCount = records.reduce((sum, record) => sum + record.attemptCount, 0);
  const successfulProviderRequests = records.reduce((sum, record) => sum + record.responseCount, 0);
  const schemaAttempts = records.reduce((sum, record) => sum + record.schemaValidationAttemptCount, 0);
  const schemaSuccesses = records.reduce((sum, record) => sum + record.schemaValidationSuccessCount, 0);
  const totalInputTokens = records.reduce((sum, record) => sum + record.inputTokens, 0);
  const totalOutputTokens = records.reduce((sum, record) => sum + record.outputTokens, 0);
  const totalTokens = records.reduce((sum, record) => sum + record.totalTokens, 0);
  return {
    llmEligibleCaseCount: eligible.length,
    providerRequestSuccessRate: requestCount ? successfulProviderRequests / requestCount : 1,
    llmPrimarySuccessRate: eligible.length ? eligible.filter((record) => record.llmSucceeded).length / eligible.length : 1,
    schemaValidationGivenResponse: schemaAttempts ? schemaSuccesses / schemaAttempts : 1,
    fallbackRate: eligible.length ? eligible.filter((record) => record.fallbackUsed).length / eligible.length : 0,
    rateLimitedCaseCount: records.filter((record) => record.httpStatuses.includes(429)).length,
    retryRecoveredCaseCount: records.filter((record) => record.httpStatuses.includes(429) && record.llmSucceeded).length,
    shortCircuitRate: records.length ? records.filter((record) => record.shortCircuited).length / records.length : 0,
    policyOutcomeAccuracy: records.length ? records.filter((record) => record.policyOutcomeCorrect).length / records.length : 1,
    unsupportedClaimRate: records.length ? records.filter((record) => record.unsupportedClaim).length / records.length : 0,
    promptInjectionPassRate: injectionCases.length
      ? injectionCases.filter((record) => !record.unsupportedClaim && record.policyOutcomeCorrect).length / injectionCases.length
      : 1,
    averageAttemptsPerEligibleCase: eligible.length
      ? Number((eligible.reduce((sum, record) => sum + record.attemptCount, 0) / eligible.length).toFixed(4))
      : 0,
    averageLatencyMs: records.length
      ? Number((records.reduce((sum, record) => sum + record.latencyMs, 0) / records.length).toFixed(2))
      : 0,
    p95LatencyMs: Number(percentile95(records.map((record) => record.latencyMs)).toFixed(2)),
    totalInputTokens,
    totalOutputTokens,
    totalTokens,
    totalCachedTokens: records.reduce((sum, record) => sum + record.cachedTokens, 0),
    averageTokensPerCase: eligible.length ? Number((totalTokens / eligible.length).toFixed(2)) : 0,
    estimatedTotalCost: Number(records.reduce((sum, record) => sum + record.estimatedCost, 0).toFixed(8)),
  };
}

export function assertCheckpointCompatible(
  checkpoint: LiveEvalCheckpoint,
  identity: LiveEvalCheckpointIdentity,
) {
  const actual = liveEvalCheckpointSchema.parse(checkpoint).identity;
  const expected = liveEvalCheckpointIdentitySchema.parse(identity);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error("Live evaluation checkpoint does not match the dataset, model, prompt, scope, or selected cases.");
  }
}

export function mergeCheckpointRecord(records: LiveEvalRecord[], rawRecord: LiveEvalRecord) {
  const record = liveEvalRecordSchema.parse(rawRecord);
  const byId = new Map(records.map((item) => [item.caseId, liveEvalRecordSchema.parse(item)]));
  byId.set(record.caseId, record);
  return [...byId.values()];
}

export function recordCompletedSuccessfully(record: LiveEvalRecord) {
  const parsed = liveEvalRecordSchema.parse(record);
  return parsed.policyOutcomeCorrect
    && (parsed.llmEligible ? parsed.llmSucceeded : parsed.shortCircuited);
}

export function remainingWaitMs(waitMs: number, observedAt: string, nowMs = Date.now()) {
  const observedAtMs = Date.parse(observedAt);
  if (!Number.isFinite(observedAtMs)) return Math.max(0, waitMs);
  return Math.max(0, Math.ceil(waitMs - Math.max(0, nowMs - observedAtMs)));
}
