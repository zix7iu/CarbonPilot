import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { approvalSummarySchema, copilotRequestSchema, parsedIntentSchema } from "@/lib/schemas";
import { canonicalizeSupportedCity, deterministicParseIntent } from "@/lib/trip-engine";

export const runtime = "nodejs";
export const maxDuration = 20;

const requestsByIp = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 12;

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

function fallbackReason(error: unknown) {
  if (error instanceof OpenAI.AuthenticationError) return "authentication";
  if (error instanceof OpenAI.RateLimitError) return "rate_limit";
  if (error instanceof OpenAI.APIConnectionTimeoutError) return "timeout";
  return "api_error";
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
  try {
    if (parsed.data.action === "parseIntent") {
      const today = new Date().toISOString().slice(0, 10);
      const completion = await client.chat.completions.parse({
        model,
        temperature: 0,
        max_tokens: 220,
        messages: [
          {
            role: "system",
            content:
              `Extract every explicitly stated or clearly implied business travel field, even when the request is incomplete. Today is ${today}. Resolve relative dates such as tomorrow or next Friday and return departureDate as YYYY-MM-DD. Normalize obvious spelling mistakes to these supported cities only: London, Paris, Berlin, Madrid, New York, Boston, Singapore, Tokyo, Osaka, Sydney, Frankfurt, Amsterdam, Brussels, San Francisco, Los Angeles. Valid city pairs are London-Paris, Berlin-Madrid, New York-Boston, New York-Singapore, Tokyo-Osaka, Sydney-Frankfurt, Amsterdam-Brussels, San Francisco-Los Angeles. A city may still be returned when its counterpart is missing. Return null only for each individual field that is missing, ambiguous, or unsupported. Return arriveBy as 24-hour HH:MM. Do not invent prices, schedules, emissions, policy rules, or facts the user did not imply. Map meeting/customer/client to Customer meeting; training to Enablement.`,
          },
          { role: "user", content: parsed.data.input },
        ],
        response_format: zodResponseFormat(parsedIntentSchema, "trip_intent"),
      });
      const parsedIntent = completion.choices[0]?.message.parsed;
      if (!parsedIntent) throw new Error("No parsed response");
      return NextResponse.json({ data: mergeParsedIntent(parsedIntent, fallback as ReturnType<typeof deterministicParseIntent>), mode: "openai" });
    }

    const completion = await client.chat.completions.parse({
      model,
      temperature: 0,
      max_tokens: 180,
      messages: [
        {
          role: "system",
          content:
            "Write a concise two- or three-sentence manager approval summary using only facts in the provided JSON. Do not add or recalculate any number, price, schedule, emission, rationale, or policy. State a missing reason as needs clarification.",
        },
        { role: "user", content: parsed.data.input },
      ],
      response_format: zodResponseFormat(approvalSummarySchema, "approval_summary"),
    });
    const summary = completion.choices[0]?.message.parsed;
    if (!summary || !containsOnlyInputNumbers(summary.summary, parsed.data.input)) throw new Error("Unverified numeric output");
    return NextResponse.json({ data: summary, mode: "openai" });
  } catch (error) {
    const reason = fallbackReason(error);
    console.warn(`[copilot] OpenAI request fell back: ${reason}`);
    return NextResponse.json({ data: fallback, mode: "fallback", fallbackReason: reason });
  }
}
