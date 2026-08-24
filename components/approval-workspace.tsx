"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Ban, Check, CircleCheck, Clock3, FileQuestion, Leaf, RotateCcw, Stamp, X } from "lucide-react";
import { useDemoWorkspace } from "@/components/demo-workspace-provider";
import { PolicyCitation } from "@/components/rag/policy-citation";
import { StatusBadge } from "@/components/status-badge";
import { canActOnRequest, getApprovalLevel } from "@/domain/workflow/approval-workflow";
import { selectInboxRequests } from "@/domain/workflow/inbox";
import { personForRole } from "@/lib/demo-team";
import type { RejectionReason, RequestStatus, TravelOption, TravelRequest, WorkflowAction } from "@/lib/types";

const rejectionReasons: RejectionReason[] = ["Policy violation", "Insufficient information", "Budget concern", "Lower-carbon alternative available", "Other"];
const statusLabel: Record<RequestStatus, string> = {
  DRAFT: "Draft", PENDING_MANAGER: "Pending manager", PENDING_CEO: "Pending CEO",
  APPROVED: "Approved", REJECTED: "Rejected", NEEDS_INFORMATION: "Needs information",
};

function statusStyle(status: RequestStatus) {
  if (status === "APPROVED") return "bg-[#e7f6ee] text-[#146648]";
  if (status === "REJECTED") return "bg-[#fff0ee] text-[#973a31]";
  if (status === "NEEDS_INFORMATION" || status === "DRAFT") return "bg-[#edf3f7] text-[#3e6178]";
  if (status === "PENDING_CEO") return "bg-[#fff0e7] text-[#8b4a23]";
  return "bg-[#fff7df] text-[#795a0d]";
}

