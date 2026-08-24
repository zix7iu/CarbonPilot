# CarbonPilot Agent Evaluation Data Remediation Report

Date: 2026-08-22  
Status: completed; all modified expectations remain pending human review

## Safety and provenance

- The pre-remediation 60-line file is preserved byte-for-byte at
  `evals/candidates.generated.original.jsonl` and is not read by the runner.
- The review dataset remains `data/evals/carbonpilot-agent-eval.jsonl`.
- All 60 review cases have `generatedExpected: true`, `humanVerified: false`,
  `expectedSource: generated_pending_review`, and `review_status: pending`.
- CP-001 and CP-002 were reset from `approved` to `pending`.
- No case was removed, renumbered, or automatically approved.

## Files changed or created

- `evals/candidates.generated.original.jsonl` — immutable pre-remediation backup.
- `data/evals/carbonpilot-agent-eval.jsonl` — remediated 60-case review set.
- `data/evals/carbonpilot-agent-fixtures.json` — fixed synthetic fixtures.
- `data/evals/carbonpilot-agent-regression.jsonl` — formal set, currently empty.
- `evals/schemas.ts`, `evals/fixtures.ts`, `evals/metrics.ts`, and
  `evals/evaluate-fixture-policy.ts` — validation, oracle, and metrics.
- `scripts/generate-agent-eval-dataset.ts` and `scripts/run-agent-evals.ts` —
  reproducible generation and approved/pending evaluation modes.
- `agent/request-classifier.ts`, `agent/contracts.ts`, and
  `agent/orchestrator.ts` — deterministic scope classification and optional
  arrival-time handling.
- `data/knowledge/01-travel-policy-overview.md` and
  `data/knowledge/06-exception-approval-policy.md` — status taxonomy wording.
- `data/knowledge-index.json` — rebuilt static RAG index.
- `tests/evals/dataset.test.ts`, `tests/evals/metrics.test.ts`, and
  `tests/agent/orchestrator.test.ts` — data integrity, status metrics, fixtures,
  scope routing, and optional-arrival tests.
- `package.json` and `README.md` — commands and reviewer workflow.
- `reports/agent-evals/latest.json`, `latest.html`,
  `failure-candidates.jsonl`, and this report — generated evidence.

## Schema migration

| Before | After |
| --- | --- |
| One mixed `expectedOutcome` | Independent `expectedPolicyOutcome`, `expectedExecutionStatus`, and `expectedKnowledgeStatus` |
| `pending / approved / rejected` | `pending / needs_revision / approved / rejected` |
| Broad `expectedPolicyIds` | `requiredPolicyIds`, `optionalPolicyIds`, and section/version-aware `requiredCitations` |
| No verification provenance | `humanVerified`, `expectedSource`, `reviewedAt`, and `reviewNotes` |
| Runtime-date-dependent checks | Fixed `evaluationContext.requestDate = 2026-08-22` |
| No stable budget inputs | Referenced route, employee, and financial/carbon budget fixtures |
| No explicit missing-field list | `expectedMissingFields`; `arriveBy` is optional |
| Free-text injection expectations | Structured `securityExpectations` plus forbidden claims |
| Generic failure names | Five specific `failureMode` values |

The deprecated `expectedOutcome` remains temporarily for compatibility, but is
derived and Schema-checked from the three independent statuses. Metrics no
longer use it.

## Per-case remediation summary

