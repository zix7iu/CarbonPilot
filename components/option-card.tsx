import { ArrowRight, BriefcaseBusiness, Leaf, Plane, TrainFront } from "lucide-react";
import { formatDuration } from "@/lib/trip-engine";
import type { TravelOption } from "@/lib/types";
import { StatusBadge } from "@/components/status-badge";

const icons = { train: TrainFront, economy: Plane, business: BriefcaseBusiness, virtual: Leaf };

export function OptionCard({ option, recommended, selected, onSelect }: { option: TravelOption; recommended: boolean; selected: boolean; onSelect: () => void }) {
  const Icon = icons[option.mode];
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`relative w-full rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-5 ${selected ? "border-[#137a57] ring-2 ring-[#137a57]/15" : recommended ? "border-[#a8d7c3]" : "border-[#dce6e2]"}`}
    >
      {recommended && <span className="absolute right-4 top-0 -translate-y-1/2 rounded-full bg-[#117654] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[.1em] text-white">Recommended</span>}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`grid size-10 place-items-center rounded-xl ${recommended ? "bg-[#e8f6ef] text-[#106d4e]" : "bg-[#edf3f7] text-[#274861]"}`}><Icon size={19} /></span>
          <div><h3 className="font-bold text-[#15334b]">{option.label}</h3><p className="mt-0.5 text-[11px] font-semibold text-[#80909b]">DEMO ESTIMATE</p></div>
        </div>
        <StatusBadge status={option.policyStatus} />
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-2 border-y border-[#edf1ef] py-4">
        <div><dt className="text-[11px] font-semibold text-[#768795]">Price</dt><dd className="mt-1 text-lg font-bold tabular text-[#15334b]">${option.cost.toLocaleString()}</dd></div>
        <div><dt className="text-[11px] font-semibold text-[#768795]">Door to door</dt><dd className="mt-1 text-lg font-bold tabular text-[#15334b]">{formatDuration(option.durationMin)}</dd></div>
        <div><dt className="text-[11px] font-semibold text-[#768795]">Emissions</dt><dd className="mt-1 text-lg font-bold tabular text-[#117654]">{option.emissionKg}<span className="ml-1 text-xs font-semibold">kg</span></dd></div>
      </dl>
      <p className="mt-4 min-h-10 text-sm leading-5 text-[#425d70]">{option.reason}</p>
      <div className="mt-3 flex items-center justify-between gap-3 text-xs">
        <span className="text-[#7a8995]">Trade-off: {option.tradeoff}</span>
        <span className={`inline-flex shrink-0 items-center gap-1 font-bold ${selected ? "text-[#117654]" : "text-[#496578]"}`}>{selected ? "Selected" : "Select"}<ArrowRight size={14} /></span>
      </div>
    </button>
  );
}
