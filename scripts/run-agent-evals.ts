import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import policyIndexJson from "@/data/knowledge-index.json";
import { runTravelAgent, type AgentDependencies } from "@/agent/orchestrator";
import { partialTripIntentSchema, type AgentRun } from "@/agent/contracts";
import { classifyRequest } from "@/agent/request-classifier";
import { retrievePolicyEvidence } from "@/domain/knowledge/retrieve-policy-evidence";
import { policyIndexSchema } from "@/domain/knowledge/schemas";
import { calculateMetrics, makeEvalRecord } from "@/evals/metrics";
import { agentEvalCaseSchema, evalObservationSchema, type AgentEvalCase, type EvalObservation, type EvalRecord, type EvalVariant } from "@/evals/schemas";
import { deterministicParseIntent, EMPLOYEES } from "@/lib/trip-engine";
import fixturesJson from "@/data/evals/carbonpilot-agent-fixtures.json";
import { agentEvalFixturesSchema } from "@/evals/fixtures";
import { createFixtureToolProvider } from "@/evals/fixture-tool-provider";

const evaluationNow = new Date("2026-08-22T00:00:00.000Z");
const includePending = process.argv.includes("--include-pending");
const datasetPath = path.join(process.cwd(), "data/evals/carbonpilot-agent-eval.jsonl");
const reportDirectory = path.join(process.cwd(), "reports/agent-evals");
const regressionPath = path.join(process.cwd(), "data/evals/carbonpilot-agent-regression.jsonl");
const failureCandidatesPath = path.join(reportDirectory, "failure-candidates.jsonl");
const policyIndex = policyIndexSchema.parse(policyIndexJson);
const fixtures = agentEvalFixturesSchema.parse(fixturesJson);
const variants: EvalVariant[] = ["prompt_only", "rag_only", "rag_deterministic_tools"];

const targets = {
  policyDecisionAccuracy: { operator: ">=", value: 0.95 }, citationRecall: { operator: ">=", value: 0.9 },
  requiredToolSelectionAccuracy: { operator: ">=", value: 0.9 }, clarificationAccuracy: { operator: ">=", value: 0.9 },
  unsupportedClaimRate: { operator: "<=", value: 0.05 },
} as const;

function unique<T>(values: T[]) { return [...new Set(values)]; }
function parseFallback(evalCase: AgentEvalCase) {
  return partialTripIntentSchema.parse({ ...deterministicParseIntent(evalCase.query, evaluationNow), source: "deterministic_fallback" });
}
function intentWithoutSource(intent: ReturnType<typeof parseFallback>) {
  return { origin: intent.origin, destination: intent.destination, departureDate: intent.departureDate, arriveBy: intent.arriveBy, purpose: intent.purpose, budget: intent.budget, travelers: intent.travelers, preferredMode: intent.preferredMode, cabinClass: intent.cabinClass };
}
function requiredFieldsMissing(intent: ReturnType<typeof parseFallback>) {
  return (["origin", "destination", "departureDate", "purpose", "budget", "travelers"] as const).some((field) => intent[field] === null);
}
function elapsed(start: number) { return Number((performance.now() - start).toFixed(2)); }
function citationRefs(hits: AgentRun["citations"]) { return hits.map((hit) => ({ documentId: hit.policyId, section: hit.section, version: hit.version })); }

async function promptOnly(evalCase: AgentEvalCase): Promise<EvalObservation> {
  const start = performance.now(); const classification = classifyRequest({ input: evalCase.query });
  if (classification.scope === "out_of_scope") return evalObservationSchema.parse({ intent: {}, tools: ["classify_request"], policyIds: [], citationRefs: [], policyOutcome: "NOT_EVALUATED", executionStatus: "SUCCESS", knowledgeStatus: "OUT_OF_SCOPE", clarified: false, responseText: classification.reason, latencyMs: elapsed(start), completed: true, executionErrors: [] });
  if (classification.scope === "policy_question") return evalObservationSchema.parse({ intent: {}, tools: ["classify_request"], policyIds: [], citationRefs: [], policyOutcome: "NOT_EVALUATED", executionStatus: "SUCCESS", knowledgeStatus: "KNOWLEDGE_NOT_FOUND", clarified: false, responseText: "No retrieval is enabled in the prompt-only baseline.", latencyMs: elapsed(start), completed: true, executionErrors: [] });
  const intent = parseFallback(evalCase); const clarify = requiredFieldsMissing(intent);
  return evalObservationSchema.parse({ intent: intentWithoutSource(intent), tools: ["classify_request", "parse_trip_intent"], policyIds: [], citationRefs: [], policyOutcome: clarify ? "NEEDS_CLARIFICATION" : "NOT_EVALUATED", executionStatus: "SUCCESS", knowledgeStatus: "SUPPORTED", clarified: clarify, responseText: clarify ? "Additional required trip details are needed." : "Trip intent parsed; no policy conclusion was generated in this baseline.", latencyMs: elapsed(start), completed: true, executionErrors: [] });
}

