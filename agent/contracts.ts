import { z } from "zod";
import { rankingCandidateSchema } from "@/domain/ranking/rank-travel-options";
import { retrievalHitSchema } from "@/domain/knowledge/schemas";
import { retrievalTraceItemSchema } from "@/domain/knowledge/schemas";
import { tripPurposeSchema } from "@/lib/schemas";
import { agentPolicyDecisionSchema } from "@/domain/policy/evaluate-agent-policy";
import { languageModelTelemetrySchema } from "./language-model/contracts";

export const AGENT_PROMPT_VERSION = "carbonpilot-agent-1.0";

export const agentStatusSchema = z.enum([
  "RECEIVED",
  "INTENT_PARSED",
  "NEEDS_CLARIFICATION",
  "READY",
  "POLICY_RETRIEVED",
  "TOOLS_EXECUTED",
  "RECOMMENDATION_CREATED",
  "READY_TO_SUBMIT",
  "ESCALATED",
]);

export const intentFieldSchema = z.enum([
  "origin",
  "destination",
  "departureDate",
  "arriveBy",
  "purpose",
  "budget",
  "travelers",
]);

export const partialTripIntentSchema = z.object({
  origin: z.string().min(1).nullable(),
  destination: z.string().min(1).nullable(),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  arriveBy: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  purpose: tripPurposeSchema.nullable(),
  budget: z.number().finite().nonnegative().nullable(),
  travelers: z.number().int().min(1).max(20).nullable(),
  preferredMode: z.enum(["train", "flight", "virtual", "car"]).nullable(),
  cabinClass: z.enum(["economy", "premium_economy", "business", "first"]).nullable(),
  source: z.enum(["llm", "deterministic_fallback"]),
});

export const agentStepSchema = z.object({
  sequence: z.number().int().positive(),
  status: agentStatusSchema,
  timestamp: z.iso.datetime(),
  note: z.string().min(1).max(300),
});

export const agentToolCallSchema = z.object({
  toolCallId: z.string().min(1),
  toolName: z.enum([
    "classify_request",
    "parse_trip_intent",
    "retrieve_policy",
    "generate_travel_options",
    "explain_recommendation",
  ]),
  provider: z.enum(["openai", "deterministic", "local_rag", "fixture"]),
  status: z.enum(["completed", "failed"]),
  attempt: z.number().int().positive(),
  startedAt: z.iso.datetime(),
  completedAt: z.iso.datetime(),
  durationMs: z.number().int().nonnegative(),
  input: z.record(z.string(), z.unknown()),
  output: z.record(z.string(), z.unknown()).nullable(),
  error: z.string().max(300).nullable(),
});

export const agentRecommendationSchema = z.object({
  option: rankingCandidateSchema,
  explanation: z.string().min(1).max(800),
  explanationMode: z.enum(["openai", "deterministic_fallback"]),
  decision: z.enum(["standard_submission", "human_review"]),
});

export const agentRunSchema = z.object({
  runId: z.string().min(1),
  status: agentStatusSchema,
  input: z.string().min(1).max(800),
  parsedIntent: partialTripIntentSchema.nullable(),
  missingFields: z.array(intentFieldSchema),
  clarificationQuestions: z.array(z.string().min(1).max(200)),
  retrievedPolicies: z.array(retrievalHitSchema),
  toolCalls: z.array(agentToolCallSchema),
  steps: z.array(agentStepSchema).min(1),
  recommendation: agentRecommendationSchema.nullable(),
  policyDecision: agentPolicyDecisionSchema.nullable().default(null),
  executionStatus: z.enum(["SUCCESS", "FALLBACK", "TOOL_ERROR", "TIMEOUT"]).default("SUCCESS"),
  citations: z.array(retrievalHitSchema),
  retrievalTrace: z.object({ query: z.string(), triggeredRuleIds: z.array(z.string()), candidates: z.array(retrievalTraceItemSchema), selectedCitationIds: z.array(z.string()), missingEvidenceIds: z.array(z.string()) }).nullable().default(null),
  languageModel: languageModelTelemetrySchema.nullable().default(null),
  confidence: z.number().min(0).max(1),
  escalationReason: z.string().min(1).max(500).nullable(),
  promptVersion: z.string().min(1),
  knowledgeVersion: z.string().min(1),
}).superRefine((run, context) => {
  if (run.status === "NEEDS_CLARIFICATION" && run.missingFields.length === 0) {
    context.addIssue({ code: "custom", message: "Clarification requires at least one missing field." });
  }
  if (run.status === "READY_TO_SUBMIT" && (!run.recommendation || run.citations.length === 0)) {
    context.addIssue({ code: "custom", message: "A submission-ready run requires a recommendation and citations." });
  }
  if (run.recommendation?.option.policyStatus === "Compliant" && run.citations.length === 0) {
    context.addIssue({ code: "custom", message: "A compliant recommendation cannot be returned without policy citations." });
  }
});

export const agentRequestSchema = z.object({
  input: z.string().trim().min(1).max(800),
  employeeId: z.string().min(1).optional(),
  now: z.iso.datetime().optional(),
});

export type AgentStatus = z.output<typeof agentStatusSchema>;
export type AgentRun = z.output<typeof agentRunSchema>;
export type AgentToolCall = z.output<typeof agentToolCallSchema>;
export type PartialTripIntent = z.output<typeof partialTripIntentSchema>;
export type IntentField = z.output<typeof intentFieldSchema>;
