"use client";

import { FormEvent, useState } from "react";
import { Search } from "lucide-react";
import { retrievalResultSchema, type RetrievalResult } from "@/domain/knowledge/schemas";
import { PolicyCitation } from "./policy-citation";

export function RagDebugger() {
  const [query, setQuery] = useState("When should intercontinental travel be booked?");
  const [result, setResult] = useState<RetrievalResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/rag/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, topK: 5 }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) throw new Error("The retrieval request was rejected.");
      setResult(retrievalResultSchema.parse(payload));
    } catch (requestError) {
      setResult(null);
      setError(requestError instanceof Error ? requestError.message : "Retrieval failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      <p className="eyebrow">Development tool</p>
      <h1 className="mt-2 text-3xl font-bold tracking-[-.03em] text-[#102a43]">Policy RAG debugger</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-[#607587]">
        Inspect the server-side hybrid retrieval result. Scores combine local hashed TF-IDF cosine similarity with keyword matching; an exact policy ID takes priority.
      </p>

      <form onSubmit={submit} className="surface mt-7 rounded-2xl p-5">
        <label htmlFor="rag-query" className="text-sm font-bold text-[#294b60]">Query</label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input
            id="rag-query"
            className="field"
            maxLength={300}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Ask about a policy or methodology..."
          />
          <button disabled={loading || query.trim().length < 2} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#137a57] px-5 py-3 font-bold text-white disabled:opacity-50">
            <Search size={17} /> {loading ? "Retrieving…" : "Retrieve"}
          </button>
        </div>
      </form>

      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {result && (
        <div className="mt-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[#17374d]">Retrieved evidence</h2>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${result.status === "ok" ? "bg-[#e8f6ef] text-[#0d6749]" : "bg-amber-50 text-amber-800"}`}>
              {result.status}
            </span>
          </div>
          <p className="mb-4 text-sm text-[#617789]">Query: “{result.query}” · {result.hits.length} chunk(s)</p>
          {result.hits.length ? (
            <div className="space-y-3">{result.hits.map((hit) => <PolicyCitation key={hit.citationId} citation={hit} />)}</div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
              Insufficient evidence. The Agent must not answer from this knowledge base and should ask for clarification or say the policy is unavailable.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
