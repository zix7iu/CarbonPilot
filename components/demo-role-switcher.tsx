"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { DemoAvatar } from "@/components/demo-avatar";
import { useDemoWorkspace } from "@/components/demo-workspace-provider";
import { DEMO_TEAM, personForRole } from "@/lib/demo-team";

export function DemoRoleSwitcher() {
  const { workspace, switchRole } = useDemoWorkspace();
  const [open, setOpen] = useState(false);
  const active = personForRole(workspace.activeRole);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex items-center gap-2 rounded-xl border border-[#d5e2dd] bg-white p-1.5 pr-2.5 text-left hover:bg-[#f7faf9]">
        <DemoAvatar role={active.role} size={34} />
        <span className="hidden min-w-0 lg:block"><span className="block text-[10px] font-bold uppercase tracking-[.1em] text-[#7a8c96]">Demo Workspace · View as</span><span className="block max-w-32 truncate text-xs font-bold text-[#17354a]">{active.name}</span></span>
        <span className="text-[10px] font-extrabold capitalize text-[#315c50] lg:hidden">{active.role === "manager" ? "Manager" : active.role.toUpperCase()}</span>
        <ChevronDown size={14} className="text-[#668074]" />
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-72 rounded-2xl border border-[#d7e3df] bg-white p-2 shadow-[0_18px_50px_rgba(24,55,43,.16)]">
          <div className="px-3 py-2"><p className="text-xs font-extrabold uppercase tracking-[.12em] text-[#167356]">Demo Workspace</p><p className="mt-1 text-[11px] text-[#748691]">Switch roles without authentication.</p></div>
          {DEMO_TEAM.map((person) => <button key={person.id} type="button" onClick={() => { switchRole(person.role); setOpen(false); }} className={`mt-1 flex w-full items-center gap-3 rounded-xl p-2.5 text-left ${person.role === active.role ? "bg-[#edf8f3]" : "hover:bg-[#f5f8f7]"}`}><DemoAvatar role={person.role} size={40} /><span className="min-w-0"><span className="block text-sm font-bold text-[#17354a]">{person.name}</span><span className="block text-xs text-[#71838f]">{person.role === "manager" ? "Department Manager" : person.role === "ceo" ? "CEO" : "Employee"}</span></span>{person.role === active.role && <span className="ml-auto text-[10px] font-extrabold uppercase text-[#147253]">Current</span>}</button>)}
        </div>
      )}
    </div>
  );
}
