"use client";

import { useMemo, useState } from "react";
import { AlertCircle, ArrowDownRight, BarChart3, Leaf, Route } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import insights from "@/data/insights.json";
import { calculateAvoidedEmissions } from "@/domain/scenario/calculate-avoided-emissions";

const COLORS = ["#137a57", "#295f7a", "#4d8b71", "#7c9caf", "#9ab9aa", "#c4d3ce", "#a8b3bd", "#d3ddd8", "#738d7f"];
const tonnes = (kg: number) => kg / 1000;
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function InsightsDashboard() {
  const [businessRate, setBusinessRate] = useState(35);
  const [virtualRate, setVirtualRate] = useState(30);
  const result = useMemo(
    () => calculateAvoidedEmissions({
      cohorts: insights.scenario.cohorts,
      businessConversionRate: businessRate,
      virtualizationRate: virtualRate,
      economyResidualFactor: insights.scenario.economyResidualFactor,
    }),
    [businessRate, virtualRate],
  );
  const modeData = insights.byMode.map((item) => ({ name: item.name.replace(" Flight", ""), value: tonnes(item.emissionsKg) }));
  const buData = insights.byBusinessUnit.slice(0, 7).map((item) => ({ name: item.name, value: Math.round(tonnes(item.emissionsKg)) }));

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div><p className="eyebrow">Portfolio emissions</p><h1 className="mt-2 text-3xl font-bold tracking-[-.035em] sm:text-4xl">See where policy can change the next decision.</h1><p className="mt-3 max-w-2xl text-[15px] leading-6 text-[#5c7182]">Explore travel emissions, policy hotspots and the potential effect of targeted interventions.</p></div>
        <div className="inline-flex w-fit rounded-full border border-[#cfe0da] bg-white px-3 py-2 text-xs font-bold text-[#416354]">Demo portfolio</div>
      </div>

      <section className="surface mt-8 overflow-hidden rounded-2xl">
        <div className="grid md:grid-cols-3">
          <Metric label="Total emissions" value={`${Math.round(tonnes(insights.summary.totalEmissionsKg)).toLocaleString()} tCO₂e`} note="Calculated from source rows" />
          <Metric label="Travel records" value={insights.summary.totalTrips.toLocaleString()} note="Aggregated locally" bordered />
          <Metric label="Out of policy" value={`${(insights.summary.outOfPolicyRate * 100).toFixed(1)}%`} note={`${insights.summary.outOfPolicyTrips.toLocaleString()} of ${insights.summary.totalTrips.toLocaleString()} records`} bordered />
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[.9fr_1.1fr]">
        <section className="surface rounded-2xl p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3"><div><p className="eyebrow">Mode mix</p><h2 className="mt-1 text-xl font-bold">Emissions share by transport</h2></div><BarChart3 size={20} className="text-[#177555]" /></div>
          <div className="mt-5 grid gap-4 sm:grid-cols-[220px_1fr] sm:items-center">
            <div className="h-[220px]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={modeData} dataKey="value" nameKey="name" innerRadius={58} outerRadius={88} paddingAngle={2}>{modeData.map((_, index) => <Cell key={index} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip formatter={(value) => [`${Number(value).toLocaleString(undefined, { maximumFractionDigits: 0 })} tCO₂e`, "Emissions"]} /></PieChart></ResponsiveContainer></div>
            <div className="space-y-2">{modeData.slice(0, 5).map((item, index) => <div key={item.name} className="flex items-center justify-between gap-3 text-xs"><span className="flex min-w-0 items-center gap-2 text-[#526979]"><span className="size-2.5 shrink-0 rounded-full" style={{ background: COLORS[index] }} /><span className="truncate">{item.name}</span></span><strong className="tabular text-[#284759]">{((item.value / tonnes(insights.summary.totalEmissionsKg)) * 100).toFixed(1)}%</strong></div>)}</div>
          </div>
        </section>

        <section className="surface rounded-2xl p-5 sm:p-6">
          <div><p className="eyebrow">Business units</p><h2 className="mt-1 text-xl font-bold">Highest-emitting teams</h2></div>
          <div className="mt-5 h-[270px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={buData} layout="vertical" margin={{ left: 18, right: 20 }}><CartesianGrid stroke="#edf1ef" horizontal={false} /><XAxis type="number" tickFormatter={(value) => `${Math.round(value / 1000)}k`} tick={{ fill: "#718391", fontSize: 11 }} axisLine={false} tickLine={false} /><YAxis type="category" dataKey="name" width={118} tick={{ fill: "#455f70", fontSize: 11 }} axisLine={false} tickLine={false} /><Tooltip formatter={(value) => [`${Number(value).toLocaleString()} tCO₂e`, "Emissions"]} cursor={{ fill: "#f2f6f4" }} /><Bar dataKey="value" fill="#1b7458" radius={[0, 5, 5, 0]} barSize={16} /></BarChart></ResponsiveContainer></div>
        </section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.12fr_.88fr]">
        <section className="surface rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between"><div><p className="eyebrow">Route hotspots</p><h2 className="mt-1 text-xl font-bold">High-emission routes</h2></div><Route size={20} className="text-[#177555]" /></div>
          <div className="mt-5 divide-y divide-[#e8efec]">{insights.topRoutes.slice(0, 7).map((route, index) => <div key={route.name} className="grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-3 py-3"><span className="text-xs font-bold tabular text-[#99a6ad]">{String(index + 1).padStart(2, "0")}</span><div><p className="text-sm font-bold text-[#294b60]">{route.name}</p><p className="mt-0.5 text-[11px] text-[#7c8c97]">{route.trips.toLocaleString()} records</p></div><strong className="text-sm tabular text-[#164f3e]">{compact.format(tonnes(route.emissionsKg))} t</strong></div>)}</div>
        </section>

        <section className="rounded-2xl border border-[#b9d8ca] bg-[#edf8f3] p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-3"><div><p className="eyebrow">Strategy simulator</p><h2 className="mt-1 text-xl font-bold">Estimate an intervention</h2><p className="mt-2 text-xs leading-5 text-[#587466]">Policies are applied sequentially to overlapping cohorts. Combined savings are not added twice.</p></div><Leaf size={21} className="text-[#117354]" /></div>
          <div className="mt-6 space-y-6">
            <Slider label="Business to Economy conversion rate" value={businessRate} onChange={setBusinessRate} />
            <Slider label="Internal travel virtualization rate" value={virtualRate} onChange={setVirtualRate} />
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-white p-4 shadow-sm"><span className="grid size-8 place-items-center rounded-lg bg-[#e7f6ee] text-[#126b4c]"><ArrowDownRight size={17} /></span><p className="mt-3 text-[11px] font-bold uppercase tracking-[.09em] text-[#6f8378]">Estimated reduction</p><p className="mt-1 text-2xl font-bold tabular text-[#0e5d43]">{Math.round(tonnes(result.reductionKg)).toLocaleString()}<span className="ml-1 text-sm">tCO₂e</span></p></div>
            <div className="rounded-xl bg-white p-4 shadow-sm"><span className="grid size-8 place-items-center rounded-lg bg-[#edf3f7] text-[#27526b]"><AlertCircle size={17} /></span><p className="mt-3 text-[11px] font-bold uppercase tracking-[.09em] text-[#6f7f8a]">Affected trips</p><p className="mt-1 text-2xl font-bold tabular text-[#173e56]">{result.affectedTrips.toLocaleString()}</p></div>
          </div>
          <p className="mt-4 text-[11px] leading-5 text-[#6f8177]">Business-class conversion and travel virtualization are applied sequentially so overlapping trips are counted once.</p>
        </section>
      </div>
    </div>
  );
}

function Metric({ label, value, note, bordered = false }: { label: string; value: string; note: string; bordered?: boolean }) {
  return <div className={`p-5 sm:p-6 ${bordered ? "border-t border-[#e4ebe8] md:border-l md:border-t-0" : ""}`}><p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#798b96]">{label}</p><p className="mt-2 text-3xl font-bold tracking-[-.035em] tabular text-[#123a50]">{value}</p><p className="mt-1 text-xs text-[#81909a]">{note}</p></div>;
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <label className="block"><span className="flex items-center justify-between gap-4 text-xs font-bold text-[#365748]"><span>{label}</span><span className="rounded-md bg-white px-2 py-1 tabular text-[#0f6b4c]">{value}%</span></span><input className="mt-3 w-full" type="range" min="0" max="100" step="5" value={value} onChange={(event) => onChange(Number(event.target.value))} /></label>;
}
