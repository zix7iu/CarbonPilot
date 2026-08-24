import { createAgentDecisionSummary } from "@/domain/workflow/decision-summary";
import { demoWorkspaceSchema, travelRequestSchema, type DemoWorkspace } from "@/domain/workflow/contracts";
import { EMPLOYEES, generateOptions } from "@/lib/trip-engine";
import { personForRole } from "@/lib/demo-team";
import type { RequestStatus, RejectionReason, TravelMode, TripIntent, WorkflowAction } from "@/lib/types";

const demoEmployee = { ...EMPLOYEES[1], name: personForRole("employee").name, role: personForRole("employee").title };
const evaluationDate = new Date("2026-08-18T09:00:00.000Z");

function seedRequest(input: {
  id: string; status: RequestStatus; intent: TripIntent; selectedMode?: TravelMode;
  timestamp: string; action: WorkflowAction; actorRole: "employee" | "manager" | "ceo";
  reason?: RejectionReason; note?: string; employeeIndex?: number; executiveHistory?: boolean;
}) {
  const employee = input.employeeIndex === undefined
    ? demoEmployee
    : { ...EMPLOYEES[input.employeeIndex], name: EMPLOYEES[input.employeeIndex].name };
  const options = generateOptions(input.intent, employee, evaluationDate);
  const selectedOption = options.find((option) => option.mode === input.selectedMode) ?? options[0];
  const lowestCarbonOption = [...options].sort((a, b) => a.emissionKg - b.emissionKg)[0];
  if (!selectedOption || !lowestCarbonOption) throw new Error(`Seed route ${input.intent.origin}-${input.intent.destination} has no options.`);
  const decisionSummary = createAgentDecisionSummary({ employee, selectedOption, allOptions: options, agentRun: null });
  return travelRequestSchema.parse({
    id: input.id, employee, intent: input.intent, selectedOption, lowestCarbonOption, allOptions: options,
    status: input.status, submittedAt: input.timestamp, updatedAt: input.timestamp,
    originalInput: `${input.intent.origin} to ${input.intent.destination} for ${input.intent.purpose}.`,
    agentRecommendedOptionId: options[0].id, decisionSummary,
    approvalSummary: `${selectedOption.label} was evaluated using deterministic demo prices, duration, emissions, budget and policy rules.`,
    auditTrail: [
      ...(input.executiveHistory ? [{
        id: `${input.id}-escalation`, actorId: personForRole("manager").id, actorRole: "manager" as const,
        action: "ESCALATE" as const, fromStatus: "PENDING_MANAGER" as const, toStatus: "PENDING_CEO" as const,
        note: "Recommended for executive review.", timestamp: input.timestamp,
      }] : []),
      {
        id: `${input.id}-audit`, actorId: personForRole(input.actorRole).id, actorRole: input.actorRole,
        action: input.action,
        fromStatus: input.action === "SUBMIT" ? "DRAFT" : input.executiveHistory ? "PENDING_CEO" : "PENDING_MANAGER",
        toStatus: input.status, reason: input.reason, note: input.note, timestamp: input.timestamp,
      },
    ],
    managerComment: input.note,
  });
}

