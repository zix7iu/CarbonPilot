import { languageModelRateLimitSchema, type LanguageModelRateLimit } from "./contracts";

const RATE_LIMIT_HEADERS = {
  retryAfter: "retry-after",
  limitRequests: "x-ratelimit-limit-requests",
  remainingRequests: "x-ratelimit-remaining-requests",
  resetRequests: "x-ratelimit-reset-requests",
  limitTokens: "x-ratelimit-limit-tokens",
  remainingTokens: "x-ratelimit-remaining-tokens",
  resetTokens: "x-ratelimit-reset-tokens",
} as const;

type HeaderSource = Headers | { get(name: string): string | null } | Record<string, string | undefined> | null | undefined;

function readHeader(headers: HeaderSource, name: string) {
  if (!headers) return null;
  if ("get" in headers && typeof headers.get === "function") return headers.get(name);
  const record = headers as Record<string, string | undefined>;
  return record[name] ?? record[name.toLowerCase()] ?? null;
}

function parseNonNegativeInteger(value: string | null) {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
}

export function parseDurationMs(value: string | null) {
  if (value === null || value.trim() === "") return null;
  const normalized = value.trim().toLowerCase();
  if (/^\d+(?:\.\d+)?$/.test(normalized)) return Math.max(0, Math.ceil(Number(normalized) * 1_000));
  let total = 0;
  let matched = false;
  for (const match of normalized.matchAll(/(\d+(?:\.\d+)?)\s*(ms|h|m|s)/g)) {
    matched = true;
    const amount = Number(match[1]);
    total += amount * (match[2] === "h" ? 3_600_000 : match[2] === "m" ? 60_000 : match[2] === "s" ? 1_000 : 1);
  }
  return matched ? Math.max(0, Math.ceil(total)) : null;
}

function parseRetryAfterMs(value: string | null, nowMs: number) {
  if (value === null || value.trim() === "") return null;
  if (/^\d+(?:\.\d+)?$/.test(value.trim())) return Math.max(0, Math.ceil(Number(value) * 1_000));
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - nowMs) : null;
}

export function parseRateLimitHeaders(headers: HeaderSource, nowMs = Date.now()): LanguageModelRateLimit {
  return languageModelRateLimitSchema.parse({
    retryAfterMs: parseRetryAfterMs(readHeader(headers, RATE_LIMIT_HEADERS.retryAfter), nowMs),
    limitRequests: parseNonNegativeInteger(readHeader(headers, RATE_LIMIT_HEADERS.limitRequests)),
    remainingRequests: parseNonNegativeInteger(readHeader(headers, RATE_LIMIT_HEADERS.remainingRequests)),
    resetRequestsMs: parseDurationMs(readHeader(headers, RATE_LIMIT_HEADERS.resetRequests)),
    limitTokens: parseNonNegativeInteger(readHeader(headers, RATE_LIMIT_HEADERS.limitTokens)),
    remainingTokens: parseNonNegativeInteger(readHeader(headers, RATE_LIMIT_HEADERS.remainingTokens)),
    resetTokensMs: parseDurationMs(readHeader(headers, RATE_LIMIT_HEADERS.resetTokens)),
  });
}

export function emptyRateLimit(): LanguageModelRateLimit {
  return languageModelRateLimitSchema.parse({
    retryAfterMs: null, limitRequests: null, remainingRequests: null, resetRequestsMs: null,
    limitTokens: null, remainingTokens: null, resetTokensMs: null,
  });
}

export function retryWait(input: {
  status: number | null; rateLimit: LanguageModelRateLimit; retryNumber: number; random?: () => number;
}) {
  const random = input.random ?? Math.random;
  const jitterMs = Math.floor(Math.max(0, Math.min(1, random())) * 250);
  if (input.status === 429 && input.rateLimit.retryAfterMs !== null) {
    return { reason: "retry_after" as const, waitMs: input.rateLimit.retryAfterMs + jitterMs };
  }
  if (input.status === 429 && input.rateLimit.remainingTokens === 0 && input.rateLimit.resetTokensMs !== null) {
    return { reason: "token_reset" as const, waitMs: input.rateLimit.resetTokensMs + jitterMs };
  }
  const base = Math.min(30_000, 1_000 * (2 ** Math.max(0, input.retryNumber - 1)));
  return {
    reason: input.status !== null && input.status >= 500 ? "server_retry" as const : "exponential_backoff" as const,
    waitMs: base + jitterMs,
  };
}

export function proactiveWait(input: {
  rateLimit: LanguageModelRateLimit | null; estimatedNextTokens: number; minimumDelayMs: number; random?: () => number;
}) {
  const random = input.random ?? Math.random;
  const jitterMs = Math.floor(Math.max(0, Math.min(1, random())) * 250);
  const rate = input.rateLimit;
  if (rate && rate.remainingTokens !== null && rate.remainingTokens < input.estimatedNextTokens && rate.resetTokensMs !== null) {
    return { reason: "token_reset" as const, waitMs: rate.resetTokensMs + jitterMs };
  }
  if (rate && rate.remainingRequests !== null && rate.remainingRequests <= 1 && rate.resetRequestsMs !== null) {
    return { reason: "request_reset" as const, waitMs: rate.resetRequestsMs + jitterMs };
  }
  return { reason: "minimum_interval" as const, waitMs: input.minimumDelayMs };
}
