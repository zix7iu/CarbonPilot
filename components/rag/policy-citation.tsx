import type { RetrievalResult } from "@/domain/knowledge/schemas";

type Citation = RetrievalResult["hits"][number];

export function PolicyCitation({ citation }: { citation: Citation }) {
  return (
    <details id={citation.citationId} className="rounded-xl border border-[#d9e5e0] bg-white open:border-[#9fcbb9]">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-4 py-3 marker:hidden">
        <span>
          <span className="block text-sm font-bold text-[#123047]">{citation.title}</span>
          <span className="mt-1 block text-xs text-[#647b8b]">
            {citation.policyId} · v{citation.version} · {citation.section}
          </span>
        </span>
        <span className="rounded-full bg-[#edf7f2] px-2.5 py-1 text-xs font-bold tabular text-[#0d6749]">
          {citation.score.toFixed(4)}
        </span>
      </summary>
      <div className="border-t border-[#e3ebe8] px-4 py-3">
        <p className="text-sm leading-6 text-[#405d70]">{citation.chunkText}</p>
        <p className="mt-3 text-xs text-[#718397]">
          Citation: <code>{citation.citationId}</code> · Source: <code>{citation.sourcePath}</code> · {citation.matchType}
        </p>
      </div>
    </details>
  );
}
