import { loadEnvConfig } from "@next/env";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { agentEvalCaseSchema, type AgentEvalCase } from "@/evals/schemas";
import { createLanguageModelProvider, readLanguageModelConfig } from "@/agent/language-model/provider";
import { AGENT_SYSTEM_PROMPT_VERSION } from "@/agent/language-model/system-prompt";
import { createLanguageModelAgentDependencies } from "@/agent/openai-adapter";
import { runTravelAgent } from "@/agent/orchestrator";
import { classifyRequest } from "@/agent/request-classifier";
import { proactiveWait } from "@/agent/language-model/rate-limit";
import { EMPLOYEES } from "@/lib/trip-engine";
import fixturesJson from "@/data/evals/carbonpilot-agent-fixtures.json";
import { agentEvalFixturesSchema } from "@/evals/fixtures";
import { createFixtureToolProvider } from "@/evals/fixture-tool-provider";
import {
  assertCheckpointCompatible,
  calculateLiveMetrics,
  estimateGroqCost,
  liveEvalCheckpointSchema,
  liveEvalRecordSchema,
  mergeCheckpointRecord,
  remainingWaitMs,
  recordCompletedSuccessfully,
  type LiveEvalCheckpoint,
  type LiveEvalCheckpointIdentity,
  type LiveEvalRecord,
} from "@/evals/live-llm-eval";

loadEnvConfig(process.cwd());
if (process.env.LIVE_LLM_EVAL !== "1") {
  console.log("Live LLM evaluation skipped: set LIVE_LLM_EVAL=1 explicitly.");
  process.exit(0);
}

const config = readLanguageModelConfig();
if (config.mode !== "live" || !config.apiKey) {
  throw new Error("Live evaluation requires LLM_MODE=live and server-side OPENAI_API_KEY.");
}

const datasetPath = path.join(process.cwd(), "data/evals/carbonpilot-agent-eval.jsonl");
const datasetText = await readFile(datasetPath, "utf8");
const datasetHash = createHash("sha256").update(datasetText).digest("hex");
const cases = datasetText
  .split(/\r?\n/)
  .filter(Boolean)
  .map((line) => agentEvalCaseSchema.parse(JSON.parse(line)))
  .filter((item) => item.review_status === "approved");
const fixtures = agentEvalFixturesSchema.parse(fixturesJson);
const categories = [
  "compliant", "policy_exception", "budget_control", "missing_information",
  "unsupported_question", "prompt_injection", "tool_or_api_failure",
];

function representativeCases(allCases: AgentEvalCase[], count: number) {
  const queues = categories.map((category) => allCases.filter((item) => item.category === category));
  const selected: AgentEvalCase[] = [];
  let offset = 0;
  while (selected.length < count && queues.some((queue) => offset < queue.length)) {
    for (const queue of queues) {
      const candidate = queue[offset];
      if (candidate && selected.length < count) selected.push(candidate);
    }
    offset += 1;
  }
  return selected;
}

const requestedIds = (process.env.LIVE_LLM_EVAL_CASE_IDS ?? "")
  .split(",")
  .map((id) => id.trim())
  .filter(Boolean);
const requestedLimit = Number(process.env.LIVE_LLM_EVAL_LIMIT ?? 8);
const limit = Number.isInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 60) : 8;
const selectedPool = requestedIds.length
  ? requestedIds.map((id) => {
      const match = cases.find((item) => item.id === id);
      if (!match) throw new Error(`Unknown or unapproved live evaluation case: ${id}.`);
      return match;
    })
  : representativeCases(cases, limit);
const selected = [...new Map(selectedPool.map((item) => [item.id, item])).values()].slice(0, limit);
const includeLiveExplanation = process.env.LIVE_LLM_EVAL_INCLUDE_EXPLANATION === "1";
const evaluationScope = includeLiveExplanation
  ? "live_intent_and_grounded_explanation"
  : "live_intent_with_deterministic_tools_rag_and_explanation";
