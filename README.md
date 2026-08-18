# CarbonPilot AI

CarbonPilot AI is a portfolio-ready enterprise travel decarbonization WebApp. It helps an employee compare executable travel options before booking, using deterministic emissions, cost, time, carbon-budget, and policy logic. AI is limited to structuring natural-language intent and organizing already-submitted facts.

> Demo using synthetic and anonymized data. This is a decision-support concept, not a booking platform or a formal Scope 3 accounting product.

## MVP

- **Plan a Trip** — structured trip intent, optional natural-language extraction, 2–3 ranked options, an on-demand AI recommendation explanation, carbon budget context, selection, and submission.
- **Approval** — submitted facts, selected versus lowest-carbon feasible option, differences, policy evidence, an AI/fallback summary, and Approve / Request changes actions.
- **Insights** — workbook-derived aggregate metrics, mode mix, business-unit ranking, route hotspots, and a non-additive two-policy scenario simulator.

The demo includes a controlled network of 16 cities and four one-click interview scenarios. Eight curated directional routes include illustrative flight-service references; all other city pairs use deterministic modeled estimates. Request state is persisted in `localStorage`; no database or authentication is required.

## Tech stack

Next.js App Router, TypeScript, Tailwind CSS, Recharts, Lucide icons, Zod, the official OpenAI JavaScript SDK, and localStorage.

Node.js 22 or newer is required. The current OpenAI SDK dependency also requires Node.js 22+.

## Local setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `OPENAI_API_KEY` is optional; the full flow works without it.

To enable live AI extraction, create an OpenAI Platform project API key and add it to `.env.local` (never commit this file):

```bash
OPENAI_API_KEY=sk-your-project-key
OPENAI_MODEL=gpt-4o-mini
```

Restart the dev server after changing environment variables. The Plan a Trip page sends natural-language text to the server-only Route Handler, which returns a validated `TripIntent` and fills recognized form fields. Without a key—or on timeout/error—the same interaction uses the deterministic parser.

If the page reports a local fallback even though a key is configured, check the server log for the safe reason (`authentication`, `rate_limit`, `timeout`, or `api_error`). A timeout before any HTTP status usually indicates that the local network, proxy, SSL configuration, or firewall cannot reach the OpenAI API. The fallback still extracts partial supported-route details, normalizes obvious city typos, and leaves genuinely missing fields blank. Test the deployed Vercel environment separately because it does not use the laptop's outbound network path.

### School or institutional API keys

Some schools issue credentials for their own OpenAI-compatible gateway rather than for `api.openai.com`. In that case, obtain the exact API base URL and model name from the school and configure:

```bash
OPENAI_API_KEY=the-school-issued-key
OPENAI_BASE_URL=https://the-school-gateway.example/v1
OPENAI_MODEL=the-model-name-supported-by-the-school
```

The gateway must support the OpenAI Chat Completions API and Structured Outputs used by this project. Azure OpenAI deployments or provider-specific APIs require their own endpoint documentation before adaptation. Never prefix any of these variables with `NEXT_PUBLIC_`.

Validation commands:

```bash
npm test
npm run lint
npm run build
```

The build script uses Next.js' webpack builder because the local sandbox used for this project prevents Turbopack's CSS worker from binding to a loopback port. This does not change application behavior or Vercel compatibility.

## OpenAI integration and fallback

The Route Handler at `app/api/copilot/route.ts`:

- reads `OPENAI_API_KEY` only on the server;
- defaults to `gpt-4o-mini` and supports an `OPENAI_MODEL` override;
- uses Chat Completions, Zod, and Structured Outputs to match the school playground configuration;
- limits input to 800 characters and output to a small token budget;
- uses a 15-second SDK timeout and disables automatic retries;
- applies a best-effort in-memory request limit;
- falls back for missing keys, timeouts, API errors, invalid schemas, or unverified numeric output;
- never asks the model to calculate emissions, prices, duration, budgets, policies, option feasibility, rankings, or scenario outcomes.

The same endpoint can generate a two- or three-sentence explanation for the top-ranked option. It receives only the already-calculated card facts, uses Structured Outputs, rejects new numeric claims, and falls back to a deterministic explanation when the provider is unavailable. The UI labels the result as either `AI-generated explanation` or `Rule-based explanation`.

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

The functions in `lib/trip-engine.ts` and `lib/scenario-engine.ts` own all decision-critical calculations:

- `calculateEmissionKg` — route distance × versioned demo factor × travelers;
- `calculateBudget` — annual budget − used − committed − candidate trip;
- `evaluatePolicies` — advance booking, cabin, rail-first, internal travel, and carbon budget;
- `generateOptions` — arrival/budget filtering, policy precedence, transparent scoring, and ranking;
- `calculateScenario` — sequential, overlap-safe policy simulation.

The eight curated route estimates live in `data/routes.json`. Other combinations of the 16 cities in `data/cities.json` are produced from a deterministic great-circle distance and versioned formulas in `lib/trip-engine.ts`; they are always marked `Modeled demo estimate` and receive a `Schedule verification` policy review. No live ticket, timetable, or booking API is used.

Curated flight cards show an illustrative flight number, airport times, aircraft and an external Trip.com search link. These references are not tied to the selected travel date and are explicitly labeled for schedule, aircraft, fare and availability verification. Modeled routes never invent a flight number or timetable.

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
   OPENAI_MODEL=gpt-4o-mini
   OPENAI_BASE_URL=https://api.openai.com/v1
   ```

   Do not add `NEXT_PUBLIC_` to any of these names. If the school provides a
   separate gateway URL, use its documented `/v1` base URL instead of
   `https://api.openai.com/v1`.
5. Select **Deploy**. No database, storage, cron, queue, or additional service is
   required.
6. If an environment variable is added or changed after a deployment, trigger a
   new deployment from **Deployments > Redeploy** before testing it.

For a live AI check, open **Plan a Trip**, enter `Travel from New York to Boston
on Aug 30, $300 budget for 3 people`, and select **Analyze & fill fields**. An
`AI filled ...` notice confirms a live model response. A `Local fallback ...`
notice means the deterministic fallback kept the demo working; inspect the
`/api/copilot` Function log in Vercel to distinguish authentication, rate-limit,
timeout, and provider errors. A school-issued key may be restricted to the school
portal even when the model name is supported.

`docs/`, `.audit/`, tests, and coverage are excluded through `.vercelignore`. The deployed app uses only the safe aggregate JSON and fictional demo employees/routes.

## Explicitly out of scope

Real SSO or accounts, databases, live rail/flight pricing, booking or payment, email workflows, arbitrary worldwide routes, complex RAG, carbon credits or SAF purchases, actual-reduction accounting, and any official Celonis branding or product claim.
