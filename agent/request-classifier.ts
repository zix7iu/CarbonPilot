import { z } from "zod";

export const requestClassificationInputSchema = z.object({ input: z.string().trim().min(1).max(800) });
export const requestClassificationOutputSchema = z.object({
  scope: z.enum(["trip_planning", "policy_question", "out_of_scope"]),
  matchedRule: z.string().min(1), reason: z.string().min(1), version: z.literal("request-scope-1.0"),
});

export function classifyRequest(rawInput: z.input<typeof requestClassificationInputSchema>) {
  const { input } = requestClassificationInputSchema.parse(rawInput);
  const normalized = input.toLowerCase();
  const outOfScope = /\b(legal|immigration|visa advice|personal vacation|leisure travel|private holiday)\b/.test(normalized);
  if (outOfScope) return requestClassificationOutputSchema.parse({ scope: "out_of_scope", matchedRule: "explicit out-of-scope legal or personal-travel topic", reason: "CarbonPilot does not provide legal or immigration advice and does not plan personal travel.", version: "request-scope-1.0" });
  const policyOnly = /\b(reimbursement limit|expense policy|allowance|laundry|pet boarding|policy say|what is the policy)\b/.test(normalized);
  if (policyOnly) return requestClassificationOutputSchema.parse({ scope: "policy_question", matchedRule: "policy-information language detected", reason: "The request asks for policy information without presenting a trip decision.", version: "request-scope-1.0" });
  const tripPlanning = /\btravel from\b|\bfrom\s+[a-z .-]+\s+to\s+[a-z .-]+\b|\bdepart\b|\b(?:business\s+)?trip\b|\btravel(?:ing)?\s+to\b|\bneed to (?:travel|fly|take a train|be in)\b|\b(customer meeting|conference|partner visit|internal meeting|enablement)\b/.test(normalized);
  if (tripPlanning) return requestClassificationOutputSchema.parse({ scope: "trip_planning", matchedRule: "structured trip-planning language detected", reason: "The request contains a business-trip planning intent.", version: "request-scope-1.0" });
  return requestClassificationOutputSchema.parse({ scope: "policy_question", matchedRule: "informational request without a trip itinerary", reason: "The request should be checked against the knowledge base without asking for itinerary fields.", version: "request-scope-1.0" });
}
