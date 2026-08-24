import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { approvalSummarySchema, copilotRequestSchema, parsedIntentSchema, recommendationExplanationSchema } from "@/lib/schemas";
import { canonicalizeSupportedCity, deterministicParseIntent, normalizeBudgetToUsd } from "@/lib/trip-engine";

export const runtime = "nodejs";
export const maxDuration = 20;

const requestsByIp = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 12;

const parsedIntentResponseFormat = {
  type: "json_schema" as const,
  json_schema: {
    name: "trip_intent",
    strict: true,
    schema: {
      type: "object",
      properties: {
        origin: { anyOf: [{ type: "string" }, { type: "null" }] },
        destination: { anyOf: [{ type: "string" }, { type: "null" }] },
        departureDate: { anyOf: [{ type: "string" }, { type: "null" }] },
        arriveBy: { anyOf: [{ type: "string" }, { type: "null" }] },
        purpose: {
          anyOf: [
            { type: "string", enum: ["Customer meeting", "Conference", "Partner visit", "Internal", "Enablement"] },
            { type: "null" },
          ],
        },
        budgetAmount: { anyOf: [{ type: "number", minimum: 0 }, { type: "null" }] },
        budgetCurrency: {
          anyOf: [
            { type: "string", enum: ["USD", "CNY", "EUR", "GBP", "JPY", "AUD", "SGD", "CAD"] },
            { type: "null" },
          ],
        },
        budgetScope: {
          anyOf: [{ type: "string", enum: ["total", "per_traveler"] }, { type: "null" }],
        },
        travelers: { anyOf: [{ type: "integer", minimum: 1, maximum: 20 }, { type: "null" }] },
        clarification: { anyOf: [{ type: "string" }, { type: "null" }] },
      },
      required: [
        "origin", "destination", "departureDate", "arriveBy", "purpose",
        "budgetAmount", "budgetCurrency", "budgetScope", "travelers", "clarification",
      ],
      additionalProperties: false,
    },
  },
};

const approvalSummaryResponseFormat = {
  type: "json_schema" as const,
  json_schema: {
    name: "approval_summary",
    strict: true,
    schema: {
      type: "object",
      properties: { summary: { type: "string" } },
      required: ["summary"],
      additionalProperties: false,
    },
  },
};

const recommendationExplanationResponseFormat = {
  type: "json_schema" as const,
  json_schema: {
    name: "recommendation_explanation",
    strict: true,
    schema: {
      type: "object",
      properties: { explanation: { type: "string" } },
      required: ["explanation"],
      additionalProperties: false,
    },
  },
};

class ProviderOutputError extends Error {
  constructor(public readonly outputCode: "empty_output" | "invalid_json" | "schema_mismatch") {
    super(outputCode);
  }
}