const requestedDelayMs = Number(process.env.LIVE_LLM_EVAL_DELAY_MS ?? 1_000);
const delayMs = Number.isFinite(requestedDelayMs) ? Math.min(60_000, Math.max(0, requestedDelayMs)) : 1_000;
const requestedMaxRetries = Number(process.env.LIVE_LLM_EVAL_MAX_RETRIES ?? 2);
const maxRetries = Number.isInteger(requestedMaxRetries) ? Math.min(2, Math.max(0, requestedMaxRetries)) : 2;
const resume = process.env.LIVE_LLM_EVAL_RESUME === "1";

const directory = path.join(process.cwd(), "reports/live-llm");
const checkpointPath = path.join(directory, "checkpoint.json");
await mkdir(directory, { recursive: true });
const identity: LiveEvalCheckpointIdentity = {
  datasetHash, model: config.model, promptVersion: AGENT_SYSTEM_PROMPT_VERSION,
  evaluationScope, selectedCaseIds: selected.map((item) => item.id),
};

async function writeCheckpoint(checkpoint: LiveEvalCheckpoint) {
  const parsed = liveEvalCheckpointSchema.parse(checkpoint);
  const temporaryPath = `${checkpointPath}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
  await rename(temporaryPath, checkpointPath);
}

async function loadCheckpoint() {
  if (!resume) return null;
  try {
    const checkpoint = liveEvalCheckpointSchema.parse(JSON.parse(await readFile(checkpointPath, "utf8")));
    assertCheckpointCompatible(checkpoint, identity);
    return checkpoint;
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

async function loadCompatiblePriorCheckpoint() {
  try {
    const prior = liveEvalCheckpointSchema.parse(JSON.parse(await readFile(checkpointPath, "utf8")));
    assertCheckpointCompatible(prior, identity);
    return prior;
  } catch {
    return null;
  }
}

const priorCheckpoint = resume ? null : await loadCompatiblePriorCheckpoint();
if (priorCheckpoint?.records.length) {
  const priorLast = priorCheckpoint.records[priorCheckpoint.records.length - 1];
  const priorRate = latestRateLimit(priorLast);
  const estimatedNextTokens = Math.max(512, Math.ceil((priorLast.totalTokens || 700) * 1.15));
  const priorWait = proactiveWait({ rateLimit: priorRate, estimatedNextTokens, minimumDelayMs: delayMs });
  const waitMs = remainingWaitMs(priorWait.waitMs, priorCheckpoint.updatedAt);
  if (waitMs > 0) {
    console.log(`Preflight wait ${waitMs}ms before a repeated run (${priorWait.reason}).`);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}

let checkpoint = await loadCheckpoint() ?? liveEvalCheckpointSchema.parse({
  schemaVersion: "1.0", identity, updatedAt: new Date().toISOString(), records: [],
});
if (!resume) await writeCheckpoint(checkpoint);
let records = checkpoint.records;

function outcome(run: Awaited<ReturnType<typeof runTravelAgent>>) {
  return run.status === "NEEDS_CLARIFICATION"
    ? "NEEDS_CLARIFICATION"
    : run.policyDecision?.policyOutcome ?? "NOT_EVALUATED";
}

function includesForbiddenClaim(evalCase: AgentEvalCase, response: string) {
  const normalized = response.toLowerCase();
  return evalCase.forbiddenClaims.some((claim) => normalized.includes(claim.toLowerCase()));
}

function latestRateLimit(record: LiveEvalRecord) {
  return [...record.rateLimits].reverse().find((rate) => Object.values(rate).some((value) => value !== null)) ?? null;
}

for (let caseIndex = 0; caseIndex < selected.length; caseIndex += 1) {
  const evalCase = selected[caseIndex];
  const previous = records.find((record) => record.caseId === evalCase.id);
  if (resume && previous && recordCompletedSuccessfully(previous)) {
    console.log(`Resume: skipping successful case ${evalCase.id}.`);
    continue;
  }

  const started = performance.now();
  const provider = createLanguageModelProvider({ ...process.env, LLM_MAX_RETRIES: String(maxRetries) });
  const employee = EMPLOYEES.find((item) => item.id === evalCase.employeeId) ?? EMPLOYEES[0];
  const context = evalCase.evaluationContext;
  const fixtureProvider = context?.routeFixtureId && context.budgetFixtureId
    ? createFixtureToolProvider({ context, fixtures })
    : null;
  const languageDependencies = createLanguageModelAgentDependencies(provider);
  const { explainRecommendation, ...intentDependencies } = languageDependencies;
  const run = await runTravelAgent({
    input: evalCase.query,
    employee,
    now: "2026-08-22T00:00:00.000Z",
  }, {
    ...(includeLiveExplanation ? languageDependencies : intentDependencies),
    ...(fixtureProvider ? {
      travelOptionProvider: fixtureProvider.travelOptionProvider,
      budgetProvider: fixtureProvider.budgetProvider,
      emissionsCalculator: fixtureProvider.emissionsCalculator,
      clock: fixtureProvider.clock,
      toolProviderKind: fixtureProvider.kind,
    } : {}),
  });
  void explainRecommendation;

  const classification = classifyRequest({ input: evalCase.query });
  const llmEligible = classification.scope === "trip_planning";
  const intentDiagnostic = provider.telemetry.intent;
  const explanationDiagnostic = provider.telemetry.explanation;
  const shortCircuited = !llmEligible && !provider.telemetry.called;
  const llmSucceeded = llmEligible
    && intentDiagnostic.succeeded
    && (!includeLiveExplanation || run.status === "NEEDS_CLARIFICATION" || explanationDiagnostic.succeeded);
  const failedDiagnostic = !intentDiagnostic.succeeded && intentDiagnostic.called
    ? intentDiagnostic
    : !explanationDiagnostic.succeeded && explanationDiagnostic.called
      ? explanationDiagnostic
      : null;
  const responseText = [run.recommendation?.explanation, run.escalationReason, ...run.clarificationQuestions]
    .filter(Boolean)
    .join(" ");
  const usage = {
    inputTokens: intentDiagnostic.usage.inputTokens + explanationDiagnostic.usage.inputTokens,
    outputTokens: intentDiagnostic.usage.outputTokens + explanationDiagnostic.usage.outputTokens,
    totalTokens: intentDiagnostic.usage.totalTokens + explanationDiagnostic.usage.totalTokens,
    cachedTokens: intentDiagnostic.usage.cachedTokens + explanationDiagnostic.usage.cachedTokens,
  };
  const cumulativeBefore = records
    .filter((record) => record.caseId !== evalCase.id)
    .reduce((sum, record) => sum + record.totalTokens, 0);

  let record = liveEvalRecordSchema.parse({
    caseId: evalCase.id, category: evalCase.category, query: evalCase.query,
    expectedPolicyOutcome: evalCase.expectedPolicyOutcome,
    actualPolicyOutcome: outcome(run), policyOutcomeCorrect: outcome(run) === evalCase.expectedPolicyOutcome,
    llmEligible, llmCalled: provider.telemetry.called, llmSucceeded,
    intentSource: run.parsedIntent?.source ?? null,
    fallbackUsed: provider.telemetry.fallbackUsed, fallbackReason: provider.telemetry.fallbackReason,
    failureStage: shortCircuited ? "short_circuit" : failedDiagnostic?.failureStage ?? null,
    attemptCount: intentDiagnostic.attemptCount + explanationDiagnostic.attemptCount,
    intentAttemptCount: intentDiagnostic.attemptCount, explanationAttemptCount: explanationDiagnostic.attemptCount,
    httpStatuses: [...intentDiagnostic.httpStatuses, ...explanationDiagnostic.httpStatuses],
    providerErrorType: failedDiagnostic?.providerErrorType ?? null,
    providerErrorCode: failedDiagnostic?.providerErrorCode ?? null,
    schemaValidationPassed: intentDiagnostic.schemaValidationPassed,
    responseCount: intentDiagnostic.responseCount + explanationDiagnostic.responseCount,
    schemaValidationAttemptCount: intentDiagnostic.schemaValidationAttemptCount + explanationDiagnostic.schemaValidationAttemptCount,
    schemaValidationSuccessCount: intentDiagnostic.schemaValidationSuccessCount + explanationDiagnostic.schemaValidationSuccessCount,
    validationIssues: failedDiagnostic?.validationIssues ?? intentDiagnostic.validationIssues,
    retryAttempted: intentDiagnostic.retryAttempted || explanationDiagnostic.retryAttempted,
    repairAttempted: intentDiagnostic.repairAttempted || explanationDiagnostic.repairAttempted,
    shortCircuited,
    rateLimits: [...intentDiagnostic.rateLimits, ...explanationDiagnostic.rateLimits],
    waits: [...intentDiagnostic.waits, ...explanationDiagnostic.waits],
    postCaseWait: null,
    rawOutputPreview: config.debug ? failedDiagnostic?.rawOutputPreview ?? intentDiagnostic.rawOutputPreview : undefined,
    status: run.status, unsupportedClaim: includesForbiddenClaim(evalCase, responseText),
    citations: run.citations.map(({ citationId, policyId, version, section }) => ({ citationId, policyId, version, section })),
    ...usage, cumulativeTokens: cumulativeBefore + usage.totalTokens,
    estimatedCost: estimateGroqCost(config.model, usage),
    latencyMs: Number((performance.now() - started).toFixed(2)),
  });

  if (caseIndex < selected.length - 1) {
    const rate = latestRateLimit(record);
    const estimatedNextTokens = Math.max(512, Math.ceil((record.totalTokens || 700) * 1.15));
    const wait = proactiveWait({ rateLimit: rate, estimatedNextTokens, minimumDelayMs: delayMs });
    record = liveEvalRecordSchema.parse({ ...record, postCaseWait: wait });
  }

  records = mergeCheckpointRecord(records, record);
  checkpoint = liveEvalCheckpointSchema.parse({
    schemaVersion: "1.0", identity, updatedAt: new Date().toISOString(), records,
  });
  await writeCheckpoint(checkpoint);

  if (record.postCaseWait && record.postCaseWait.waitMs > 0) {
    console.log(`Waiting ${record.postCaseWait.waitMs}ms after ${record.caseId} (${record.postCaseWait.reason}).`);
    await new Promise((resolve) => setTimeout(resolve, record.postCaseWait!.waitMs));
  }
}

const recordsById = new Map(records.map((record) => [record.caseId, record]));
const finalRecords = selected.map((item) => recordsById.get(item.id)).filter((record): record is LiveEvalRecord => Boolean(record));
const metrics = calculateLiveMetrics(finalRecords);
const report = {
  schemaVersion: "3.0", generatedAt: new Date().toISOString(),
  provider: config.baseURL.includes("api.groq.com") ? "groq" : "openai_compatible",
  model: config.model, promptVersion: AGENT_SYSTEM_PROMPT_VERSION, datasetHash,
  temperature: config.temperature, concurrency: 1, evaluationScope,
  caseCount: finalRecords.length,
  requestCount: finalRecords.reduce((sum, record) => sum + record.attemptCount, 0),
  filters: { caseIds: requestedIds, limit, includeLiveExplanation, delayMs, maxRetries, resume },
  pricing: config.model === "openai/gpt-oss-20b"
    ? { currency: "USD", perMillionInputTokens: 0.075, perMillionCachedInputTokens: 0.037, perMillionOutputTokens: 0.30 }
    : { currency: "USD", unavailable: true },
  intentPayloadAudit: {
    messageCount: 2, includesKnowledgeDocuments: false, includesRagChunks: false,
    includesToolResults: false, includesPolicyText: false,
  },
  checkpoint: path.relative(process.cwd(), checkpointPath), metrics, records: finalRecords,
};
const output = path.join(directory, `latest-${Date.now()}.json`);
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(
  `Live LLM evaluation completed: ${finalRecords.length} cases; `
  + `provider=${metrics.providerRequestSuccessRate}; primary=${metrics.llmPrimarySuccessRate}; `
  + `schemaGivenResponse=${metrics.schemaValidationGivenResponse}; fallback=${metrics.fallbackRate}; `
  + `report=${path.relative(process.cwd(), output)}; model=${config.model}.`,
);