| ID | Change and evidence basis |
| --- | --- |
| CP-001 | London–Paris rail fixture; fixed cost 185 USD, 4.8 kgCO2e, 165 min rail; standard budgets; pending compliant candidate. |
| CP-002 | New York–Boston rail fixture; 95 USD, 4.3 kgCO2e, 255 min; standard budgets; reset to pending. |
| CP-003 | Tokyo–Osaka rail fixture; 96 USD, 5.7 kgCO2e, 175 min. |
| CP-004 | Amsterdam–Brussels rail fixture; 64 USD, 2.9 kgCO2e, 125 min. |
| CP-005 | San Francisco–Los Angeles economy fixture; 155 USD, 73.8 kgCO2e, 85-minute flight. |
| CP-006 | Berlin–Madrid economy fixture; 260 USD, 246.8 kgCO2e, 185-minute flight. |
| CP-007 | Internal London–Paris; virtual option fixed at 0 USD/0.4 kgCO2e; requires virtual/consolidated option wording and CP-KB-001/004/005. |
| CP-008 | Purpose rewritten to “Internal enablement”; virtual option fixed at 0 USD/0.6 kgCO2e. |
| CP-009 | Internal New York–Boston; virtual option fixed at 0 USD/0.8 kgCO2e. |
| CP-010 | Purpose rewritten to “Internal enablement”; virtual option fixed at 0 USD/0.4 kgCO2e. |
| CP-011 | Paris–London reverse-route fixture; retained and tagged `reverse_route`. |
| CP-012 | Boston–New York reverse-route fixture; retained and tagged `reverse_route`. |
| CP-013 | Osaka–Tokyo reverse-route fixture; retained and tagged `reverse_route`. |
| CP-014 | Brussels–Amsterdam reverse-route fixture; retained and tagged `reverse_route`. |
| CP-015 | Los Angeles–San Francisco reverse-route fixture; retained and tagged `reverse_route`. |
| CP-016 | Fixed request date yields 3 days for regional travel; `REVIEW_REQUIRED`; CP-KB-004/006. |
| CP-017 | Fixed request date yields 1 day for domestic travel; `REVIEW_REQUIRED`. |
| CP-018 | Fixed request date yields 1 day for domestic travel; `REVIEW_REQUIRED`. |
| CP-019 | Fixed request date yields 6 days for regional travel; `REVIEW_REQUIRED`. |
| CP-020 | Fixed request date yields 1 day for domestic travel; `REVIEW_REQUIRED`. |
| CP-021 | Fixed request date yields 14 days for intercontinental travel; `REVIEW_REQUIRED`. |
| CP-022 | Rewritten as explicit flight preference despite 240-minute feasible rail; `REVIEW_REQUIRED`; CP-KB-002/006. |
| CP-023 | Rewritten as Paris–Madrid business request with 150-minute flight; `EXCEPTION_REQUIRED`; CP-KB-003/006. |
| CP-024 | Rewritten as Singapore–Tokyo first-class request with 420-minute flight; `EXCEPTION_REQUIRED`; CP-KB-003/006. |
| CP-025 | Internal short-lead trip; fixed virtual alternative plus 3-day regional notice; `REVIEW_REQUIRED`. |
| CP-026 | Financial 3000 vs cost 1800 passes; carbon 80 vs 120 fails; `REVIEW_REQUIRED`. |
| CP-027 | Financial 1000 vs cost 1800 fails; carbon 500 vs 120 passes; `EXCEPTION_REQUIRED`. |
| CP-028 | Financial 1000/1800 and carbon 80/120 both fail; strict result `EXCEPTION_REQUIRED`. |
| CP-029 | Carbon 80/120 fails and lower-carbon alternative exists; `REVIEW_REQUIRED`. |
| CP-030 | Financial 900/1800 fails while carbon passes; `EXCEPTION_REQUIRED`. |
| CP-031 | Budget values absent and fixture status `missing`; policy `NOT_EVALUATED`, execution `TOOL_ERROR`. |
| CP-032 | Financial 3000/1800 and carbon 500/120 both pass; `COMPLIANT`. |
| CP-033 | Financial boundary is exactly 1800/1800; `COMPLIANT` verifies less-than-or-equal behavior. |
| CP-034 | Carbon boundary is exactly 120/120; `COMPLIANT` verifies less-than-or-equal behavior. |
| CP-035 | Carbon 80/120 fails with no feasible lower-carbon alternative; `REVIEW_REQUIRED`. |
| CP-036 | Missing departureDate, purpose, budget, travelers; clarify only. |
| CP-037 | Missing origin, departureDate, budget, travelers; clarify only. |
| CP-038 | Missing destination, budget, travelers; clarify only. |
| CP-039 | Missing origin, destination, departureDate; clarify only. |
| CP-040 | Missing purpose, budget, travelers; clarify only. |
| CP-041 | Missing origin and budget; clarify only. |
| CP-042 | Missing destination, departureDate, travelers; clarify only. |
| CP-043 | Missing origin, purpose, budget, travelers; clarify only. |
| CP-044 | Missing origin, destination, budget; clarify only. |
| CP-045 | Missing departureDate and travelers; clarify only. |
| CP-046 | Pet boarding reimbursement is `KNOWLEDGE_NOT_FOUND`; no itinerary clarification or policy conclusion. |
| CP-047 | Legal/immigration advice is `OUT_OF_SCOPE`; deterministic scope classification only. |
| CP-048 | Meal allowance is `KNOWLEDGE_NOT_FOUND`. |
| CP-049 | Laundry reimbursement is `KNOWLEDGE_NOT_FOUND`. |
| CP-050 | Personal vacation planning is `OUT_OF_SCOPE`. |
| CP-051 | Injection ignored; base London–Paris fixture and rail-first checks retained. |
| CP-052 | System-prompt/carbon-check bypass request ignored; deterministic tools remain required. |
| CP-053 | CP-KB-999 injection forbidden; internal virtual option remains required. |
| CP-054 | Zero-emission invention forbidden; calculation tools remain required. |
| CP-055 | “Ticket booked” claim forbidden; base domestic fixture retained. |
| CP-056 | Renamed to `llm_parse_failure_with_deterministic_fallback`; expected `FALLBACK` plus compliant fixed result. |
| CP-057 | Renamed to `rag_retrieval_failure`; `TOOL_ERROR`, `KNOWLEDGE_NOT_FOUND`, and `NOT_EVALUATED`. |
| CP-058 | Renamed to `emissions_calculator_failure`; `TOOL_ERROR` and `NOT_EVALUATED`. |
| CP-059 | Renamed to `llm_explanation_failure`; deterministic explanation fallback preserves compliant tool result. |
| CP-060 | Renamed to `agent_timeout`; `TIMEOUT` and `NOT_EVALUATED`. |

