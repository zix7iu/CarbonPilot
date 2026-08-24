import { describe, expect, it } from "vitest";
import { parseDurationMs, parseRateLimitHeaders, proactiveWait, retryWait } from "@/agent/language-model/rate-limit";

describe("rate-limit telemetry and waits", () => {
  it("parses Groq duration and quota headers", () => {
    expect(parseDurationMs("2m59.56s")).toBe(179_560);
    expect(parseDurationMs("7.66s")).toBe(7_660);
    expect(parseRateLimitHeaders(new Headers({
      "retry-after": "3", "x-ratelimit-limit-requests": "30",
      "x-ratelimit-remaining-requests": "4", "x-ratelimit-reset-requests": "2m59.56s",
      "x-ratelimit-limit-tokens": "8000", "x-ratelimit-remaining-tokens": "420",
      "x-ratelimit-reset-tokens": "7.66s",
    }))).toEqual({
      retryAfterMs: 3_000, limitRequests: 30, remainingRequests: 4, resetRequestsMs: 179_560,
      limitTokens: 8_000, remainingTokens: 420, resetTokensMs: 7_660,
    });
  });

  it("prioritizes Retry-After and otherwise uses token reset or exponential backoff", () => {
    const base = parseRateLimitHeaders(new Headers({
      "retry-after": "2", "x-ratelimit-remaining-tokens": "0", "x-ratelimit-reset-tokens": "9s",
    }));
    expect(retryWait({ status: 429, rateLimit: base, retryNumber: 1, random: () => 0 })).toEqual({ reason: "retry_after", waitMs: 2_000 });
    expect(retryWait({ status: 429, rateLimit: { ...base, retryAfterMs: null }, retryNumber: 1, random: () => 0 })).toEqual({ reason: "token_reset", waitMs: 9_000 });
    expect(retryWait({ status: 500, rateLimit: { ...base, retryAfterMs: null, remainingTokens: null }, retryNumber: 2, random: () => 0 })).toEqual({ reason: "server_retry", waitMs: 2_000 });
  });

  it("proactively waits for a depleted token window", () => {
    const rate = parseRateLimitHeaders(new Headers({
      "x-ratelimit-remaining-tokens": "300", "x-ratelimit-reset-tokens": "5s",
      "x-ratelimit-remaining-requests": "20", "x-ratelimit-reset-requests": "1m",
    }));
    expect(proactiveWait({ rateLimit: rate, estimatedNextTokens: 700, minimumDelayMs: 1_000, random: () => 0 }))
      .toEqual({ reason: "token_reset", waitMs: 5_000 });
  });
});
