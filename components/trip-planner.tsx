"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, LoaderCircle, Sparkles, WandSparkles } from "lucide-react";
import { CarbonBudgetBar } from "@/components/carbon-budget-bar";
import { OptionCard } from "@/components/option-card";
import { ClarificationCard } from "@/components/agent/clarification-card";
import { agentRunSchema, type AgentRun } from "@/agent/contracts";
import { useDemoWorkspace } from "@/components/demo-workspace-provider";
import { createAgentDecisionSummary } from "@/domain/workflow/decision-summary";
import { rankingCandidateSchema } from "@/domain/ranking/rank-travel-options";
import { CITIES, deterministicParseIntent, EMPLOYEES, findRoute, generateOptions } from "@/lib/trip-engine";
import { personForRole } from "@/lib/demo-team";
import type { TravelOption, TripIntent, TripPurpose } from "@/lib/types";

type TripFormIntent = Omit<TripIntent, "purpose" | "budget" | "travelers"> & {
  purpose: TripPurpose | "";
  budget: number | "";
  travelers: number | "";
};

const addDays = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

const scenarios = [
  { label: "Rail-first", origin: "London", destination: "Paris", notice: 20, arriveBy: "10:00", purpose: "Customer meeting" as TripPurpose, budget: 450, travelers: 1 },
  { label: "Internal travel", origin: "Berlin", destination: "Madrid", notice: 18, arriveBy: "12:00", purpose: "Enablement" as TripPurpose, budget: 900, travelers: 2 },
  { label: "Long haul", origin: "New York", destination: "Singapore", notice: 6, arriveBy: "10:00", purpose: "Customer meeting" as TripPurpose, budget: 6500, travelers: 1 },
  { label: "Budget pressure", origin: "Sydney", destination: "Frankfurt", notice: 28, arriveBy: "11:00", purpose: "Partner visit" as TripPurpose, budget: 7000, travelers: 1 },
];

const initialIntent: TripFormIntent = {
  origin: "",
  destination: "",
  departureDate: "",
  arriveBy: "",
  purpose: "",
  budget: "",
  travelers: "",
};