function isRateLimited(ip: string) {
  const now = Date.now();
  const existing = requestsByIp.get(ip);
  if (!existing || existing.resetAt <= now) {
    requestsByIp.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  existing.count += 1;
  return existing.count > MAX_REQUESTS;
}

function approvalFallback(input: string) {
  try {
    const facts = JSON.parse(input) as Record<string, unknown>;
    const hits = Array.isArray(facts.policyHits) && facts.policyHits.length ? facts.policyHits.join(", ") : "no policy exceptions";
    const costDelta = Number(facts.costDeltaUsd ?? 0);
    const emissionDelta = Number(facts.emissionDeltaKg ?? 0);
    return {
      summary: `${facts.employee} requests ${String(facts.selected).toLowerCase()} travel on ${facts.route} for a ${String(facts.purpose).toLowerCase()}. Compared with the lowest-carbon feasible option, the selection changes cost by ${costDelta >= 0 ? "+" : "-"}$${Math.abs(costDelta).toLocaleString()} and emissions by ${emissionDelta >= 0 ? "+" : "-"}${Math.abs(emissionDelta).toFixed(1)} kg CO₂e. Review focus: ${hits}.`,
    };
  } catch {
    return { summary: "The request is ready for manager review. Submitted facts and policy checks are shown alongside the selected option." };
  }
}

function recommendationFallback(input: string) {
  try {
    const facts = JSON.parse(input) as Record<string, unknown>;
    return {
      explanation: `${facts.label} is ranked first because ${facts.reason} It costs $${Number(facts.costUsd).toLocaleString()}, takes ${facts.durationMin} minutes door to door, produces ${facts.emissionKg} kg CO₂e, and is marked ${facts.policyStatus}. Main trade-off: ${facts.tradeoff}`,
    };
  } catch {
    return { explanation: "This option ranks highest using the calculated cost, time, emissions and policy results shown on the card. Review the displayed trade-off before submitting." };
  }
}

function containsOnlyInputNumbers(output: string, input: string) {
  const normalize = (value: string) => value.replaceAll(",", "");
  const inputNumbers = new Set((normalize(input).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number));
  return (normalize(output).match(/-?\d+(?:\.\d+)?/g) ?? []).every((value) => inputNumbers.has(Number(value)));
}

function mergeParsedIntent(
  ai: typeof parsedIntentSchema._output,
  fallback: ReturnType<typeof deterministicParseIntent>,
) {
  const travelers = ai.travelers ?? fallback.travelers;
  const normalizedBudget = normalizeBudgetToUsd({
    amount: ai.budgetAmount,
    currency: ai.budgetCurrency,
    scope: ai.budgetScope,
    travelers,
  });
  const merged = {
    origin: canonicalizeSupportedCity(ai.origin) ?? fallback.origin,
    destination: canonicalizeSupportedCity(ai.destination) ?? fallback.destination,
    departureDate: ai.departureDate ?? fallback.departureDate,
    arriveBy: ai.arriveBy ?? fallback.arriveBy,
    purpose: ai.purpose ?? fallback.purpose,
    budget: normalizedBudget.budget ?? fallback.budget,
    travelers,
  };
  const missing = [
    !merged.origin && "origin",
    !merged.destination && "destination",
    !merged.departureDate && "departure date",
    !merged.arriveBy && "arrival time",
    !merged.purpose && "business purpose",
    merged.budget === null && "budget",
    merged.travelers === null && "travelers",
  ].filter(Boolean);
  const notes = [
    normalizedBudget.explanation,
    ai.clarification,
    missing.length ? `Still needed: ${missing.join(", ")}.` : "All trip fields were recognized.",
  ].filter(Boolean);
  return { ...merged, note: notes.join(" ") };
}

function fallbackDetails(error: unknown) {
  if (error instanceof ProviderOutputError) {
    return { reason: "output_error", diagnostic: { code: error.outputCode } };
  }
  if (error instanceof OpenAI.AuthenticationError) {
    return { reason: "authentication", diagnostic: { status: error.status, code: error.code, type: error.type } };
  }
  if (error instanceof OpenAI.RateLimitError) {
    return { reason: "rate_limit", diagnostic: { status: error.status, code: error.code, type: error.type } };
  }
  if (error instanceof OpenAI.APIConnectionTimeoutError) return { reason: "timeout", diagnostic: { code: "timeout" } };
  if (error instanceof OpenAI.APIError) {
    return { reason: "api_error", diagnostic: { status: error.status, code: error.code, type: error.type } };
  }
  return { reason: "api_error", diagnostic: { code: "unknown_error" } };
}

function parseIntentContent(content: string | null) {
  if (!content) throw new ProviderOutputError("empty_output");
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new ProviderOutputError("invalid_json");
  }
  const result = parsedIntentSchema.safeParse(value);
  if (!result.success) throw new ProviderOutputError("schema_mismatch");
  return result.data;
}

function parseApprovalContent(content: string | null) {
  if (!content) throw new ProviderOutputError("empty_output");
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new ProviderOutputError("invalid_json");
  }
  const result = approvalSummarySchema.safeParse(value);
  if (!result.success) throw new ProviderOutputError("schema_mismatch");
  return result.data;
}

