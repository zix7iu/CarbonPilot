import { describe, expect, it } from "vitest";
import { canActOnRequest, getApprovalLevel, transitionTravelRequest } from "@/domain/workflow/approval-workflow";
import { calculateDepartmentCarbonDashboard, calculateWorkflowDashboard } from "@/domain/workflow/dashboard";
import { selectInboxRequests } from "@/domain/workflow/inbox";
import { SALES_CARBON_CONTEXT } from "@/lib/sales-carbon-context";
import { createSeedWorkspace } from "@/lib/demo-seed";

const now = "2026-08-23T12:00:00.000Z";
function transition(requestId: string, actorRole: "employee" | "manager" | "ceo", action: "SUBMIT" | "APPROVE" | "REJECT" | "REQUEST_INFORMATION" | "ESCALATE" | "REOPEN", options: { reason?: "Policy violation"; note?: string } = {}) {
  const request = createSeedWorkspace().requests.find((item) => item.id === requestId)!;
  return transitionTravelRequest({ request, actorId: `actor-${actorRole}`, actorRole, action, ...options, timestamp: now, auditId: "audit-test", notificationId: "notification-test" });
}

describe("approval workflow state machine and permissions", () => {
  it("allows an Employee to reopen rejected or information-requested work as a draft", () => {
    expect(transition("demo-request-rejected", "employee", "REOPEN").request.status).toBe("DRAFT");
    expect(transition("demo-request-information", "employee", "REOPEN").request.status).toBe("DRAFT");
  });

  it("lets a Manager finally approve a compliant request", () => {
    const result = transition("demo-request-manager", "manager", "APPROVE");
    expect(result.request.status).toBe("APPROVED");
    expect(result.notification).toMatchObject({ recipientRole: "employee", title: "Travel request approved" });
  });

  it("requires an executive-level request to be escalated instead of directly approved by the Manager", () => {
    const request = createSeedWorkspace().requests.find((item) => item.id === "demo-request-ceo")!;
    expect(getApprovalLevel({ agentStatus: request.decisionSummary.agentStatus, policyOutcome: request.decisionSummary.policyOutcome })).toBe("ceo_required");
    expect(canActOnRequest({ request, role: "manager", action: "APPROVE" })).toBe(false);
    expect(() => transition("demo-request-ceo", "manager", "APPROVE")).toThrow(/not permitted/);
    expect(transition("demo-request-ceo", "manager", "ESCALATE", { note: "Recommend executive review." }).request.status).toBe("PENDING_CEO");
  });

  it("lets the CEO approve or reject an escalated request and requires an approval override note", () => {
    const escalated = transition("demo-request-ceo", "manager", "ESCALATE", { note: "Recommend executive review." }).request;
    expect(() => transitionTravelRequest({ request: escalated, actorId: "ceo", actorRole: "ceo", action: "APPROVE", timestamp: now, auditId: "audit", notificationId: "note" })).toThrow(/override reason/);
    expect(transitionTravelRequest({ request: escalated, actorId: "ceo", actorRole: "ceo", action: "APPROVE", note: "Customer-critical exception accepted.", timestamp: now, auditId: "audit", notificationId: "note" }).request.status).toBe("APPROVED");
    expect(transitionTravelRequest({ request: escalated, actorId: "ceo", actorRole: "ceo", action: "REJECT", reason: "Policy violation", timestamp: now, auditId: "audit-r", notificationId: "note-r" }).request.status).toBe("REJECTED");
  });

  it("requires a rejection reason", () => {
    expect(() => transition("demo-request-manager", "manager", "REJECT")).toThrow(/rejection reason/);
  });

  it("blocks self-approval, repeated approval and illegal status jumps", () => {
    const approved = createSeedWorkspace().requests.find((item) => item.status === "APPROVED")!;
    expect(canActOnRequest({ request: approved, role: "manager", action: "APPROVE" })).toBe(false);
    expect(canActOnRequest({ request: createSeedWorkspace().requests[0], role: "employee", action: "APPROVE" })).toBe(false);
    expect(() => transitionTravelRequest({ request: approved, actorId: "manager", actorRole: "manager", action: "APPROVE", timestamp: now, auditId: "audit", notificationId: "note" })).toThrow(/not permitted/);
  });

  it("creates role-targeted notifications and an immutable audit entry", () => {
    const result = transition("demo-request-manager", "manager", "REJECT", { reason: "Policy violation", note: "Outside the approved exception." });
    expect(result.notification).toMatchObject({ recipientRole: "employee", requestId: "demo-request-manager" });
    expect(result.request.auditTrail.at(-1)).toMatchObject({ actorRole: "manager", action: "REJECT", fromStatus: "PENDING_MANAGER", toStatus: "REJECTED", reason: "Policy violation" });
  });
});

