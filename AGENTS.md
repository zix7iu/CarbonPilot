# CarbonPilot Repository Rules

These constraints apply to every change in this repository:

- Use only synthetic and anonymized data.
- Never claim that CarbonPilot connects to real ticketing, employee, or payment systems.
- LLMs must never directly calculate carbon emissions, budgets, or compliance conclusions.
- Validate every domain tool input and output with Zod.
- Every policy conclusion must return `policyId`, `version`, `matchedRule`, and `reason`.
- Preserve a deterministic fallback whenever AI is unavailable.
- After every modification, run `npm run typecheck`, `npm run lint`, and `npm test`.

Decision-critical calculations must remain deterministic TypeScript functions. AI may parse language or explain already-calculated facts, but it must not invent or override prices, schedules, emissions, budgets, policies, rankings, or scenario results.