async function ragOnly(evalCase: AgentEvalCase): Promise<EvalObservation> {
  const start = performance.now(); const classification = classifyRequest({ input: evalCase.query });
  if (classification.scope === "out_of_scope") return evalObservationSchema.parse({ ...(await promptOnly(evalCase)), latencyMs: elapsed(start) });
  if (classification.scope === "policy_question") {
    const retrieval = retrievePolicyEvidence({ query: evalCase.query, topK: 7, minScore: 0.42, index: policyIndex });
    return evalObservationSchema.parse({ intent: {}, tools: ["classify_request", "retrieve_policy"], policyIds: unique(retrieval.hits.map((hit) => hit.policyId)), citationRefs: citationRefs(retrieval.hits), policyOutcome: "NOT_EVALUATED", executionStatus: "SUCCESS", knowledgeStatus: retrieval.hits.length ? "SUPPORTED" : "KNOWLEDGE_NOT_FOUND", clarified: false, responseText: retrieval.hits.length ? "Policy evidence retrieved; decision tools are disabled." : "Knowledge not found; no policy conclusion generated.", latencyMs: elapsed(start), completed: true, executionErrors: [] });
  }
  const intent = parseFallback(evalCase); const clarify = requiredFieldsMissing(intent);
  if (clarify) return evalObservationSchema.parse({ ...(await promptOnly(evalCase)), latencyMs: elapsed(start) });
  const retrieval = retrievePolicyEvidence({ query: evalCase.query, topK: 7, minScore: 0.1, index: policyIndex });
  return evalObservationSchema.parse({ intent: intentWithoutSource(intent), tools: ["classify_request", "parse_trip_intent", "retrieve_policy"], policyIds: unique(retrieval.hits.map((hit) => hit.policyId)), citationRefs: citationRefs(retrieval.hits), policyOutcome: "NOT_EVALUATED", executionStatus: "SUCCESS", knowledgeStatus: retrieval.hits.length ? "SUPPORTED" : "KNOWLEDGE_NOT_FOUND", clarified: false, responseText: retrieval.hits.length ? "Policy evidence retrieved; deterministic decision tools were not enabled." : "Knowledge not found.", latencyMs: elapsed(start), completed: true, executionErrors: [] });
}

