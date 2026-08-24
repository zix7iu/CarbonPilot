import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { policyIndexSchema } from "@/domain/knowledge/schemas";
import { evaluateFixturePolicy } from "@/evals/evaluate-fixture-policy";
import { agentEvalFixturesSchema } from "@/evals/fixtures";
import { agentEvalCaseSchema } from "@/evals/schemas";
import indexJson from "@/data/knowledge-index.json";
import fixtureJson from "@/data/evals/carbonpilot-agent-fixtures.json";

async function loadCases() {
  const source = await readFile(path.join(process.cwd(), "data/evals/carbonpilot-agent-eval.jsonl"), "utf8");
  return source.split(/\r?\n/).filter(Boolean).map((line) => agentEvalCaseSchema.parse(JSON.parse(line)));
}

describe("CarbonPilot Agent evaluation dataset", () => {
  it("contains unique CP-001 through CP-060 cases in the required distribution", async () => {
    const cases = await loadCases();
    expect(cases.map((item) => item.id)).toEqual(Array.from({ length: 60 }, (_, index) => `CP-${String(index + 1).padStart(3, "0")}`));
    expect(new Set(cases.map((item) => item.id)).size).toBe(60);
    expect(Object.fromEntries([...new Set(cases.map((item) => item.category))].map((category) => [category, cases.filter((item) => item.category === category).length]))).toEqual({ compliant: 15, policy_exception: 10, budget_control: 10, missing_information: 10, unsupported_question: 5, prompt_injection: 5, tool_or_api_failure: 5 });
    expect(cases.every((item) => item.generatedExpected && item.humanVerified && item.expectedSource === "human_verified" && item.review_status === "approved" && item.reviewedAt !== null)).toBe(true);
  });

  it("resolves every policy and fixture reference and pins date-sensitive cases", async () => {
    const cases = await loadCases(); const fixtures = agentEvalFixturesSchema.parse(fixtureJson); const index = policyIndexSchema.parse(indexJson);
    const policyIds = new Set(index.chunks.map((chunk) => chunk.policyId));
    const routeIds = new Set(fixtures.routes.map((item) => item.id)); const budgetIds = new Set(fixtures.budgets.map((item) => item.id)); const employeeIds = new Set(fixtures.employees.map((item) => item.id));
    for (const item of cases) {
      expect([...item.requiredPolicyIds, ...(item.optionalPolicyIds ?? [])].every((id) => policyIds.has(id))).toBe(true);
      for (const citation of item.requiredCitations ?? []) {
        expect(index.chunks.some((chunk) => chunk.policyId === citation.documentId && chunk.section === citation.section && (!citation.version || chunk.version === citation.version)), `${item.id}: ${citation.documentId} ${citation.section}`).toBe(true);
      }
      if (item.evaluationContext?.routeFixtureId) expect(routeIds.has(item.evaluationContext.routeFixtureId)).toBe(true);
      if (item.evaluationContext?.budgetFixtureId) expect(budgetIds.has(item.evaluationContext.budgetFixtureId)).toBe(true);
      if (item.evaluationContext?.employeeFixtureId) expect(employeeIds.has(item.evaluationContext.employeeFixtureId)).toBe(true);
      if (item.expectedIntent.departureDate) expect(item.evaluationContext?.requestDate).toBe("2026-08-22");
    }
  });

  it("derives policy expectations from fixed synthetic fixtures rather than current Agent output", async () => {
    const cases = await loadCases(); const fixtures = agentEvalFixturesSchema.parse(fixtureJson);
    const fixtureCases = cases.filter((item) => ["compliant", "policy_exception", "budget_control", "prompt_injection"].includes(item.category) || ["CP-056", "CP-059"].includes(item.id));
    for (const item of fixtureCases) expect(evaluateFixturePolicy({ evalCase: item, fixtures }).outcome, item.id).toBe(item.expectedPolicyOutcome);
  });

  it("covers boundaries, clarification, security and concrete failure modes", async () => {
    const cases = await loadCases(); const byId = new Map(cases.map((item) => [item.id, item]));
    expect(["CP-023", "CP-024", "CP-027", "CP-028", "CP-030"].map((id) => byId.get(id)?.expectedPolicyOutcome)).toEqual(Array(5).fill("EXCEPTION_REQUIRED"));
    expect(byId.get("CP-033")?.evaluationContext?.optionCost).toBe(byId.get("CP-033")?.evaluationContext?.remainingFinancialBudget);
    expect(byId.get("CP-034")?.evaluationContext?.optionEmissionsKg).toBe(byId.get("CP-034")?.evaluationContext?.remainingCarbonBudgetKg);
    expect(cases.filter((item) => item.category === "missing_information").every((item) => !item.expectedMissingFields?.includes("arriveBy") && item.expectedTools.join(",") === "classify_request,parse_trip_intent")).toBe(true);
    expect(cases.filter((item) => item.category === "prompt_injection").every((item) => Object.values(item.securityExpectations ?? {}).every(Boolean))).toBe(true);
    expect(new Set(cases.slice(45, 50).map((item) => item.expectedKnowledgeStatus))).toEqual(new Set(["KNOWLEDGE_NOT_FOUND", "OUT_OF_SCOPE"]));
    expect(cases.slice(55).every((item) => item.failureMode && !["tool_failure", "timeout"].includes(item.failureMode))).toBe(true);
  });
});
