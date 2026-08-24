import { z } from "zod";

export const agentPolicyOutcomeSchema = z.enum(["COMPLIANT", "NEEDS_CLARIFICATION", "REVIEW_REQUIRED", "EXCEPTION_REQUIRED"]);
const policyRuleSchema = z.object({
  policyId: z.string().min(1), version: z.string().min(1), matchedRule: z.string().min(1), reason: z.string().min(1),
  ruleId: z.string().min(1), evidenceId: z.string().min(1),
  outcome: agentPolicyOutcomeSchema,
});

export const evaluateAgentPolicyInputSchema = z.object({
  requestDate: z.iso.date(), departureDate: z.iso.date(),
  regionType: z.enum(["domestic", "regional", "intercontinental"]),
  purpose: z.enum(["Customer meeting", "Conference", "Partner visit", "Internal", "Enablement"]),
  preferredMode: z.enum(["train", "flight", "virtual", "car"]).nullable(),
  selectedMode: z.enum(["train", "flight", "virtual", "car"]),
  cabinClass: z.enum(["economy", "premium_economy", "business", "first"]).nullable(),
  optionCost: z.number().finite().nonnegative(), optionEmissionsKg: z.number().finite().nonnegative(),
  railDoorToDoorMinutes: z.number().finite().nonnegative().nullable(),
  flightDurationMinutes: z.number().finite().nonnegative().nullable(),
  remainingFinancialBudget: z.number().finite().nonnegative().nullable(),
  remainingCarbonBudgetKg: z.number().finite().nonnegative().nullable(),
  budgetAsOf: z.iso.date().nullable(), dataStatus: z.enum(["current", "missing", "stale"]),
});

export const agentPolicyDecisionSchema = z.object({
  policyOutcome: agentPolicyOutcomeSchema,
  triggeredRuleIds: z.array(z.string().min(1)),
  requiredEvidenceIds: z.array(z.string().min(1)),
  reasons: z.array(policyRuleSchema),
  decisionReasons: z.array(policyRuleSchema),
  approvalRoute: z.enum(["standard_submission", "manager_review", "policy_exception"]),
  evaluatedInputs: evaluateAgentPolicyInputSchema,
});

const rank = { COMPLIANT: 0, NEEDS_CLARIFICATION: 1, REVIEW_REQUIRED: 2, EXCEPTION_REQUIRED: 3 } as const;
type Outcome = keyof typeof rank;