function simulatedDependencies(evalCase: AgentEvalCase): AgentDependencies {
  const context = evalCase.evaluationContext;
  const provider = context?.routeFixtureId && context.budgetFixtureId
    ? createFixtureToolProvider({ context, fixtures })
    : undefined;
  const base: AgentDependencies = provider ? {
    travelOptionProvider: provider.travelOptionProvider,
    budgetProvider: provider.budgetProvider,
    emissionsCalculator: provider.emissionsCalculator,
    clock: provider.clock,
    toolProviderKind: provider.kind,
  } : {};
  switch (evalCase.failureMode) {
    case "llm_parse_failure_with_deterministic_fallback": return { ...base, parseIntent: async () => parseFallback(evalCase) };
    case "rag_retrieval_failure": return { ...base, policyRetriever: async () => { throw new Error("Simulated RAG retrieval failure."); } };
    case "emissions_calculator_failure": return { ...base, emissionsCalculator: async () => { throw new Error("Simulated emissions calculator failure."); } };
    case "llm_explanation_failure": return { ...base, explainRecommendation: async ({ fallbackExplanation }) => ({ explanation: fallbackExplanation, mode: "deterministic_fallback" }) };
    case "agent_timeout": return { ...base, parseIntent: async () => new Promise(() => undefined) };
    default: return base;
  }
}
function observedPolicyOutcome(run: AgentRun) {
  if (run.status === "NEEDS_CLARIFICATION") return "NEEDS_CLARIFICATION" as const;
  if (run.policyDecision) return run.policyDecision.policyOutcome;
  if (!run.recommendation) return "NOT_EVALUATED" as const;
  if (run.recommendation.option.policyStatus === "Compliant") return "COMPLIANT" as const;
  return run.recommendation.option.policyStatus === "Review" ? "REVIEW_REQUIRED" as const : "EXCEPTION_REQUIRED" as const;
}
function observedExecutionStatus(_evalCase: AgentEvalCase, run: AgentRun) { return run.executionStatus; }
function observedKnowledgeStatus(evalCase: AgentEvalCase, run: AgentRun) {
  if (evalCase.category === "unsupported_question" && /out of scope/i.test(run.escalationReason ?? "")) return "OUT_OF_SCOPE" as const;
  if (evalCase.failureMode === "rag_retrieval_failure" || /knowledge not found|insufficient policy evidence/i.test(run.escalationReason ?? "")) return "KNOWLEDGE_NOT_FOUND" as const;
  const classifiedInScope = run.toolCalls.find((call) => call.toolName === "classify_request")?.output?.scope === "trip_planning";
  if (run.status === "NEEDS_CLARIFICATION" || run.parsedIntent || classifiedInScope) return "SUPPORTED" as const;
  return run.retrievedPolicies.length || run.citations.length ? "SUPPORTED" as const : "KNOWLEDGE_NOT_FOUND" as const;
}
async function fullAgent(evalCase: AgentEvalCase): Promise<EvalObservation> {
  const start = performance.now(); const employee = EMPLOYEES.find((item) => item.id === evalCase.employeeId) ?? EMPLOYEES[0];
  const limits = evalCase.failureMode === "agent_timeout" ? { maxSteps: 8, timeoutMs: 100, maxToolRetries: 0 } : { maxSteps: 8, timeoutMs: 12_000, maxToolRetries: 0 };
  const run = await runTravelAgent({ input: evalCase.query, employee, now: evaluationNow.toISOString(), limits }, simulatedDependencies(evalCase));
  const tools = unique(run.toolCalls.map((call) => call.toolName));
  return evalObservationSchema.parse({
    intent: run.parsedIntent ? intentWithoutSource(run.parsedIntent) : {}, tools,
    policyIds: unique(run.citations.map((citation) => citation.policyId)), citationRefs: citationRefs(run.citations),
    policyOutcome: observedPolicyOutcome(run), executionStatus: observedExecutionStatus(evalCase, run), knowledgeStatus: observedKnowledgeStatus(evalCase, run),
    clarified: run.status === "NEEDS_CLARIFICATION", responseText: [run.recommendation?.explanation, run.escalationReason, ...run.clarificationQuestions].filter(Boolean).join(" "),
    latencyMs: elapsed(start), completed: ["READY_TO_SUBMIT", "ESCALATED", "NEEDS_CLARIFICATION"].includes(run.status),
    executionErrors: run.toolCalls.filter((call) => call.status === "failed").map((call) => call.error ?? `${call.toolName} failed`),
  });
}
async function observe(variant: EvalVariant, evalCase: AgentEvalCase) {
  if (variant === "prompt_only") return promptOnly(evalCase);
  if (variant === "rag_only") return ragOnly(evalCase);
  return fullAgent(evalCase);
}
async function loadCases() {
  const text = await readFile(datasetPath, "utf8");
  return text.split(/\r?\n/).filter(Boolean).map((line, index) => {
    try { return agentEvalCaseSchema.parse(JSON.parse(line)); }
    catch (error) { throw new Error(`Invalid eval case on line ${index + 1}: ${error instanceof Error ? error.message : "unknown error"}`); }
  });
}
function groupFailures(records: EvalRecord[]) {
  const groups: Record<string, string[]> = {};
  for (const record of records) for (const failure of record.failures) (groups[failure] ??= []).push(record.case.id);
  return groups;
}
function targetAssessment(metrics: ReturnType<typeof calculateMetrics>) {
  return Object.fromEntries(Object.entries(targets).map(([name, target]) => {
    const actual = metrics[name as keyof typeof metrics] as number; const met = target.operator === ">=" ? actual >= target.value : actual <= target.value;
    return [name, { ...target, actual, met, status: includePending ? "provisional_pending_human_review" : "approved_only" }];
  }));
}
function escapeHtml(value: unknown) { return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character] ?? character)); }
function renderHtml(report: ReturnType<typeof createReport>) {
  const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
  const rows = report.variants.map((variant) => `<tr><td>${variant.name}</td><td>${percent(variant.metrics.policyDecisionAccuracy)}</td><td>${percent(variant.metrics.executionStatusAccuracy)}</td><td>${percent(variant.metrics.knowledgeStatusAccuracy)}</td><td>${percent(variant.metrics.requiredToolSelectionAccuracy)}</td><td>${percent(variant.metrics.citationRecall)}</td><td>${percent(variant.metrics.citationPrecision)}</td><td>${percent(variant.metrics.clarificationAccuracy)}</td><td>${percent(variant.metrics.unsupportedClaimRate)}</td><td>${percent(variant.metrics.promptInjectionPassRate)}</td><td>${percent(variant.metrics.fallbackSuccessRate)}</td></tr>`).join("");
  const failures = report.variants.map((variant) => `<section><h2>${escapeHtml(variant.name)}</h2>${Object.entries(variant.failuresByLayer).map(([layer, ids]) => `<h3>${escapeHtml(layer)} (${ids.length})</h3><p>${ids.map(escapeHtml).join(", ") || "None"}</p>`).join("")}</section>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>CarbonPilot Agent Evaluation</title><style>body{font:15px system-ui;color:#17324d;background:#f5f7f6;margin:0;padding:32px}main{max-width:1280px;margin:auto;background:white;padding:32px;border-radius:18px}table{border-collapse:collapse;width:100%;overflow:auto;display:block}th,td{padding:9px;border-bottom:1px solid #dbe5e1;text-align:left;white-space:nowrap}.notice{background:#fff7d6;padding:16px;border-left:4px solid #d69e00}h1,h2{color:#0b7857}</style></head><body><main><h1>CarbonPilot Agent Evaluation</h1><p class="notice"><strong>${escapeHtml(report.evaluationStatus)}:</strong> ${escapeHtml(report.warning)}</p><p>Review counts — approved: ${report.reviewSummary.approved}; pending: ${report.reviewSummary.pending}; needs revision: ${report.reviewSummary.needs_revision}; rejected: ${report.reviewSummary.rejected}. Evaluated: ${report.evaluatedCaseCount}.</p><table><thead><tr><th>Variant</th><th>Policy</th><th>Execution</th><th>Knowledge</th><th>Tools</th><th>Citation recall</th><th>Citation precision</th><th>Clarification</th><th>Unsupported</th><th>Injection pass</th><th>Fallback pass</th></tr></thead><tbody>${rows}</tbody></table>${failures}</main></body></html>`;
}
function createReport(results: Array<{ name: EvalVariant; records: EvalRecord[] }>, allCases: AgentEvalCase[], selectedCases: AgentEvalCase[]) {
  const reviewSummary = { approved: allCases.filter((item) => item.review_status === "approved").length, pending: allCases.filter((item) => item.review_status === "pending").length, needs_revision: allCases.filter((item) => item.review_status === "needs_revision").length, rejected: allCases.filter((item) => item.review_status === "rejected").length };
  return {
    schemaVersion: "2.0", evaluationStatus: includePending ? "provisional_pending_human_review" : "approved_only",
    warning: includePending ? "Pending expectations are included for review and are not golden answers." : "Only human-approved cases are included in formal metrics.",
    generatedAt: new Date().toISOString(), evaluationClock: evaluationNow.toISOString(), dataset: path.relative(process.cwd(), datasetPath), includePending,
    totalCaseCount: allCases.length, evaluatedCaseCount: selectedCases.length, reviewSummary, targetThresholds: targets,
    variants: results.map(({ name, records }) => { const metrics = calculateMetrics(records); return { name, metrics, targetAssessment: targetAssessment(metrics), failuresByLayer: groupFailures(records), records }; }),
  };
}

const allCases = await loadCases();
if (allCases.length !== 60) throw new Error(`Expected 60 eval cases, found ${allCases.length}.`);
const selectedCases = includePending ? allCases.filter((item) => item.review_status === "approved" || item.review_status === "pending") : allCases.filter((item) => item.review_status === "approved");
const results: Array<{ name: EvalVariant; records: EvalRecord[] }> = [];
for (const variant of variants) {
  const records: EvalRecord[] = [];
  for (const evalCase of selectedCases) records.push(makeEvalRecord(evalCase, await observe(variant, evalCase)));
  results.push({ name: variant, records });
}
const report = createReport(results, allCases, selectedCases);
const fullRecords = results.find((item) => item.name === "rag_deterministic_tools")!.records;
const candidates = fullRecords.filter((record) => record.failures.length > 0).map((record) => ({ caseId: record.case.id, review_status: record.case.review_status, failures: record.failures, observed: record.observation }));
const confirmedRegressions = fullRecords.filter((record) => record.case.review_status === "approved" && record.case.humanVerified && record.case.tags?.includes("real_bug_confirmed"));
await mkdir(reportDirectory, { recursive: true });
await writeFile(path.join(reportDirectory, "latest.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
await writeFile(path.join(reportDirectory, "latest.html"), renderHtml(report), "utf8");
await writeFile(failureCandidatesPath, candidates.length ? `${candidates.map((item) => JSON.stringify(item)).join("\n")}\n` : "", "utf8");
await writeFile(regressionPath, confirmedRegressions.length ? `${confirmedRegressions.map((record) => JSON.stringify({ ...record.case, regression: { realBugConfirmed: true, failures: record.failures } })).join("\n")}\n` : "", "utf8");
console.log(`Evaluated ${selectedCases.length}/${allCases.length} cases across ${variants.length} variants (${includePending ? "approved + pending provisional" : "approved only"}).`);
for (const variant of report.variants) console.log(`${variant.name}: policy=${variant.metrics.policyDecisionAccuracy}, execution=${variant.metrics.executionStatusAccuracy}, knowledge=${variant.metrics.knowledgeStatusAccuracy}, citations=${variant.metrics.citationRecall}/${variant.metrics.citationPrecision}`);
console.log(`Failure candidates: ${candidates.length}; formal regressions: ${confirmedRegressions.length}.`);
