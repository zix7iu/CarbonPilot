"use client";

import { ArrowRight, Gauge, Leaf, Route, TrainFront, Users } from "lucide-react";
import Link from "next/link";
import { useDemoWorkspace } from "@/components/demo-workspace-provider";
import { calculateDepartmentCarbonDashboard, calculateWorkflowDashboard } from "@/domain/workflow/dashboard";
import { SALES_CARBON_CONTEXT } from "@/lib/sales-carbon-context";

const kg = (value: number) => `${Math.round(value).toLocaleString()} kg`;

export function CarbonDashboard() {
  const { workspace } = useDemoWorkspace();
  const travel = calculateWorkflowDashboard({ requests: workspace.requests });
  const department = calculateDepartmentCarbonDashboard({ requests: workspace.requests, ...SALES_CARBON_CONTEXT });
  const percentage = Math.min(100, department.usageRate * 100);

  return <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="eyebrow">Sales carbon workspace</p><h1 className="mt-2 text-3xl font-bold tracking-[-.035em] sm:text-4xl">Carbon Dashboard</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#5c7182]">Track the Sales team&apos;s quarterly carbon budget, approved travel and upcoming commitments.</p></div>
      <span className="rounded-full border border-[#cfe0da] bg-white px-3 py-2 text-xs font-bold text-[#416354]">Sales · {department.quarterLabel}</span>
    </div>

    <section className="surface mt-8 overflow-hidden rounded-2xl">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4">
        <Metric icon={Gauge} label="Quarter budget" value={kg(department.quarterBudgetKg)} />
        <Metric icon={Leaf} label="Used this quarter" value={kg(department.usedKg)} />
        <Metric icon={Route} label="Remaining" value={kg(department.remainingKg)} />
        <Metric icon={Users} label="Sales team" value={`${department.headcount} people`} />
      </div>
      <div className="border-t border-[#e4ebe8] p-5 sm:p-6">
        <div className="flex items-end justify-between gap-4"><div><p className="text-sm font-bold text-[#274b3e]">Department budget usage</p><p className="mt-1 text-xs text-[#718291]">{department.usageRate.toLocaleString("en-US", { style: "percent", maximumFractionDigits: 1 })} used · {department.remainingKg > 0 ? kg(department.remainingKg) : `${kg(Math.abs(department.remainingKg))} over`} remaining</p></div><strong className="text-2xl text-[#15394e]">{percentage.toFixed(1)}%</strong></div>
        <div className="mt-4 h-3 overflow-hidden rounded-full bg-[#e5ece9]"><div className="h-full rounded-full bg-[#18815e]" style={{ width: `${percentage}%` }} /></div>
      </div>
    </section>

    <div className="mt-6 grid gap-6 lg:grid-cols-[.78fr_1.22fr]">
      <section className="surface rounded-2xl p-5 sm:p-6">
        <p className="eyebrow">Usage breakdown</p><h2 className="mt-1 text-xl font-bold">Where the budget stands</h2>
        <div className="mt-5 space-y-4">
          <Breakdown label="Other Sales employees" value={department.otherEmployeesUsedKg} note={`${department.headcount - 1} team members`} />
          <Breakdown label="Alex's approved travel" value={department.employeeApprovedKg} note={`${department.approvedTrips} approved Sales trip${department.approvedTrips === 1 ? "" : "s"}`} />
          <Breakdown label="Pending pipeline" value={department.pendingPipelineKg} note="Not counted as used until final approval" muted />
        </div>
        <div className="mt-5 rounded-xl bg-[#f1f7f4] p-4"><p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#70867b]">If pending trips are approved</p><p className="mt-1 text-lg font-bold text-[#214b3d]">{kg(department.projectedRemainingKg)} remaining</p></div>
      </section>

      <section className="surface rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between"><div><p className="eyebrow">Approval feed</p><h2 className="mt-1 text-xl font-bold">Recent approved trips</h2></div><Link href="/approval" className="inline-flex items-center gap-1 text-xs font-bold text-[#147253]">Approval Inbox <ArrowRight size={14} /></Link></div>
        <div className="mt-4 divide-y divide-[#e6eeeb]">{travel.recentApprovedTrips.length ? travel.recentApprovedTrips.map((request) => <div key={request.id} className="grid gap-2 py-4 sm:grid-cols-[1fr_auto] sm:items-center"><div><p className="text-sm font-bold text-[#24475b]">{request.intent.origin} → {request.intent.destination}</p><p className="mt-1 text-xs text-[#718291]">{request.employee.name} · {request.selectedOption.label} · {request.intent.purpose}</p></div><div className="text-left sm:text-right"><p className="text-sm font-bold text-[#126b4d]">{request.selectedOption.emissionKg.toLocaleString()} kg CO₂e</p><p className="text-[10px] font-bold uppercase text-[#759087]">Approved</p></div></div>) : <p className="rounded-xl bg-[#f5f8f7] p-5 text-sm text-[#718291]">No approved requests yet.</p>}</div>
        <div className="mt-5 grid grid-cols-3 gap-2 border-t border-[#e6eeeb] pt-5"><MiniMetric label="Approved trips" value={String(travel.approvedTrips)} /><MiniMetric label="Avoided emissions" value={kg(travel.avoidedEmissionsKg)} /><MiniMetric label="Rail adoption" value={`${(travel.railAdoptionRate * 100).toFixed(0)}%`} icon={<TrainFront size={14} />} /></div>
      </section>
    </div>
  </div>;
}

function Metric({ icon: Icon, label, value }: { icon: typeof Route; label: string; value: string }) {
  return <div className="border-b border-[#e4ebe8] p-5 last:border-0 sm:border-r lg:border-b-0"><span className="grid size-9 place-items-center rounded-xl bg-[#eaf6f0] text-[#167356]"><Icon size={18} /></span><p className="mt-4 text-[10px] font-bold uppercase tracking-[.1em] text-[#798b96]">{label}</p><p className="mt-1 text-2xl font-bold tracking-[-.03em] text-[#15394e]">{value}</p></div>;
}

function Breakdown({ label, value, note, muted = false }: { label: string; value: number; note: string; muted?: boolean }) {
  return <div className="flex items-start justify-between gap-4"><div><p className="text-sm font-bold text-[#34556a]">{label}</p><p className="mt-0.5 text-[11px] text-[#7a8a94]">{note}</p></div><strong className={muted ? "text-[#6f8290]" : "text-[#14694e]"}>{kg(value)}</strong></div>;
}

function MiniMetric({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return <div><p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[.08em] text-[#7a8c95]">{icon}{label}</p><p className="mt-1 text-sm font-bold text-[#24475b]">{value}</p></div>;
}
