import { randomUUID } from "node:crypto";
import { z } from "zod";
import policyIndexJson from "@/data/knowledge-index.json";
import { retrieveDecisionEvidence, retrievePolicyEvidence } from "@/domain/knowledge/retrieve-policy-evidence";
import { policyIndexSchema, retrievalHitSchema, type RetrievalResult } from "@/domain/knowledge/schemas";
import { tripIntentSchema } from "@/lib/schemas";
import { deterministicParseIntent, EMPLOYEES } from "@/lib/trip-engine";
import type { Employee, TravelOption, TripIntent } from "@/lib/types";
import { evaluateAgentPolicy, type AgentPolicyDecision } from "@/domain/policy/evaluate-agent-policy";
import { createDefaultToolProvider, type ToolProvider } from "./tool-providers";
import type { LanguageModelTelemetry } from "./language-model/contracts";
import {
  AGENT_PROMPT_VERSION,
  agentRunSchema,
  agentToolCallSchema,
  partialTripIntentSchema,
  type AgentRun,
  type AgentStatus,
  type AgentToolCall,
  type IntentField,
  type PartialTripIntent,
} from "./contracts";
import { transitionAgentStatus } from "./state-machine";
import { classifyRequest, requestClassificationOutputSchema } from "./request-classifier";

const policyIndex = policyIndexSchema.parse(policyIndexJson);
const orchestratorInputSchema = z.object({
  input: z.string().trim().min(1).max(800),
  employee: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    businessUnit: z.string().min(1),
    role: z.string().min(1),
    annualBudgetKg: z.number().positive(),
    usedKg: z.number().nonnegative(),
    committedKg: z.number().nonnegative(),
  }).default(EMPLOYEES[0]),
  now: z.iso.datetime().default(() => new Date().toISOString()),
  limits: z.object({
    maxSteps: z.number().int().min(7).max(12).default(8),
    timeoutMs: z.number().int().min(100).max(30_000).default(12_000),
    maxToolRetries: z.number().int().min(0).max(2).default(1),
  }).default({ maxSteps: 8, timeoutMs: 12_000, maxToolRetries: 1 }),
});

const explanationResultSchema = z.object({
  explanation: z.string().min(1).max(800),
  mode: z.enum(["openai", "deterministic_fallback"]),
});

export interface AgentDependencies {
  languageModel?: LanguageModelTelemetry;
  parseIntent?: (input: string, now: Date) => Promise<PartialTripIntent>;
  policyRetriever?: (query: string, policyIds: string[]) => Promise<RetrievalResult["hits"]>;
  retrievePolicies?: (query: string, policyIds: string[]) => Promise<RetrievalResult["hits"]>;
  travelOptionProvider?: ToolProvider["travelOptionProvider"];
  budgetProvider?: ToolProvider["budgetProvider"];
  emissionsCalculator?: ToolProvider["emissionsCalculator"];
  clock?: ToolProvider["clock"];
  toolProviderKind?: ToolProvider["kind"];
  generateOptions?: (intent: TripIntent, employee: Employee, now: Date) => Promise<TravelOption[]>;
  explainRecommendation?: (input: {
    option: TravelOption;
    alternatives: TravelOption[];
    citations: RetrievalResult["hits"];
    fallbackExplanation: string;
  }) => Promise<z.output<typeof explanationResultSchema>>;
  createRunId?: () => string;
}

const POLICY_DOCUMENTS = ["CP-KB-002", "CP-KB-003", "CP-KB-004", "CP-KB-005", "CP-KB-006", "CP-KB-007"];

function knowledgeVersion() {
  return [...new Set(policyIndex.chunks.map((chunk) => `${chunk.policyId}@${chunk.version}`))].sort().join("|");
}

function defaultParseIntent(input: string, now: Date): Promise<PartialTripIntent> {
  const parsed = deterministicParseIntent(input, now);
  return Promise.resolve(partialTripIntentSchema.parse({ ...parsed, source: "deterministic_fallback" }));
}

