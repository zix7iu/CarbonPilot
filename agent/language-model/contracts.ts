import { z } from "zod";
import type { TravelOption } from "@/lib/types";
import type { RetrievalResult } from "@/domain/knowledge/schemas";

export const languageModelConfigSchema = z.object({
  mode: z.enum(["mock", "live"]), apiKey: z.string().min(1).nullable(),
  baseURL: z.string().url(), model: z.string().min(1), timeoutMs: z.number().int().min(100).max(60_000),
  maxRetries: z.number().int().min(0).max(2), temperature: z.literal(0), debug: z.boolean(),
});

export const languageModelMissingFieldSchema = z.enum([
  "origin", "destination", "travelDate", "tripPurpose", "budgetAmount", "travelers",
]);

export const languageModelIntentWireSchema = z.object({
  intent: z.enum(["trip_planning", "policy_question", "out_of_scope"]),
  origin: z.string().min(1).max(100).nullable(), destination: z.string().min(1).max(100).nullable(),
  travelDate: z.string().nullable(), bookingDate: z.string().nullable(),
  transportMode: z.enum(["train", "flight", "virtual", "car"]).nullable(),
  cabinClass: z.enum(["economy", "premium_economy", "business", "first"]).nullable(),
  tripPurpose: z.enum(["Customer meeting", "Conference", "Partner visit", "Internal", "Enablement"]).nullable(),
  employeeLevel: z.enum(["employee", "manager", "executive"]).nullable(),
  arriveBy: z.string().nullable(),
  budgetAmount: z.number().finite().nonnegative().nullable(),
  budgetCurrency: z.enum(["USD", "CNY", "EUR", "GBP", "JPY", "AUD", "SGD", "CAD"]).nullable(),
  budgetScope: z.enum(["total", "per_traveler"]).nullable(), travelers: z.number().int().min(1).max(20).nullable(),
  missingFields: z.array(languageModelMissingFieldSchema).max(6), needsClarification: z.boolean(),
  clarificationQuestions: z.array(z.string().min(1).max(180)).max(6),
}).strict();

export const languageModelIntentSchema = languageModelIntentWireSchema.superRefine((value, context) => {
  for (const field of ["travelDate", "bookingDate"] as const) {
    if (value[field] !== null && !z.iso.date().safeParse(value[field]).success) {
      context.addIssue({ code: "custom", path: [field], message: "Must be an ISO date in YYYY-MM-DD format." });
    }
  }
  if (value.arriveBy !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.arriveBy)) {
    context.addIssue({ code: "custom", path: ["arriveBy"], message: "Must be a 24-hour time in HH:MM format." });
  }
  if ((value.budgetAmount === null) !== (value.budgetCurrency === null)) {
    context.addIssue({ code: "custom", path: ["budgetCurrency"], message: "Budget amount and currency must both be present or both be null." });
  }
  if (value.budgetAmount === null && value.budgetScope !== null) {
    context.addIssue({ code: "custom", path: ["budgetScope"], message: "Budget scope must be null when no budget was provided." });
  }
});

export const languageModelExplanationSchema = z.object({
  answer: z.string().min(1).max(800),
  decision: z.enum(["COMPLIANT", "REVIEW_REQUIRED", "EXCEPTION_REQUIRED"]),
  citationIds: z.array(z.string().min(1)).min(1).max(6),
});

export const languageModelFailureStageSchema = z.enum([
  "transport", "provider", "parse", "schema_validation", "domain_validation", "timeout", "safety", "short_circuit",
]);

export const languageModelValidationIssueSchema = z.object({
  path: z.string().max(120), code: z.string().max(80), description: z.string().max(180),
});

export const languageModelRateLimitSchema = z.object({
  retryAfterMs: z.number().int().nonnegative().nullable(),
  limitRequests: z.number().int().nonnegative().nullable(),
  remainingRequests: z.number().int().nonnegative().nullable(),
  resetRequestsMs: z.number().int().nonnegative().nullable(),
  limitTokens: z.number().int().nonnegative().nullable(),
  remainingTokens: z.number().int().nonnegative().nullable(),
  resetTokensMs: z.number().int().nonnegative().nullable(),
});

export const languageModelUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative(), outputTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(), cachedTokens: z.number().int().nonnegative(),
});

export const languageModelWaitEventSchema = z.object({
  reason: z.enum(["retry_after", "token_reset", "request_reset", "exponential_backoff", "server_retry"]),
  waitMs: z.number().int().nonnegative(), attempt: z.number().int().positive(),
});

export const languageModelOperationDiagnosticSchema = z.object({
  called: z.boolean(), succeeded: z.boolean(), attemptCount: z.number().int().nonnegative(),
  httpStatuses: z.array(z.number().int().min(100).max(599)), failureStage: languageModelFailureStageSchema.nullable(),
  providerErrorType: z.string().max(100).nullable(), providerErrorCode: z.string().max(120).nullable(),
  schemaValidationPassed: z.boolean(), validationIssues: z.array(languageModelValidationIssueSchema).max(20),
  responseCount: z.number().int().nonnegative(), schemaValidationAttemptCount: z.number().int().nonnegative(),
  schemaValidationSuccessCount: z.number().int().nonnegative(), retryAttempted: z.boolean(),
  repairAttempted: z.boolean(), rateLimits: z.array(languageModelRateLimitSchema),
  waits: z.array(languageModelWaitEventSchema), usage: languageModelUsageSchema,
  rawOutputPreview: z.string().max(500).nullable(),
});

export const languageModelTelemetrySchema = z.object({
  called: z.boolean(), provider: z.enum(["mock", "groq", "openai_compatible"]), model: z.string().min(1),
  mode: z.enum(["mock", "live"]), fallbackUsed: z.boolean(), totalLatencyMs: z.number().int().nonnegative(),
  requestCount: z.number().int().nonnegative(), lastErrorCode: z.string().nullable(), fallbackReason: z.string().nullable(),
  promptVersion: z.literal("agent-system-v2"),
  intent: languageModelOperationDiagnosticSchema,
  explanation: languageModelOperationDiagnosticSchema,
});

export interface LanguageModelProvider {
  readonly provider: "mock" | "groq" | "openai_compatible";
  readonly model: string;
  readonly mode: "mock" | "live";
  readonly telemetry: z.output<typeof languageModelTelemetrySchema>;
  parseIntent(input: { message: string; now: Date }): Promise<z.output<typeof languageModelIntentSchema>>;
  explainDecision(input: {
    option: TravelOption; alternatives: TravelOption[]; citations: RetrievalResult["hits"];
    policyDecision: "COMPLIANT" | "REVIEW_REQUIRED" | "EXCEPTION_REQUIRED"; fallbackExplanation: string;
  }): Promise<z.output<typeof languageModelExplanationSchema>>;
}

export interface LanguageModelTransport {
  complete(input: {
    messages: Array<{ role: "system" | "user"; content: string }>;
    responseFormat: Record<string, unknown>; maxTokens: number;
  }): Promise<{
    content: string | null; status: number;
    rateLimit: z.output<typeof languageModelRateLimitSchema>;
    usage: z.output<typeof languageModelUsageSchema>;
  }>;
}

export type LanguageModelIntent = z.output<typeof languageModelIntentSchema>;
export type LanguageModelTelemetry = z.output<typeof languageModelTelemetrySchema>;
export type LanguageModelOperationDiagnostic = z.output<typeof languageModelOperationDiagnosticSchema>;
export type LanguageModelRateLimit = z.output<typeof languageModelRateLimitSchema>;
export type LanguageModelUsage = z.output<typeof languageModelUsageSchema>;
