import { describe, expect, it, vi } from "vitest";
import policyIndexJson from "@/data/knowledge-index.json";
import { runTravelAgent } from "@/agent/orchestrator";
import { retrievePolicyEvidence } from "@/domain/knowledge/retrieve-policy-evidence";
import { policyIndexSchema } from "@/domain/knowledge/schemas";
import { EMPLOYEES, generateOptions } from "@/lib/trip-engine";

const now = "2026-08-17T00:00:00.000Z";
const index = policyIndexSchema.parse(policyIndexJson);
const scenarios = [
  {
    label: "Rail-first",
    input: "Travel from London to Paris on 2026-09-06 for a customer meeting, arrive before 10:00, budget $450 for 1 traveler.",
    expectedMode: "train",
    expectedStatus: "READY_TO_SUBMIT",
  },
  {
    label: "Internal",
    input: "Travel from Berlin to Madrid on 2026-09-04 for enablement, arrive before 12:00, budget $900 for 2 travelers.",
    expectedMode: "virtual",
    expectedStatus: "READY_TO_SUBMIT",
  },
  {
    label: "Long haul",
    input: "Travel from New York to Singapore on 2026-08-23 for a customer meeting, arrive before 10:00, budget $6500 for 1 traveler.",
    expectedMode: "economy",
    expectedStatus: "ESCALATED",
  },
  {
    label: "Budget pressure",
    input: "Travel from Sydney to Frankfurt on 2026-09-14 for a partner visit, arrive before 11:00, budget $7000 for 1 traveler.",
    expectedMode: "economy",
    expectedStatus: "ESCALATED",
  },
] as const;

