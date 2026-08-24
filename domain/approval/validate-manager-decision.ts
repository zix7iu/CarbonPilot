import { z } from "zod";

export const managerDecisionInputSchema = z.object({
  action: z.enum(["Approved", "Rejected", "More information requested"]),
  agentRecommendedOptionId: z.string().min(1),
  reviewedOptionId: z.string().min(1),
  overrideReason: z.string().max(500).default(""),
  managerComment: z.string().max(500).default(""),
});

export const managerDecisionOutputSchema = z.object({
  allowed: z.boolean(),
  requiresOverrideReason: z.boolean(),
  errors: z.array(z.string().min(1)),
});

export function validateManagerDecision(rawInput: z.input<typeof managerDecisionInputSchema>) {
  const input = managerDecisionInputSchema.parse(rawInput);
  const requiresOverrideReason = input.reviewedOptionId !== input.agentRecommendedOptionId;
  const errors: string[] = [];
  if (requiresOverrideReason && !input.overrideReason.trim()) {
    errors.push("An override reason is required when the reviewed option differs from the Agent recommendation.");
  }
  if ((input.action === "Rejected" || input.action === "More information requested") && !input.managerComment.trim()) {
    errors.push(`Add a manager note before ${input.action === "Rejected" ? "rejecting" : "requesting more information"}.`);
  }
  return managerDecisionOutputSchema.parse({ allowed: errors.length === 0, requiresOverrideReason, errors });
}
