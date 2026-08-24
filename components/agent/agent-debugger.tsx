"use client";

import { FormEvent, useState } from "react";
import { Bot, Play, ShieldAlert } from "lucide-react";
import { agentRunSchema, type AgentRun } from "@/agent/contracts";
import { PolicyCitation } from "@/components/rag/policy-citation";

const scenarios = [
  ["Rail-first", "Travel from London to Paris on 2026-09-06 for a customer meeting, arrive before 10:00, budget $450 for 1 traveler."],
  ["Internal", "Travel from Berlin to Madrid on 2026-09-04 for enablement, arrive before 12:00, budget $900 for 2 travelers."],
  ["Long haul", "Travel from New York to Singapore on 2026-08-23 for a customer meeting, arrive before 10:00, budget $6500 for 1 traveler."],
  ["Budget pressure", "Travel from Sydney to Frankfurt on 2026-09-14 for a partner visit, arrive before 11:00, budget $7000 for 1 traveler."],
] as const;

export function AgentDebugger() {
  const [input, setInput] = useState<string>(scenarios[0][1]);
  const [run, setRun] = useState<AgentRun | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) throw new Error("The Agent run was rejected.");
      setRun(agentRunSchema.parse(payload));
    } catch (requestError) {
      setRun(null);
      setError(requestError instanceof Error ? requestError.message : "Agent run failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
      <p className="eyebrow">Development tool</p>
      <div className="mt-2 flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#e8f6ef] text-[#0d6749]"><Bot size={22} /></span>
        <div>
          <h1 className="text-3xl font-bold tracking-[-.03em] text-[#102a43]">Agent orchestration trace</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[#607587]">Inspect bounded state transitions, policy evidence, deterministic tool calls, recommendation grounding, and human escalation.</p>
        </div>
      </div>

      <form onSubmit={submit} className="surface mt-7 rounded-2xl p-5">
        <label htmlFor="agent-input" className="text-sm font-bold text-[#294b60]">Natural-language trip request</label>
        <textarea id="agent-input" rows={4} maxLength={800} className="field mt-2 resize-y" value={input} onChange={(event) => setInput(event.target.value)} />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {scenarios.map(([label, value]) => <button key={label} type="button" onClick={() => setInput(value)} className="rounded-full border border-[#d5e1dd] px-3 py-1.5 text-xs font-bold text-[#526e62] hover:border-[#9fc7b6]">{label}</button>)}
          </div>
          <button disabled={loading || input.trim().length === 0} className="inline-flex items-center gap-2 rounded-xl bg-[#137a57] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"><Play size={16} />{loading ? "Running…" : "Run Agent"}</button>
        </div>
      </form>

      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {run && (
        <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(360px,.8fr)]">
          <div className="space-y-6">
            <section className="surface rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><p className="eyebrow">Run result</p><h2 className="mt-1 text-xl font-bold">{run.status}</h2></div>
                <span className="rounded-full bg-[#edf7f2] px-3 py-1.5 text-xs font-bold tabular text-[#0d6749]">Confidence {Math.round(run.confidence * 100)}%</span>
              </div>
              <p className="mt-3 break-all text-xs text-[#718397]">{run.runId} · {run.promptVersion}</p>
              {run.escalationReason && <p className="mt-4 flex gap-2 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900"><ShieldAlert className="mt-0.5 shrink-0" size={17} />{run.escalationReason}</p>}
              {run.clarificationQuestions.length > 0 && <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-[#425f72]">{run.clarificationQuestions.map((question) => <li key={question}>{question}</li>)}</ul>}
              {run.recommendation && <div className="mt-4 rounded-xl border border-[#d8e5e0] p-4"><p className="text-sm font-bold">{run.recommendation.option.label} · {run.recommendation.option.policyStatus}</p><p className="mt-2 text-sm leading-6 text-[#496578]">{run.recommendation.explanation}</p><p className="mt-2 text-xs font-bold text-[#718397]">{run.recommendation.explanationMode} · {run.recommendation.decision}</p></div>}
            </section>

            <section>
              <h2 className="text-lg font-bold">Versioned policy citations</h2>
              <div className="mt-3 space-y-3">{run.citations.length ? run.citations.map((citation) => <PolicyCitation key={citation.citationId} citation={citation} />) : <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">No citations. The run cannot claim policy compliance.</p>}</div>
            </section>
          </div>

          <div className="space-y-6">
            <section className="surface rounded-2xl p-5">
              <h2 className="text-lg font-bold">State transitions</h2>
              <ol className="mt-4 space-y-3">{run.steps.map((step) => <li key={step.sequence} className="grid grid-cols-[28px_1fr] gap-3"><span className="grid size-7 place-items-center rounded-full bg-[#e9f7f0] text-xs font-bold text-[#0d6749]">{step.sequence}</span><div><p className="text-sm font-bold">{step.status}</p><p className="mt-0.5 text-xs leading-5 text-[#6c8190]">{step.note}</p></div></li>)}</ol>
            </section>

            <section>
              <h2 className="text-lg font-bold">Tool calls</h2>
              <div className="mt-3 space-y-3">{run.toolCalls.map((call) => <details key={call.toolCallId} className="rounded-xl border border-[#d9e5e0] bg-white"><summary className="cursor-pointer px-4 py-3 text-sm font-bold">{call.toolName} · {call.status} · attempt {call.attempt}</summary><div className="border-t border-[#e3ebe8] p-4 text-xs text-[#536d7e]"><p>{call.provider} · {call.durationMs} ms</p>{call.error && <p className="mt-2 text-red-700">{call.error}</p>}<pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-[#f4f7f6] p-3">{JSON.stringify({ input: call.input, output: call.output }, null, 2)}</pre></div></details>)}</div>
            </section>
          </div>
        </div>
      )}
    </section>
  );
}