export function createSeedWorkspace(): DemoWorkspace {
  const requests = [
    seedRequest({
      id: "demo-request-manager", status: "PENDING_MANAGER", timestamp: "2026-08-18T09:15:00.000Z", action: "SUBMIT", actorRole: "employee", employeeIndex: 2,
      intent: { origin: "New York", destination: "Boston", departureDate: "2026-09-12", arriveBy: "10:00", purpose: "Customer meeting", budget: 500, travelers: 1 },
    }),
    seedRequest({
      id: "demo-request-ceo", status: "PENDING_MANAGER", timestamp: "2026-08-18T10:00:00.000Z", action: "SUBMIT", actorRole: "employee", selectedMode: "business", employeeIndex: 3,
      intent: { origin: "New York", destination: "Singapore", departureDate: "2026-08-24", arriveBy: "10:00", purpose: "Customer meeting", budget: 7000, travelers: 1, preferredMode: "flight", cabinClass: "business" },
    }),
    seedRequest({
      id: "demo-request-information", status: "NEEDS_INFORMATION", timestamp: "2026-08-18T11:30:00.000Z", action: "REQUEST_INFORMATION", actorRole: "manager", note: "Please confirm the required arrival time and customer agenda.",
      intent: { origin: "Berlin", destination: "Madrid", departureDate: "2026-09-08", arriveBy: "12:00", purpose: "Customer meeting", budget: 800, travelers: 1 },
    }),
    seedRequest({
      id: "demo-request-approved", status: "APPROVED", timestamp: "2026-08-17T14:20:00.000Z", action: "APPROVE", actorRole: "manager", selectedMode: "train", note: "Approved as the lowest-carbon feasible option.",
      intent: { origin: "London", destination: "Paris", departureDate: "2026-09-10", arriveBy: "10:00", purpose: "Partner visit", budget: 450, travelers: 1, preferredMode: "train" },
    }),
    seedRequest({
      id: "demo-request-rejected", status: "REJECTED", timestamp: "2026-08-16T16:45:00.000Z", action: "REJECT", actorRole: "manager", selectedMode: "business", employeeIndex: 2, reason: "Lower-carbon alternative available", note: "Please resubmit using the economy option unless a documented exception applies.",
      intent: { origin: "San Francisco", destination: "Los Angeles", departureDate: "2026-09-05", arriveBy: "11:00", purpose: "Conference", budget: 600, travelers: 1, preferredMode: "flight", cabinClass: "business" },
    }),
    seedRequest({
      id: "demo-executive-pending", status: "PENDING_CEO", timestamp: "2026-08-15T12:10:00.000Z", action: "ESCALATE", actorRole: "manager", selectedMode: "business", employeeIndex: 4,
      intent: { origin: "Sydney", destination: "Frankfurt", departureDate: "2026-09-18", arriveBy: "11:00", purpose: "Partner visit", budget: 7600, travelers: 1, preferredMode: "flight", cabinClass: "business" },
    }),
    seedRequest({
      id: "demo-executive-approved-1", status: "APPROVED", timestamp: "2026-08-14T15:30:00.000Z", action: "APPROVE", actorRole: "ceo", selectedMode: "economy", employeeIndex: 0, executiveHistory: true, note: "Approved for the customer launch milestone.",
      intent: { origin: "Tokyo", destination: "New York", departureDate: "2026-09-22", arriveBy: "16:00", purpose: "Customer meeting", budget: 3200, travelers: 1, preferredMode: "flight", cabinClass: "economy" },
    }),
    seedRequest({
      id: "demo-executive-rejected", status: "REJECTED", timestamp: "2026-08-13T08:45:00.000Z", action: "REJECT", actorRole: "ceo", selectedMode: "business", employeeIndex: 2, executiveHistory: true, reason: "Budget concern", note: "Use the regional team instead of an intercontinental trip.",
      intent: { origin: "London", destination: "Singapore", departureDate: "2026-09-15", arriveBy: "14:00", purpose: "Internal", budget: 6800, travelers: 2, preferredMode: "flight", cabinClass: "business" },
    }),
    seedRequest({
      id: "demo-executive-information", status: "NEEDS_INFORMATION", timestamp: "2026-08-12T17:05:00.000Z", action: "REQUEST_INFORMATION", actorRole: "ceo", employeeIndex: 3, executiveHistory: true, note: "Provide the signed customer agenda and attendee list.",
      intent: { origin: "Berlin", destination: "New York", departureDate: "2026-09-10", arriveBy: "13:00", purpose: "Customer meeting", budget: 2800, travelers: 2, preferredMode: "flight", cabinClass: "economy" },
    }),
    seedRequest({
      id: "demo-executive-approved-2", status: "APPROVED", timestamp: "2026-08-11T10:25:00.000Z", action: "APPROVE", actorRole: "ceo", selectedMode: "economy", employeeIndex: 4, executiveHistory: true, note: "Approved with economy cabin and consolidated meetings.",
      intent: { origin: "New York", destination: "Singapore", departureDate: "2026-10-02", arriveBy: "15:00", purpose: "Partner visit", budget: 3600, travelers: 1, preferredMode: "flight", cabinClass: "economy" },
    }),
  ];
  return demoWorkspaceSchema.parse({
    schemaVersion: "2.1", activeRole: "employee", activeRequestId: requests[0].id, requests,
    notifications: [
      { id: "seed-note-approved", recipientRole: "employee", requestId: "demo-request-approved", title: "Travel request approved", message: "London to Paris was approved.", createdAt: "2026-08-17T14:20:00.000Z", readAt: null },
      { id: "seed-note-info", recipientRole: "employee", requestId: "demo-request-information", title: "More information requested", message: "Berlin to Madrid needs additional information.", createdAt: "2026-08-18T11:30:00.000Z", readAt: null },
      { id: "seed-note-manager", recipientRole: "manager", requestId: "demo-request-manager", title: "New travel request", message: "Alex Morgan submitted New York to Boston.", createdAt: "2026-08-18T09:15:00.000Z", readAt: null },
    ],
  });
}
