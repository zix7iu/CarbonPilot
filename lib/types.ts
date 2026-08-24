export type TravelMode = "train" | "economy" | "business" | "virtual";
export type PolicyStatus = "Compliant" | "Review" | "Exception";
export type TripPurpose =
  | "Customer meeting"
  | "Conference"
  | "Partner visit"
  | "Internal"
  | "Enablement";

export interface Employee {
  id: string;
  name: string;
  businessUnit: string;
  role: string;
  annualBudgetKg: number;
  usedKg: number;
  committedKg: number;
}

export interface TripIntent {
  origin: string;
  destination: string;
  departureDate: string;
  arriveBy: string;
  purpose: TripPurpose;
  budget: number;
  travelers: number;
  preferredMode?: "train" | "flight" | "virtual" | "car" | null;
  cabinClass?: "economy" | "premium_economy" | "business" | "first" | null;
}

export interface RouteOptionEstimate {
  mode: TravelMode;
  basePrice: number;
  durationMin: number;
  earliestArrival?: string;
}

export interface City {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  region: "Europe" | "North America" | "Asia" | "Oceania";
  latitude: number;
  longitude: number;
  airportCode: string;
}

export interface FlightSegment {
  flightNumber: string;
  carrier: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
  aircraft: string;
}

export interface ExampleFlightService {
  label: string;
  segments: FlightSegment[];
  bookingUrl: string;
  referenceUrl: string;
}

export interface DemoRoute {
  id: string;
  origin: string;
  destination: string;
  originCountry: string;
  destinationCountry: string;
  currency: "USD";
  distanceKm: number;
  regionType: "domestic" | "regional" | "intercontinental";
  flightDurationMin: number;
  estimateType?: "curated" | "modeled";
  exampleFlight?: ExampleFlightService;
  options: RouteOptionEstimate[];
}

export interface PolicyCheck {
  ruleId: string;
  policyId: string;
  version: string;
  matchedRule: string;
  reason: string;
  label: string;
  status: PolicyStatus;
  detail: string;
}

export interface TravelOption {
  id: string;
  mode: TravelMode;
  label: string;
  cost: number;
  durationMin: number;
  emissionKg: number;
  policyStatus: PolicyStatus;
  policyChecks: PolicyCheck[];
  score: number;
  reason: string;
  tradeoff: string;
  source: "Curated demo estimate" | "Modeled demo estimate";
  flightService?: ExampleFlightService;
}

export type DemoRole = "employee" | "manager" | "ceo";
export type RequestStatus = "DRAFT" | "PENDING_MANAGER" | "PENDING_CEO" | "APPROVED" | "REJECTED" | "NEEDS_INFORMATION";
export type WorkflowAction = "SUBMIT" | "APPROVE" | "REJECT" | "REQUEST_INFORMATION" | "ESCALATE" | "REOPEN";
export type RejectionReason = "Policy violation" | "Insufficient information" | "Budget concern" | "Lower-carbon alternative available" | "Other";

export interface DemoPerson {
  id: string;
  name: string;
  role: DemoRole;
  title: string;
  initials: string;
}

export interface ApprovalAuditEntry {
  id: string;
  actorId: string;
  actorRole: DemoRole;
  action: WorkflowAction;
  fromStatus: RequestStatus;
  toStatus: RequestStatus;
  reason?: RejectionReason;
  note?: string;
  timestamp: string;
}

export interface AgentDecisionSummary {
  policyOutcome: "COMPLIANT" | "REVIEW_REQUIRED" | "EXCEPTION_REQUIRED" | "NEEDS_CLARIFICATION" | "NOT_EVALUATED";
  recommendedAction: string;
  carbonEmissionsKg: number;
  budgetStatus: "Within budget" | "Over budget" | "Budget data unavailable";
  riskFlags: string[];
  lowerCarbonAlternative: { label: string; emissionKg: number; savingsKg: number } | null;
  citations: Array<{ citationId: string; policyId: string; title: string; version: string; section: string }>;
  agentStatus: string;
  fallbackUsed: boolean;
  confidence: number | null;
}

export interface DemoNotification {
  id: string;
  recipientRole: DemoRole;
  requestId: string;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
}

export interface TravelRequest {
  id: string;
  employee: Employee;
  intent: TripIntent;
  selectedOption: TravelOption;
  lowestCarbonOption: TravelOption;
  allOptions: TravelOption[];
  status: RequestStatus;
  submittedAt: string;
  updatedAt: string;
  originalInput?: string;
  agentRun?: AgentRun;
  agentRecommendedOptionId?: string;
  overrideReason?: string;
  managerComment?: string;
  managerDecisionAt?: string;
  approvalSummary?: string;
  decisionSummary: AgentDecisionSummary;
  auditTrail: ApprovalAuditEntry[];
  managerRecommendation?: string;
}
import type { AgentRun } from "@/agent/contracts";
