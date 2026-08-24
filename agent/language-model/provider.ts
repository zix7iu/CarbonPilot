import OpenAI from "openai";
import { z } from "zod";
import { classifyRequest } from "@/agent/request-classifier";
import { deterministicParseIntent } from "@/lib/trip-engine";
import { AGENT_SYSTEM_PROMPT, AGENT_SYSTEM_PROMPT_VERSION } from "./system-prompt";
import {
  languageModelConfigSchema,
  languageModelExplanationSchema,
  languageModelIntentSchema,
  languageModelIntentWireSchema,
  type LanguageModelOperationDiagnostic,
  type LanguageModelProvider,
  type LanguageModelRateLimit,
  type LanguageModelTransport,
  type LanguageModelUsage,
} from "./contracts";
import { emptyRateLimit, parseRateLimitHeaders, retryWait } from "./rate-limit";

function strictResponseFormat(schema: z.ZodType, name: string) {
  const generated = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  const jsonSchema = { ...generated };
  delete jsonSchema.$schema;
  return { type: "json_schema", json_schema: { name, strict: true, schema: jsonSchema } };
}

export const intentResponseFormat = strictResponseFormat(languageModelIntentWireSchema, "carbonpilot_trip_intent");
export const explanationResponseFormat = strictResponseFormat(languageModelExplanationSchema, "carbonpilot_grounded_answer");

function emptyDiagnostic(): LanguageModelOperationDiagnostic {
  return {
    called: false, succeeded: false, attemptCount: 0, httpStatuses: [], failureStage: null,
    providerErrorType: null, providerErrorCode: null, schemaValidationPassed: false,
    validationIssues: [], responseCount: 0, schemaValidationAttemptCount: 0,
    schemaValidationSuccessCount: 0, retryAttempted: false, repairAttempted: false,
    rateLimits: [], waits: [], usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, cachedTokens: 0 },
    rawOutputPreview: null,
  };
}

type FailureStage = NonNullable<LanguageModelOperationDiagnostic["failureStage"]>;

class StructuredOutputError extends Error {
  constructor(
    readonly stage: FailureStage,
    readonly issues: LanguageModelOperationDiagnostic["validationIssues"] = [],
    code: string = stage,
  ) {
    super(code);
    this.name = "StructuredOutputError";
  }
}

function safeValidationIssues(error: z.ZodError) {
  return error.issues.slice(0, 20).map((issue) => ({
    path: issue.path.map(String).join(".") || "$",
    code: issue.code,
    description: issue.code === "invalid_type"
      ? "The field has the wrong JSON type."
      : issue.code === "invalid_value"
        ? "The field contains a value outside the allowed enum."
        : issue.code === "too_small" || issue.code === "too_big"
          ? "The field is outside the allowed size or numeric range."
          : "The field does not satisfy the validated trip-intent contract.",
  }));
}

function parseJson(content: string | null) {
  if (!content) throw new StructuredOutputError("parse", [], "empty_output");
  try {
    return JSON.parse(content) as unknown;
  } catch {
    throw new StructuredOutputError("parse", [], "invalid_json");
  }
}

function validateIntent(content: string | null) {
  const json = parseJson(content);
  const wire = languageModelIntentWireSchema.safeParse(json);
  if (!wire.success) throw new StructuredOutputError("schema_validation", safeValidationIssues(wire.error));
  const domain = languageModelIntentSchema.safeParse(wire.data);
  if (!domain.success) throw new StructuredOutputError("domain_validation", safeValidationIssues(domain.error));
  return domain.data;
}

function validateExplanation(content: string | null) {
  const json = parseJson(content);
  const result = languageModelExplanationSchema.safeParse(json);
  if (!result.success) throw new StructuredOutputError("schema_validation", safeValidationIssues(result.error));
  return result.data;
}

function groundedNumbers(output: string, input: string) {
  const normalize = (value: string) => value.replaceAll(",", "");
  const allowed = new Set((normalize(input).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number));
  return (normalize(output).match(/-?\d+(?:\.\d+)?/g) ?? []).every((value) => allowed.has(Number(value)));
}