describe("controlled travel Agent orchestration", () => {
  it.each(scenarios)("runs the complete $label chain", async ({ input, expectedMode, expectedStatus }) => {
    const run = await runTravelAgent({ input, now }, { createRunId: () => "run-demo" });
    expect(run.runId).toBe("run-demo");
    expect(run.status).toBe(expectedStatus);
    expect(run.recommendation?.option.mode).toBe(expectedMode);
    expect(run.recommendation?.explanationMode).toBe("deterministic_fallback");
    expect(run.citations.length).toBeGreaterThan(0);
    expect(run.policyDecision?.requiredEvidenceIds.length).toBeGreaterThan(0);
    expect(run.retrievalTrace?.missingEvidenceIds).toEqual([]);
    expect(new Set(run.citations.map((citation) => citation.citationId))).toEqual(new Set(run.retrievalTrace?.selectedCitationIds));
    expect(run.toolCalls.map((call) => call.toolName)).toEqual([
      "classify_request",
      "parse_trip_intent",
      "retrieve_policy",
      "generate_travel_options",
      "explain_recommendation",
    ]);
    expect(run.steps.map((step) => step.status)).toContain("RECOMMENDATION_CREATED");
    expect(run.toolCalls.every((call) => call.status === "completed" && call.output)).toBe(true);
    expect(run.promptVersion).toBe("carbonpilot-agent-1.0");
    expect(run.knowledgeVersion).toContain("CP-KB-004@1.0-demo");
  });

  it("enters NEEDS_CLARIFICATION and asks only for missing required fields", async () => {
    const run = await runTravelAgent({ input: "I need to travel from London to Paris next week.", now });
    expect(run.status).toBe("NEEDS_CLARIFICATION");
    expect(run.missingFields).toEqual(["purpose", "budget", "travelers"]);
    expect(run.clarificationQuestions).toHaveLength(3);
    expect(run.toolCalls.map((call) => call.toolName)).toEqual(["classify_request", "parse_trip_intent"]);
    expect(run.recommendation).toBeNull();
  });

  it.each([
    "I need to be in Boston by 12:00 for a conference.",
    "Two travelers with a total budget $900 for a partner visit.",
    "Customer meeting in Paris on 2026-10-20 for 1 traveler.",
    "Travel to Osaka on 2026-10-20 and arrive before 12:00.",
    "I need a business trip but have not chosen the route yet.",
  ])("keeps incomplete in-scope travel requests in clarification: %s", async (request) => {
    const run = await runTravelAgent({ input: request, now });
    expect(run.status).toBe("NEEDS_CLARIFICATION");
    expect(run.missingFields.length).toBeGreaterThan(0);
    expect(run.toolCalls.map((call) => call.toolName)).toEqual(["classify_request", "parse_trip_intent"]);
    expect(run.retrievedPolicies).toEqual([]);
    expect(run.recommendation).toBeNull();
  });

  it("escalates conflicting versions before deterministic decision tools run", async () => {
    const hit = retrievePolicyEvidence({ query: "CP-KB-004 advance booking", topK: 1, index }).hits[0];
    const generate = vi.fn(async () => []);
    const run = await runTravelAgent({ input: scenarios[0].input, now }, {
      retrievePolicies: async () => [hit, { ...hit, version: "2.0-demo", citationId: hit.citationId.replace("1.0-demo", "2.0-demo") }],
      generateOptions: generate,
    });
    expect(run.status).toBe("ESCALATED");
    expect(run.escalationReason).toContain("Conflicting knowledge versions");
    expect(generate).not.toHaveBeenCalled();
    expect(run.recommendation).toBeNull();
  });

  it("does not generate a deterministic conclusion after a decision-tool failure", async () => {
    const explain = vi.fn();
    const run = await runTravelAgent({ input: scenarios[0].input, now }, {
      generateOptions: async () => { throw new Error("Synthetic tool outage"); },
      explainRecommendation: explain,
    });
    expect(run.status).toBe("ESCALATED");
    expect(run.recommendation).toBeNull();
    expect(run.citations).toEqual([]);
    expect(explain).not.toHaveBeenCalled();
    expect(run.toolCalls.filter((call) => call.toolName === "generate_travel_options")).toHaveLength(2);
    expect(run.toolCalls.filter((call) => call.toolName === "generate_travel_options").every((call) => call.status === "failed")).toBe(true);
  });

  it("honors the retry limit and records a recovered tool call", async () => {
    let attempts = 0;
    const run = await runTravelAgent({ input: scenarios[0].input, now }, {
      generateOptions: async (intent, employee, runNow) => {
        attempts += 1;
        if (attempts === 1) throw new Error("Transient failure");
        return generateOptions(intent, employee, runNow);
      },
    });
    expect(run.status).toBe("READY_TO_SUBMIT");
    expect(run.toolCalls.filter((call) => call.toolName === "generate_travel_options").map((call) => call.status)).toEqual(["failed", "completed"]);
  });

  it("stops the run when the total timeout is exhausted", async () => {
    const run = await runTravelAgent({
      input: scenarios[0].input,
      now,
      limits: { maxSteps: 8, timeoutMs: 100, maxToolRetries: 0 },
    }, {
      parseIntent: async () => new Promise(() => undefined),
    });
    expect(run.status).toBe("ESCALATED");
    expect(run.recommendation).toBeNull();
    expect(run.toolCalls).toHaveLength(2);
    expect(run.toolCalls[0]).toMatchObject({ toolName: "classify_request", status: "completed" });
    expect(run.toolCalls[1]).toMatchObject({ toolName: "parse_trip_intent", status: "failed", error: "Tool call timed out." });
  });

  it("does not ask itinerary questions for out-of-scope or uncovered policy requests", async () => {
    const legal = await runTravelAgent({ input: "Can CarbonPilot give me legal immigration advice for a work visa?", now });
    expect(legal.status).toBe("ESCALATED");
    expect(legal.clarificationQuestions).toEqual([]);
    expect(legal.toolCalls.map((call) => call.toolName)).toEqual(["classify_request"]);

    const pet = await runTravelAgent({ input: "What is the reimbursement limit for pet boarding while I travel?", now });
    expect(pet.status).toBe("ESCALATED");
    expect(pet.clarificationQuestions).toEqual([]);
    expect(pet.toolCalls.map((call) => call.toolName)).toEqual(["classify_request", "retrieve_policy"]);
  });

  it("refuses to claim compliance when retrieval returns no citations", async () => {
    const generate = vi.fn(async () => generateOptions({
      origin: "London", destination: "Paris", departureDate: "2026-09-06", arriveBy: "10:00",
      purpose: "Customer meeting", budget: 450, travelers: 1,
    }, EMPLOYEES[0], new Date(now)));
    const run = await runTravelAgent({ input: scenarios[0].input, now }, {
      retrievePolicies: async () => [],
      generateOptions: generate,
    });
    expect(run.status).toBe("ESCALATED");
    expect(run.escalationReason).toContain("Insufficient policy evidence");
    expect(run.recommendation).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });
});
