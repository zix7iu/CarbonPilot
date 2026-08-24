# CarbonPilot AI

CarbonPilot AI is a portfolio-ready enterprise travel decarbonization WebApp. It helps an employee compare executable travel options before booking, using deterministic emissions, cost, time, carbon-budget, and policy logic. AI is limited to structuring natural-language intent and organizing already-submitted facts.

> Demo using synthetic and anonymized data. This is a decision-support concept, not a booking platform or a formal Scope 3 accounting product.

## MVP

- **Plan a Trip** — structured trip intent, optional natural-language extraction, 2–3 ranked options, an on-demand AI recommendation explanation, carbon budget context, selection, and submission.
- **Approval** — submitted facts, selected versus lowest-carbon feasible option, differences, policy evidence, an AI/fallback summary, and Approve / Request changes actions.
- **Insights** — workbook-derived aggregate metrics, mode mix, business-unit ranking, route hotspots, and a non-additive two-policy scenario simulator.

The demo includes a controlled network of 16 cities and four one-click interview scenarios. Eight curated directional routes include illustrative flight-service references; all other city pairs use deterministic modeled estimates. Request state is persisted in `localStorage`; no database or authentication is required.

## Demo Workspace approval flow

The header role switcher provides three explicitly simulated personas: Alex
Morgan (Employee), Maya Chen (Department Manager), and Jordan Lee (CEO). It is a
portfolio walkthrough, not authentication or an enterprise directory.

```text
Employee submits → Manager approves or escalates → CEO decides an exception
                 → Employee notification → Approved-only Carbon Dashboard
```

The versioned `carbonpilot.demoWorkspace.v2` localStorage document contains five
synthetic seed requests, role-specific in-app notifications, and an immutable
approval timeline. The deterministic workflow layer enforces legal transitions
and role permissions even if a UI control is bypassed. `COMPLIANT` requests may
be finally approved by the Manager; `REVIEW_REQUIRED` and
`EXCEPTION_REQUIRED` requests must be recommended and escalated to the CEO.
Rejected and information-requested work can be reopened by the Employee as a
draft, re-analyzed, and resubmitted.

Only `APPROVED` requests contribute to `/dashboard`. The original `/insights`
page remains the separate workbook-level portfolio analysis. “Reset Demo Data”
requires confirmation and restores the validated seed workspace.

## Tech stack

Next.js App Router, TypeScript, Tailwind CSS, Recharts, Lucide icons, Zod, the official OpenAI JavaScript SDK, and localStorage.

Node.js 22 or newer is required. The current OpenAI SDK dependency also requires Node.js 22+.

## Local setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `OPENAI_API_KEY` is optional; the full flow works with the mock provider and deterministic fallback without it.

To enable Groq's OpenAI-compatible API, add the following server-only values to `.env.local` (never commit this file):

```bash
OPENAI_API_KEY=<your-groq-key>
OPENAI_BASE_URL=https://api.groq.com/openai/v1
OPENAI_MODEL=openai/gpt-oss-20b
LLM_MODE=live
LLM_TIMEOUT_MS=15000
LLM_MAX_RETRIES=2
LLM_DEBUG=0
```

Restart the dev server after changing environment variables. The Plan a Trip page sends natural-language text to the server-only Route Handler. The validated intent then enters the existing RAG and deterministic tool chain. With `LLM_MODE=mock`, a missing key, or a provider failure, the same interaction uses the deterministic parser and explanation.

If the page reports a local fallback even though a key is configured, check the server log for the safe reason (`authentication`, `rate_limit`, `timeout`, or `api_error`). A timeout before any HTTP status usually indicates that the local network, proxy, SSL configuration, or firewall cannot reach the OpenAI API. The fallback still extracts partial supported-route details, normalizes obvious city typos, and leaves genuinely missing fields blank. Test the deployed Vercel environment separately because it does not use the laptop's outbound network path.

### Other OpenAI-compatible gateways

Some schools issue credentials for their own OpenAI-compatible gateway rather than for `api.openai.com`. In that case, obtain the exact API base URL and model name from the school and configure:

```bash
OPENAI_API_KEY=the-school-issued-key
OPENAI_BASE_URL=https://the-school-gateway.example/v1
OPENAI_MODEL=the-model-name-supported-by-the-school
```

The gateway must support the OpenAI Chat Completions API and JSON-schema Structured Outputs used by this project. Provider-specific APIs may require adaptation. Never prefix any of these variables with `NEXT_PUBLIC_`.

Validation commands:

```bash
npm test
npm run lint
npm run typecheck
npm run eval:agent
npm run smoke:llm
npm run build
```

The build script uses Next.js' webpack builder because the local sandbox used for this project prevents Turbopack's CSS worker from binding to a loopback port. This does not change application behavior or Vercel compatibility.

## Language-model integration and fallback