describe("workflow dashboard", () => {
  it("includes only approved requests", () => {
    const workspace = createSeedWorkspace();
    const metrics = calculateWorkflowDashboard({ requests: workspace.requests });
    expect(metrics.approvedTrips).toBe(workspace.requests.filter((request) => request.status === "APPROVED").length);
    expect(metrics.totalEmissionsKg).toBe(workspace.requests.filter((request) => request.status === "APPROVED").reduce((sum, request) => sum + request.selectedOption.emissionKg, 0));
    expect(metrics.recentApprovedTrips.every((request) => request.status === "APPROVED")).toBe(true);
  });

  it("adds a newly approved request without counting pending or rejected requests", () => {
    const workspace = createSeedWorkspace();
    const before = calculateWorkflowDashboard({ requests: workspace.requests });
    const approved = transition("demo-request-manager", "manager", "APPROVE").request;
    const after = calculateWorkflowDashboard({ requests: workspace.requests.map((item) => item.id === approved.id ? approved : item) });
    expect(after.approvedTrips).toBe(before.approvedTrips + 1);
  });

  it("combines fixed Sales background usage with approved employee travel", () => {
    const workspace = createSeedWorkspace();
    const metrics = calculateDepartmentCarbonDashboard({ requests: workspace.requests, ...SALES_CARBON_CONTEXT });
    const alexApprovedKg = workspace.requests
      .filter((request) => request.employee.id === "emp-noah" && request.status === "APPROVED")
      .reduce((sum, request) => sum + request.selectedOption.emissionKg, 0);
    expect(metrics.employeeApprovedKg).toBe(alexApprovedKg);
    expect(metrics.usedKg).toBe(12_480 + alexApprovedKg);
    expect(metrics.remainingKg).toBe(24_000 - 12_480 - alexApprovedKg);
  });

  it("keeps pending Sales travel outside actual usage while showing the projected pipeline", () => {
    const workspace = createSeedWorkspace();
    const pending = { ...workspace.requests.find((request) => request.employee.id === "emp-noah")!, status: "PENDING_MANAGER" as const };
    const metrics = calculateDepartmentCarbonDashboard({ requests: [pending], ...SALES_CARBON_CONTEXT });
    expect(metrics.employeeApprovedKg).toBe(0);
    expect(metrics.pendingPipelineKg).toBe(pending.selectedOption.emissionKg);
    expect(metrics.projectedRemainingKg).toBe(metrics.remainingKg - pending.selectedOption.emissionKg);
  });
});

describe("shared Agent snapshot", () => {
  it("keeps the same structured Agent result for Employee, Manager and CEO views", () => {
    const request = createSeedWorkspace().requests[1];
    const serialized = JSON.stringify(request.decisionSummary);
    for (const role of ["employee", "manager", "ceo"] as const) {
      const workspace = { ...createSeedWorkspace(), activeRole: role };
      expect(JSON.stringify(workspace.requests.find((item) => item.id === request.id)?.decisionSummary)).toBe(serialized);
    }
  });
});

describe("role-specific approval inboxes", () => {
  it("keeps the Employee history concise and provides separate team and executive views", () => {
    const requests = createSeedWorkspace().requests;
    const employee = selectInboxRequests({ role: "employee", requests, employeeId: "emp-noah", limit: 7 });
    const manager = selectInboxRequests({ role: "manager", requests, employeeId: "emp-noah", limit: 7 });
    const ceo = selectInboxRequests({ role: "ceo", requests, employeeId: "emp-noah", limit: 7 });
    expect(employee).toHaveLength(2);
    expect(employee.every((request) => request.employee.id === "emp-noah")).toBe(true);
    expect(manager).toHaveLength(7);
    expect(ceo).toHaveLength(5);
    expect(ceo.every((request) => request.status === "PENDING_CEO" || request.auditTrail.some((entry) => entry.toStatus === "PENDING_CEO"))).toBe(true);
  });
});