function safeOutputPreview(content: string | null) {
  if (!content) return null;
  return content
    .replace(/(?:sk|gsk)_[A-Za-z0-9_-]{8,}/gi, "[REDACTED_KEY]")
    .replace(/bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/authorization\s*[:=]\s*[^,}\n]+/gi, "authorization=[REDACTED]")
    .slice(0, 500);
}

function providerError(error: unknown): {
  stage: FailureStage; status: number | null; type: string | null; code: string; retryable: boolean;
  rateLimit: LanguageModelRateLimit;
} {
  if (error instanceof StructuredOutputError) {
    return { stage: error.stage, status: 200, type: error.name, code: error.message, retryable: false, rateLimit: emptyRateLimit() };
  }
  if (error instanceof OpenAI.APIConnectionTimeoutError) {
    return { stage: "timeout", status: null, type: error.name, code: error.code ?? "timeout", retryable: true, rateLimit: emptyRateLimit() };
  }
  if (error instanceof OpenAI.APIConnectionError) {
    return { stage: "transport", status: null, type: error.name, code: error.code ?? "connection_error", retryable: true, rateLimit: emptyRateLimit() };
  }
  if (error instanceof OpenAI.APIError) {
    const status = error.status ?? null;
    const providerType = typeof error.type === "string" ? error.type : error.name;
    const providerCode = typeof error.code === "string" ? error.code : `http_${status ?? "error"}`;
    return {
      stage: status === 408 ? "timeout" : "provider",
      status,
      type: providerType,
      code: providerCode,
      retryable: status === 408 || status === 409 || status === 429 || (status !== null && status >= 500),
      rateLimit: parseRateLimitHeaders(error.headers),
    };
  }
  if (typeof error === "object" && error !== null && "status" in error && typeof error.status === "number") {
    const status = error.status;
    const type = "type" in error && typeof error.type === "string" ? error.type : "ProviderError";
    const code = "code" in error && typeof error.code === "string" ? error.code : `http_${status}`;
    const headers = "headers" in error && error.headers && typeof error.headers === "object"
      ? error.headers as Headers
      : null;
    return {
      stage: status === 408 ? "timeout" : "provider", status, type, code,
      retryable: status === 408 || status === 409 || status === 429 || status >= 500,
      rateLimit: parseRateLimitHeaders(headers),
    };
  }
  return {
    stage: "provider", status: null, type: error instanceof Error ? error.name : "UnknownError",
    code: error instanceof Error ? error.message.slice(0, 120) : "unknown_error", retryable: false,
    rateLimit: emptyRateLimit(),
  };
}

function addUsage(target: LanguageModelUsage, usage: LanguageModelUsage) {
  target.inputTokens += usage.inputTokens;
  target.outputTokens += usage.outputTokens;
  target.totalTokens += usage.totalTokens;
  target.cachedTokens += usage.cachedTokens;
}

function repairMessages(input: Parameters<LanguageModelTransport["complete"]>[0], diagnostic: LanguageModelOperationDiagnostic) {
  const paths = diagnostic.validationIssues.map((issue) => issue.path).filter(Boolean).join(", ") || "the response envelope";
  const repair = {
    role: "system" as const,
    content: `Repair the previous structured response. Return a fresh JSON object that exactly matches the supplied schema. Correct: ${paths}. Use null for unknown fields and do not add properties.`,
  };
  return [input.messages[0], repair, ...input.messages.slice(1)];
}

export function readLanguageModelConfig(env: Record<string, string | undefined> = process.env) {
  const mode = env.LLM_MODE === "live" ? "live" : "mock";
  return languageModelConfigSchema.parse({
    mode,
    apiKey: env.OPENAI_API_KEY?.trim() || null,
    baseURL: env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1",
    model: env.OPENAI_MODEL?.trim() || (mode === "live" ? "openai/gpt-oss-20b" : "mock-carbonpilot-v1"),
    timeoutMs: Number(env.LLM_TIMEOUT_MS || 15_000),
    maxRetries: Number(env.LLM_MAX_RETRIES || 1),
    temperature: 0,
    debug: env.LLM_DEBUG === "1",
  });
}

