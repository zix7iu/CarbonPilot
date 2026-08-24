import { CircleHelp } from "lucide-react";

export function ClarificationCard({ questions }: { questions: string[] }) {
  if (!questions.length) return null;
  return (
    <section className="mt-4 rounded-xl border border-[#e5d5a7] bg-[#fffaf0] p-4" aria-live="polite">
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#fff1c9] text-[#76570d]"><CircleHelp size={17} /></span>
        <div>
          <p className="text-sm font-bold text-[#674d12]">A few details are still needed</p>
          <p className="mt-1 text-xs leading-5 text-[#806b3c]">Fill these fields below, then run the analysis again. The Agent has not made a policy recommendation yet.</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs font-semibold text-[#674f1d]">{questions.map((question) => <li key={question}>{question}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}