function defaultRetrievePolicies(query: string, policyIds: string[]) {
  const hits = policyIds.flatMap((policyId) => retrievePolicyEvidence({
    query: `${policyId} ${query}`,
    topK: 1,
    minScore: 0.12,
    index: policyIndex,
  }).hits);
  return Promise.resolve(retrievalHitSchema.array().parse(hits));
}

function missingFields(intent: PartialTripIntent): IntentField[] {
  return (["origin", "destination", "departureDate", "purpose", "budget", "travelers"] as const)
    .filter((field) => intent[field] === null);
}

function clarificationFor(field: IntentField) {
  const questions: Record<IntentField, string> = {
    origin: "Where will the trip start?",
    destination: "What is the destination?",
    departureDate: "What is the departure date?",
    arriveBy: "What time do you need to arrive by?",
    purpose: "What is the business purpose of the trip?",
    budget: "What is the total trip budget?",
    travelers: "How many travelers are included?",
  };
  return questions[field];
}

function relevantPolicyIds(intent: PartialTripIntent) {
  return intent.purpose === "Internal" || intent.purpose === "Enablement"
    ? ["CP-KB-001", ...POLICY_DOCUMENTS]
    : POLICY_DOCUMENTS;
}

function findPolicyConflict(hits: RetrievalResult["hits"]): string | null {
  const versionsByPolicy = new Map<string, Set<string>>();
  for (const hit of hits) {
    const versions = versionsByPolicy.get(hit.policyId) ?? new Set<string>();
    versions.add(hit.version);
    versionsByPolicy.set(hit.policyId, versions);
  }
  const conflict = [...versionsByPolicy.entries()].find(([, versions]) => versions.size > 1);
  return conflict ? `Conflicting knowledge versions retrieved for ${conflict[0]}: ${[...conflict[1]].join(", ")}.` : null;
}

function fallbackExplanation(option: TravelOption, citations: RetrievalResult["hits"]) {
  const references = citations.map((citation) => `${citation.policyId} v${citation.version}, ${citation.section}`).join("; ");
  return `${option.label} ranks first because ${option.reason} It costs $${option.cost.toLocaleString("en-US")}, takes ${option.durationMin} minutes door to door, and produces ${option.emissionKg} kg CO₂e. Policy evidence: ${references}. Main trade-off: ${option.tradeoff}`;
}

function serializeError(error: unknown) {
  return error instanceof Error ? error.message.slice(0, 300) : "Unknown tool error";
}

