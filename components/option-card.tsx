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
import type { TravelOption } from "@/lib/types";
import { StatusBadge } from "@/components/status-badge";

const icons = { train: TrainFront, economy: Plane, business: BriefcaseBusiness, virtual: Leaf };

interface OptionCardProps {
  option: TravelOption;
  recommended: boolean;
  selected: boolean;
  onSelect: () => void;
  onExplain?: () => void;
  explaining?: boolean;
  explanation?: { text: string; mode: "openai" | "fallback" };
}

export function OptionCard({
  option,
  recommended,
  selected,
  onSelect,
  onExplain,
  explaining = false,
  explanation,
}: OptionCardProps) {
  const Icon = icons[option.mode];
  const modeled = option.source === "Modeled demo estimate";

  return (
    <article
      onClick={onSelect}
      className={`relative w-full cursor-pointer rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-5 ${selected ? "border-[#137a57] ring-2 ring-[#137a57]/15" : recommended ? "border-[#a8d7c3]" : "border-[#dce6e2]"}`}
    >
      {recommended && <span className="absolute right-4 top-0 -translate-y-1/2 rounded-full bg-[#117654] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[.1em] text-white">Recommended</span>}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`grid size-10 place-items-center rounded-xl ${recommended ? "bg-[#e8f6ef] text-[#106d4e]" : "bg-[#edf3f7] text-[#274861]"}`}><Icon size={19} /></span>
          <div><h3 className="font-bold text-[#15334b]">{option.label}</h3><p className="mt-0.5 text-[11px] font-semibold uppercase text-[#80909b]">{option.source}</p></div>
        </div>
        <StatusBadge status={option.policyStatus} />
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-2 border-y border-[#edf1ef] py-4">
        <div><dt className="text-[11px] font-semibold text-[#768795]">Price</dt><dd className="mt-1 text-lg font-bold tabular text-[#15334b]">${option.cost.toLocaleString()}</dd></div>
        <div><dt className="text-[11px] font-semibold text-[#768795]">Door to door</dt><dd className="mt-1 text-lg font-bold tabular text-[#15334b]">{formatDuration(option.durationMin)}</dd></div>
        <div><dt className="text-[11px] font-semibold text-[#768795]">Emissions</dt><dd className="mt-1 text-lg font-bold tabular text-[#117654]">{option.emissionKg}<span className="ml-1 text-xs font-semibold">kg</span></dd></div>
      </dl>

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

      <p className="mt-4 min-h-10 text-sm leading-5 text-[#425d70]">{option.reason}</p>
      <p className="mt-3 text-xs text-[#7a8995]">Trade-off: {option.tradeoff}</p>

      {recommended && (
        <div className="mt-4 border-t border-[#edf1ef] pt-4">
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