export class MockLanguageModelProvider implements LanguageModelProvider {
  readonly provider = "mock" as const;
  readonly mode = "mock" as const;
  readonly model: string;
  readonly telemetry;

  constructor(options: { model?: string; fallbackReason?: string | null } = {}) {
    this.model = options.model ?? "mock-carbonpilot-v1";
    this.telemetry = {
      called: false, provider: this.provider, model: this.model, mode: this.mode,
      fallbackUsed: Boolean(options.fallbackReason), fallbackReason: options.fallbackReason ?? null,
      totalLatencyMs: 0, requestCount: 0, lastErrorCode: options.fallbackReason ?? null,
      promptVersion: AGENT_SYSTEM_PROMPT_VERSION, intent: emptyDiagnostic(), explanation: emptyDiagnostic(),
    };
  }

  async parseIntent({ message, now }: { message: string; now: Date }) {
    const parsed = deterministicParseIntent(message, now);
    const classification = classifyRequest({ input: message });
    const required = {
      origin: parsed.origin, destination: parsed.destination, travelDate: parsed.departureDate,
      tripPurpose: parsed.purpose, budgetAmount: parsed.budget, travelers: parsed.travelers,
    };
    const missingFields = Object.entries(required).filter(([, value]) => value === null).map(([field]) => field);
    return languageModelIntentSchema.parse({
      intent: classification.scope, origin: parsed.origin, destination: parsed.destination,
      travelDate: parsed.departureDate, bookingDate: now.toISOString().slice(0, 10),
      transportMode: parsed.preferredMode, cabinClass: parsed.cabinClass, tripPurpose: parsed.purpose,
      employeeLevel: null, arriveBy: parsed.arriveBy, budgetAmount: parsed.budget,
      budgetCurrency: parsed.budget === null ? null : "USD", budgetScope: parsed.budget === null ? null : "total",
      travelers: parsed.travelers, missingFields, needsClarification: classification.scope === "trip_planning" && missingFields.length > 0,
      clarificationQuestions: [],
    });
  }

  async explainDecision(input: Parameters<LanguageModelProvider["explainDecision"]>[0]) {
    return languageModelExplanationSchema.parse({
      answer: input.fallbackExplanation, decision: input.policyDecision,
      citationIds: input.citations.map((item) => item.citationId).slice(0, 6),
    });
  }
}

class OpenAIChatTransport implements LanguageModelTransport {
  private readonly client: OpenAI;

  constructor(private readonly config: ReturnType<typeof readLanguageModelConfig>) {
    this.client = new OpenAI({
      apiKey: config.apiKey ?? "missing", baseURL: config.baseURL,
      timeout: config.timeoutMs, maxRetries: 0,
    });
  }

  async complete(input: Parameters<LanguageModelTransport["complete"]>[0]) {
    const parameters = {
      model: this.config.model,
      temperature: 0,
      max_completion_tokens: input.maxTokens,
      reasoning_effort: "low",
      include_reasoning: false,
      messages: input.messages,
      response_format: input.responseFormat,
    } as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming;
    const { data, response } = await this.client.chat.completions.create(parameters).withResponse();
    const usage = data.usage;
    return {
      content: data.choices[0]?.message.content ?? null,
      status: response.status,
      rateLimit: parseRateLimitHeaders(response.headers),
      usage: {
        inputTokens: usage?.prompt_tokens ?? 0,
        outputTokens: usage?.completion_tokens ?? 0,
        totalTokens: usage?.total_tokens ?? 0,
        cachedTokens: usage?.prompt_tokens_details?.cached_tokens ?? 0,
      },
    };
  }
}

export interface LanguageModelProviderRuntime {
  sleep(ms: number): Promise<void>;
  random(): number;
}