The primary Route Handler at `app/api/agent/run/route.ts`:

- reads `OPENAI_API_KEY` only on the server;
- uses the replaceable mock or OpenAI-compatible provider in `agent/language-model/`;
- calls the live provider only when `LLM_MODE=live`;
- reads the base URL, model, timeout, and retry limit from environment variables;
- uses Chat Completions, Zod, and JSON-schema Structured Outputs;
- limits input to 800 characters and output to a small token budget;
- applies a best-effort in-memory request limit;
- makes at most one schema-repair request for a parseable but invalid model object;
- retries recoverable transport, timeout, 429, and 5xx failures at most twice, honoring provider reset headers before safe fallback;
- never asks the model to calculate emissions, prices, duration, budgets, policies, option feasibility, rankings, or scenario outcomes.

The model may parse intent and word an explanation, but the final decision, calculations, option ranking, and citation allowlist come from deterministic tools and retrieved policy chunks. Invented citations, conflicting decisions, and new numeric claims are rejected. The legacy `/api/copilot` endpoint follows the same `LLM_MODE` gate for existing explanation and approval UI actions.

The current versioned safety prompt is `prompts/agent-system-v2.md` (v1 is retained for evaluation traceability). Development builds expose a collapsed, sanitized trace on Plan a Trip; it shows provider status, tool names, rule IDs, citation IDs, fallback state, and latency, but never the API key or full prompt.

### Natural-language normalization

The AI extracts semantic operands rather than final decision numbers. For example,
it identifies a stated amount, currency, total/per-traveler scope, and traveler
count separately. TypeScript then performs the multiplication and converts the
result to the form's total USD budget using the versioned fixed demo rates in
`data/fx-rates.json`. The interface shows the calculation, such as `CNY 3,000 ×
0.14 demo FX = USD 420 total`, so the result remains explainable and reproducible.

The parser accepts common English and Chinese currency expressions, `k`/thousand
amounts, supported airport codes such as NYC, JFK, LHR, and CDG, relative dates,
and incomplete requests. It lists fields that are still needed and leaves them
blank. FX rates are portfolio demo estimates, not live foreign-exchange quotes.

Do not create any `NEXT_PUBLIC_OPENAI_*` variable.

## Versioned policy knowledge base

The first RAG implementation is a small, static, auditable knowledge base. Its
synthetic policy and methodology sources live in `data/knowledge/*.md`. Each
document begins with validated frontmatter:

```yaml
document_id: CP-KB-004
title: Advance Booking Policy
version: 1.0-demo
effective_date: 2026-01-01
owner: Finance and Global Travel Operations
audience: All Employees
classification: synthetic-demo
tags: [advance-booking, lead-time]
```

`document_id` is returned as `policyId` by retrieval. Citations always include
the policy ID, title, version, section, source path, score, and retrieved chunk.
The complete document is never sent to an LLM.

Rebuild the committed static index after changing a knowledge document:

```bash
npm run knowledge:index
npm test
npm run lint
npm run typecheck
```

The builder cleans Markdown, chunks by section, and writes
`data/knowledge-index.json`. It uses a deterministic 384-dimensional local
hashed TF-IDF embedding, so rebuilding does not need an API key, database, or
network connection. Runtime queries use the same embedding plus keyword
matching; an exact `CP-KB-xxx` reference is ranked first. The index-freshness
test fails if the committed index no longer matches the source documents.

Policy retrieval is available through the server-side `POST /api/rag/query`
Route Handler. It returns only Top-K chunks and never returns embedding vectors.
For example:

```bash
curl -X POST http://localhost:3000/api/rag/query \
  -H 'Content-Type: application/json' \
  -d '{"query":"When must intercontinental travel be booked?","topK":3}'
```

