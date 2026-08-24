import { CircleGauge } from "lucide-react";
import { checkCarbonBudget } from "@/domain/budget/check-carbon-budget";
import type { Employee } from "@/lib/types";

export function CarbonBudgetBar({ employee, additionalKg = 0 }: { employee: Employee; additionalKg?: number }) {
  const budget = checkCarbonBudget({
    annualBudgetKg: employee.annualBudgetKg,
    usedKg: employee.usedKg,
    committedKg: employee.committedKg,
    additionalKg,
  });
  const over = budget.remainingKg < 0;
  return (
    <section className="surface rounded-2xl px-4 py-4 sm:px-5" aria-label="Annual carbon budget">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-[#edf3f7] text-[#24445f]"><CircleGauge size={20} /></span>
          <div>
            <p className="text-sm font-bold text-[#17324a]">{employee.name}&apos;s annual carbon budget</p>
            <p className="text-xs text-[#6d7f8e]">Used and committed travel · demo profile</p>
          </div>
        </div>
        <div className="flex items-baseline gap-1 text-sm tabular">
          <strong className={over ? "text-[#a43a30]" : "text-[#123e32]"}>{Math.round(budget.usedKg + budget.committedKg + additionalKg).toLocaleString()}</strong>
          <span className="text-[#718291]">/ {budget.annualKg.toLocaleString()} kg CO₂e</span>
        </div>
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#e5ece9]">
        <div className={`h-full rounded-full transition-all duration-500 ${over ? "bg-[#bd4e42]" : "bg-[#18815e]"}`} style={{ width: `${budget.utilization}%` }} />
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-[#718291]">
        <span>Used {employee.usedKg.toLocaleString()} · Committed {employee.committedKg.toLocaleString()} kg</span>
        <span className={over ? "font-bold text-[#a43a30]" : "font-semibold text-[#346052]"}>{over ? `${Math.abs(Math.round(budget.remainingKg)).toLocaleString()} kg over budget` : `${Math.round(budget.remainingKg).toLocaleString()} kg remaining`}</span>
      </div>
    </section>
  );
}
