import { notFound } from "next/navigation";
import { RagDebugger } from "@/components/rag/rag-debugger";

export default function RagDebugPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <RagDebugger />;
}
