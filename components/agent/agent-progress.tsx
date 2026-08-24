import { Check, Circle, DatabaseZap, FileSearch, Gauge, ListChecks, Sparkles } from "lucide-react";
import type { AgentRun } from "@/agent/contracts";

const progressItems = [
  { label: "Parsed intent", icon: ListChecks, complete: (run: AgentRun) => run.steps.some((step) => step.status === "INTENT_PARSED") },
  { label: "Retrieved policies", icon: FileSearch, complete: (run: AgentRun) => run.steps.some((step) => step.status === "POLICY_RETRIEVED") },
  { label: "Checked budget", icon: Gauge, complete: (run: AgentRun) => run.steps.some((step) => step.status === "TOOLS_EXECUTED") },
  { label: "Evaluated options", icon: DatabaseZap, complete: (run: AgentRun) => run.steps.some((step) => step.status === "TOOLS_EXECUTED") },
  { label: "Generated recommendation", icon: Sparkles, complete: (run: AgentRun) => run.steps.some((step) => step.status === "RECOMMENDATION_CREATED") },
];

export function AgentProgress({ run }: { run: AgentRun }) {
  return (
    <section className="surface rounded-2xl p-4 sm:p-5" aria-label="Agent progress">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="eyebrow">Agent progress</p><h2 className="mt-1 text-lg font-bold">Verified decision steps</h2></div>
        <span className="rounded-full bg-[#edf7f2] px-3 py-1 text-xs font-bold tabular text-[#0d6749]">{Math.round(run.confidence * 100)}% confidence</span>
      </div>
      <ol className="mobile-scroll mt-4 flex gap-2 pb-1 lg:grid lg:grid-cols-5">
        {progressItems.map((item, index) => {
          const complete = item.complete(run);
          const Icon = item.icon;
          return (
            <li key={item.label} className={`min-w-[150px] rounded-xl border p-3 ${complete ? "border-[#b9ddce] bg-[#eef8f3]" : "border-[#e1e8e5] bg-[#f8faf9]"}`}>
              <div className="flex items-center justify-between"><Icon size={16} className={complete ? "text-[#117654]" : "text-[#83929b]"} />{complete ? <Check size={15} className="text-[#117654]" /> : <Circle size={12} className="text-[#a5b0b6]" />}</div>
              <p className={`mt-2 text-xs font-bold ${complete ? "text-[#174f3d]" : "text-[#71828d]"}`}>{index + 1}. {item.label}</p>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-[11px] text-[#768894]">Completed steps are taken from the returned Agent trace; no simulated progress is shown.</p>
    </section>
  );
}
