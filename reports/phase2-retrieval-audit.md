# CarbonPilot Phase 2 Retrieval Audit

Date: 2026-08-23  
Baseline: `reports/agent-evals/phase1-after.json`  
Scope: 60 approved, human-verified synthetic evaluation cases

## Executive summary

- Citation/retrieval failures: **35 cases**.
- Cases with a non-retrieval failure: **0**.
- The 35 cases are: CP-001–CP-025, CP-032–CP-034, CP-051–CP-056, and CP-059.
- No clear conflict was found between the approved expectations and the current knowledge documents. Every expected document version and section exists in `data/knowledge/*.md`.
- The main defect is architectural: policy retrieval runs before deterministic tools, uses a broad itinerary query, retrieves one semantically ranked chunk per document, and then citation assembly discards most of those hits while always adding methodology/approval documents. It therefore cannot reliably cite the exact rule that produced the decision.

## Current data flow

The current orchestration query is:

`{origin} to {destination}; {purpose}; advance booking, rail, cabin, budget, emissions and approval`

For each requested policy document, the orchestrator asks the hybrid retriever for only its top chunk. After tools execute, `citationsForOption` filters those pre-decision hits. It always includes CP-KB-006 and CP-KB-007, includes CP-KB-002 only for train, and does not systematically select CP-KB-004 or CP-KB-005. The deterministic policy decision is therefore not the source of citation selection.

`taskCompletionRate` is the proportion of cases where `completed === true` **and** the case has no classified failure of any kind. A correct policy result with one citation mismatch is consequently not counted as complete.

## Failure groups

### 1. Correct document theme, wrong section

Representative cases: CP-001, CP-002, CP-011, CP-013, CP-022, CP-023, CP-024.

| Case | Expected citation | Actual citation | Candidate selected by current query | Root cause | Recommended change |
|---|---|---|---|---|---|
| CP-001 | CP-KB-002 / `Rule RF-01: When rail is the default recommendation` | CP-KB-002 / `Example A: Rail preferred` | Example A ranks above RF-01 for the broad route query | Section text and examples compete without rule priority | Extract `RF-01` metadata and perform exact rule lookup before semantic ranking |
| CP-002 | CP-KB-002 / `Rule RF-01…` | CP-KB-002 / `Door-to-door time` | Door-to-door explanatory section | The query contains travel-time terms but not the evaluated rule ID | Add required evidence ID `RF-01` to the policy result |
| CP-013 | CP-KB-002 / `Rule RF-01…` | CP-KB-002 / `Rule RF-03: Rail is not automatically preferred` | RF-03 | Semantic similarity cannot distinguish the positive rail-first condition from its negation | Exact rule match must outrank semantic similarity |
| CP-023 | CP-KB-003 / `Rule CC-01: Flights under 12 hours` | CP-KB-003 / `Carbon considerations` | Carbon considerations | The generic query includes emissions and cabin but omits `CC-01` and the under-12-hour predicate | Map the cabin decision to `CC-01` and fetch by rule ID |
| CP-024 | CP-KB-003 / `Rule CC-01…` | CP-KB-003 / `Carbon considerations` | Carbon considerations / AP-02 | Same as CP-023, plus approval section ambiguity | Map cabin result to CC-01 and strict route to AP-01 |

### 2. Missing decisive rules

Representative cases: CP-001–CP-015, CP-016–CP-025, CP-032–CP-034.

- Compliant cases omit `AB-01` and `CB-01`; rail cases often omit `RF-01`; internal cases omit `Virtual-meeting consideration`.
- Short-lead cases return the `Intercontinental` classification section instead of `AB-02`.
- Budget boundary/pass cases do not return `CB-01` or `CB-02`.
- Review/exception cases do not consistently return `AP-01`.

Root cause: the policy engine currently records only triggered failures. It does not expose the evidence IDs for applicable rules that passed, and citation selection is disconnected from evaluated inputs.