export function ApprovalWorkspace() {
  const { workspace, selectRequest, act, switchRole } = useDemoWorkspace();
  const router = useRouter();
  const requests = useMemo(() => selectInboxRequests({ role: workspace.activeRole, requests: workspace.requests, employeeId: "emp-noah", limit: 7 }), [workspace.activeRole, workspace.requests]);
  const request = requests.find((item) => item.id === workspace.activeRequestId) ?? requests[0] ?? null;
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ request: TravelRequest; message: string; role: "employee" | "manager" | "ceo" } | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState<RejectionReason | "">("");

  const perform = (action: WorkflowAction, reason?: RejectionReason) => {
    if (!request) return;
    try {
      const updated = act({ requestId: request.id, action, reason, note });
      setError(""); setRejectOpen(false); setRejectReason(""); setNote("");
      setSuccess({ request: updated, role: workspace.activeRole, message: action === "APPROVE" ? "Request approved and added to the Carbon Dashboard." : action === "ESCALATE" ? "Recommendation saved and request escalated to the CEO." : action === "REJECT" ? "Rejection saved and the Employee was notified." : action === "REQUEST_INFORMATION" ? "The Employee was asked for more information." : "Request reopened for editing." });
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "The workflow action could not be completed.");
    }
  };

  if (!request) return <div className="mx-auto grid min-h-[68vh] max-w-[900px] place-items-center px-5 py-12"><div className="surface w-full rounded-2xl p-10 text-center"><Stamp className="mx-auto text-[#238064]" size={34} /><h1 className="mt-4 text-2xl font-bold">No requests for this role</h1><p className="mt-2 text-sm text-[#667b8b]">Switch roles or create a new Employee request.</p><Link href="/" className="mt-6 inline-flex rounded-xl bg-[#0f6f50] px-5 py-3 text-sm font-bold text-white">Plan a trip</Link></div></div>;

  const summary = request.decisionSummary;
  const approvalLevel = getApprovalLevel({ agentStatus: summary.agentStatus, policyOutcome: summary.policyOutcome });
  const agentOption = request.allOptions.find((option) => option.id === request.agentRecommendedOptionId) ?? request.allOptions[0];
  const canApprove = canActOnRequest({ request, role: workspace.activeRole, action: "APPROVE" });
  const canEscalate = canActOnRequest({ request, role: workspace.activeRole, action: "ESCALATE" });
  const canReject = canActOnRequest({ request, role: workspace.activeRole, action: "REJECT" });
  const canRequestInfo = canActOnRequest({ request, role: workspace.activeRole, action: "REQUEST_INFORMATION" });
  const canReopen = canActOnRequest({ request, role: workspace.activeRole, action: "REOPEN" });

  return <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="eyebrow">{workspace.activeRole === "employee" ? "My travel requests" : workspace.activeRole === "manager" ? "Manager approval inbox" : "Executive approval inbox"}</p><h1 className="mt-2 text-3xl font-bold tracking-[-.035em] sm:text-4xl">Travel decisions and approvals.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#5c7182]">Review the request, recommendation, trade-offs and policy evidence.</p></div><span className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-2 text-xs font-bold ${statusStyle(request.status)}`}>{request.status === "APPROVED" ? <CircleCheck size={15} /> : request.status === "REJECTED" ? <Ban size={15} /> : request.status === "NEEDS_INFORMATION" ? <FileQuestion size={15} /> : <Clock3 size={15} />}{statusLabel[request.status]}</span></div>

    {success?.role === workspace.activeRole && <section role="status" className="mt-6 rounded-2xl border border-[#a9d5c2] bg-[#edf9f3] p-5"><div className="flex items-start gap-3"><CircleCheck className="mt-0.5 text-[#147253]" size={22} /><div><p className="font-bold text-[#164d3c]">Workflow updated</p><p className="mt-1 text-sm text-[#537268]">{success.message}</p><div className="mt-4 flex flex-wrap gap-2">{success.request.status === "APPROVED" && <Link href="/dashboard" className="rounded-lg bg-[#0f6f50] px-3 py-2 text-xs font-bold text-white">View Carbon Dashboard</Link>}<button type="button" onClick={() => setSuccess(null)} className="rounded-lg border border-[#bfd8ce] bg-white px-3 py-2 text-xs font-bold text-[#315f50]">Back to Approval Inbox</button>{workspace.activeRole !== "employee" && <button type="button" onClick={() => switchRole("employee")} className="rounded-lg border border-[#bfd8ce] bg-white px-3 py-2 text-xs font-bold text-[#315f50]">View as Employee</button>}</div></div></div></section>}

    <div className="mt-6 grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="surface self-start rounded-2xl p-3 lg:sticky lg:top-24"><div className="px-2 py-2"><p className="text-sm font-bold">{workspace.activeRole === "employee" ? "My requests" : "Approval Inbox"}</p><p className="mt-1 text-[11px] text-[#758691]">{requests.length} request{requests.length === 1 ? "" : "s"}</p></div><div className="mt-1 space-y-1">{requests.map((item) => <button key={item.id} type="button" onClick={() => { selectRequest(item.id); setSuccess(null); setError(""); }} className={`w-full rounded-xl border p-3 text-left ${item.id === request.id ? "border-[#9bcbb8] bg-[#edf8f3]" : "border-transparent hover:bg-[#f5f8f7]"}`}><div className="flex items-center justify-between gap-2"><p className="truncate text-xs font-bold text-[#25485b]">{item.intent.origin} → {item.intent.destination}</p><span className="text-[9px] font-extrabold uppercase text-[#72858f]">{statusLabel[item.status]}</span></div><p className="mt-1 text-[11px] text-[#738590]">{item.selectedOption.label} · {item.decisionSummary.policyOutcome.replaceAll("_", " ")}</p></button>)}</div></aside>

      <main className="space-y-6">
        <section className="surface rounded-2xl p-5 sm:p-6"><p className="eyebrow">Original requirement</p><blockquote className="mt-3 rounded-xl border-l-4 border-[#8fc5af] bg-[#f2f8f5] p-4 text-sm leading-6 text-[#36566a]">“{request.originalInput || `${request.intent.origin} to ${request.intent.destination} for ${request.intent.purpose}`}”</blockquote><div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row"><div><p className="text-xs font-bold uppercase tracking-[.1em] text-[#758894]">{request.employee.name} · {request.employee.businessUnit}</p><h2 className="mt-2 text-2xl font-bold">{request.intent.origin} <ArrowRight className="inline" size={18} /> {request.intent.destination}</h2><p className="mt-2 text-sm text-[#5f7484]">{request.intent.purpose} · {request.intent.departureDate} · {request.intent.travelers} traveler{request.intent.travelers > 1 ? "s" : ""}</p></div><StatusBadge status={request.selectedOption.policyStatus} /></div>{request.auditTrail.findLast((entry) => entry.action === "REJECT") && <div className="mt-4 rounded-xl border border-[#e7c8c3] bg-[#fff5f3] p-4"><p className="text-xs font-bold text-[#8c3f37]">Rejection reason: {request.auditTrail.findLast((entry) => entry.action === "REJECT")?.reason}</p><p className="mt-1 text-xs text-[#755955]">{request.auditTrail.findLast((entry) => entry.action === "REJECT")?.note}</p></div>}</section>

        <AgentDecisionSummaryCard request={request} agentOption={agentOption} approvalLevel={approvalLevel} />

        <section className="surface rounded-2xl p-5 sm:p-6"><h2 className="text-lg font-bold">Alternatives and trade-offs</h2><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{request.allOptions.map((option) => <OptionSummary key={option.id} option={option} selected={option.id === request.selectedOption.id} agentPick={option.id === agentOption?.id} />)}</div></section>

        <section className="surface rounded-2xl p-5 sm:p-6"><h2 className="text-lg font-bold">Approval Timeline</h2><ol className="mt-5 space-y-4">{request.auditTrail.map((entry) => <li key={entry.id} className="grid grid-cols-[20px_1fr] gap-3"><span className="mt-1 grid size-5 place-items-center rounded-full bg-[#dff2e9] text-[#147253]"><span className="size-1.5 rounded-full bg-current" /></span><div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-bold">{entry.action.replaceAll("_", " ")}</p><span className="text-[10px] font-bold uppercase text-[#72858f]">{personForRole(entry.actorRole).name} · {entry.actorRole}</span></div><p className="mt-1 text-xs text-[#718291]">{statusLabel[entry.fromStatus]} → {statusLabel[entry.toStatus]} · {new Date(entry.timestamp).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>{entry.reason && <p className="mt-1 text-xs font-semibold text-[#825247]">{entry.reason}</p>}{entry.note && <p className="mt-1 text-xs leading-5 text-[#5e7381]">{entry.note}</p>}</div></li>)}</ol></section>

        {(canApprove || canEscalate || canReject || canRequestInfo || canReopen) && <section className="surface rounded-2xl p-5 sm:p-6"><h2 className="text-lg font-bold">Authorized action</h2><p className="mt-1 text-xs text-[#71818d]">Role permissions and state transitions are enforced by the workflow function, not only by these buttons.</p>{(canEscalate || (workspace.activeRole === "ceo" && canApprove) || canRequestInfo) && <label className="mt-4 block text-xs font-bold text-[#415d70]">Reviewer note <span className="font-normal text-[#71818d]">{canEscalate ? "required for escalation" : workspace.activeRole === "ceo" && canApprove ? "required for executive approval" : "required when requesting information; optional otherwise"}</span><textarea rows={3} maxLength={500} className="field mt-2 resize-y" value={note} onChange={(event) => setNote(event.target.value)} placeholder={canEscalate ? "Manager recommendation for the CEO…" : "Decision context or information needed…"} /></label>}{error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-800">{error}</p>}<div className="mt-4 flex flex-wrap gap-2">{canApprove && <button type="button" onClick={() => perform("APPROVE")} className="inline-flex items-center gap-2 rounded-xl bg-[#0f6f50] px-4 py-3 text-sm font-bold text-white"><Check size={16} /> Approve</button>}{canEscalate && <button type="button" onClick={() => perform("ESCALATE")} className="inline-flex items-center gap-2 rounded-xl bg-[#8a5d17] px-4 py-3 text-sm font-bold text-white"><ArrowRight size={16} /> Recommend &amp; Escalate</button>}{canReject && <button type="button" onClick={() => setRejectOpen(true)} className="inline-flex items-center gap-2 rounded-xl border border-[#e4c3bf] bg-[#fff7f5] px-4 py-3 text-sm font-bold text-[#8d3d35]"><Ban size={15} /> Reject</button>}{canRequestInfo && <button type="button" onClick={() => perform("REQUEST_INFORMATION")} className="inline-flex items-center gap-2 rounded-xl border border-[#ccd9d4] bg-white px-4 py-3 text-sm font-bold text-[#27495e]"><FileQuestion size={15} /> Request information</button>}{canReopen && <button type="button" onClick={() => { perform("REOPEN"); router.push("/"); }} className="inline-flex items-center gap-2 rounded-xl bg-[#102f46] px-4 py-3 text-sm font-bold text-white"><RotateCcw size={15} /> Edit and Resubmit</button>}</div></section>}
      </main>
    </div>

    {rejectOpen && <div className="fixed inset-0 z-[70] grid place-items-center bg-[#102a43]/35 p-4" role="dialog" aria-modal="true" aria-labelledby="reject-title"><div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6"><div className="flex items-start justify-between"><div><p className="eyebrow">Human decision</p><h2 id="reject-title" className="mt-1 text-xl font-bold">Reject this request?</h2></div><button type="button" onClick={() => setRejectOpen(false)} className="grid size-8 place-items-center rounded-lg hover:bg-[#f1f5f3]" aria-label="Close"><X size={17} /></button></div><label className="mt-5 block text-xs font-bold text-[#415d70]">Rejection reason <span className="text-red-700">required</span><select className="field mt-2" value={rejectReason} onChange={(event) => setRejectReason(event.target.value as RejectionReason)}><option value="">Select a reason</option>{rejectionReasons.map((reason) => <option key={reason}>{reason}</option>)}</select></label><label className="mt-4 block text-xs font-bold text-[#415d70]">Additional note <span className="font-normal">optional</span><textarea rows={3} maxLength={500} className="field mt-2 resize-y" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Context for the Employee…" /></label>{error && <p className="mt-3 text-xs text-red-800">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setRejectOpen(false)} className="rounded-xl border border-[#d4dfdb] px-4 py-2.5 text-sm font-bold">Cancel</button><button type="button" disabled={!rejectReason} onClick={() => rejectReason && perform("REJECT", rejectReason)} className="rounded-xl bg-[#9b4339] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Confirm rejection</button></div></div></div>}
  </div>;
}

function AgentDecisionSummaryCard({ request, agentOption, approvalLevel }: { request: TravelRequest; agentOption?: TravelOption; approvalLevel: string }) {
  const summary = request.decisionSummary;
  const costDelta = request.selectedOption.cost - (agentOption?.cost ?? request.selectedOption.cost);
  const carbonDelta = request.selectedOption.emissionKg - (agentOption?.emissionKg ?? request.selectedOption.emissionKg);
  const timeDelta = request.selectedOption.durationMin - (agentOption?.durationMin ?? request.selectedOption.durationMin);
  return <section className="rounded-2xl border border-[#b7d9cb] bg-[#f0faf5] p-5 shadow-sm sm:p-6"><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex items-center gap-2"><Leaf size={18} className="text-[#147253]" /><h2 className="text-lg font-bold">Decision Summary</h2></div><p className="mt-2 text-sm leading-6 text-[#48685d]">{summary.recommendedAction}</p></div><span className="w-fit rounded-full bg-white px-3 py-1.5 text-[10px] font-extrabold uppercase text-[#166c50]">{summary.policyOutcome.replaceAll("_", " ")}</span></div><div className="mt-5 grid gap-3 sm:grid-cols-3"><SummaryValue label="Carbon emissions" value={`${summary.carbonEmissionsKg.toLocaleString()} kg`} /><SummaryValue label="Budget status" value={summary.budgetStatus} /><SummaryValue label="Approval route" value={approvalLevel.replaceAll("_", " ")} /></div><div className="mt-4 grid gap-4 lg:grid-cols-2"><div className="rounded-xl bg-white p-4"><p className="text-xs font-bold">Risk flags</p>{summary.riskFlags.length ? <ul className="mt-2 space-y-1 text-xs leading-5 text-[#647783]">{summary.riskFlags.map((flag) => <li key={flag} className="flex gap-2"><AlertTriangle size={13} className="mt-1 shrink-0 text-[#9b6420]" />{flag}</li>)}</ul> : <p className="mt-2 text-xs text-[#647783]">No deterministic risk flags.</p>}</div><div className="rounded-xl bg-white p-4"><p className="text-xs font-bold">Lower-carbon alternative</p><p className="mt-2 text-xs leading-5 text-[#647783]">{summary.lowerCarbonAlternative ? `${summary.lowerCarbonAlternative.label}: ${summary.lowerCarbonAlternative.emissionKg} kg CO₂e, saving ${summary.lowerCarbonAlternative.savingsKg} kg.` : "The submitted option is already the lowest-carbon feasible choice."}</p><p className="mt-3 text-[10px] font-bold uppercase text-[#7b8c95]">Submitted vs recommended · cost {costDelta >= 0 ? "+" : ""}${costDelta} · carbon {carbonDelta >= 0 ? "+" : ""}{carbonDelta.toFixed(1)} kg · time {timeDelta >= 0 ? "+" : ""}{timeDelta} min</p></div></div><div className="mt-4"><p className="text-xs font-bold">Policy evidence</p>{request.agentRun?.citations.length ? <div className="mt-2 grid gap-2 lg:grid-cols-2">{request.agentRun.citations.map((citation) => <PolicyCitation key={citation.citationId} citation={citation} />)}</div> : <div className="mt-2 grid gap-2 lg:grid-cols-2">{request.selectedOption.policyChecks.map((check) => <div key={`${check.policyId}-${check.ruleId}`} className="rounded-xl bg-white p-3"><div className="flex justify-between gap-2"><p className="text-xs font-bold">{check.policyId} · {check.ruleId}</p><span className="text-[10px] font-bold">v{check.version}</span></div><p className="mt-1 text-xs leading-5 text-[#697c87]">{check.reason}</p></div>)}</div>}</div></section>;
}

function SummaryValue({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-white p-3"><p className="text-[10px] font-bold uppercase tracking-[.08em] text-[#7a8c95]">{label}</p><p className="mt-1 text-sm font-bold capitalize text-[#234b3e]">{value}</p></div>;
}
function OptionSummary({ option, selected, agentPick }: { option: TravelOption; selected: boolean; agentPick: boolean }) { return <div className={`rounded-xl border p-4 ${selected ? "border-[#137a57] bg-[#eff9f4]" : "border-[#dce6e2] bg-white"}`}><div className="flex flex-wrap gap-1">{selected && <span className="rounded bg-[#dff2e9] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#147253]">Submitted</span>}{agentPick && <span className="rounded bg-[#e8eff5] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#315c75]">Agent pick</span>}</div><p className="mt-2 text-sm font-bold">{option.label}</p><p className="mt-2 text-xs text-[#5d7484]">${option.cost.toLocaleString()} · {Math.floor(option.durationMin / 60)}h {option.durationMin % 60}m · {option.emissionKg} kg</p><div className="mt-3"><StatusBadge status={option.policyStatus} /></div><p className="mt-3 text-[11px] leading-5 text-[#71818d]">{option.reason}</p></div>; }