function calendarDaysBetween(from: string, to: string) {
  return Math.floor((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export function evaluateAgentPolicy(raw: z.input<typeof evaluateAgentPolicyInputSchema>) {
  const input = evaluateAgentPolicyInputSchema.parse(raw);
  const reasons: z.output<typeof policyRuleSchema>[] = [];
  const passingEvidence: string[] = [];
  const alwaysEvidence: string[] = [];
  const add = (outcome: Outcome, policyId: string, ruleId: string, evidenceId: string, matchedRule: string, reason: string) => {
    reasons.push(policyRuleSchema.parse({ policyId, version: policyId === "CP-KB-001" || policyId === "CP-KB-006" ? "1.1-demo" : "1.0-demo", ruleId, evidenceId, matchedRule, reason, outcome }));
  };

  const requiredNotice = input.regionType === "intercontinental" ? 21 : input.regionType === "regional" ? 14 : 7;
  const actualNotice = calendarDaysBetween(input.requestDate, input.departureDate);
  if (actualNotice < requiredNotice) add("REVIEW_REQUIRED", "CP-KB-004", "AB-02", "AB-02", `advance notice ${actualNotice} days < ${requiredNotice} days`, `The trip is inside the ${requiredNotice}-day advance-booking threshold.`);
  else passingEvidence.push("AB-01");

  if ((input.preferredMode === "flight" || input.selectedMode === "flight") && input.railDoorToDoorMinutes !== null && input.railDoorToDoorMinutes <= 270) {
    add("REVIEW_REQUIRED", "CP-KB-002", "RF-01", "RF-01", "flight selected while feasible rail <= 270 minutes", "A rail option within 4.5 hours is available, so choosing a flight requires review.");
  } else if (input.selectedMode === "train" && input.railDoorToDoorMinutes !== null && input.railDoorToDoorMinutes <= 270) {
    passingEvidence.push("RF-01");
  }
  if (input.cabinClass === "first") add("EXCEPTION_REQUIRED", "CP-KB-003", "CC-01", "CC-01", "first class requested", "First class always requires a policy exception.");
  if (input.cabinClass === "business" && (input.flightDurationMinutes === null || input.flightDurationMinutes < 720)) add("EXCEPTION_REQUIRED", "CP-KB-003", "CC-01", "CC-01", "business cabin with flight duration < 720 minutes", "Business class on a flight under 12 hours requires a policy exception.");
  if (input.cabinClass === "premium_economy" && (input.flightDurationMinutes ?? 0) < 720) add("REVIEW_REQUIRED", "CP-KB-003", "CC-01", "CC-01", "premium economy requested on flight under 720 minutes", "Premium economy eligibility requires manager review for this duration.");

  if (input.dataStatus !== "current" || input.remainingFinancialBudget === null || input.remainingCarbonBudgetKg === null || input.budgetAsOf === null) {
    add("REVIEW_REQUIRED", "CP-KB-005", "CB-04", "CB-04", `budget data status is ${input.dataStatus}`, "Current financial and carbon budget data is unavailable, so a manager must review the request.");
  } else {
    if (input.optionCost > input.remainingFinancialBudget) add("EXCEPTION_REQUIRED", "CP-KB-005", "CB-01", "CB-01", "optionCost > remainingFinancialBudget", "The option exceeds the remaining financial budget.");
    else passingEvidence.push("CB-01");
    if (input.optionEmissionsKg > input.remainingCarbonBudgetKg) add("REVIEW_REQUIRED", "CP-KB-005", "CB-02", "CB-02", "optionEmissionsKg > remainingCarbonBudgetKg", "The option exceeds the remaining carbon budget.");
    else passingEvidence.push("CB-02");
  }

  if ((input.purpose === "Internal" || input.purpose === "Enablement") && input.selectedMode !== "virtual") {
    add("REVIEW_REQUIRED", "CP-KB-001", "TA-01", "CP-KB-001#virtual-meeting-consideration", `purpose is ${input.purpose} and selectedMode is ${input.selectedMode}`, "Internal and Enablement travel should consider a virtual meeting first.");
  } else if ((input.purpose === "Internal" || input.purpose === "Enablement") && input.selectedMode === "virtual") {
    alwaysEvidence.push("CP-KB-001#virtual-meeting-consideration");
  }

  const policyOutcome = reasons.reduce<Outcome>((strictest, item) => rank[item.outcome] > rank[strictest] ? item.outcome : strictest, "COMPLIANT");
  const requiredEvidenceIds = reasons.length
    ? [...new Set([...alwaysEvidence, ...reasons.map((item) => item.evidenceId), ...(reasons.some((item) => item.ruleId !== "CB-04") ? ["AP-01"] : [])])]
    : [...new Set([...alwaysEvidence, ...passingEvidence])];
  return agentPolicyDecisionSchema.parse({
    policyOutcome,
    triggeredRuleIds: [...new Set(reasons.map((item) => item.ruleId))],
    requiredEvidenceIds, reasons, decisionReasons: reasons,
    approvalRoute: policyOutcome === "EXCEPTION_REQUIRED" ? "policy_exception" : policyOutcome === "COMPLIANT" ? "standard_submission" : "manager_review",
    evaluatedInputs: input,
  });
}

export type AgentPolicyDecision = z.output<typeof agentPolicyDecisionSchema>;
