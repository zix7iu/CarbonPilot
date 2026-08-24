import { z } from "zod";
import { agentRunSchema } from "@/agent/contracts";
import { rankingCandidateSchema } from "@/domain/ranking/rank-travel-options";
import { agentDecisionSummarySchema, employeeSchema } from "./contracts";

export const decisionSummaryInputSchema = z.object({
  employee: employeeSchema, selectedOption: rankingCandidateSchema,
  allOptions: z.array(rankingCandidateSchema).min(1), agentRun: agentRunSchema.nullable(),
});

function recommendedActionFor(outcome: z.output<typeof agentDecisionSummarySchema>["policyOutcome"]) {
  if (outcome === "COMPLIANT") return "Manager may approve after reviewing the evidence.";
  if (outcome === "NEEDS_CLARIFICATION") return "Request the missing trip information before evaluation.";
  if (outcome === "NOT_EVALUATED") return "Manager must review manually or request more information.";
  return "Manager should review and recommend escalation to the CEO.";
}

export function createAgentDecisionSummary(rawInput: z.input<typeof decisionSummaryInputSchema>) {
  const input = decisionSummaryInputSchema.parse(rawInput);
  const policyOutcome: "COMPLIANT" | "REVIEW_REQUIRED" | "EXCEPTION_REQUIRED" | "NEEDS_CLARIFICATION" | "NOT_EVALUATED" = input.agentRun?.status === "NEEDS_CLARIFICATION"
    ? "NEEDS_CLARIFICATION"
    : input.agentRun?.policyDecision?.policyOutcome
      ?? (input.selectedOption.policyStatus === "Compliant" ? "COMPLIANT" : input.selectedOption.policyStatus === "Exception" ? "EXCEPTION_REQUIRED" : "REVIEW_REQUIRED");
  const usedAfterTrip = input.employee.usedKg + input.employee.committedKg + input.selectedOption.emissionKg;
  const lower = [...input.allOptions].sort((a, b) => a.emissionKg - b.emissionKg)[0];
  const lowerCarbonAlternative = lower && lower.id !== input.selectedOption.id
    ? { label: lower.label, emissionKg: lower.emissionKg, savingsKg: Number((input.selectedOption.emissionKg - lower.emissionKg).toFixed(1)) }
    : null;
  const riskFlags = [
    ...input.selectedOption.policyChecks.filter((check) => check.status !== "Compliant").map((check) => `${check.ruleId}: ${check.reason}`),
    ...(usedAfterTrip > input.employee.annualBudgetKg ? ["Personal annual carbon budget would be exceeded."] : []),
  ];
  const recommendedAction = recommendedActionFor(policyOutcome);
  return agentDecisionSummarySchema.parse({
    policyOutcome, recommendedAction, carbonEmissionsKg: input.selectedOption.emissionKg,
    budgetStatus: usedAfterTrip > input.employee.annualBudgetKg ? "Over budget" : "Within budget",
    riskFlags, lowerCarbonAlternative,
    citations: input.agentRun?.citations.map(({ citationId, policyId, title, version, section }) => ({ citationId, policyId, title, version, section })) ?? [],
    agentStatus: input.agentRun?.status ?? "DETERMINISTIC_FALLBACK",
    fallbackUsed: input.agentRun?.languageModel?.fallbackUsed ?? !input.agentRun,
    confidence: input.agentRun?.confidence ?? null,
  });
}
