import {
  ArrowRight,
  BriefcaseBusiness,
  ExternalLink,
  Leaf,
  LoaderCircle,
  Plane,
  Sparkles,
  TrainFront,
} from "lucide-react";
import { formatDuration } from "@/lib/trip-engine";
import { calculateEmissions } from "@/domain/emissions/calculate-emissions";
import type { RetrievalResult } from "@/domain/knowledge/schemas";
import type { TravelOption } from "@/lib/types";
import { StatusBadge } from "@/components/status-badge";
import { PolicyCitation } from "@/components/rag/policy-citation";

const icons = { train: TrainFront, economy: Plane, business: BriefcaseBusiness, virtual: Leaf };

interface OptionCardProps {
  option: TravelOption;
  recommended: boolean;
  selected: boolean;
  onSelect: () => void;
  onExplain?: () => void;
  explaining?: boolean;
  explanation?: { text: string; mode: "openai" | "fallback" };
  citations?: RetrievalResult["hits"];
  confidence?: number;
  distanceKm?: number;
  travelers?: number;
  recommendedOption?: TravelOption;
}

export function OptionCard({
  option,
  recommended,
  selected,
  onSelect,
  onExplain,
  explaining = false,
  explanation,
  citations = [],
  confidence,
  distanceKm,
  travelers = 1,
  recommendedOption,
}: OptionCardProps) {
  const Icon = icons[option.mode];
  const modeled = option.source === "Modeled demo estimate";
  const nonCompliantRules = option.policyChecks.filter((check) => check.status !== "Compliant");
  const calculation = distanceKm === undefined ? null : calculateEmissions({ distanceKm, mode: option.mode, travelers });

  return (
    <article
      onClick={onSelect}
      className={`relative w-full cursor-pointer rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-5 ${selected ? "border-[#137a57] ring-2 ring-[#137a57]/15" : recommended ? "border-[#a8d7c3]" : "border-[#dce6e2]"}`}
    >
      {recommended && <span className="absolute right-4 top-0 -translate-y-1/2 rounded-full bg-[#117654] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[.1em] text-white">Recommended</span>}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`grid size-10 place-items-center rounded-xl ${recommended ? "bg-[#e8f6ef] text-[#106d4e]" : "bg-[#edf3f7] text-[#274861]"}`}><Icon size={19} /></span>
          <div><h3 className="font-bold text-[#15334b]">{option.label}</h3></div>
        </div>
        <StatusBadge status={option.policyStatus} />
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-2 border-y border-[#edf1ef] py-4">
        <div><dt className="text-[11px] font-semibold text-[#768795]">Price</dt><dd className="mt-1 text-lg font-bold tabular text-[#15334b]">${option.cost.toLocaleString()}</dd></div>
        <div><dt className="text-[11px] font-semibold text-[#768795]">Door to door</dt><dd className="mt-1 text-lg font-bold tabular text-[#15334b]">{formatDuration(option.durationMin)}</dd></div>
        <div><dt className="text-[11px] font-semibold text-[#768795]">Emissions</dt><dd className="mt-1 text-lg font-bold tabular text-[#117654]">{option.emissionKg}<span className="ml-1 text-xs font-semibold">kg</span></dd></div>
      </dl>

      {option.policyStatus !== "Compliant" && (
        <div className="mt-4 rounded-xl border border-[#ead8a9] bg-[#fff8e6] px-3 py-2.5 text-xs text-[#73560e]">
          <p className="font-extrabold">Needs manager review</p>
          <p className="mt-1 leading-5">Triggered: {nonCompliantRules.map((check) => `${check.label} (${check.policyId})`).join(", ") || option.policyStatus}.</p>
        </div>
      )}

      {option.flightService && (
        <div className="mt-4 rounded-xl border border-[#dce8e3] bg-[#f7faf9] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-extrabold uppercase tracking-[.08em] text-[#416557]">{option.flightService.label}</p>
            <a href={option.flightService.bookingUrl} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0f6f50] hover:underline">Search on Trip.com <ExternalLink size={12} /></a>
          </div>
          <div className="mt-2 space-y-2">
            {option.flightService.segments.map((segment) => (
              <div key={`${segment.flightNumber}-${segment.departureAirport}`} className="grid grid-cols-[1fr_auto] gap-2 text-xs text-[#365468]">
                <div><strong>{segment.flightNumber}</strong> · {segment.carrier}<br /><span className="text-[#6d7f8a]">{segment.departureAirport} {segment.departureTime} → {segment.arrivalAirport} {segment.arrivalTime}</span></div>
                <span className="text-right text-[11px] text-[#6d7f8a]">{segment.aircraft}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-4 text-[#7b898f]">Illustrative service reference only. Verify schedule, aircraft, fare and availability before booking.</p>
        </div>
      )}

      {modeled && option.mode !== "virtual" && (
        <div className="mt-4 rounded-xl border border-[#ecdcae] bg-[#fffaf0] px-3 py-2 text-[11px] leading-4 text-[#765d20]">
          <strong>Schedule verification required.</strong> This route is modeled from city distance and has no live timetable or fare connection.
        </div>
      )}

      <div className="mt-4 min-h-10">
        <p className="text-[10px] font-extrabold uppercase tracking-[.1em] text-[#758894]">{recommended ? "Why selected" : "Why not selected"}</p>
        <p className="mt-1 text-sm leading-5 text-[#425d70]">{recommended ? option.reason : `${option.policyStatus !== "Compliant" ? `Requires ${option.policyStatus.toLowerCase()} handling. ` : "Ranked below the recommendation on the deterministic score. "}${option.tradeoff}`}</p>
      </div>
      <p className="mt-3 text-xs text-[#7a8995]">Trade-off: {option.tradeoff}{!recommended && recommendedOption ? ` Recommended score ${recommendedOption.score}; this option ${option.score}.` : ""}</p>

      <details className="mt-4 rounded-xl border border-[#e1e9e6] bg-[#fafcfb]">
        <summary className="cursor-pointer px-3 py-2.5 text-xs font-bold text-[#35566a]">Calculation details</summary>
        <div className="border-t border-[#e5ece9] px-3 py-3 text-[11px] leading-5 text-[#657b89]">
          <p>Price: ${(option.cost / travelers).toLocaleString("en-US", { maximumFractionDigits: 2 })} per traveler × {travelers} = ${option.cost.toLocaleString("en-US")}.</p>
          {calculation && <p>{option.mode === "virtual" ? `Emissions: 0.2 kg CO₂e × ${travelers} traveler(s)` : `Emissions: ${distanceKm?.toLocaleString("en-US")} km × ${calculation.factorKgPerPassengerKm} kg CO₂e/passenger-km × ${travelers}`} = {option.emissionKg} kg CO₂e.</p>}
          {calculation && <p>Factor version: {calculation.factorVersion}. Ranking score: {option.score}.</p>}
        </div>
      </details>

      <details className="mt-3 rounded-xl border border-[#dbe7e2] bg-white">
        <summary className="cursor-pointer px-3 py-2.5 text-xs font-bold text-[#35566a]">Policy evidence · {option.policyChecks.length} rule checks</summary>
        <div className="space-y-2 border-t border-[#e5ece9] p-3">
          {option.policyChecks.map((check) => <div key={`${check.policyId}-${check.matchedRule}`} className="rounded-lg bg-[#f5f8f7] p-2.5"><div className="flex items-center justify-between gap-2"><p className="text-[11px] font-bold text-[#2f5065]">{check.label}</p><span className="text-[10px] font-bold text-[#718397]">v{check.version}</span></div><p className="mt-1 text-[11px] leading-4 text-[#657b89]">{check.reason}</p><p className="mt-1 text-[10px] text-[#87959e]">Matched: {check.matchedRule}</p></div>)}
          {recommended && citations.map((citation) => <PolicyCitation key={citation.citationId} citation={citation} />)}
        </div>
      </details>

      {recommended && (
        <div className="mt-4 border-t border-[#edf1ef] pt-4">
          {confidence !== undefined && <p className="mb-3 text-[11px] font-bold text-[#5d7484]">Recommendation confidence: <span className="tabular text-[#116c4d]">{Math.round(confidence * 100)}%</span></p>}
          {explanation ? (
            <div className="rounded-xl bg-[#eef8f3] p-3">
              <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[.1em] text-[#126d4e]"><Sparkles size={13} />{explanation.mode === "openai" ? "AI-generated explanation" : "Rule-based explanation"}</p>
              <p className="mt-2 text-xs leading-5 text-[#39586a]">{explanation.text}</p>
            </div>
          ) : (
            <button type="button" onClick={(event) => { event.stopPropagation(); onExplain?.(); }} disabled={explaining} className="inline-flex items-center gap-1.5 rounded-lg border border-[#b8d7ca] bg-[#f7fbf9] px-3 py-2 text-xs font-bold text-[#116c4d] hover:bg-[#eef8f3] disabled:opacity-50">
              {explaining ? <LoaderCircle className="animate-spin" size={14} /> : <Sparkles size={14} />}{explaining ? "AI is explaining…" : "Explain this recommendation"}
            </button>
          )}
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <button type="button" onClick={(event) => { event.stopPropagation(); onSelect(); }} aria-pressed={selected} className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold ${selected ? "bg-[#e8f6ef] text-[#117654]" : "bg-[#edf3f7] text-[#496578] hover:bg-[#e3ebf0]"}`}>{selected ? "Selected" : "Select"}<ArrowRight size={14} /></button>
      </div>
    </article>
  );
}