Recommended locations: `domain/policy/evaluate-agent-policy.ts` for `requiredEvidenceIds`; `agent/orchestrator.ts` for post-decision evidence resolution.

### 3. Too many irrelevant policy chunks

Representative cases: CP-001–CP-015 and CP-051–CP-059.

Typical actual citations include CP-KB-006 `Review required` or `AP-02`, plus CP-KB-007 `EM-02`, `EM-04`, or `Strategy-impact reporting`, even when the decision is a standard compliant trip. These chunks are topically related but do not establish the evaluated policy outcome.

Root cause: CP-KB-006 and CP-KB-007 are unconditionally added by citation assembly. Supplemental evidence is neither limited by policy applicability nor deduplicated by section/rule.

Recommended change: select decisive evidence first, then allow at most a small number of supplemental chunks whose document/domain is explicitly relevant. Record rejected chunks and rejection reasons in retrieval trace.

### 4. Query lacks policy trigger conditions

Representative cases: CP-016–CP-025.

The current query names broad domains but omits evaluated facts such as:

- `noticeDays < requiredDays`;
- `flight selected while rail <= 270 minutes`;
- `business/first and flight duration < 720 minutes`;
- `optionCost > remainingFinancialBudget`;
- `optionEmissionsKg > remainingCarbonBudgetKg`.

This causes classification, examples, and general explanation sections to outrank the governing clauses. The post-tool retrieval query should include rule IDs and structured predicates, not only the original request.

### 5. Rule/document metadata missing from the index

All indexed chunks currently expose only `policyId`, title, version, section, source path, tags, and a positional hash. Rule identifiers such as RF-01, CC-01, AB-02, CB-04, AP-01, and EM-05 are present only inside heading strings. There is no `ruleId`, domain, effective status, stable section ID, or canonical citation ID field.

Recommended change: heading/rule-level chunking with explicit metadata and stable IDs derived from document version plus rule/section identity.

### 6. Citation ID construction and normalization

The current citation ID is reconstructed at retrieval time from a lowercased heading slug. This is deterministic for unchanged headings but is not stored as canonical index metadata and cannot be resolved by rule ID. Expected evaluation citations use the tuple `(documentId, section, version)`, so the heading must remain exact.

Recommended change: persist canonical `chunkId` and `citationId`; return the exact stored section title and version.

### 7. Chunk granularity

Current documents are heading-split first, which is directionally correct, but long sections can still be split by character position. Positional subchunks can move after text edits and lose rule identity. Examples and background sections also compete equally with normative rules.

Recommended change: make Markdown heading/rule sections the primary citation unit; split an oversized section only at paragraph/list boundaries and derive stable child IDs from a paragraph identity rather than raw character offsets.

## Golden/knowledge conflict review

No blocking conflict was found. Notable interpretation choices that should be encoded explicitly rather than treated as conflicts:

- Air chosen over feasible rail expects RF-01 plus AP-01 in the approved set, although RF-02 also describes that behavior. The policy engine can cite RF-01 as the feasibility predicate and AP-01 as the approval route while retaining RF-02 as optional explanatory evidence.
- Standard compliant cases expect financial-budget evidence but generally omit a separate carbon-budget citation. Returning both budget rules is policy-valid, but supplemental evidence should remain limited to preserve precision.
- Missing/stale budget data expects CB-04 and does not require AP-01; AP-01 may be supplemental but is not decisive.

No Golden data or knowledge document is modified as part of this audit.

## Implementation recommendation

1. Extend index metadata and regenerate a stable rule-aware index.
2. Add `requiredEvidenceIds` and structured decision reasons to deterministic policy output.
3. Resolve those IDs exactly after tools execute.
4. Use semantic retrieval only for limited supplemental context.
5. Deduplicate by rule/section and reject unsupported topical matches.
6. Return `insufficient_evidence` when a required evidence ID cannot be resolved.
7. Keep full candidate/selection/rejection detail in a debug trace, separate from user-facing citations.