const defaultRuntime: LanguageModelProviderRuntime = {
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
};

export class OpenAICompatibleLanguageModelProvider implements LanguageModelProvider {
  readonly provider: "groq" | "openai_compatible";
  readonly mode = "live" as const;
  readonly model: string;
  readonly telemetry;
  private readonly transport: LanguageModelTransport;

  constructor(
    private readonly config: ReturnType<typeof readLanguageModelConfig>,
    transport?: LanguageModelTransport,
    private readonly runtime: LanguageModelProviderRuntime = defaultRuntime,
  ) {
    if (!config.apiKey) throw new Error("missing_api_key");
    this.provider = config.baseURL.includes("api.groq.com") ? "groq" : "openai_compatible";
    this.model = config.model;
    this.transport = transport ?? new OpenAIChatTransport(config);
    this.telemetry = {
      called: false, provider: this.provider, model: this.model, mode: this.mode,
      fallbackUsed: false, fallbackReason: null as string | null, totalLatencyMs: 0,
      requestCount: 0, lastErrorCode: null as string | null, promptVersion: AGENT_SYSTEM_PROMPT_VERSION,
      intent: emptyDiagnostic(), explanation: emptyDiagnostic(),
    };
  }

  private async structured<T>(
    operation: "intent" | "explanation",
    input: Parameters<LanguageModelTransport["complete"]>[0],
    validate: (content: string | null) => T,
  ) {
    const diagnostic = this.telemetry[operation];
    let lastError: unknown;
    let retryCount = 0;
    let repairCount = 0;
    let repairNextRequest = false;
    while (true) {
      const started = Date.now();
      diagnostic.called = true;
      diagnostic.attemptCount += 1;
      this.telemetry.called = true;
      this.telemetry.requestCount += 1;
      try {
        const request = repairNextRequest
          ? { ...input, messages: repairMessages(input, diagnostic) }
          : input;
        repairNextRequest = false;
        const result = await this.transport.complete(request);
        diagnostic.responseCount += 1;
        diagnostic.httpStatuses.push(result.status);
        diagnostic.rateLimits.push(result.rateLimit);
        addUsage(diagnostic.usage, result.usage);
        if (this.config.debug) diagnostic.rawOutputPreview = safeOutputPreview(result.content);
        const value = validate(result.content);
        diagnostic.schemaValidationAttemptCount += 1;
        diagnostic.schemaValidationSuccessCount += 1;
        diagnostic.succeeded = true;
        diagnostic.schemaValidationPassed = true;
        diagnostic.failureStage = null;
        diagnostic.providerErrorType = null;
        diagnostic.providerErrorCode = null;
        this.telemetry.lastErrorCode = null;
        this.telemetry.totalLatencyMs += Date.now() - started;
        return value;
      } catch (error) {
        this.telemetry.totalLatencyMs += Date.now() - started;
        const details = providerError(error);
        if (error instanceof StructuredOutputError) {
          if (["schema_validation", "domain_validation", "safety"].includes(error.stage)) {
            diagnostic.schemaValidationAttemptCount += 1;
          }
          if (["domain_validation", "safety"].includes(error.stage)) {
            diagnostic.schemaValidationSuccessCount += 1;
          }
        } else {
          if (details.status !== null) diagnostic.httpStatuses.push(details.status);
          diagnostic.rateLimits.push(details.rateLimit);
        }
        diagnostic.failureStage = details.stage;
        diagnostic.providerErrorType = details.type;
        diagnostic.providerErrorCode = details.code;
        if (error instanceof StructuredOutputError) diagnostic.validationIssues = error.issues;
        this.telemetry.lastErrorCode = details.code;
        lastError = error;
        const repairable = error instanceof StructuredOutputError
          && (error.stage === "schema_validation" || error.stage === "domain_validation");
        if (repairable && repairCount < 1) {
          repairCount += 1;
          diagnostic.repairAttempted = true;
          repairNextRequest = true;
          continue;
        }
        if (!details.retryable || retryCount >= this.config.maxRetries) break;
        retryCount += 1;
        diagnostic.retryAttempted = true;
        const wait = retryWait({
          status: details.status, rateLimit: details.rateLimit,
          retryNumber: retryCount, random: this.runtime.random,
        });
        diagnostic.waits.push({ ...wait, attempt: diagnostic.attemptCount });
        if (wait.waitMs > 0) {
          await this.runtime.sleep(wait.waitMs);
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error("provider_error");
  }

  async parseIntent({ message, now }: { message: string; now: Date }) {
    const parsed = await this.structured("intent", {
      maxTokens: 700,
      responseFormat: intentResponseFormat,
      messages: [
        {
          role: "system",
          content: `${AGENT_SYSTEM_PROMPT}\nToday is ${now.toISOString().slice(0, 10)}. Classify the request and extract trip facts only. Preserve origin-to-destination order. Use null for every unknown field. bookingDate means a booking date explicitly stated by the user; otherwise null. arriveBy must be HH:MM. Extract money as amount, currency and total/per-traveler scope without conversion. missingFields may contain only origin, destination, travelDate, tripPurpose, budgetAmount and travelers. Do not calculate or decide policy.`,
        },
        { role: "user", content: message },
      ],
    }, validateIntent);
    const required = {
      origin: parsed.origin, destination: parsed.destination, travelDate: parsed.travelDate,
      tripPurpose: parsed.tripPurpose, budgetAmount: parsed.budgetAmount, travelers: parsed.travelers,
    };
    const missingFields = Object.entries(required).filter(([, value]) => value === null).map(([field]) => field);
    return languageModelIntentSchema.parse({
      ...parsed,
      missingFields,
      needsClarification: parsed.intent === "trip_planning" && missingFields.length > 0,
    });
  }

  async explainDecision(input: Parameters<LanguageModelProvider["explainDecision"]>[0]) {
    const facts = JSON.stringify({
      decision: input.policyDecision,
      recommendation: {
        label: input.option.label, cost: input.option.cost, durationMin: input.option.durationMin,
        emissionKg: input.option.emissionKg, reason: input.option.reason, tradeoff: input.option.tradeoff,
      },
      alternatives: input.alternatives.map(({ label, cost, durationMin, emissionKg, policyStatus }) => ({
        label, cost, durationMin, emissionKg, policyStatus,
      })),
      evidence: input.citations.map(({ citationId, policyId, version, section, chunkText }) => ({
        citationId, policyId, version, section, chunkText,
      })),
    });
    const allowed = new Set(input.citations.map((item) => item.citationId));
    return this.structured("explanation", {
      maxTokens: 450,
      responseFormat: explanationResponseFormat,
      messages: [
        {
          role: "system",
          content: `${AGENT_SYSTEM_PROMPT}\nExplain the supplied deterministic result in two or three concise sentences. Return the exact deterministic decision and only supplied citation IDs. Do not introduce any number absent from the supplied JSON.`,
        },
        { role: "user", content: facts },
      ],
    }, (content) => {
      const result = validateExplanation(content);
      if (result.decision !== input.policyDecision) throw new StructuredOutputError("safety", [], "decision_conflict");
      if (!result.citationIds.every((id) => allowed.has(id))) throw new StructuredOutputError("safety", [], "invented_citation");
      if (!groundedNumbers(result.answer, facts)) throw new StructuredOutputError("safety", [], "ungrounded_number");
      return result;
    });
  }
}

export function createLanguageModelProvider(
  env: Record<string, string | undefined> = process.env,
  transport?: LanguageModelTransport,
  runtime?: LanguageModelProviderRuntime,
): LanguageModelProvider {
  const config = readLanguageModelConfig(env);
  if (config.mode !== "live") return new MockLanguageModelProvider({ model: config.model });
  if (!config.apiKey) return new MockLanguageModelProvider({ model: config.model, fallbackReason: "missing_api_key" });
  return new OpenAICompatibleLanguageModelProvider(config, transport, runtime);
}
