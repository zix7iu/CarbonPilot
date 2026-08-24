import { z } from "zod";
import { demoRoleSchema, travelRequestSchema } from "@/domain/workflow/contracts";

export const inboxSelectionInputSchema = z.object({
  role: demoRoleSchema,
  requests: z.array(travelRequestSchema),
  employeeId: z.string().min(1),
  limit: z.number().int().positive().max(20).default(7),
});

export function selectInboxRequests(rawInput: z.input<typeof inboxSelectionInputSchema>) {
  const { role, requests, employeeId, limit } = inboxSelectionInputSchema.parse(rawInput);
  const byMostRecent = (a: typeof requests[number], b: typeof requests[number]) => b.updatedAt.localeCompare(a.updatedAt);
  if (role === "employee") return requests.filter((request) => request.employee.id === employeeId).sort(byMostRecent);
  if (role === "manager") return [...requests]
    .filter((request) => request.status !== "DRAFT")
    .sort((a, b) => Number(b.status === "PENDING_MANAGER") - Number(a.status === "PENDING_MANAGER") || byMostRecent(a, b))
    .slice(0, limit);
  return requests
    .filter((request) => request.status === "PENDING_CEO" || request.auditTrail.some((entry) => entry.toStatus === "PENDING_CEO"))
    .sort((a, b) => Number(b.status === "PENDING_CEO") - Number(a.status === "PENDING_CEO") || byMostRecent(a, b))
    .slice(0, limit);
}
