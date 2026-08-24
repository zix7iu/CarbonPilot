import { notFound } from "next/navigation";
import { AgentDebugger } from "@/components/agent/agent-debugger";

export default function AgentDebugPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <AgentDebugger />;
}
