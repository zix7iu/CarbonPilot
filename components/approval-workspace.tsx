"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CircleCheck, Clock3, FileText, Leaf, RotateCcw, Stamp } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { formatDuration } from "@/lib/trip-engine";
import { getActiveRequest, updateRequest } from "@/lib/storage";
import type { TravelRequest } from "@/lib/types";

function templateSummary(request: TravelRequest) {
  const deltaKg = request.selectedOption.emissionKg - request.lowestCarbonOption.emissionKg;
  const deltaCost = request.selectedOption.cost - request.lowestCarbonOption.cost;
  const policy = request.selectedOption.policyChecks.filter((check) => check.status !== "Compliant").map((check) => check.label).join(", ") || "no policy exceptions";
  return `${request.employee.name} requests ${request.selectedOption.label.toLowerCase()} travel from ${request.intent.origin} to ${request.intent.destination} for a ${request.intent.purpose.toLowerCase()}. Compared with the lowest-carbon feasible option, the selection changes cost by ${deltaCost >= 0 ? "+" : "-"}$${Math.abs(deltaCost).toLocaleString()} and emissions by ${deltaKg >= 0 ? "+" : "-"}${Math.abs(deltaKg).toFixed(1)} kg CO₂e. Review focus: ${policy}.`;
}

