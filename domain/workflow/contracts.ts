import { z } from "zod";
import { agentRunSchema } from "@/agent/contracts";
import { rankingCandidateSchema } from "@/domain/ranking/rank-travel-options";
import { tripIntentSchema } from "@/lib/schemas";

export const demoRoleSchema = z.enum(["employee", "manager", "ceo"]);
export const requestStatusSchema = z.enum(["DRAFT", "PENDING_MANAGER", "PENDING_CEO", "APPROVED", "REJECTED", "NEEDS_INFORMATION"]);
export const workflowActionSchema = z.enum(["SUBMIT", "APPROVE", "REJECT", "REQUEST_INFORMATION", "ESCALATE", "REOPEN"]);
export const rejectionReasonSchema = z.enum(["Policy violation", "Insufficient information", "Budget concern", "Lower-carbon alternative available", "Other"]);
export const approvalLevelSchema = z.enum(["manager_final", "ceo_required", "needs_information", "manager_manual"]);

export const demoPersonSchema = z.object({
  id: z.string().min(1), name: z.string().min(1), role: demoRoleSchema,
  title: z.string().min(1), initials: z.string().min(1).max(3),
});

export const employeeSchema = z.object({
  id: z.string().min(1), name: z.string().min(1), businessUnit: z.string().min(1), role: z.string().min(1),
  annualBudgetKg: z.number().nonnegative(), usedKg: z.number().nonnegative(), committedKg: z.number().nonnegative(),
});

export const auditEntrySchema = z.object({
  id: z.string().min(1), actorId: z.string().min(1), actorRole: demoRoleSchema,
  action: workflowActionSchema, fromStatus: requestStatusSchema, toStatus: requestStatusSchema,
  reason: rejectionReasonSchema.optional(), note: z.string().max(500).optional(), timestamp: z.iso.datetime(),
});

export const agentDecisionSummarySchema = z.object({
  policyOutcome: z.enum(["COMPLIANT", "REVIEW_REQUIRED", "EXCEPTION_REQUIRED", "NEEDS_CLARIFICATION", "NOT_EVALUATED"]),
  recommendedAction: z.string().min(1).max(300), carbonEmissionsKg: z.number().nonnegative(),
  budgetStatus: z.enum(["Within budget", "Over budget", "Budget data unavailable"]),
  riskFlags: z.array(z.string().min(1).max(220)).max(20),
  lowerCarbonAlternative: z.object({ label: z.string(), emissionKg: z.number().nonnegative(), savingsKg: z.number().nonnegative() }).nullable(),
  citations: z.array(z.object({ citationId: z.string(), policyId: z.string(), title: z.string(), version: z.string(), section: z.string() })),
  agentStatus: z.string().min(1), fallbackUsed: z.boolean(), confidence: z.number().min(0).max(1).nullable(),
});

export const travelRequestSchema = z.object({
  id: z.string().min(1), employee: employeeSchema, intent: tripIntentSchema,
  selectedOption: rankingCandidateSchema, lowestCarbonOption: rankingCandidateSchema,
  allOptions: z.array(rankingCandidateSchema).min(1), status: requestStatusSchema,
  submittedAt: z.iso.datetime(), updatedAt: z.iso.datetime(), originalInput: z.string().max(800).optional(),
  agentRun: agentRunSchema.optional(), agentRecommendedOptionId: z.string().optional(), overrideReason: z.string().max(500).optional(),
  managerComment: z.string().max(500).optional(), managerDecisionAt: z.iso.datetime().optional(), approvalSummary: z.string().max(800).optional(),
  decisionSummary: agentDecisionSummarySchema, auditTrail: z.array(auditEntrySchema), managerRecommendation: z.string().max(500).optional(),
});

export const demoNotificationSchema = z.object({
  id: z.string().min(1), recipientRole: demoRoleSchema, requestId: z.string().min(1),
  title: z.string().min(1).max(120), message: z.string().min(1).max(300), createdAt: z.iso.datetime(), readAt: z.iso.datetime().nullable(),
});

export const demoWorkspaceSchema = z.object({
  schemaVersion: z.literal("2.1"), activeRole: demoRoleSchema, activeRequestId: z.string().nullable(),
  requests: z.array(travelRequestSchema), notifications: z.array(demoNotificationSchema),
});

export type DemoWorkspace = z.output<typeof demoWorkspaceSchema>;