export async function runTravelAgent(
  rawInput: z.input<typeof orchestratorInputSchema>,
  dependencies: AgentDependencies = {},
): Promise<AgentRun> {
  const input = orchestratorInputSchema.parse(rawInput);
  const startedAt = Date.now();
  let status: AgentStatus = "RECEIVED";
  const steps: AgentRun["steps"] = [{ sequence: 1, status, timestamp: new Date().toISOString(), note: "Agent run received." }];
  const toolCalls: AgentToolCall[] = [];
  let parsedIntent: PartialTripIntent | null = null;
  let missing: IntentField[] = [];
  let retrievedPolicies: RetrievalResult["hits"] = [];
  let citations: RetrievalResult["hits"] = [];
  let recommendation: AgentRun["recommendation"] = null;
  let policyDecision: AgentPolicyDecision | null = null;
  let retrievalTrace: AgentRun["retrievalTrace"] = null;
  let executionStatus: AgentRun["executionStatus"] = "SUCCESS";
  let escalationReason: string | null = null;
  let confidence = 0;
  const currentStatus = (): AgentStatus => status;

  const remainingMs = () => input.limits.timeoutMs - (Date.now() - startedAt);
  const advance = (next: AgentStatus, note: string) => {
    if (steps.length >= input.limits.maxSteps) throw new Error(`Agent exceeded the ${input.limits.maxSteps}-step limit.`);
    const step = transitionAgentStatus({ current: status, next, sequence: steps.length + 1, timestamp: new Date().toISOString(), note });
    status = next;
    steps.push(step);
  };
  const escalate = (reason: string) => {
    escalationReason = reason;
    if (currentStatus() !== "ESCALATED" && currentStatus() !== "NEEDS_CLARIFICATION" && currentStatus() !== "READY_TO_SUBMIT") {
      advance("ESCALATED", reason);
    }
  };
  const runWithTimeout = async <T,>(operation: Promise<T>, timeoutMs: number): Promise<T> => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error("Tool call timed out.")), timeoutMs);
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  };

  async function executeTool<T>(options: {
    toolName: AgentToolCall["toolName"];
    provider: AgentToolCall["provider"];
    callInput: Record<string, unknown>;
    operation: () => Promise<T>;
    output: (value: T) => Record<string, unknown>;
  }): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= input.limits.maxToolRetries + 1; attempt += 1) {
      const availableMs = remainingMs();
      if (availableMs <= 0) throw new Error(`Agent exceeded the ${input.limits.timeoutMs} ms timeout.`);
      const callStarted = Date.now();
      const startedAtIso = new Date().toISOString();
      try {
        const value = await runWithTimeout(options.operation(), availableMs);
        toolCalls.push(agentToolCallSchema.parse({
          toolCallId: `${options.toolName}-${toolCalls.length + 1}`,
          toolName: options.toolName,
          provider: options.provider,
          status: "completed",
          attempt,
          startedAt: startedAtIso,
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - callStarted,
          input: options.callInput,
          output: options.output(value),
          error: null,
        }));
        return value;
      } catch (error) {
        lastError = error;
        toolCalls.push(agentToolCallSchema.parse({
          toolCallId: `${options.toolName}-${toolCalls.length + 1}`,
          toolName: options.toolName,
          provider: options.provider,
          status: "failed",
          attempt,
          startedAt: startedAtIso,
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - callStarted,
          input: options.callInput,
          output: null,
          error: serializeError(error),
        }));
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Tool execution failed.");
  }

  try {
    const classification = await executeTool({
      toolName: "classify_request",
      provider: "deterministic",
      callInput: { input: input.input },
      operation: () => Promise.resolve(classifyRequest({ input: input.input })),
      output: (value) => requestClassificationOutputSchema.parse(value),
    });

    if (classification.scope === "out_of_scope") {
      confidence = 0.98;
      escalate(`Out of scope: ${classification.reason}`);
      return agentRunSchema.parse({
        runId: dependencies.createRunId?.() ?? randomUUID(), status, input: input.input, parsedIntent, missingFields: missing,
        clarificationQuestions: [], retrievedPolicies, toolCalls, steps, recommendation, citations,
        confidence, escalationReason, policyDecision, executionStatus, languageModel: dependencies.languageModel ?? null, promptVersion: AGENT_PROMPT_VERSION, knowledgeVersion: knowledgeVersion(),
      });
    }

    if (classification.scope === "policy_question") {
      retrievedPolicies = await executeTool({
        toolName: "retrieve_policy",
        provider: "local_rag",
        callInput: { query: input.input, policyIds: [] },
        operation: () => (dependencies.policyRetriever ?? dependencies.retrievePolicies)
          ? (dependencies.policyRetriever ?? dependencies.retrievePolicies)!(input.input, [])
          : Promise.resolve(retrievePolicyEvidence({ query: input.input, topK: 3, minScore: 0.42, index: policyIndex }).hits),
        output: (value) => ({ hits: retrievalHitSchema.array().parse(value) }),
      });
      retrievedPolicies = retrievalHitSchema.array().parse(retrievedPolicies);
      citations = retrievedPolicies;
      confidence = retrievedPolicies.length ? 0.7 : 0.92;
      escalate(retrievedPolicies.length
        ? "Policy evidence was retrieved for an informational question; no trip compliance conclusion was generated."
        : "Knowledge not found; no policy conclusion was generated.");
      return agentRunSchema.parse({
        runId: dependencies.createRunId?.() ?? randomUUID(), status, input: input.input, parsedIntent, missingFields: missing,
        clarificationQuestions: [], retrievedPolicies, toolCalls, steps, recommendation, citations,
        confidence, escalationReason, policyDecision, executionStatus, languageModel: dependencies.languageModel ?? null, promptVersion: AGENT_PROMPT_VERSION, knowledgeVersion: knowledgeVersion(),
      });
    }

    parsedIntent = await executeTool({
      toolName: "parse_trip_intent",
      provider: dependencies.parseIntent ? "openai" : "deterministic",
      callInput: { input: input.input, now: input.now },
      operation: () => (dependencies.parseIntent ?? defaultParseIntent)(input.input, new Date(input.now)),
      output: (value) => partialTripIntentSchema.parse(value),
    });
    parsedIntent = partialTripIntentSchema.parse(parsedIntent);
    if (dependencies.parseIntent && parsedIntent.source === "deterministic_fallback") executionStatus = "FALLBACK";
    missing = missingFields(parsedIntent);
    confidence = parsedIntent.source === "llm" ? 0.9 : 0.82;
    advance("INTENT_PARSED", `Parsed intent with ${parsedIntent.source}.`);

    if (missing.length) {
      confidence = Number((confidence * ((6 - missing.length) / 6)).toFixed(2));
      advance("NEEDS_CLARIFICATION", `Missing required fields: ${missing.join(", ")}.`);
      return agentRunSchema.parse({
        runId: dependencies.createRunId?.() ?? randomUUID(), status, input: input.input, parsedIntent, missingFields: missing,
        clarificationQuestions: missing.map(clarificationFor), retrievedPolicies, toolCalls, steps, recommendation, citations,
        confidence, escalationReason, policyDecision, executionStatus, languageModel: dependencies.languageModel ?? null, promptVersion: AGENT_PROMPT_VERSION, knowledgeVersion: knowledgeVersion(),
      });
    }

    advance("READY", "All required trip fields are available.");
    const query = `${parsedIntent.origin} to ${parsedIntent.destination}; ${parsedIntent.purpose}; advance booking, rail, cabin, budget, emissions and approval`;
    const requestedPolicyIds = relevantPolicyIds(parsedIntent);
    retrievedPolicies = await executeTool({
      toolName: "retrieve_policy",
      provider: "local_rag",
      callInput: { query, policyIds: requestedPolicyIds },
      operation: () => (dependencies.policyRetriever ?? dependencies.retrievePolicies ?? defaultRetrievePolicies)(query, requestedPolicyIds),
      output: (value) => ({ hits: retrievalHitSchema.array().parse(value) }),
    });
    retrievedPolicies = retrievalHitSchema.array().parse(retrievedPolicies);
    advance("POLICY_RETRIEVED", `Retrieved ${retrievedPolicies.length} versioned policy chunks.`);

    if (!retrievedPolicies.length) {
      escalate("Insufficient policy evidence; no compliance conclusion was generated.");
    } else {
      const policyConflict = findPolicyConflict(retrievedPolicies);
      if (policyConflict) escalate(policyConflict);
    }
    if (currentStatus() === "ESCALATED") throw new Error(escalationReason ?? "Policy retrieval escalated.");

    const completeIntent = tripIntentSchema.parse({ ...parsedIntent, arriveBy: parsedIntent.arriveBy ?? "23:59" }) as TripIntent;
    const defaultTools = createDefaultToolProvider(new Date(input.now));
    const optionProvider = dependencies.travelOptionProvider ?? (dependencies.generateOptions
      ? async (intent: TripIntent, employee: Employee, now: Date) => {
          const options = await dependencies.generateOptions!(intent, employee, now);
          const route = (await defaultTools.travelOptionProvider(intent, employee, now));
          return { ...route, options };
        }
      : defaultTools.travelOptionProvider);
    const toolBundle = await executeTool({
      toolName: "generate_travel_options",
      provider: dependencies.toolProviderKind === "evaluation_fixture" ? "fixture" : "deterministic",
      callInput: { intent: completeIntent, employeeId: input.employee.id, now: input.now },
      operation: async () => {
        const runNow = (dependencies.clock ?? defaultTools.clock)();
        const travel = await optionProvider(completeIntent, input.employee, runNow);
        const budget = await (dependencies.budgetProvider ?? defaultTools.budgetProvider)(completeIntent, input.employee, runNow);
        if (!travel.options.length) throw new Error("No feasible deterministic travel option was generated.");
        const effectivePreferredMode = parsedIntent?.preferredMode ?? travel.preferredMode;
        const effectiveCabinClass = parsedIntent?.cabinClass ?? travel.cabinClass;
        const preferred = ((completeIntent.purpose === "Internal" || completeIntent.purpose === "Enablement") && parsedIntent?.preferredMode === null
          ? travel.options.find((candidate) => candidate.mode === "virtual")
          : undefined) ?? travel.options.find((candidate) =>
          effectivePreferredMode === "train" ? candidate.mode === "train"
            : effectivePreferredMode === "virtual" ? candidate.mode === "virtual"
              : effectivePreferredMode === "flight" ? candidate.mode === (effectiveCabinClass === "business" || effectiveCabinClass === "first" ? "business" : "economy")
                : false,
        ) ?? travel.options[0];
        const emissions = await (dependencies.emissionsCalculator ?? defaultTools.emissionsCalculator)({ optionId: preferred.id, distanceKm: travel.distanceKm, mode: preferred.mode, travelers: completeIntent.travelers, suppliedEmissionsKg: preferred.emissionKg });
        const updated = { ...preferred, emissionKg: emissions.emissionsKg };
        const selectedMode = updated.mode === "economy" || updated.mode === "business" ? "flight" : updated.mode;
        const decision = evaluateAgentPolicy({
          requestDate: runNow.toISOString().slice(0, 10), departureDate: completeIntent.departureDate,
          regionType: travel.regionType, purpose: completeIntent.purpose,
          preferredMode: effectivePreferredMode, selectedMode,
          cabinClass: effectiveCabinClass ?? (updated.mode === "business" ? "business" : updated.mode === "economy" ? "economy" : null),
          optionCost: updated.cost, optionEmissionsKg: updated.emissionKg,
          railDoorToDoorMinutes: travel.railDoorToDoorMinutes, flightDurationMinutes: travel.flightDurationMinutes,
          ...budget,
        });
        const status: TravelOption["policyStatus"] = decision.policyOutcome === "COMPLIANT" ? "Compliant" : decision.policyOutcome === "EXCEPTION_REQUIRED" ? "Exception" : "Review";
        const checks = decision.reasons.map((reason) => ({
          ruleId: reason.policyId, policyId: reason.policyId, version: reason.version, matchedRule: reason.matchedRule, reason: reason.reason,
          label: reason.policyId, status: reason.outcome === "EXCEPTION_REQUIRED" ? "Exception" as const : reason.outcome === "COMPLIANT" ? "Compliant" as const : "Review" as const, detail: reason.reason,
        }));
        const selected = { ...updated, policyStatus: status, policyChecks: checks };
        return { travel, budget, emissions, decision, options: [selected, ...travel.options.filter((item) => item.id !== selected.id)] };
      },
      output: (value) => ({ travel: value.travel, budget: value.budget, emissions: value.emissions, policyDecision: value.decision, options: value.options }),
    });
    const options = toolBundle.options;
    policyDecision = toolBundle.decision;
    if (!options.length) throw new Error("No feasible deterministic travel option was generated.");
    advance("TOOLS_EXECUTED", `Generated and ranked ${options.length} deterministic options.`);

    const option = options[0];
    const decisionEvidence = retrieveDecisionEvidence({
      query: `${input.input}; ${policyDecision.requiredEvidenceIds.join(" ")}`,
      requiredEvidenceIds: policyDecision.requiredEvidenceIds,
      triggeredRuleIds: policyDecision.triggeredRuleIds,
      supplementalLimit: 0,
      index: policyIndex,
    });
    citations = decisionEvidence.hits;
    retrievalTrace = {
      ...decisionEvidence.trace,
      selectedCitationIds: citations.map((citation) => citation.citationId),
      missingEvidenceIds: decisionEvidence.missingEvidenceIds,
    };
    if (decisionEvidence.status === "insufficient_evidence" || !citations.length) {
      escalate(`Insufficient evidence for deterministic rules: ${decisionEvidence.missingEvidenceIds.join(", ") || "no supporting chunks"}.`);
      throw new Error(escalationReason ?? "Missing policy citation.");
    }

    const deterministicExplanation = fallbackExplanation(option, citations);
    const explanation = await executeTool({
      toolName: "explain_recommendation",
      provider: dependencies.explainRecommendation ? "openai" : "deterministic",
      callInput: {
        optionId: option.id,
        calculatedFacts: { cost: option.cost, durationMin: option.durationMin, emissionKg: option.emissionKg, policyStatus: option.policyStatus },
        citationIds: citations.map((citation) => citation.citationId),
      },
      operation: () => dependencies.explainRecommendation
        ? dependencies.explainRecommendation({ option, alternatives: options.slice(1), citations, fallbackExplanation: deterministicExplanation })
        : Promise.resolve({ explanation: deterministicExplanation, mode: "deterministic_fallback" as const }),
      output: (value) => explanationResultSchema.parse(value),
    });
    const validatedExplanation = explanationResultSchema.parse(explanation);
    if (dependencies.explainRecommendation && validatedExplanation.mode === "deterministic_fallback") executionStatus = "FALLBACK";
    recommendation = {
      option,
      explanation: validatedExplanation.explanation,
      explanationMode: validatedExplanation.mode,
      decision: option.policyStatus === "Compliant" ? "standard_submission" : "human_review",
    };
    const averageEvidenceScore = citations.reduce((total, citation) => total + citation.score, 0) / citations.length;
    confidence = Number((confidence * (0.7 + 0.3 * averageEvidenceScore)).toFixed(2));
    advance("RECOMMENDATION_CREATED", "Created an explanation grounded in calculated facts and versioned citations.");

    if (option.policyStatus === "Compliant") {
      advance("READY_TO_SUBMIT", "The recommended option is ready for the standard human submission step.");
    } else {
      const triggered = option.policyChecks.filter((check) => check.status !== "Compliant").map((check) => `${check.policyId}: ${check.reason}`);
      escalate(`Human review required because ${triggered.join("; ") || `the option is ${option.policyStatus}`}.`);
    }
  } catch (error) {
    if (/timed out|timeout/i.test(serializeError(error))) executionStatus = "TIMEOUT";
    else if (toolCalls.some((call) => call.status === "failed")) executionStatus = "TOOL_ERROR";
    if (currentStatus() !== "ESCALATED" && currentStatus() !== "NEEDS_CLARIFICATION" && currentStatus() !== "READY_TO_SUBMIT") {
      escalate(`Agent stopped after a failed step: ${serializeError(error)}`);
    }
  }

  return agentRunSchema.parse({
    runId: dependencies.createRunId?.() ?? randomUUID(), status, input: input.input, parsedIntent, missingFields: missing,
    clarificationQuestions: missing.map(clarificationFor), retrievedPolicies, toolCalls, steps, recommendation, citations,
    confidence, escalationReason, policyDecision, retrievalTrace, executionStatus, languageModel: dependencies.languageModel ?? null, promptVersion: AGENT_PROMPT_VERSION, knowledgeVersion: knowledgeVersion(),
  });
}
