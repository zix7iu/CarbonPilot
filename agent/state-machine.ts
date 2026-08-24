import { z } from "zod";
import { agentStatusSchema, agentStepSchema, type AgentStatus } from "./contracts";

const transitionInputSchema = z.object({
  current: agentStatusSchema,
  next: agentStatusSchema,
  sequence: z.number().int().positive(),
  timestamp: z.iso.datetime(),
  note: z.string().min(1).max(300),
});

const ALLOWED_TRANSITIONS: Record<AgentStatus, AgentStatus[]> = {
  RECEIVED: ["INTENT_PARSED", "ESCALATED"],
  INTENT_PARSED: ["NEEDS_CLARIFICATION", "READY", "ESCALATED"],
  NEEDS_CLARIFICATION: [],
  READY: ["POLICY_RETRIEVED", "ESCALATED"],
  POLICY_RETRIEVED: ["TOOLS_EXECUTED", "ESCALATED"],
  TOOLS_EXECUTED: ["RECOMMENDATION_CREATED", "ESCALATED"],
  RECOMMENDATION_CREATED: ["READY_TO_SUBMIT", "ESCALATED"],
  READY_TO_SUBMIT: [],
  ESCALATED: [],
};

export function transitionAgentStatus(rawInput: z.input<typeof transitionInputSchema>) {
  const input = transitionInputSchema.parse(rawInput);
  if (!ALLOWED_TRANSITIONS[input.current].includes(input.next)) {
    throw new Error(`Invalid Agent transition: ${input.current} -> ${input.next}`);
  }
  return agentStepSchema.parse({
    sequence: input.sequence,
    status: input.next,
    timestamp: input.timestamp,
    note: input.note,
  });
}
