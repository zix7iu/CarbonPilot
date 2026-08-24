import { NextRequest, NextResponse } from "next/server";
import { agentRequestSchema } from "@/agent/contracts";
import { createOpenAIAgentDependencies } from "@/agent/openai-adapter";
import { runTravelAgent } from "@/agent/orchestrator";
import { EMPLOYEES } from "@/lib/trip-engine";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 20;

const requestsByIp = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 8;
const apiRequestSchema = z.object({
  message: z.string().trim().min(1).max(800).optional(), input: z.string().trim().min(1).max(800).optional(),
  conversationId: z.string().trim().min(1).max(120).optional(), employeeId: z.string().min(1).optional(), now: z.iso.datetime().optional(),
}).refine((value) => Boolean(value.message || value.input), "A message is required.");

function isRateLimited(ip: string) {
  const now = Date.now();
  const current = requestsByIp.get(ip);
  if (!current || current.resetAt <= now) {
    requestsByIp.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  current.count += 1;
  return current.count > MAX_REQUESTS;
}

export async function POST(request: NextRequest) {
  const requestStartedAt = performance.now();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (isRateLimited(ip)) return NextResponse.json({ error: "Too many Agent runs. Try again in one minute." }, { status: 429 });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = apiRequestSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Invalid Agent request." }, { status: 400 });

  const employee = EMPLOYEES.find((candidate) => candidate.id === parsed.data.employeeId) ?? EMPLOYEES[0];
  const message = parsed.data.message ?? parsed.data.input!;
  agentRequestSchema.parse({ input: message, employeeId: parsed.data.employeeId, now: parsed.data.now });
  const run = await runTravelAgent({
    input: message,
    employee,
    now: parsed.data.now,
  }, createOpenAIAgentDependencies());
  const decision = run.status === "NEEDS_CLARIFICATION" ? "NEEDS_CLARIFICATION" : run.policyDecision?.policyOutcome ?? "NOT_EVALUATED";
  const answer = run.recommendation?.explanation ?? (run.clarificationQuestions.join(" ") || run.escalationReason || "The Agent could not complete this request.");
  const publicLanguageModel = run.languageModel ? {
    ...run.languageModel,
    intent: { ...run.languageModel.intent, rawOutputPreview: null },
    explanation: { ...run.languageModel.explanation, rawOutputPreview: null },
  } : null;
  return NextResponse.json({
    ...run,
    languageModel: publicLanguageModel,
    answer, decision,
    toolResults: run.toolCalls.map(({ toolName, status, durationMs }) => ({ toolName, status, durationMs })),
    needsClarification: run.status === "NEEDS_CLARIFICATION", provider: run.languageModel?.provider ?? "mock",
    model: run.languageModel?.model ?? "mock-carbonpilot-v1", fallbackUsed: run.languageModel?.fallbackUsed ?? false,
    conversationId: parsed.data.conversationId ?? null,
    debug: process.env.NODE_ENV === "development" ? {
      llmCalled: run.languageModel?.called ?? false,
      tools: run.toolCalls.map((call) => call.toolName), triggeredRuleIds: run.policyDecision?.triggeredRuleIds ?? [],
      selectedCitationIds: run.citations.map((citation) => citation.citationId), fallbackUsed: run.languageModel?.fallbackUsed ?? false,
      totalLatencyMs: Math.round(performance.now() - requestStartedAt),
    } : undefined,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