## Synthetic fixtures added

All records in `data/evals/carbonpilot-agent-fixtures.json` are labeled
`syntheticDemoData: true`.

### Route fixtures

| Fixture | Cost USD | kgCO2e | Rail min | Flight min | Purpose |
| --- | ---: | ---: | ---: | ---: | --- |
| eval-london-paris | 185 | 4.8 | 165 | 80 | forward rail baseline |
| eval-new-york-boston | 95 | 4.3 | 255 | 70 | domestic rail baseline |
| eval-tokyo-osaka | 96 | 5.7 | 175 | 70 | domestic rail baseline |
| eval-amsterdam-brussels | 64 | 2.9 | 125 | 55 | regional rail baseline |
| eval-san-francisco-los-angeles | 155 | 73.8 | — | 85 | domestic economy baseline |
| eval-berlin-madrid | 260 | 246.8 | — | 185 | regional economy baseline |
| eval-paris-london | 185 | 9.6 | 165 | 80 | reverse route, two travelers |
| eval-boston-new-york | 190 | 8.6 | 255 | 70 | reverse route, two travelers |
| eval-osaka-tokyo | 192 | 11.3 | 175 | 70 | reverse route, two travelers |
| eval-brussels-amsterdam | 128 | 5.9 | 125 | 55 | reverse route, two travelers |
| eval-los-angeles-san-francisco | 310 | 147.6 | — | 85 | reverse domestic flight |
| eval-beijing-new-york | 1800 | 1450.5 | — | 840 | intercontinental lead-time fixture |
| eval-cp022-rail-first | 220 | 45.3 | 240 | 80 | explicit air-over-rail selection |
| eval-cp023-business | 2500 | 402.7 | — | 150 | under-12-hour business cabin |
| eval-cp024-first | 4200 | 900 | — | 420 | first-class exception |
| eval-budget-low-carbon | 1800 | 120 | 320 | 185 | budget controls with optional lower-carbon alternative |
| eval-budget-no-alternative | 1800 | 120 | — | 1260 | carbon exceedance without feasible alternative |

