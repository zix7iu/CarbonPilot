"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, Gauge, Leaf, RotateCcw, Route, Stamp } from "lucide-react";
import { DemoArchitectureDrawer } from "@/components/demo-architecture-drawer";
import { DemoWorkspaceProvider, useDemoWorkspace } from "@/components/demo-workspace-provider";
import { DemoRoleSwitcher } from "@/components/demo-role-switcher";
import { DemoNotifications } from "@/components/demo-notifications";

const nav = [
  { href: "/", label: "Plan a Trip", icon: Route },
  { href: "/approval", label: "Approval", icon: Stamp },
  { href: "/dashboard", label: "Carbon Dashboard", icon: Gauge },
  { href: "/insights", label: "Insights", icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  return <DemoWorkspaceProvider><AppShellContent>{children}</AppShellContent></DemoWorkspaceProvider>;
}

function AppShellContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { reset } = useDemoWorkspace();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-[#dce6e2] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center gap-5 px-4 py-3 sm:px-6 lg:px-10">
          <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="CarbonPilot AI home">
            <span className="grid size-9 place-items-center rounded-xl bg-[#0f6f50] text-white shadow-sm">
              <Leaf size={19} strokeWidth={2.2} />
            </span>
            <span>
              <span className="block text-[15px] font-bold leading-4 tracking-[-.01em] text-[#102a43]">CarbonPilot AI</span>
              <span className="hidden text-[10px] font-bold uppercase tracking-[.15em] text-[#718397] sm:block">Travel decision support</span>
            </span>
          </Link>
          <nav className="mobile-scroll ml-auto flex items-center gap-1" aria-label="Primary navigation">
            {nav.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    active ? "bg-[#e9f7f0] text-[#0d6749]" : "text-[#52697c] hover:bg-[#f2f6f5] hover:text-[#102a43]"
                  }`}
                >
                  <Icon size={16} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <DemoArchitectureDrawer />
          <DemoNotifications />
          <DemoRoleSwitcher />
          <button
            type="button"
            onClick={() => {
              if (!window.confirm("Reset all local Demo Workspace requests, decisions and notifications?")) return;
              reset();
              router.push("/");
              router.refresh();
            }}
            className="hidden items-center gap-1.5 rounded-lg border border-[#d7e2de] px-3 py-2 text-xs font-bold text-[#5c7180] hover:bg-[#f5f8f7] md:flex"
          >
            <RotateCcw size={14} /> Reset Demo Data
          </button>
        </div>
      </header>
      <main>{children}</main>
      <footer className="mx-auto flex max-w-[1440px] flex-col gap-2 border-t border-[#dce6e2] px-5 py-6 text-xs text-[#687c8c] sm:flex-row sm:items-center sm:justify-between lg:px-10">
        <span>CarbonPilot Demo Workspace</span>
        <span>Concept developed from a Celonis-sponsored Columbia MSBA capstone.</span>
      </footer>
    </div>
  );
}
