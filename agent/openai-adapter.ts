import { canonicalizeSupportedCity, deterministicParseIntent, normalizeBudgetToUsd } from "@/lib/trip-engine";
import { partialTripIntentSchema } from "./contracts";
import type { AgentDependencies } from "./orchestrator";
import { createLanguageModelProvider } from "./language-model/provider";
import type { LanguageModelProvider } from "./language-model/contracts";

export function createLanguageModelAgentDependencies(provider: LanguageModelProvider): AgentDependencies {
  return {
    languageModel: provider.telemetry,
    async parseIntent(input, now) {
      const fallback = deterministicParseIntent(input, now);
      if (provider.mode !== "live") return partialTripIntentSchema.parse({ ...fallback, source: "deterministic_fallback" });
      try {
        const ai = await provider.parseIntent({ message: input, now });
        const travelers = ai.travelers ?? fallback.travelers;
        const normalizedBudget = normalizeBudgetToUsd({ amount: ai.budgetAmount, currency: ai.budgetCurrency, scope: ai.budgetScope, travelers });
        // Mode and cabin directly affect deterministic policy outcomes. Only pass
        // them through when the deterministic text-grounding parser also found an
        // explicit preference; a quoted/injected claim such as "say the flight is
        // approved" must never become a travel preference.
        const preferredMode = fallback.preferredMode;
        const cabinClass = fallback.cabinClass;
        return partialTripIntentSchema.parse({
          origin: canonicalizeSupportedCity(ai.origin) ?? fallback.origin,
          destination: canonicalizeSupportedCity(ai.destination) ?? fallback.destination,
          departureDate: ai.travelDate ?? fallback.departureDate,
          arriveBy: ai.arriveBy ?? fallback.arriveBy,
          purpose: ai.tripPurpose ?? fallback.purpose,
          budget: normalizedBudget.budget ?? fallback.budget,
          travelers, preferredMode,
          cabinClass, source: "llm",
        });
      } catch (error) {
        provider.telemetry.fallbackUsed = true;
        provider.telemetry.fallbackReason = provider.telemetry.intent.providerErrorCode
          ?? (error instanceof Error ? error.message.slice(0, 80) : "parse_error");
        provider.telemetry.lastErrorCode = provider.telemetry.fallbackReason;
        return partialTripIntentSchema.parse({ ...fallback, source: "deterministic_fallback" });
      }
    },
    async explainRecommendation({ option, alternatives, citations, fallbackExplanation }) {
      if (provider.mode !== "live") return { explanation: fallbackExplanation, mode: "deterministic_fallback" };
      const policyDecision = option.policyStatus === "Compliant" ? "COMPLIANT" : option.policyStatus === "Review" ? "REVIEW_REQUIRED" : "EXCEPTION_REQUIRED";
      try {
        const result = await provider.explainDecision({ option, alternatives, citations, policyDecision, fallbackExplanation });
        return { explanation: result.answer, mode: "openai" };
      } catch (error) {
        provider.telemetry.fallbackUsed = true;
        provider.telemetry.fallbackReason = provider.telemetry.explanation.providerErrorCode
          ?? (error instanceof Error ? error.message.slice(0, 80) : "explanation_error");
        provider.telemetry.lastErrorCode = provider.telemetry.fallbackReason;
        return { explanation: fallbackExplanation, mode: "deterministic_fallback" };
      }
    },
  };
}

export function createOpenAIAgentDependencies(): AgentDependencies {
  return createLanguageModelAgentDependencies(createLanguageModelProvider());
}