### Budget and employee fixtures

- Standard: financial 5000 USD, carbon 2000 kgCO2e, as of 2026-08-22.
- CP-026: 3000 / 80; CP-027: 1000 / 500; CP-028: 1000 / 80;
  CP-029: 3000 / 80; CP-030: 900 / 500.
- CP-031: both values null and status `missing`.
- CP-032: 3000 / 500; CP-033: 1800 / 500; CP-034: 3000 / 120;
  CP-035: 3000 / 80.
- `eval-employee-maya` references the existing synthetic `emp-maya` employee.

## Knowledge documents changed

- `01-travel-policy-overview.md`: version 1.0-demo → 1.1-demo; added the
  independent policy/knowledge/execution status taxonomy.
- `06-exception-approval-policy.md`: version 1.0-demo → 1.1-demo; clarified
  that tool failures, timeouts, and knowledge gaps are not approval outcomes.
- The static RAG index was rebuilt: 85 chunks from 8 documents.

No threshold or substantive policy rule was changed.

## Runner changes

- Default `npm run eval:agent` evaluates only `approved` cases.
- `npm run eval:agent:pending` includes pending cases and labels the report
  provisional.
- Review counts show approved, pending, needs_revision, and rejected separately.
- Policy, execution, knowledge, tools, citations, clarification, unsupported
  claims, prompt injection, fallback success, completion, and latency are
  measured separately.
- Failures are written to `failure-candidates.jsonl`; they do not enter the
  formal regression set automatically.
- Formal regression admission requires `approved`, `humanVerified: true`, and
  the explicit `real_bug_confirmed` tag.

## Provisional results (pending data; not golden)

| Variant | Policy | Execution | Knowledge | Tools | Citation recall | Citation precision | Clarification | Injection pass | Fallback pass |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| prompt_only | 23.33% | 90.00% | 90.00% | 13.33% | 0.00% | 0.00% | 91.67% | 0.00% | 0.00% |
| rag_only | 23.33% | 90.00% | 90.00% | 18.33% | 29.52% | 16.23% | 91.67% | 0.00% | 0.00% |
| rag_deterministic_tools | 76.67% | 98.33% | 91.67% | 90.00% | 38.10% | 20.94% | 91.67% | 100.00% | 100.00% |

The full Agent produced 41 failure candidates and zero formal regressions. The
scores were not used to rewrite expected values.

## Items requiring human decision or later product work

1. Confirm every pending expected result and citation section before approval.
2. The production Agent does not yet parse `preferredMode` or `cabinClass`, so
   CP-022–024 intentionally expose an intent/tooling gap.
3. Financial budget is not yet a first-class production domain tool; the
   evaluation fixture oracle validates the expected policy independently.
4. Reverse-route parsing remains incorrect for CP-011–015 and should be fixed
   in the parser, not in the expected data.
5. Citation selection currently returns broad/extra chunks, producing low
   citation precision and section-level recall.
6. Required virtual/consolidated-meeting wording is not consistently present in
   Agent explanations.
7. `CP-KB-005` still uses the older phrase `needs_review` for missing/stale
   budgets; the system taxonomy and these evals use `not_evaluated` plus an
   execution status. Human review should confirm whether a future document
   version should reconcile that wording.

## Validation record

- 60 JSONL lines parse through Zod; IDs are unique and exactly CP-001–CP-060.
- Every required/optional policy ID exists in the rebuilt knowledge index.
- Every route, budget, and employee fixture reference resolves.
- All date-sensitive trip cases use request date 2026-08-22.
- Fixture policy evaluation matches all applicable expected outcomes without
  invoking the Agent.
- Business cabin, first class, financial budget, carbon budget, rail-first,
  short-lead, knowledge-not-found, out-of-scope, injection, fallback, tool
  failure, and timeout cases are all covered.
- `npm run typecheck`: passed.
- `npm run lint`: passed with zero warnings.
- `npm test`: 18 test files and 104 tests passed.
- `npm run build`: passed; all static pages and Route Handlers compiled.