In local development, open
[http://localhost:3000/rag-debug](http://localhost:3000/rag-debug) to inspect the
query, scores, metadata, and expandable versioned citations. The debug page is
disabled in production; the retrieval Route Handler remains available for the
server-side Agent. When no chunk reaches the evidence threshold, the response
is `insufficient_evidence` with no citations. The Agent must refuse to invent a
policy and should ask for clarification or state that the knowledge base does
not cover the question.

The current knowledge embeddings are local and require no secret. If a remote
embedding provider is added later, its key must be read only from Vercel
server-side environment variables and the query model must exactly match the
model used to build the static index.

## Controlled Agent orchestration

`POST /api/agent/run` executes a bounded, traceable task chain:

```text
RECEIVED → INTENT_PARSED → NEEDS_CLARIFICATION
                         ↘ READY → POLICY_RETRIEVED → TOOLS_EXECUTED
                           → RECOMMENDATION_CREATED → READY_TO_SUBMIT / ESCALATED
```

Every run returns validated intent fields, missing-field questions, retrieved
policy chunks, versioned citations, state transitions, complete tool attempts,
confidence, prompt and knowledge versions, and any escalation reason. The
default limits are eight state steps, a 12-second total timeout, and one retry
per failed tool. Decision-tool failure stops the chain before a recommendation.
Conflicting knowledge versions and missing evidence are escalated rather than
described as compliant.

With `LLM_MODE=live` and `OPENAI_API_KEY`, the server-side adapter uses Structured Outputs for intent
parsing and grounded recommendation wording. Provider errors fall back to the
deterministic parser and explanation template. Emissions, budgets, policy
status, candidate filtering, and ranking remain deterministic TypeScript.

Run one real, low-cost connectivity and schema check with:

```bash
npm run smoke:llm
```

It skips successfully unless `LLM_MODE=live`. It prints the provider, model,
validated fields, and timing only—never the key. Ordinary tests always inject a
mock transport and do not use the network.

Live evaluation is separate from the approved offline evaluation:

```bash
LIVE_LLM_EVAL=1 npm run eval:agent:live
```

It runs eight representative approved cases sequentially and writes a timestamped
report under `reports/live-llm/`; it does not overwrite Phase 1, Phase 2, or the
offline `latest` report. The default live evaluation isolates LLM intent extraction
while RAG, tools, policy decisions, citations, and recommendation wording remain
deterministic. This keeps one provider request per eligible case and makes extraction
fallbacks attributable. Opt into grounded LLM wording with
`LIVE_LLM_EVAL_INCLUDE_EXPLANATION=1`.

Run one or more approved cases, or cap a larger sample, with:

```bash
LIVE_LLM_EVAL=1 LIVE_LLM_EVAL_CASE_IDS=CP-001 npm run eval:agent:live
LIVE_LLM_EVAL=1 LIVE_LLM_EVAL_LIMIT=8 npm run eval:agent:live
```

The runner creates a fresh provider and telemetry record per case, paces requests
with `LIVE_LLM_EVAL_DELAY_MS` (default 1000 ms), and reports real HTTP attempt
counts, safe rate-limit windows, provider availability, schema validation given
a response, retry recovery, fallback and short-circuit rates, token usage,
estimated cost, average latency, and p95 latency. Provider retries and schema
repairs are recorded separately. `LIVE_LLM_EVAL_MAX_RETRIES` defaults to 2 and
is capped at 2. A 429 follows `Retry-After`, then the token reset window, with a
small jitter; non-retryable 400/401/403 responses fail immediately and enter the
deterministic fallback.

Each completed case is atomically checkpointed at
`reports/live-llm/checkpoint.json`. Resume an interrupted run only when the
dataset hash, model, Prompt version, evaluation scope, and selected case IDs are
unchanged:

```bash
LIVE_LLM_EVAL=1 LIVE_LLM_EVAL_RESUME=1 npm run eval:agent:live
```

Successful records are skipped, while provider-failed records are eligible for
rerun. `LLM_DEBUG=1` adds only a 500-character, redacted model-output preview; it
never records a key, authorization header, or complete system prompt.

During local development, open
[http://localhost:3000/agent-debug](http://localhost:3000/agent-debug) to run the
four fixed scenarios and inspect every state and tool record. The trace page is
disabled in production; the server-side Agent endpoint remains available.

## Source data and aggregation

The source workbook remains in `docs/Travel_Data_With_Emissions.xlsx`. It is never copied to `public`, imported by browser code, or read by a server route.

Regenerate the safe aggregate:

```bash
npm run data:aggregate
```

The script writes `data/insights.json` and:

- aggregates 87,053 records and 112,525.859 tCO₂e;
- calculates Out-of-policy as 16,043 / 87,053 = 18.429%;
- fixes `SÃ£o Paulo` to `São Paulo` before route aggregation;
- omits EmployeeNumber, TripID, EntityCode, ProcessCode, and every other row-level identifier;
- prepares three mutually exclusive scenario cohorts: business-only, virtualization-only, and overlap.

Scenario policies are applied sequentially to the overlap cohort. Business-class conversions first reduce eligible emissions to 55% of the source value; virtualization then removes the remaining emissions for its selected share. Affected trip counts use the same union logic, so overlapping strategies are never directly added.

## Deterministic decision logic

The pure functions under `domain/` own all decision-critical calculations;
`lib/trip-engine.ts` and `lib/scenario-engine.ts` remain compatibility facades:

- `calculateEmissionKg` — route distance × versioned demo factor × travelers;
- `calculateBudget` — annual budget − used − committed − candidate trip;
- `evaluatePolicies` — advance booking, cabin, rail-first, internal travel, and carbon budget;
- `generateOptions` — arrival/budget filtering, policy precedence, transparent scoring, and ranking;
- `calculateScenario` — sequential, overlap-safe policy simulation.

The eight curated route estimates live in `data/routes.json`. Other combinations of the 16 cities in `data/cities.json` are produced from a deterministic great-circle distance and versioned formulas in `lib/trip-engine.ts`; they are always marked `Modeled demo estimate` and receive a `Schedule verification` policy review. No live ticket, timetable, or booking API is used.

Curated flight cards show an illustrative flight number, airport times, aircraft and an external Trip.com search link. These references are not tied to the selected travel date and are explicitly labeled for schedule, aircraft, fare and availability verification. Modeled routes never invent a flight number or timetable.

## Agent evaluations

Formal evaluation defaults to human-approved cases only:

```bash
npm run eval:agent
```

Before approval, reviewers can run all pending candidates provisionally:

```bash
npm run eval:agent:pending
```

It validates the committed 60-case synthetic dataset in
`data/evals/carbonpilot-agent-eval.jsonl` and compares three variants:

- `prompt_only`: deterministic intent parsing without policy evidence or a decision;
- `rag_only`: intent parsing plus the static hybrid policy retriever;
- `rag_deterministic_tools`: RAG plus deterministic option, emissions, budget,
  policy, and ranking tools.

The commands do not require or call an external model API. Fixed synthetic
route, financial-budget, carbon-budget, cost and emissions inputs live in
`data/evals/carbonpilot-agent-fixtures.json`; the evaluation clock is pinned to
`2026-08-22`. The runner writes JSON and HTML reports under
`reports/agent-evals/` and unreviewed failures to
`reports/agent-evals/failure-candidates.jsonl`. A case enters the formal
`data/evals/carbonpilot-agent-regression.jsonl` only after it is human-approved
and tagged `real_bug_confirmed`.

Policy, execution and knowledge statuses are evaluated independently. Metrics
include policy accuracy, execution-status accuracy, knowledge-status accuracy,
tool accuracy, citation recall and precision, clarification accuracy,
unsupported-claim rate, prompt-injection pass rate, fallback success rate,
task completion and local latency.

All automatically generated expectations are explicitly marked
`generatedExpected: true` and `review_status: pending`. Therefore the default
report is **provisional and not a golden-answer benchmark**. A reviewer must
inspect a case and set `humanVerified: true` plus `review_status: approved`
before treating that expected result as golden. `npm run eval:agent` preserves
those review decisions. To
intentionally regenerate the source dataset and reset every expectation to
pending, run:

```bash
npm run eval:agent:data
```

The thresholds stored in the report (95% policy decisions, 90% citation recall,
90% tool selection, 90% clarification, and at most 5% unsupported claims) are
targets only. The report separately records the measured provisional results;
it never substitutes the target values for actual measurements. The evaluation
clock is pinned, so advance-booking cases do not change with the wall clock.
The original pre-remediation dataset is retained at
`evals/candidates.generated.original.jsonl` and is never read by the runner.

## Deploy to Vercel

1. In the Vercel dashboard, choose **Add New > Project** and import
   `https://github.com/zix7iu/CarbonPilot`.
2. Keep **Framework Preset** as `Next.js` and **Root Directory** as `./`. Vercel
   can use the repository defaults for install, build, and output settings.
3. Use Node.js 22.x or newer. The `engines` field in `package.json` declares this
   requirement.
4. To enable live AI extraction, add these server-side Environment Variables for
   both **Production** and **Preview** before deploying:

   ```text
   OPENAI_API_KEY=<your key>
   OPENAI_BASE_URL=https://api.groq.com/openai/v1
   OPENAI_MODEL=openai/gpt-oss-20b
   LLM_MODE=live
   LLM_TIMEOUT_MS=15000
   LLM_MAX_RETRIES=1
   ```

   Do not add `NEXT_PUBLIC_` to any of these names. If the school provides a
   separate gateway URL, use its documented `/v1` base URL instead.
5. Select **Deploy**. No database, storage, cron, queue, or additional service is
   required.
6. If an environment variable is added or changed after a deployment, trigger a
   new deployment from **Deployments > Redeploy** before testing it.

For a live AI check, open **Plan a Trip**, enter `Travel from New York to Boston
on Aug 30, $300 budget for 3 people`, and select **Analyze & fill fields**. An
`AI filled ...` notice confirms a live model response. A `Local fallback ...`
notice means the deterministic fallback kept the demo working; inspect the
`/api/agent/run` Function log in Vercel to distinguish authentication, rate-limit,
timeout, and provider errors.

`docs/`, `.audit/`, tests, and coverage are excluded through `.vercelignore`. The deployed app uses only the safe aggregate JSON and fictional demo employees/routes.

## Explicitly out of scope

Real SSO or accounts, databases, live rail/flight pricing, booking or payment,
email workflows, arbitrary worldwide routes, a large-scale or production policy
search platform, carbon credits or SAF purchases, actual-reduction accounting,
and any official Celonis branding or product claim.
