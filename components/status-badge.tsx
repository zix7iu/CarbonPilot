import { AlertTriangle, CheckCircle2, CircleAlert } from "lucide-react";
import type { PolicyStatus } from "@/lib/types";

const styles = {
  Compliant: "border-[#bfe3d4] bg-[#ebf8f2] text-[#126346]",
  Review: "border-[#ead8a9] bg-[#fff8e6] text-[#7a5a0a]",
  Exception: "border-[#ecc4bf] bg-[#fff0ee] text-[#9a352c]",
};

export function StatusBadge({ status }: { status: PolicyStatus }) {
  const Icon = status === "Compliant" ? CheckCircle2 : status === "Review" ? CircleAlert : AlertTriangle;
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${styles[status]}`}><Icon size={13} />{status}</span>;
}