function parseRecommendationContent(content: string | null) {
  if (!content) throw new ProviderOutputError("empty_output");
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new ProviderOutputError("invalid_json");
  }
  const result = recommendationExplanationSchema.safeParse(value);
  if (!result.success) throw new ProviderOutputError("schema_mismatch");
  return result.data;
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (isRateLimited(ip)) return NextResponse.json({ error: "Too many requests. Try again in one minute." }, { status: 429 });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = copilotRequestSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request. Input is limited to 800 characters." }, { status: 400 });

  const fallback = parsed.data.action === "parseIntent"
    ? deterministicParseIntent(parsed.data.input)
    : parsed.data.action === "recommendationExplanation"
      ? recommendationFallback(parsed.data.input)
      : approvalFallback(parsed.data.input);
  const apiKey = process.env.OPENAI_API_KEY;
  const llmMode = process.env.LLM_MODE?.trim().toLowerCase();
  if (llmMode !== "live") {
    return NextResponse.json({ data: fallback, mode: "fallback", fallbackReason: "llm_mode_mock" });
  }
  if (!apiKey) return NextResponse.json({ data: fallback, mode: "fallback", fallbackReason: "missing_api_key" });

  const baseURL = process.env.OPENAI_BASE_URL?.trim() || undefined;
  const configuredTimeout = Number(process.env.LLM_TIMEOUT_MS);
  const timeout = Number.isFinite(configuredTimeout)
    ? Math.min(60_000, Math.max(100, configuredTimeout))
    : 15_000;
  const configuredRetries = Number(process.env.LLM_MAX_RETRIES);
  const maxRetries = Number.isInteger(configuredRetries)
    ? Math.min(1, Math.max(0, configuredRetries))
    : 1;
  const client = new OpenAI({ apiKey, baseURL, timeout, maxRetries });
  const model = process.env.OPENAI_MODEL || "openai/gpt-oss-20b";
  const isGroq = baseURL?.includes("api.groq.com") ?? false;
  const tokenSettings = isGroq
    ? { max_completion_tokens: 1_024, reasoning_effort: "low" as const }
    : { max_completion_tokens: 320 };
  try {
    if (parsed.data.action === "parseIntent") {
      const today = new Date().toISOString().slice(0, 10);
      const completion = await client.chat.completions.create({
        model,
        temperature: 0,
        ...tokenSettings,
        messages: [
          {
            role: "system",
            content:
              `Extract every explicitly stated or clearly implied business travel field from English or Chinese, even when the request is incomplete. Today is ${today}. Resolve relative dates such as tomorrow, next Friday, 明天, or 下周五 and return departureDate as YYYY-MM-DD. Normalize airport codes, aliases, and obvious spelling mistakes to these supported cities only: London/LHR, Paris/CDG, Berlin/BER, Madrid/MAD, New York/NYC/JFK/EWR, Boston/BOS, Singapore/SIN, Tokyo/HND/NRT, Osaka/KIX/ITM, Sydney/SYD, Frankfurt/FRA, Amsterdam/AMS, Brussels/BRU, San Francisco/SFO, Los Angeles/LAX, Beijing/PEK/PKX. Any two different supported cities form a valid demo route. A city may still be returned when its counterpart is missing.

For money, extract the stated numeric amount without doing currency conversion or multiplication. Normalize RMB, yuan, 人民币, and 元 to CNY; dollars or $ to USD. Set budgetScope to per_traveler only when the user says per person, each, 每人, 人均, or clearly gives a one-person price followed by a larger total traveler count. Otherwise use total. Example: "$300 dollars for 1, total 2 people" means budgetAmount 300, USD, per_traveler, travelers 2. "Budget $300 for 2 people" means USD 300 total. "3000 RMB" means CNY 3000 total. Code will perform all arithmetic and FX conversion.

Return null for each individual field that is missing, ambiguous, or unsupported. Return arriveBy as 24-hour HH:MM. Use clarification only for a genuine conflict or ambiguity, not merely to list missing fields, and always write clarification in English. Do not invent prices, schedules, emissions, exchange rates, policy rules, or facts the user did not imply. Map meeting/customer/client/客户拜访 to Customer meeting; training/培训 to Enablement; internal/内部会议 to Internal; conference/大会 to Conference; partner/合作伙伴 to Partner visit.`,
          },
          { role: "user", content: parsed.data.input },
        ],
        response_format: parsedIntentResponseFormat,
      });
      const parsedIntent = parseIntentContent(completion.choices[0]?.message.content ?? null);
      return NextResponse.json({ data: mergeParsedIntent(parsedIntent, fallback as ReturnType<typeof deterministicParseIntent>), mode: "openai" });
    }

    if (parsed.data.action === "recommendationExplanation") {
      const completion = await client.chat.completions.create({
        model,
        temperature: 0,
        ...tokenSettings,
        messages: [
          {
            role: "system",
            content:
              "Explain in two or three concise, natural sentences why the recommended business-travel option ranks first and what its main trade-off is. Use only facts and exact figures in the provided JSON. Do not calculate, infer, add, round, or change any price, duration, emission, schedule, ranking, or policy fact. Do not claim that illustrative flight details are live or available.",
          },
          { role: "user", content: parsed.data.input },
        ],
        response_format: recommendationExplanationResponseFormat,
      });
      const explanation = parseRecommendationContent(completion.choices[0]?.message.content ?? null);
      if (!containsOnlyInputNumbers(explanation.explanation, parsed.data.input)) throw new Error("Unverified numeric output");
      return NextResponse.json({ data: explanation, mode: "openai" });
    }

    const completion = await client.chat.completions.create({
      model,
      temperature: 0,
      ...tokenSettings,
      messages: [
        {
          role: "system",
          content:
            "Write a concise two- or three-sentence manager approval summary using only facts in the provided JSON. Do not add or recalculate any number, price, schedule, emission, rationale, or policy. State a missing reason as needs clarification.",
        },
        { role: "user", content: parsed.data.input },
      ],
      response_format: approvalSummaryResponseFormat,
    });
    const summary = parseApprovalContent(completion.choices[0]?.message.content ?? null);
    if (!summary || !containsOnlyInputNumbers(summary.summary, parsed.data.input)) throw new Error("Unverified numeric output");
    return NextResponse.json({ data: summary, mode: "openai" });
  } catch (error) {
    const { reason, diagnostic } = fallbackDetails(error);
    console.warn("[copilot] AI provider request fell back", { reason, ...diagnostic });
    return NextResponse.json({ data: fallback, mode: "fallback", fallbackReason: reason, providerDiagnostic: diagnostic });
  }
}
