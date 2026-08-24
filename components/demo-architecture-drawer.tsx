"use client";

import { useState } from "react";
import { Bot, Braces, Database, FileSearch, Info, ShieldCheck, X } from "lucide-react";

const layers = [
  { icon: Bot, title: "AI", text: "Parses natural language and rewrites explanations. It cannot decide emissions, budgets, compliance, or rankings." },
  { icon: FileSearch, title: "Policy evidence", text: "Retrieves relevant sections from versioned policy documents and attaches expandable citations." },
  { icon: Braces, title: "Deterministic rules", text: "TypeScript calculates emissions, carbon budget, feasibility, policy status, scenarios, and option ranking." },
  { icon: ShieldCheck, title: "Human control", text: "Employees choose an option; managers approve, reject, request information, or document an override." },
  { icon: Database, title: "Demo workspace", text: "Keeps the role-based approval workflow and trip history on this device." },
];

export function DemoArchitectureDrawer() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Open demo architecture" className="flex items-center gap-1.5 rounded-lg border border-[#d7e2de] p-2 text-xs font-bold text-[#5c7180] hover:bg-[#f5f8f7] xl:px-3"><Info size={14} /><span className="hidden xl:inline">Demo architecture</span></button>
      {open && <><div className="fixed inset-0 z-50 bg-[#102a43]/25" onClick={() => setOpen(false)} aria-hidden="true" />
      <aside role="dialog" aria-modal="true" aria-label="Demo architecture" className="fixed inset-y-0 right-0 z-[60] w-full max-w-md bg-[#f7faf9] shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#dce6e2] bg-white p-5"><div><p className="eyebrow">How the demo works</p><h2 className="mt-1 text-xl font-bold">Demo architecture</h2></div><button type="button" onClick={() => setOpen(false)} aria-label="Close architecture drawer" className="rounded-lg border border-[#dce6e2] p-2 text-[#587080]"><X size={18} /></button></div>
        <div className="space-y-3 overflow-y-auto p-5">
          {layers.map(({ icon: Icon, title, text }) => <section key={title} className="rounded-xl border border-[#dce6e2] bg-white p-4"><div className="flex items-center gap-2 text-[#126d4e]"><Icon size={17} /><h3 className="text-sm font-bold">{title}</h3></div><p className="mt-2 text-xs leading-5 text-[#5e7585]">{text}</p></section>)}
          <p className="rounded-xl bg-[#eaf3f7] p-4 text-xs leading-5 text-[#496578]">This is a portfolio decision-support concept—not a ticketing platform, employee system, payment service, or formal Scope 3 accounting product.</p>
        </div>
      </aside></>}
    </>
  );
}
