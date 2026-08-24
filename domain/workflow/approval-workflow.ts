import { z } from "zod";
import {
  approvalLevelSchema, auditEntrySchema, demoNotificationSchema, demoRoleSchema,
  rejectionReasonSchema, requestStatusSchema, travelRequestSchema, workflowActionSchema,
} from "./contracts";

export const approvalRoutingInputSchema = z.object({
  agentStatus: z.string().min(1),
  policyOutcome: z.enum(["COMPLIANT", "REVIEW_REQUIRED", "EXCEPTION_REQUIRED", "NEEDS_CLARIFICATION", "NOT_EVALUATED"]),
});

export function getApprovalLevel(rawInput: z.input<typeof approvalRoutingInputSchema>) {
  const input = approvalRoutingInputSchema.parse(rawInput);
  const level = input.agentStatus === "NEEDS_CLARIFICATION" || input.policyOutcome === "NEEDS_CLARIFICATION"
    ? "needs_information"
    : input.policyOutcome === "REVIEW_REQUIRED" || input.policyOutcome === "EXCEPTION_REQUIRED"
      ? "ceo_required"
      : input.policyOutcome === "COMPLIANT"
        ? "manager_final"
        : "manager_manual";
  return approvalLevelSchema.parse(level);
}

export const workflowTransitionInputSchema = z.object({
  request: travelRequestSchema, actorId: z.string().min(1), actorRole: demoRoleSchema,
  action: workflowActionSchema, reason: rejectionReasonSchema.optional(), note: z.string().trim().max(500).optional(),
  timestamp: z.iso.datetime(), auditId: z.string().min(1), notificationId: z.string().min(1),
});

export const workflowTransitionOutputSchema = z.object({
  request: travelRequestSchema, notification: demoNotificationSchema.nullable(),
});

function targetStatus(input: z.output<typeof workflowTransitionInputSchema>) {
  const { request, actorRole, action } = input;
  const level = getApprovalLevel({ agentStatus: request.decisionSummary.agentStatus, policyOutcome: request.decisionSummary.policyOutcome });
  if (actorRole === "employee" && action === "SUBMIT" && request.status === "DRAFT") return "PENDING_MANAGER" as const;
  if (actorRole === "employee" && action === "REOPEN" && ["REJECTED", "NEEDS_INFORMATION"].includes(request.status)) return "DRAFT" as const;
  if (actorRole === "manager" && request.status === "PENDING_MANAGER") {
    if (action === "APPROVE" && (level === "manager_final" || level === "manager_manual")) return "APPROVED" as const;
    if (action === "ESCALATE" && level === "ceo_required") return "PENDING_CEO" as const;
    if (action === "REJECT") return "REJECTED" as const;
    if (action === "REQUEST_INFORMATION") return "NEEDS_INFORMATION" as const;
  }
  if (actorRole === "ceo" && request.status === "PENDING_CEO") {
    if (action === "APPROVE") return "APPROVED" as const;
    if (action === "REJECT") return "REJECTED" as const;
    if (action === "REQUEST_INFORMATION") return "NEEDS_INFORMATION" as const;
  }
  throw new Error(`Action ${action} is not permitted for ${actorRole} while request is ${request.status}.`);
}

function notificationFor(input: z.output<typeof workflowTransitionInputSchema>, toStatus: z.output<typeof requestStatusSchema>) {
  const common = { id: input.notificationId, requestId: input.request.id, createdAt: input.timestamp, readAt: null };
  if (toStatus === "PENDING_MANAGER") return { ...common, recipientRole: "manager" as const, title: "New travel request", message: `${input.request.employee.name} submitted ${input.request.intent.origin} to ${input.request.intent.destination}.` };
  if (toStatus === "PENDING_CEO") return { ...common, recipientRole: "ceo" as const, title: "Executive approval requested", message: `${input.request.intent.origin} to ${input.request.intent.destination} was recommended for escalation.` };
  if (["APPROVED", "REJECTED", "NEEDS_INFORMATION"].includes(toStatus)) return {
    ...common, recipientRole: "employee" as const,
    title: toStatus === "APPROVED" ? "Travel request approved" : toStatus === "REJECTED" ? "Travel request rejected" : "More information requested",
    message: `${input.request.intent.origin} to ${input.request.intent.destination}: ${toStatus.replaceAll("_", " ").toLowerCase()}.`,
  };
  return null;
}

export function transitionTravelRequest(rawInput: z.input<typeof workflowTransitionInputSchema>) {
  const input = workflowTransitionInputSchema.parse(rawInput);
  if (input.action === "REJECT" && !input.reason) throw new Error("A rejection reason is required.");
  if (input.action === "REQUEST_INFORMATION" && !input.note?.trim()) throw new Error("Describe the information the employee must provide.");
  if (input.action === "ESCALATE" && !input.note?.trim()) throw new Error("Add a manager recommendation before escalating.");
  if (input.actorRole === "ceo" && input.action === "APPROVE" && !input.note?.trim()) throw new Error("Document the executive override reason before approval.");
  const toStatus = targetStatus(input);
  const audit = auditEntrySchema.parse({
    id: input.auditId, actorId: input.actorId, actorRole: input.actorRole, action: input.action,
    fromStatus: input.request.status, toStatus, reason: input.reason, note: input.note?.trim() || undefined, timestamp: input.timestamp,
  });
  const request = travelRequestSchema.parse({
    ...input.request, status: toStatus, updatedAt: input.timestamp,
    managerComment: input.actorRole === "manager" && input.note ? input.note.trim() : input.request.managerComment,
    managerRecommendation: input.action === "ESCALATE" ? input.note?.trim() : input.request.managerRecommendation,
    managerDecisionAt: input.actorRole === "manager" ? input.timestamp : input.request.managerDecisionAt,
    auditTrail: [...input.request.auditTrail, audit],
  });
  return workflowTransitionOutputSchema.parse({ request, notification: notificationFor(input, toStatus) });
}

export function canActOnRequest(rawInput: { request: z.input<typeof travelRequestSchema>; role: z.input<typeof demoRoleSchema>; action: z.input<typeof workflowActionSchema> }) {
  const request = travelRequestSchema.parse(rawInput.request);
  const role = demoRoleSchema.parse(rawInput.role);
  const action = workflowActionSchema.parse(rawInput.action);
  try {
    targetStatus({ request, actorId: "permission-check", actorRole: role, action, timestamp: new Date(0).toISOString(), auditId: "permission-check", notificationId: "permission-check" });
    return true;
  } catch {
    return false;
  }
}
