import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { approvalSummarySchema, copilotRequestSchema, parsedIntentSchema } from "@/lib/schemas";
import { canonicalizeSupportedCity, deterministicParseIntent } from "@/lib/trip-engine";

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
        budget: { anyOf: [{ type: "number", minimum: 0 }, { type: "null" }] },
        travelers: { anyOf: [{ type: "integer", minimum: 1, maximum: 20 }, { type: "null" }] },
        note: { type: "string" },
      },
      required: ["origin", "destination", "departureDate", "arriveBy", "purpose", "budget", "travelers", "note"],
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

function containsOnlyInputNumbers(output: string, input: string) {
  const normalize = (value: string) => value.replaceAll(",", "");
  const inputNumbers = new Set((normalize(input).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number));
  return (normalize(output).match(/-?\d+(?:\.\d+)?/g) ?? []).every((value) => inputNumbers.has(Number(value)));
}

function mergeParsedIntent(
  ai: typeof parsedIntentSchema._output,
  fallback: ReturnType<typeof deterministicParseIntent>,
) {
  return {
    origin: canonicalizeSupportedCity(ai.origin, "origin") ?? fallback.origin,
    destination: canonicalizeSupportedCity(ai.destination, "destination") ?? fallback.destination,
    departureDate: ai.departureDate ?? fallback.departureDate,
    arriveBy: ai.arriveBy ?? fallback.arriveBy,
    purpose: ai.purpose ?? fallback.purpose,
    budget: ai.budget ?? fallback.budget,
    travelers: ai.travelers ?? fallback.travelers,
    note: ai.note || "AI extracted the details provided; missing fields remain blank.",
  };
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

  const fallback = parsed.data.action === "parseIntent" ? deterministicParseIntent(parsed.data.input) : approvalFallback(parsed.data.input);
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ data: fallback, mode: "fallback", fallbackReason: "missing_api_key" });

  const baseURL = process.env.OPENAI_BASE_URL?.trim() || undefined;
  const client = new OpenAI({ apiKey, baseURL, timeout: 15_000, maxRetries: 0 });
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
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
              `Extract every explicitly stated or clearly implied business travel field, even when the request is incomplete. Today is ${today}. Resolve relative dates such as tomorrow or next Friday and return departureDate as YYYY-MM-DD. Normalize obvious spelling mistakes to these supported cities only: London, Paris, Berlin, Madrid, New York, Boston, Singapore, Tokyo, Osaka, Sydney, Frankfurt, Amsterdam, Brussels, San Francisco, Los Angeles. Valid city pairs are London-Paris, Berlin-Madrid, New York-Boston, New York-Singapore, Tokyo-Osaka, Sydney-Frankfurt, Amsterdam-Brussels, San Francisco-Los Angeles. A city may still be returned when its counterpart is missing. Return null only for each individual field that is missing, ambiguous, or unsupported. Return arriveBy as 24-hour HH:MM. Do not invent prices, schedules, emissions, policy rules, or facts the user did not imply. Map meeting/customer/client to Customer meeting; training to Enablement.`,
          },
          { role: "user", content: parsed.data.input },
        ],
        response_format: parsedIntentResponseFormat,
      });
      const parsedIntent = parseIntentContent(completion.choices[0]?.message.content ?? null);
      return NextResponse.json({ data: mergeParsedIntent(parsedIntent, fallback as ReturnType<typeof deterministicParseIntent>), mode: "openai" });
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
