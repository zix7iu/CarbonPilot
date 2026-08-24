import { describe, expect, it } from "vitest";
import policyIndexJson from "@/data/knowledge-index.json";
import { retrieveDecisionEvidence, retrievePolicyEvidence } from "@/domain/knowledge/retrieve-policy-evidence";
import { policyIndexSchema } from "@/domain/knowledge/schemas";

const index = policyIndexSchema.parse(policyIndexJson);

const expectedQueries = [
  ["What information is required before a final recommendation?", "CP-KB-001"],
  ["In the corporate travel policy overview, what do Compliant, Review required, and Exception required mean?", "CP-KB-001"],
  ["What records must be retained for auditability?", "CP-KB-001"],
  ["When is rail the default recommendation?", "CP-KB-002"],
  ["Can I fly when a viable train is available?", "CP-KB-002"],
  ["Is rail preferred if door-to-door travel takes more than 4.5 hours?", "CP-KB-002"],
  ["Is business class allowed on a flight under 12 hours?", "CP-KB-003"],
  ["Does connection time make business class eligible?", "CP-KB-003"],
  ["What reasons can support a cabin exception?", "CP-KB-003"],
  ["How many days ahead must domestic travel be booked?", "CP-KB-004"],
  ["What is the regional international booking lead time?", "CP-KB-004"],
  ["How early must intercontinental travel be requested?", "CP-KB-004"],
  ["Should lead time be recalculated after a departure date change?", "CP-KB-004"],
  ["What happens when estimated trip cost exceeds the financial budget?", "CP-KB-005"],
  ["What happens if emissions exceed the remaining carbon budget?", "CP-KB-005"],
  ["Can lower cost offset a carbon-budget exceedance?", "CP-KB-005"],
  ["Who reviews a cabin-class exception?", "CP-KB-006"],
  ["Can CarbonPilot approve or reject an exception?", "CP-KB-006"],
  ["What should happen when retrieved policy documents conflict?", "CP-KB-006"],
  ["What is the distance-based emissions formula?", "CP-KB-007"],
  ["How should radiative forcing be recorded?", "CP-KB-007"],
  ["Should rail emissions use passenger-kilometer factors?", "CP-KB-007"],
  ["Does a virtual meeting have zero emissions?", "CP-KB-007"],
  ["How are overlapping strategy impacts handled?", "CP-KB-007"],
] as const;

describe("hybrid policy retrieval", () => {
  it.each(expectedQueries)("retrieves expected evidence for: %s", (query, expectedPolicyId) => {
    const result = retrievePolicyEvidence({ query, topK: 3, index });
    expect(result.status).toBe("ok");
    expect(result.hits.map((hit) => hit.policyId)).toContain(expectedPolicyId);
  });

  it("prioritizes an exact policy document ID", () => {
    const result = retrievePolicyEvidence({ query: "Explain CP-KB-004 Rule AB-01", topK: 3, index });
    expect(result.hits).toHaveLength(3);
    expect(result.hits.every((hit) => hit.policyId === "CP-KB-004")).toBe(true);
    expect(result.hits.every((hit) => hit.matchType === "policy_id" && hit.score >= 0.72)).toBe(true);
  });

  it("returns complete versioned citation fields", () => {
    const result = retrievePolicyEvidence({ query: "rail-first door-to-door limit", topK: 1, index });
    expect(result.hits[0]).toEqual(expect.objectContaining({
      chunkText: expect.any(String),
      policyId: "CP-KB-002",
      title: "Rail-First Travel Policy",
      version: "1.0-demo",
      section: expect.any(String),
      score: expect.any(Number),
      citationId: expect.stringContaining("CP-KB-002@1.0-demo"),
    }));
  });

  it("returns insufficient_evidence for an unsupported policy question", () => {
    const result = retrievePolicyEvidence({ query: "What is the reimbursement limit for pet boarding?", index });
    expect(result).toEqual({
      status: "insufficient_evidence",
      query: "What is the reimbursement limit for pet boarding?",
      hits: [],
    });
  });

  it("rejects invalid query input", () => {
    expect(() => retrievePolicyEvidence({ query: "x", topK: 99, index })).toThrow();
  });

  it.each([
    ["RF-01", "CP-KB-002", "Rule RF-01: When rail is the default recommendation"],
    ["CC-01", "CP-KB-003", "Rule CC-01: Flights under 12 hours"],
    ["AB-02", "CP-KB-004", "Rule AB-02: Short-lead requests"],
    ["CB-02", "CP-KB-005", "Rule CB-02: Carbon budget"],
    ["AP-01", "CP-KB-006", "Rule AP-01: Approval routing"],
    ["EM-05", "CP-KB-007", "Rule EM-05: Virtual meetings"],
  ])("retrieves decisive evidence exactly by rule ID %s", (ruleId, policyId, section) => {
    const result = retrieveDecisionEvidence({ query: "background examples that should not override the rule", requiredEvidenceIds: [ruleId], index });
    expect(result.status).toBe("ok");
    expect(result.hits).toEqual([expect.objectContaining({ ruleId, policyId, section, matchType: "rule_id", score: 1 })]);
  });

  it("prioritizes decisive evidence, deduplicates it, and excludes a semantically related wrong section", () => {
    const result = retrieveDecisionEvidence({
      query: "rail examples and door-to-door background", requiredEvidenceIds: ["RF-01", "RF-01"], triggeredRuleIds: ["RF-01"], index,
    });
    expect(result.hits).toHaveLength(1);
    expect(result.hits[0].section).toBe("Rule RF-01: When rail is the default recommendation");
    expect(result.hits.some((hit) => hit.section === "Example A: Rail preferred")).toBe(false);
    expect(result.trace.candidates.some((candidate) => !candidate.selected && candidate.rejectionReason)).toBe(true);
  });

  it("returns insufficient evidence rather than substituting a topical chunk", () => {
    const result = retrieveDecisionEvidence({ query: "rail policy", requiredEvidenceIds: ["RF-99"], index });
    expect(result.status).toBe("insufficient_evidence");
    expect(result.hits).toEqual([]);
    expect(result.missingEvidenceIds).toEqual(["RF-99"]);
  });
});