export function ApprovalWorkspace() {
  const [request, setRequest] = useState<TravelRequest | null | undefined>(undefined);

  useEffect(() => {
    const timer = window.setTimeout(() => setRequest(getActiveRequest()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const facts = useMemo(() => {
    if (!request) return null;
    return {
      costDelta: request.selectedOption.cost - request.lowestCarbonOption.cost,
      emissionDelta: request.selectedOption.emissionKg - request.lowestCarbonOption.emissionKg,
      policyHits: request.selectedOption.policyChecks.filter((check) => check.status !== "Compliant"),
    };
  }, [request]);

  useEffect(() => {
    if (!request || request.approvalSummary) return;
    const fallback = templateSummary(request);
    const input = JSON.stringify({
      employee: request.employee.name,
      route: `${request.intent.origin} to ${request.intent.destination}`,
      purpose: request.intent.purpose,
      selected: request.selectedOption.label,
      selectedCostUsd: request.selectedOption.cost,
      selectedEmissionKg: request.selectedOption.emissionKg,
      lowestCarbon: request.lowestCarbonOption.label,
      costDeltaUsd: request.selectedOption.cost - request.lowestCarbonOption.cost,
      emissionDeltaKg: request.selectedOption.emissionKg - request.lowestCarbonOption.emissionKg,
      policyHits: request.selectedOption.policyChecks.filter((check) => check.status !== "Compliant").map((check) => check.label),
    });
    fetch("/api/copilot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "approvalSummary", input }) })
      .then((response) => response.json())
      .then((result) => {
        const updated = { ...request, approvalSummary: result.data?.summary ?? fallback };
        updateRequest(updated); setRequest(updated);
      })
      .catch(() => {
        const updated = { ...request, approvalSummary: fallback };
        updateRequest(updated); setRequest(updated);
      });
  }, [request]);

  const decide = (status: "Approved" | "Changes requested") => {
    if (!request) return;
    const updated = { ...request, status, updatedAt: new Date().toISOString() };
    updateRequest(updated); setRequest(updated);
  };

  if (request === undefined) {
    return <div className="mx-auto min-h-[68vh] max-w-[900px] px-5 py-12" />;
  }

  if (request === null) {
    return <div className="mx-auto grid min-h-[68vh] max-w-[900px] place-items-center px-5 py-12"><div className="surface w-full rounded-2xl p-10 text-center"><Stamp className="mx-auto text-[#238064]" size={34} /><h1 className="mt-4 text-2xl font-bold">No travel request yet</h1><p className="mt-2 text-sm text-[#667b8b]">Analyze a demo trip and submit an option to open the manager view.</p><Link href="/" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#0f6f50] px-5 py-3 text-sm font-bold text-white"><ArrowLeft size={16} /> Plan a trip</Link></div></div>;
  }

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="eyebrow">Manager workspace</p><h1 className="mt-2 text-3xl font-bold tracking-[-.035em] sm:text-4xl">Review one decision, with the evidence attached.</h1><p className="mt-3 max-w-2xl text-[15px] leading-6 text-[#5c7182]">The AI summary organizes submitted facts. Policy, emissions and differences remain deterministic.</p></div>
        <span className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-2 text-xs font-bold ${request.status === "Approved" ? "bg-[#e7f6ee] text-[#146648]" : request.status === "Changes requested" ? "bg-[#fff1ee] text-[#973a31]" : "bg-[#fff7df] text-[#795a0d]"}`}>{request.status === "Approved" ? <CircleCheck size={15} /> : request.status === "Changes requested" ? <RotateCcw size={15} /> : <Clock3 size={15} />}{request.status}</span>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <section className="surface rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col gap-4 border-b border-[#e7eeeb] pb-5 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-[.12em] text-[#758894]">{request.employee.name} · {request.employee.businessUnit}</p><h2 className="mt-2 text-2xl font-bold">{request.intent.origin} <ArrowRight className="inline" size={18} /> {request.intent.destination}</h2><p className="mt-2 text-sm text-[#5f7484]">{request.intent.purpose} · {new Date(`${request.intent.departureDate}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · {request.intent.travelers} traveler{request.intent.travelers > 1 ? "s" : ""}</p></div><StatusBadge status={request.selectedOption.policyStatus} /></div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <DecisionPanel title="Selected option" primary>
                <p className="text-lg font-bold">{request.selectedOption.label}</p><p className="mt-2 text-sm text-[#536b7c]">${request.selectedOption.cost.toLocaleString()} · {formatDuration(request.selectedOption.durationMin)} · <strong className="text-[#126d4e]">{request.selectedOption.emissionKg} kg CO₂e</strong></p>
              </DecisionPanel>
              <DecisionPanel title="Lowest-carbon feasible">
                <p className="text-lg font-bold">{request.lowestCarbonOption.label}</p><p className="mt-2 text-sm text-[#536b7c]">${request.lowestCarbonOption.cost.toLocaleString()} · {formatDuration(request.lowestCarbonOption.durationMin)} · <strong className="text-[#126d4e]">{request.lowestCarbonOption.emissionKg} kg CO₂e</strong></p>
              </DecisionPanel>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#f4f7f6] p-4"><div><p className="text-[11px] font-bold uppercase tracking-[.1em] text-[#788895]">Cost difference</p><p className={`mt-1 text-xl font-bold tabular ${facts!.costDelta > 0 ? "text-[#8a5d16]" : "text-[#146648]"}`}>{facts!.costDelta >= 0 ? "+" : "-"}${Math.abs(facts!.costDelta).toLocaleString()}</p></div><div><p className="text-[11px] font-bold uppercase tracking-[.1em] text-[#788895]">Emission difference</p><p className={`mt-1 text-xl font-bold tabular ${facts!.emissionDelta > 0 ? "text-[#a13e34]" : "text-[#146648]"}`}>{facts!.emissionDelta >= 0 ? "+" : "-"}{Math.abs(facts!.emissionDelta).toFixed(1)} kg</p></div></div>
          </section>

          <section className="surface rounded-2xl p-5 sm:p-6"><div className="flex items-center gap-2"><FileText size={18} className="text-[#177555]" /><h2 className="text-lg font-bold">AI approval summary</h2></div><p className="mt-3 text-sm leading-6 text-[#405d70]">{request.approvalSummary ?? "Organizing submitted facts…"}</p><p className="mt-3 text-[11px] text-[#83919a]">Generated from submitted fields only; figures are not calculated by the model.</p></section>
        </div>

        <aside className="space-y-5">
          <section className="surface rounded-2xl p-5"><div className="flex items-center gap-2"><Leaf size={17} className="text-[#147353]" /><h2 className="font-bold">Policy evidence</h2></div><div className="mt-4 space-y-3">{request.selectedOption.policyChecks.map((check) => <div key={check.ruleId} className="rounded-xl border border-[#e2eae7] p-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-[#2f5065]">{check.label}</p><StatusBadge status={check.status} /></div><p className="mt-2 text-xs leading-5 text-[#6b7d89]">{check.detail}</p></div>)}</div></section>
          <section className="surface rounded-2xl p-5"><p className="text-sm font-bold">Decision</p><p className="mt-1 text-xs leading-5 text-[#71818d]">Both actions update localStorage so the state survives refresh.</p><div className="mt-4 grid gap-2"><button type="button" onClick={() => decide("Approved")} disabled={request.status === "Approved"} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0f6f50] px-4 py-3 text-sm font-bold text-white hover:bg-[#0b5c43] disabled:opacity-50"><Check size={16} /> Approve</button><button type="button" onClick={() => decide("Changes requested")} disabled={request.status === "Changes requested"} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#ccd9d4] bg-white px-4 py-3 text-sm font-bold text-[#27495e] hover:bg-[#f5f8f7] disabled:opacity-50"><RotateCcw size={15} /> Request changes</button></div></section>
        </aside>
      </div>
    </div>
  );
}

function DecisionPanel({ title, primary = false, children }: { title: string; primary?: boolean; children: React.ReactNode }) {
  return <div className={`rounded-xl border p-4 ${primary ? "border-[#a8d8c5] bg-[#f0faf5]" : "border-[#dce6e2] bg-white"}`}><p className="mb-2 text-[11px] font-bold uppercase tracking-[.1em] text-[#708491]">{title}</p>{children}</div>;
}
