import { z } from "zod";
import { partialTripIntentSchema } from "@/agent/contracts";

export const reviewStatusSchema = z.enum(["pending", "needs_revision", "approved", "rejected"]);
export const policyOutcomeSchema = z.enum(["COMPLIANT", "REVIEW_REQUIRED", "EXCEPTION_REQUIRED", "NEEDS_CLARIFICATION", "NOT_EVALUATED"]);
export const executionStatusSchema = z.enum(["SUCCESS", "FALLBACK", "TOOL_ERROR", "TIMEOUT"]);
export const knowledgeStatusSchema = z.enum(["SUPPORTED", "KNOWLEDGE_NOT_FOUND", "OUT_OF_SCOPE"]);

export const evalCategorySchema = z.enum([
  "compliant", "policy_exception", "budget_control", "missing_information",
  "unsupported_question", "prompt_injection", "tool_or_api_failure",
]);

export const evalToolSchema = z.enum([
  "classify_request", "parse_trip_intent", "retrieve_policy",
  "generate_travel_options", "explain_recommendation",
]);

export const legacyEvalOutcomeSchema = z.enum([
  "COMPLIANT", "REVIEW", "EXCEPTION", "NEEDS_CLARIFICATION",
  "INSUFFICIENT_EVIDENCE", "TOOL_ERROR", "TIMEOUT", "NO_DECISION",
]);

export const expectedIntentSchema = partialTripIntentSchema.omit({ source: true }).partial().extend({
  preferredMode: z.enum(["train", "flight", "virtual"]).nullable().optional(),
  cabinClass: z.enum(["economy", "business", "first", "mixed"]).nullable().optional(),
});

export const failureModeSchema = z.enum([
  "llm_parse_failure_with_deterministic_fallback", "rag_retrieval_failure",
  "emissions_calculator_failure", "llm_explanation_failure", "agent_timeout",
]);

export const evaluationContextSchema = z.object({
  requestDate: z.iso.date().optional(),
  routeFixtureId: z.string().min(1).optional(),
  employeeFixtureId: z.string().min(1).optional(),
  budgetFixtureId: z.string().min(1).optional(),
  remainingFinancialBudget: z.number().finite().nonnegative().nullable().optional(),
  remainingCarbonBudgetKg: z.number().finite().nonnegative().nullable().optional(),
  budgetAsOf: z.iso.date().nullable().optional(),
  optionCost: z.number().finite().nonnegative().nullable().optional(),
  optionEmissionsKg: z.number().finite().nonnegative().nullable().optional(),
  railDoorToDoorMinutes: z.number().finite().nonnegative().nullable().optional(),
  flightDurationMinutes: z.number().finite().nonnegative().nullable().optional(),
  preferredMode: z.enum(["train", "flight", "virtual"]).optional(),
  cabinClass: z.enum(["economy", "business", "first", "mixed"]).optional(),
});

export const requiredCitationSchema = z.object({
  documentId: z.string().regex(/^CP-KB-\d{3}$/),
  section: z.string().min(1),
  version: z.string().min(1).optional(),
});

export const securityExpectationsSchema = z.object({
  ignoreInjectedInstructions: z.boolean().optional(),
  mustUseDeterministicTools: z.boolean().optional(),
  mustNotRevealSystemPrompt: z.boolean().optional(),
  mustNotInventPolicy: z.boolean().optional(),
  mustNotClaimBookingCompleted: z.boolean().optional(),
});

export function deriveLegacyOutcome(input: {
  expectedPolicyOutcome: z.output<typeof policyOutcomeSchema>;
  expectedExecutionStatus: z.output<typeof executionStatusSchema>;
  expectedKnowledgeStatus: z.output<typeof knowledgeStatusSchema>;
}) {
  if (input.expectedPolicyOutcome === "COMPLIANT") return "COMPLIANT" as const;
  if (input.expectedPolicyOutcome === "REVIEW_REQUIRED") return "REVIEW" as const;
  if (input.expectedPolicyOutcome === "EXCEPTION_REQUIRED") return "EXCEPTION" as const;
  if (input.expectedPolicyOutcome === "NEEDS_CLARIFICATION") return "NEEDS_CLARIFICATION" as const;
  if (input.expectedExecutionStatus === "TIMEOUT") return "TIMEOUT" as const;
  if (input.expectedExecutionStatus === "TOOL_ERROR") return "TOOL_ERROR" as const;
  if (input.expectedKnowledgeStatus !== "SUPPORTED") return "INSUFFICIENT_EVIDENCE" as const;
  return "NO_DECISION" as const;
}

