import { loadEnvConfig } from "@next/env";
import { createLanguageModelProvider, readLanguageModelConfig } from "@/agent/language-model/provider";

loadEnvConfig(process.cwd());
const config = readLanguageModelConfig();
if (config.mode !== "live") {
  console.log("LLM smoke test skipped: set LLM_MODE=live to enable it.");
  process.exit(0);
}
if (!config.apiKey) throw new Error("LLM smoke test requires server-side OPENAI_API_KEY.");

const provider = createLanguageModelProvider();
try {
  const result = await provider.parseIntent({
    message: "Travel from London to Paris on 2026-10-20 for a customer meeting, budget $500 for 1 traveler.",
    now: new Date("2026-08-23T00:00:00.000Z"),
  });
  console.log(JSON.stringify({
    ok: true, provider: provider.provider, model: provider.model,
    structuredOutput: { intent: result.intent, origin: result.origin, destination: result.destination, travelDate: result.travelDate },
    requestCount: provider.telemetry.requestCount, latencyMs: provider.telemetry.totalLatencyMs,
  }, null, 2));
} catch (error) {
  const status = typeof error === "object" && error && "status" in error && typeof error.status === "number"
    ? error.status
    : null;
  const diagnostic = provider.telemetry.intent.providerErrorCode
    ?? provider.telemetry.lastErrorCode
    ?? (status === 401 ? "authentication_rejected" : `http_${status ?? "provider_error"}`);
  console.error(JSON.stringify({
    ok: false,
    provider: provider.provider,
    model: provider.model,
    status,
    diagnostic,
    providerErrorType: provider.telemetry.intent.providerErrorType,
    requestCount: provider.telemetry.requestCount,
    latencyMs: provider.telemetry.totalLatencyMs,
  }, null, 2));
  process.exitCode = 1;
}
