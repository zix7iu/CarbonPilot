"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, LoaderCircle, Sparkles, WandSparkles } from "lucide-react";
import { CarbonBudgetBar } from "@/components/carbon-budget-bar";
import { OptionCard } from "@/components/option-card";
import { CITIES, deterministicParseIntent, EMPLOYEES, generateOptions } from "@/lib/trip-engine";
import { saveRequest } from "@/lib/storage";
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
  const employee = EMPLOYEES[0];
  const [intent, setIntent] = useState<TripFormIntent>(initialIntent);
  const [naturalInput, setNaturalInput] = useState("");
  const [options, setOptions] = useState<TravelOption[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [parsing, setParsing] = useState(false);
  const [message, setMessage] = useState("");
  const [explainingId, setExplainingId] = useState("");
  const [explanations, setExplanations] = useState<Record<string, { text: string; mode: "openai" | "fallback" }>>({});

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
    setMessage("");
  };

  const parseNaturalInput = async () => {
    setParsing(true);
    setMessage("");
    let parsed = deterministicParseIntent(naturalInput);
    let parseMode: "openai" | "fallback" = "fallback";
    try {
      const response = await fetch("/api/copilot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "parseIntent", input: naturalInput }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to analyze trip");
      if (result.data) parsed = result.data;
      if (result.mode === "openai") parseMode = "openai";
      if (result.fallbackReason) {
        const labels: Record<string, string> = {
          authentication: "The API key was rejected",
          rate_limit: "The AI provider has no available quota or is rate-limited",
          timeout: "The AI request timed out",
          api_error: "The AI service returned an error",
          output_error: "The AI returned incomplete or invalid structured output",
          missing_api_key: "No server API key was found",
        };
        const diagnostic = result.providerDiagnostic
          ? [result.providerDiagnostic.status && `HTTP ${result.providerDiagnostic.status}`, result.providerDiagnostic.code, result.providerDiagnostic.type]
              .filter(Boolean)
              .join(" · ")
          : "";
        parsed.note = `${labels[result.fallbackReason] ?? "AI was unavailable"}${diagnostic ? ` (${diagnostic})` : ""}; local extraction was used.`;
      }
    } catch {
      // The local parser already ran, so the demo remains usable if the API is unavailable.
    }
    const origin = parsed.origin && CITIES.some((city) => city.name === parsed.origin) ? parsed.origin : "";
    const destination = parsed.destination && CITIES.some((city) => city.name === parsed.destination) ? parsed.destination : "";
    const filled = [
      origin && "From",
      destination && "To",
      parsed.departureDate && "date",
      parsed.arriveBy && "arrival time",
      parsed.purpose && "purpose",
      parsed.budget !== null && "budget",
      parsed.travelers !== null && "travelers",
    ].filter(Boolean);
    setIntent((current) => ({
      ...current,
      origin,
      destination: origin === destination ? "" : destination,
      departureDate: parsed.departureDate ?? "",
      arriveBy: parsed.arriveBy ?? "",
      purpose: (parsed.purpose as TripPurpose | null) ?? "",
      budget: parsed.budget ?? "",
      travelers: parsed.travelers ?? "",
    }));
    setOptions([]);
    setSelectedId("");
    setExplanations({});
    setMessage(
      filled.length
        ? `${parseMode === "openai" ? "AI" : "Local fallback"} filled ${filled.join(", ")}${parsed.note ? ` — ${parsed.note}` : ""} Review before analyzing.`
        : "No supported trip details were recognized. Try a demo route and include a date.",
    );
    setParsing(false);
  };

  const analyze = () => {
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
      setMessage(`Complete ${missing.join(", ")} before analyzing the trip.`);
      return;
    }
    if (intent.origin === intent.destination) {
      setMessage("From and To must be different supported cities.");
      return;
    }
    const completeIntent = intent as TripIntent;
    const generated = generateOptions(completeIntent, employee);
    setOptions(generated);
    setSelectedId(generated[0]?.id ?? "");
    setExplanations({});
    setMessage(generated.length ? "" : "No feasible option matches this demo route, arrival time and budget. Try a preset scenario.");
    requestAnimationFrame(() => document.getElementById("trip-options")?.scrollIntoView({ behavior: "smooth", block: "start" }));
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
    const lowestCarbonOption = [...options].sort((a, b) => a.emissionKg - b.emissionKg)[0];
    const now = new Date().toISOString();
    saveRequest({
      id: `request-${Date.now()}`,
      employee,
      intent: intent as TripIntent,
      selectedOption: selected,
      lowestCarbonOption,
      allOptions: options,
      status: "Manager review",
      submittedAt: now,
      updatedAt: now,
    });
    router.push("/approval");
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-end">
        <div>
          <p className="eyebrow">Pre-trip decision workspace</p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-[-.035em] text-[#102a43] sm:text-4xl">Plan business travel before carbon becomes a sunk cost.</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-6 text-[#5c7182]">Compare executable options across emissions, cost, time, carbon budget and policy—before you submit a request.</p>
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
            <div className="mt-2 flex items-center justify-between gap-3"><span className="text-[10px] text-[#71867b]">{naturalInput.length}/800</span><button type="button" onClick={parseNaturalInput} disabled={parsing || !naturalInput.trim()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#b8d7ca] bg-white px-3 py-1.5 text-xs font-bold text-[#116c4d] disabled:opacity-50">{parsing ? <LoaderCircle className="animate-spin" size={14} /> : <WandSparkles size={14} />}{parsing ? "Analyzing…" : "Analyze & fill fields"}</button></div>
          </div>
          {message && <p className="mt-3 rounded-lg bg-[#edf3f7] px-3 py-2 text-xs leading-5 text-[#496578]" role="status">{message}</p>}

          <div className="mt-5 grid grid-cols-2 gap-3">
            <label className="text-xs font-bold text-[#415d70]">From<select className="field mt-1.5" value={intent.origin} onChange={(event) => { const origin = event.target.value; setIntent((current) => ({ ...current, origin, destination: current.destination === origin ? "" : current.destination })); }}><option value="" disabled>Select origin</option>{CITIES.map((city) => <option key={city.id}>{city.name}</option>)}</select></label>
            <label className="text-xs font-bold text-[#415d70]">To<select className="field mt-1.5" value={intent.destination} onChange={(event) => update("destination", event.target.value)}><option value="" disabled>Select destination</option>{destinations.map((city) => <option key={city.id}>{city.name}</option>)}</select></label>
            <label className="col-span-2 text-xs font-bold text-[#415d70] sm:col-span-1">Departure date<input className="field mt-1.5" type="date" min={new Date().toISOString().slice(0, 10)} value={intent.departureDate} onChange={(event) => update("departureDate", event.target.value)} /></label>
            <label className="col-span-2 text-xs font-bold text-[#415d70] sm:col-span-1">Arrive by<input className="field mt-1.5" type="time" value={intent.arriveBy} onChange={(event) => update("arriveBy", event.target.value)} /></label>
            <label className="col-span-2 text-xs font-bold text-[#415d70]">Business purpose<select className="field mt-1.5" value={intent.purpose} onChange={(event) => update("purpose", event.target.value as TripPurpose)}><option value="" disabled>Select purpose</option>{["Customer meeting", "Conference", "Partner visit", "Internal", "Enablement"].map((purpose) => <option key={purpose}>{purpose}</option>)}</select></label>
            <label className="text-xs font-bold text-[#415d70]">Budget (USD)<input className="field mt-1.5" type="number" min="0" value={intent.budget} onChange={(event) => update("budget", event.target.value === "" ? "" : Number(event.target.value))} /></label>
            <label className="text-xs font-bold text-[#415d70]">Travelers<input className="field mt-1.5" type="number" min="1" max="20" value={intent.travelers} onChange={(event) => update("travelers", event.target.value === "" ? "" : Number(event.target.value))} /></label>
          </div>
          <button type="button" onClick={analyze} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f6f50] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#0b5c43]">Analyze trip <ArrowRight size={16} /></button>
          <div className="mt-4"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#87959f]">Demo scenarios</p><div className="mt-2 flex flex-wrap gap-1.5">{scenarios.map((scenario) => <button key={scenario.label} type="button" onClick={() => loadScenario(scenario)} className="rounded-full border border-[#d5e1dd] bg-[#f8faf9] px-2.5 py-1.5 text-[11px] font-semibold text-[#506c60] hover:border-[#9fc7b6] hover:text-[#116c4d]">{scenario.label}</button>)}</div></div>
        </section>

        <section id="trip-options" className="scroll-mt-24">
          <div className="flex items-end justify-between gap-4"><div><p className="eyebrow">Decision set</p><h2 className="mt-1 text-2xl font-bold tracking-[-.02em]">Compare feasible options</h2></div>{options.length > 0 && <p className="hidden max-w-sm text-right text-xs leading-5 text-[#6f808c] sm:block">Ranked by feasibility, policy status, then a transparent weighted score.</p>}</div>
          {options.length === 0 ? (
            <div className="surface mt-5 grid min-h-[450px] place-items-center rounded-2xl p-8 text-center"><div className="max-w-sm"><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#eaf5f0] text-[#157353]"><WandSparkles size={24} /></span><h3 className="mt-4 text-lg font-bold">Your decision set will appear here</h3><p className="mt-2 text-sm leading-6 text-[#697c8b]">Complete the trip intent and analyze it to compare 2–3 executable choices.</p></div></div>
          ) : (
            <>
              <div className="mt-5 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{options.map((option, index) => <OptionCard key={option.id} option={option} recommended={index === 0} selected={option.id === selectedId} onSelect={() => setSelectedId(option.id)} onExplain={index === 0 ? () => explainRecommendation(option) : undefined} explaining={explainingId === option.id} explanation={explanations[option.id]} />)}</div>
              <div className="surface mt-5 flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"><div><p className="text-sm font-bold text-[#15334b]">Ready to send this decision to a manager?</p><p className="mt-1 text-xs text-[#718291]">The selected option, alternatives and policy evidence will be saved on this device.</p></div><button type="button" onClick={submit} disabled={!selected} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#102f46] px-5 py-3 text-sm font-bold text-white hover:bg-[#0b2436] disabled:opacity-50">Submit request <ArrowRight size={16} /></button></div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