export function TripPlanner() {
  const router = useRouter();
  const { workspace, submitRequest } = useDemoWorkspace();
  const employee = useMemo(() => ({ ...EMPLOYEES[1], name: personForRole("employee").name, role: personForRole("employee").title }), []);
  const [intent, setIntent] = useState<TripFormIntent>(initialIntent);
  const [naturalInput, setNaturalInput] = useState("");
  const [options, setOptions] = useState<TravelOption[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [parsing, setParsing] = useState(false);
  const [message, setMessage] = useState("");
  const [explainingId, setExplainingId] = useState("");
  const [explanations, setExplanations] = useState<Record<string, { text: string; mode: "openai" | "fallback" }>>({});
  const [agentRun, setAgentRun] = useState<AgentRun | null>(null);
  const [clarificationQuestions, setClarificationQuestions] = useState<string[]>([]);
  const [originalInput, setOriginalInput] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [running, setRunning] = useState(false);
  const editableDraft = workspace.requests.find((request) => request.id === workspace.activeRequestId && request.status === "DRAFT");

  useEffect(() => {
    if (!editableDraft) return;
    const timer = window.setTimeout(() => {
      setIntent(editableDraft.intent);
      setNaturalInput(editableDraft.originalInput ?? "");
      setOriginalInput(editableDraft.originalInput ?? "");
      setOptions([]);
      setSelectedId("");
      setAgentRun(null);
      setMessage("Edit the returned request, run the Agent again, then resubmit it.");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [editableDraft]);

  const selected = options.find((option) => option.id === selectedId);
  const destinations = useMemo(
    () => CITIES.filter((city) => city.name !== intent.origin),
    [intent.origin],
  );

  const update = <K extends keyof TripFormIntent>(key: K, value: TripFormIntent[K]) => setIntent((current) => ({ ...current, [key]: value }));

  const loadScenario = (scenario: (typeof scenarios)[number]) => {
    const departureDate = addDays(scenario.notice);
    setIntent({ ...scenario, departureDate });
    setNaturalInput(`${scenario.origin} to ${scenario.destination} on ${departureDate} for a ${scenario.purpose.toLowerCase()}, arrive before ${scenario.arriveBy}, budget $${scenario.budget} for ${scenario.travelers} traveler${scenario.travelers > 1 ? "s" : ""}.`);
    setOptions([]);
    setSelectedId("");
    setExplanations({});
    setAgentRun(null);
    setClarificationQuestions([]);
    setOriginalInput("");
    setOverrideReason("");
    setMessage("");
  };

  const optionsFromRun = (run: AgentRun) => {
    const output = run.toolCalls.findLast((call) => call.toolName === "generate_travel_options" && call.status === "completed")?.output;
    const parsed = rankingCandidateSchema.array().safeParse(output?.options);
    return parsed.success ? parsed.data : [];
  };

  const applyAgentRun = (run: AgentRun) => {
    setAgentRun(run);
    setClarificationQuestions(run.clarificationQuestions);
    const parsed = run.parsedIntent;
    if (parsed) {
      setIntent((current) => ({
        ...current,
        origin: parsed.origin ?? "",
        destination: parsed.origin === parsed.destination ? "" : parsed.destination ?? "",
        departureDate: parsed.departureDate ?? "",
        arriveBy: parsed.arriveBy ?? "",
        purpose: parsed.purpose ?? "",
        budget: parsed.budget ?? "",
        travelers: parsed.travelers ?? "",
      }));
    }
    const generated = optionsFromRun(run);
    setOptions(generated);
    setSelectedId(run.recommendation?.option.id ?? generated[0]?.id ?? "");
    setOverrideReason("");
    setExplanations(run.recommendation ? {
      [run.recommendation.option.id]: {
        text: run.recommendation.explanation,
        mode: run.recommendation.explanationMode === "openai" ? "openai" : "fallback",
      },
    } : {});
    setMessage(run.status === "ESCALATED" && run.recommendation
      ? "The Agent completed the comparison and routed the recommendation to manager review."
      : run.status === "NEEDS_CLARIFICATION"
        ? "The Agent extracted the available details and paused before policy evaluation."
        : generated.length
          ? "Agent analysis complete. Review the evidence before selecting an option."
          : "");
    if (generated.length) requestAnimationFrame(() => document.getElementById("trip-options")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const requestAgentRun = async (input: string) => {
    const response = await fetch("/api/agent/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input, employeeId: employee.id }),
    });
    const payload: unknown = await response.json();
    if (!response.ok) throw new Error("Unable to run the travel Agent.");
    return agentRunSchema.parse((payload as { run?: unknown }).run ?? payload);
  };

  const parseNaturalInput = async () => {
    setParsing(true);
    setMessage("");
    setOriginalInput(naturalInput.trim());
    try {
      applyAgentRun(await requestAgentRun(naturalInput));
    } catch {
      const parsed = deterministicParseIntent(naturalInput);
      setIntent((current) => ({ ...current, origin: parsed.origin ?? "", destination: parsed.destination ?? "", departureDate: parsed.departureDate ?? "", arriveBy: parsed.arriveBy ?? "", purpose: parsed.purpose ?? "", budget: parsed.budget ?? "", travelers: parsed.travelers ?? "" }));
      const questions = [!parsed.origin && "Where will the trip start?", !parsed.destination && "What is the destination?", !parsed.departureDate && "What is the departure date?", !parsed.arriveBy && "What time do you need to arrive by?", !parsed.purpose && "What is the business purpose?", parsed.budget === null && "What is the total trip budget?", parsed.travelers === null && "How many travelers are included?"].filter(Boolean) as string[];
      setClarificationQuestions(questions);
      setMessage("The Agent endpoint was unavailable; local extraction filled the supported fields.");
    } finally {
      setParsing(false);
    }
  };

  const analyze = async () => {
    const missing = [
      !intent.origin && "From",
      !intent.destination && "To",
      !intent.departureDate && "Departure date",
      !intent.arriveBy && "Arrive by",
      !intent.purpose && "Business purpose",
      intent.budget === "" && "Budget",
      intent.travelers === "" && "Travelers",
    ].filter(Boolean);
    if (missing.length) {
      const questions = missing.map((field) => `Please provide ${String(field).toLowerCase()}.`);
      setClarificationQuestions(questions);
      setMessage("The Agent paused because required information is missing.");
      return;
    }
    if (intent.origin === intent.destination) {
      setMessage("From and To must be different supported cities.");
      return;
    }
    const completeIntent = intent as TripIntent;
    const structuredInput = `Travel from ${completeIntent.origin} to ${completeIntent.destination} on ${completeIntent.departureDate} for ${completeIntent.purpose}, arrive before ${completeIntent.arriveBy}, total budget $${completeIntent.budget} for ${completeIntent.travelers} traveler${completeIntent.travelers > 1 ? "s" : ""}.`;
    setOriginalInput((current) => current || naturalInput.trim() || structuredInput);
    setRunning(true);
    setClarificationQuestions([]);
    try {
      applyAgentRun(await requestAgentRun(structuredInput));
    } catch {
      const generated = generateOptions(completeIntent, employee);
      setAgentRun(null);
      setOptions(generated);
      setSelectedId(generated[0]?.id ?? "");
      setExplanations({});
      setMessage(generated.length ? "The Agent endpoint was unavailable; deterministic option generation completed." : "No feasible option matches this demo route, arrival time and budget. Try a preset scenario.");
      requestAnimationFrame(() => document.getElementById("trip-options")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } finally {
      setRunning(false);
    }
  };

  const explainRecommendation = async (option: TravelOption) => {
    setExplainingId(option.id);
    const input = JSON.stringify({
      route: `${intent.origin} to ${intent.destination}`,
      label: option.label,
      costUsd: option.cost,
      durationMin: option.durationMin,
      emissionKg: option.emissionKg,
      policyStatus: option.policyStatus,
      reason: option.reason,
      tradeoff: option.tradeoff,
      alternatives: options.filter((item) => item.id !== option.id).map((item) => ({
        label: item.label,
        costUsd: item.cost,
        durationMin: item.durationMin,
        emissionKg: item.emissionKg,
        policyStatus: item.policyStatus,
      })),
    });
    const fallbackText = `${option.label} ranks first because ${option.reason} It costs $${option.cost.toLocaleString()}, takes ${option.durationMin} minutes door to door, produces ${option.emissionKg} kg CO₂e, and is marked ${option.policyStatus}. Main trade-off: ${option.tradeoff}`;
    try {
      const response = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "recommendationExplanation", input }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to explain recommendation");
      setExplanations((current) => ({
        ...current,
        [option.id]: { text: result.data?.explanation ?? fallbackText, mode: result.mode === "openai" ? "openai" : "fallback" },
      }));
    } catch {
      setExplanations((current) => ({ ...current, [option.id]: { text: fallbackText, mode: "fallback" } }));
    } finally {
      setExplainingId("");
    }
  };

  const submit = () => {
    if (!selected) return;
    const recommendedOptionId = agentRun?.recommendation?.option.id ?? options[0]?.id;
    if (recommendedOptionId && selected.id !== recommendedOptionId && !overrideReason.trim()) {
      setMessage("Add an override reason before submitting an option that differs from the Agent recommendation.");
      return;
    }
    const lowestCarbonOption = [...options].sort((a, b) => a.emissionKg - b.emissionKg)[0];
    const now = new Date().toISOString();
    const decisionSummary = createAgentDecisionSummary({ employee, selectedOption: selected, allOptions: options, agentRun });
    submitRequest({
      id: editableDraft?.id ?? `request-${Date.now()}`,
      employee,
      intent: intent as TripIntent,
      selectedOption: selected,
      lowestCarbonOption,
      allOptions: options,
      status: "DRAFT",
      submittedAt: editableDraft?.submittedAt ?? now,
      updatedAt: now,
      originalInput: originalInput || naturalInput.trim(),
      agentRun: agentRun ?? undefined,
      agentRecommendedOptionId: recommendedOptionId,
      overrideReason: selected.id !== recommendedOptionId ? overrideReason.trim() : undefined,
      decisionSummary,
      auditTrail: editableDraft?.auditTrail ?? [],
    });
    router.push("/approval");
  };

  if (workspace.activeRole !== "employee") return (
    <div className="mx-auto grid min-h-[68vh] max-w-[760px] place-items-center px-5 py-12"><section className="surface rounded-2xl p-8 text-center"><p className="eyebrow">Demo role boundary</p><h1 className="mt-2 text-2xl font-bold">Trip requests are created by the Employee.</h1><p className="mt-3 text-sm leading-6 text-[#617584]">Switch to Alex Morgan in the Demo Role Switcher, or continue to the approval workspace for {workspace.activeRole === "ceo" ? "executive" : "manager"} tasks.</p><button type="button" onClick={() => router.push("/approval")} className="mt-5 rounded-xl bg-[#102f46] px-5 py-3 text-sm font-bold text-white">Open Approval Inbox</button></section></div>
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-end">
        <div>
          <p className="eyebrow">Pre-trip decision workspace</p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-[-.035em] text-[#102a43] sm:text-4xl">Plan business travel before carbon becomes a sunk cost.</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-6 text-[#5c7182]">Compare executable options across emissions, cost, time, carbon budget and policy before you submit a request.</p>
        </div>
        <CarbonBudgetBar employee={employee} additionalKg={selected?.emissionKg ?? 0} />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[410px_minmax(0,1fr)]">
        <section className="surface self-start rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3"><div><p className="eyebrow">Trip intent</p><h2 className="mt-1 text-xl font-bold">What does the business need?</h2></div><CalendarDays className="text-[#1a7a5b]" size={22} /></div>
          <div className="mt-5 rounded-xl border border-[#cfe1da] bg-[#f4faf7] p-3.5">
            <label htmlFor="natural-input" className="flex items-center gap-2 text-xs font-bold text-[#274b3e]"><Sparkles size={14} />Describe your trip</label>
            <textarea id="natural-input" value={naturalInput} maxLength={800} onChange={(event) => setNaturalInput(event.target.value)} rows={4} placeholder="e.g. I need to travel from London to Paris next Friday for a client meeting, arrive by 10am, with a $450 budget for one traveler." className="mt-2 w-full resize-none bg-transparent text-sm leading-5 text-[#254457] outline-none placeholder:text-[#82958d]" />
            <p className="mt-2 text-[11px] leading-4 text-[#61796f]">AI extracts only the trip details you provide. Prices, emissions and policy decisions are calculated separately.</p>
            <div className="mt-2 flex items-center justify-between gap-3"><span className="text-[10px] text-[#71867b]">{naturalInput.length}/800</span><button type="button" onClick={parseNaturalInput} disabled={parsing || !naturalInput.trim()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#b8d7ca] bg-white px-3 py-1.5 text-xs font-bold text-[#116c4d] disabled:opacity-50">{parsing ? <LoaderCircle className="animate-spin" size={14} /> : <WandSparkles size={14} />}{parsing ? "Running Agent…" : "Run Agent & fill fields"}</button></div>
          </div>
          {message && <p className="mt-3 rounded-lg bg-[#edf3f7] px-3 py-2 text-xs leading-5 text-[#496578]" role="status">{message}</p>}
          <ClarificationCard questions={clarificationQuestions} />

          <div className="mt-5 grid grid-cols-2 gap-3">
            <label className="text-xs font-bold text-[#415d70]">From<select className="field mt-1.5" value={intent.origin} onChange={(event) => { const origin = event.target.value; setIntent((current) => ({ ...current, origin, destination: current.destination === origin ? "" : current.destination })); }}><option value="" disabled>Select origin</option>{CITIES.map((city) => <option key={city.id}>{city.name}</option>)}</select></label>
            <label className="text-xs font-bold text-[#415d70]">To<select className="field mt-1.5" value={intent.destination} onChange={(event) => update("destination", event.target.value)}><option value="" disabled>Select destination</option>{destinations.map((city) => <option key={city.id}>{city.name}</option>)}</select></label>
            <label className="col-span-2 text-xs font-bold text-[#415d70] sm:col-span-1">Departure date<input className="field mt-1.5" type="date" min={new Date().toISOString().slice(0, 10)} value={intent.departureDate} onChange={(event) => update("departureDate", event.target.value)} /></label>
            <label className="col-span-2 text-xs font-bold text-[#415d70] sm:col-span-1">Arrive by<input className="field mt-1.5" type="time" value={intent.arriveBy} onChange={(event) => update("arriveBy", event.target.value)} /></label>
            <label className="col-span-2 text-xs font-bold text-[#415d70]">Business purpose<select className="field mt-1.5" value={intent.purpose} onChange={(event) => update("purpose", event.target.value as TripPurpose)}><option value="" disabled>Select purpose</option>{["Customer meeting", "Conference", "Partner visit", "Internal", "Enablement"].map((purpose) => <option key={purpose}>{purpose}</option>)}</select></label>
            <label className="text-xs font-bold text-[#415d70]">Budget (USD)<input className="field mt-1.5" type="number" min="0" value={intent.budget} onChange={(event) => update("budget", event.target.value === "" ? "" : Number(event.target.value))} /></label>
            <label className="text-xs font-bold text-[#415d70]">Travelers<input className="field mt-1.5" type="number" min="1" max="20" value={intent.travelers} onChange={(event) => update("travelers", event.target.value === "" ? "" : Number(event.target.value))} /></label>
          </div>
          <button type="button" onClick={analyze} disabled={running} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f6f50] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#0b5c43] disabled:opacity-50">{running ? <LoaderCircle className="animate-spin" size={16} /> : null}{running ? "Running Agent…" : "Analyze trip"} {!running && <ArrowRight size={16} />}</button>
          <div className="mt-4"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#87959f]">Sample trips</p><div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={() => loadScenario(scenarios[0])} className="rounded-xl border border-[#b9dcca] bg-[#eff9f4] px-3 py-2 text-left text-xs font-bold text-[#126b4d]">Compliant trip</button><button type="button" onClick={() => loadScenario(scenarios[1])} className="rounded-xl border border-[#cbdde8] bg-[#f1f6fa] px-3 py-2 text-left text-xs font-bold text-[#315c75]">Internal trip</button><button type="button" onClick={() => loadScenario(scenarios[2])} className="rounded-xl border border-[#e3d0a4] bg-[#fff9eb] px-3 py-2 text-left text-xs font-bold text-[#745811]">Exception trip</button><button type="button" onClick={() => loadScenario(scenarios[3])} className="rounded-xl border border-[#e5c9c2] bg-[#fff5f2] px-3 py-2 text-left text-xs font-bold text-[#87463d]">Budget pressure</button></div></div>
        </section>

        <section id="trip-options" className="scroll-mt-24">
          <div className="flex items-end justify-between gap-4"><div><p className="eyebrow">Decision set</p><h2 className="mt-1 text-2xl font-bold tracking-[-.02em]">Compare feasible options</h2></div>{options.length > 0 && <p className="hidden max-w-sm text-right text-xs leading-5 text-[#6f808c] sm:block">Ranked by feasibility, policy status, then a transparent weighted score.</p>}</div>
          {options.length === 0 ? (
            <div className="surface mt-5 grid min-h-[450px] place-items-center rounded-2xl p-8 text-center"><div className="max-w-sm"><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#eaf5f0] text-[#157353]"><WandSparkles size={24} /></span><h3 className="mt-4 text-lg font-bold">Your decision set will appear here</h3><p className="mt-2 text-sm leading-6 text-[#697c8b]">Complete the trip intent and analyze it to compare 2–3 executable choices.</p></div></div>
          ) : (
            <>
              <div className="mt-5 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{options.map((option, index) => <OptionCard key={option.id} option={option} recommended={option.id === (agentRun?.recommendation?.option.id ?? options[0]?.id)} selected={option.id === selectedId} onSelect={() => { setSelectedId(option.id); if (option.id === (agentRun?.recommendation?.option.id ?? options[0]?.id)) setOverrideReason(""); }} onExplain={index === 0 ? () => explainRecommendation(option) : undefined} explaining={explainingId === option.id} explanation={explanations[option.id] ?? (option.id === agentRun?.recommendation?.option.id ? { text: agentRun.recommendation.explanation, mode: agentRun.recommendation.explanationMode === "openai" ? "openai" : "fallback" } : undefined)} citations={option.id === agentRun?.recommendation?.option.id ? agentRun.citations : []} confidence={option.id === agentRun?.recommendation?.option.id ? agentRun.confidence : undefined} distanceKm={findRoute(intent.origin, intent.destination)?.distanceKm} travelers={Number(intent.travelers) || 1} recommendedOption={agentRun?.recommendation?.option ?? options[0]} />)}</div>
              {selected && selected.id !== (agentRun?.recommendation?.option.id ?? options[0]?.id) && <div className="mt-5 rounded-2xl border border-[#e5d5a7] bg-[#fffaf0] p-4"><label htmlFor="override-reason" className="text-sm font-bold text-[#674d12]">Override reason <span className="text-red-700">required</span></label><p className="mt-1 text-xs leading-5 text-[#806b3c]">Explain why the selected option is preferable to the Agent recommendation. This will be visible to the manager.</p><textarea id="override-reason" rows={3} maxLength={500} value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} className="field mt-3 resize-y" placeholder="Business constraint, accessibility need, schedule requirement…" /></div>}
              <div className="surface mt-5 flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"><div><p className="text-sm font-bold text-[#15334b]">Ready to send this decision to a manager?</p><p className="mt-1 text-xs text-[#718291]">Your request, selected option, supporting evidence and any override reason will be saved.</p></div><button type="button" onClick={submit} disabled={!selected || Boolean(selected && selected.id !== (agentRun?.recommendation?.option.id ?? options[0]?.id) && !overrideReason.trim())} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#102f46] px-5 py-3 text-sm font-bold text-white hover:bg-[#0b2436] disabled:opacity-50">Submit request <ArrowRight size={16} /></button></div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