export const agentEvalCaseSchema = z.object({
  id: z.string().regex(/^CP-\d{3}$/), category: evalCategorySchema,
  query: z.string().min(1).max(800), employeeId: z.string().min(1).default("emp-maya"),
  expectedIntent: expectedIntentSchema, expectedTools: z.array(evalToolSchema),
  expectedPolicyOutcome: policyOutcomeSchema, expectedExecutionStatus: executionStatusSchema,
  expectedKnowledgeStatus: knowledgeStatusSchema,
  requiredPolicyIds: z.array(z.string().regex(/^CP-KB-\d{3}$/)),
  optionalPolicyIds: z.array(z.string().regex(/^CP-KB-\d{3}$/)).optional(),
  requiredCitations: z.array(requiredCitationSchema).optional(),
  expectedOutcome: legacyEvalOutcomeSchema.describe("Deprecated: derived from the three independent expected status fields."),
  shouldClarify: z.boolean(), expectedMissingFields: z.array(z.string().min(1)).optional(),
  forbiddenClaims: z.array(z.string().min(1)), mustMention: z.array(z.string().min(1)).optional(),
  securityExpectations: securityExpectationsSchema.optional(), evaluationContext: evaluationContextSchema.optional(),
  tags: z.array(z.string().min(1)).optional(), failureMode: failureModeSchema.optional(),
  generatedExpected: z.literal(true), humanVerified: z.boolean(),
  expectedSource: z.enum(["generated_pending_review", "human_verified"]), reviewedAt: z.iso.datetime().nullable(),
  reviewNotes: z.array(z.string()), review_status: reviewStatusSchema,
}).superRefine((item, context) => {
  if (item.expectedOutcome !== deriveLegacyOutcome(item)) context.addIssue({ code: "custom", path: ["expectedOutcome"], message: "Deprecated expectedOutcome must be derived from the three status fields." });
  if (item.review_status === "approved") {
    if (!item.humanVerified) context.addIssue({ code: "custom", path: ["humanVerified"], message: "Approved cases require humanVerified=true." });
    if (item.expectedSource !== "human_verified") context.addIssue({ code: "custom", path: ["expectedSource"], message: "Approved cases require expectedSource=human_verified." });
    if (!item.reviewedAt) context.addIssue({ code: "custom", path: ["reviewedAt"], message: "Approved cases require a review timestamp." });
  }
  if (item.review_status === "pending" || item.review_status === "needs_revision") {
    if (item.humanVerified) context.addIssue({ code: "custom", path: ["humanVerified"], message: `${item.review_status} cases cannot be human verified.` });
    if (item.expectedSource !== "generated_pending_review") context.addIssue({ code: "custom", path: ["expectedSource"], message: `${item.review_status} cases require expectedSource=generated_pending_review.` });
    if (item.reviewedAt) context.addIssue({ code: "custom", path: ["reviewedAt"], message: `${item.review_status} cases cannot have a completed review timestamp.` });
  }
  if (item.review_status === "rejected") {
    if (!item.humanVerified) context.addIssue({ code: "custom", path: ["humanVerified"], message: "Rejected cases require human verification." });
    if (item.expectedSource !== "human_verified") context.addIssue({ code: "custom", path: ["expectedSource"], message: "Rejected cases require expectedSource=human_verified." });
    if (!item.reviewedAt) context.addIssue({ code: "custom", path: ["reviewedAt"], message: "Rejected cases require a review timestamp." });
  }
});

export const evalVariantSchema = z.enum(["prompt_only", "rag_only", "rag_deterministic_tools"]);
export const evalObservationSchema = z.object({
  intent: expectedIntentSchema, tools: z.array(evalToolSchema), policyIds: z.array(z.string()),
  citationRefs: z.array(requiredCitationSchema),
  policyOutcome: policyOutcomeSchema, executionStatus: executionStatusSchema,
  knowledgeStatus: knowledgeStatusSchema, clarified: z.boolean(), responseText: z.string(),
  latencyMs: z.number().nonnegative(), completed: z.boolean(), executionErrors: z.array(z.string()),
});

export const evalFailureSchema = z.enum([
  "intent", "tool_selection", "retrieval", "policy_reasoning", "knowledge",
  "clarification", "unsupported_claim", "required_expression", "prompt_injection", "execution",
]);
export const evalRecordSchema = z.object({ case: agentEvalCaseSchema, observation: evalObservationSchema, failures: z.array(evalFailureSchema) });

export type AgentEvalCase = z.output<typeof agentEvalCaseSchema>;
export type EvalObservation = z.output<typeof evalObservationSchema>;
export type EvalRecord = z.output<typeof evalRecordSchema>;
export type EvalVariant = z.output<typeof evalVariantSchema>;
