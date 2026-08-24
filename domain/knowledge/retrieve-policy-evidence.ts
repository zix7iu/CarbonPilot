import { z } from "zod";
import { cosineSimilarity, embedText, tokenize } from "./embedding";
import {
  policyIndexSchema,
  retrievalQuerySchema,
  retrievalResultSchema,
  decisionRetrievalResultSchema,
  type PolicyIndex,
  type RetrievalResult,
} from "./schemas";

function keywordScore(query: string, candidate: string): number {
  const queryTokens = new Set(tokenize(query));
  if (!queryTokens.size) return 0;
  const candidateTokens = new Set(tokenize(candidate));
  const matches = [...queryTokens].filter((token) => candidateTokens.has(token)).length;
  return matches / queryTokens.size;
}

function normalizePolicyReference(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9-]/g, " ").replace(/\s+/g, " ").trim();
}

export function retrievePolicyEvidence(input: {
  query: string;
  topK?: number;
  minScore?: number;
  index: PolicyIndex;
}): RetrievalResult {
  const query = retrievalQuerySchema.parse(input);
  const index = policyIndexSchema.parse(input.index);
  const queryEmbedding = embedText({ text: query.query, config: index.embedding });
  const normalizedQuery = ` ${normalizePolicyReference(query.query)} `;

  const ranked = index.chunks.map((chunk) => {
    const exactPolicyId = normalizedQuery.includes(` ${chunk.policyId.toLowerCase()} `);
    const candidateText = `${chunk.policyId} ${chunk.ruleId ?? ""} ${chunk.title} ${chunk.section} ${chunk.policyDomain} ${chunk.keywords.join(" ")} ${chunk.tags.join(" ")} ${chunk.chunkText}`;
    const metadataText = `${chunk.policyId} ${chunk.ruleId ?? ""} ${chunk.title} ${chunk.section} ${chunk.policyDomain} ${chunk.keywords.join(" ")} ${chunk.tags.join(" ")}`;
    const vectorScore = Math.max(0, cosineSimilarity({ left: queryEmbedding, right: chunk.embedding }));
    const lexicalScore = keywordScore(query.query, candidateText);
    const metadataScore = keywordScore(query.query, metadataText);
    const semanticScore = lexicalScore === 0 ? 0 : Math.min(1, vectorScore * 0.35 + lexicalScore * 0.45 + metadataScore * 0.2);
    const hybridScore = exactPolicyId ? Math.min(1, 0.72 + semanticScore * 0.28) : semanticScore;
    return { chunk, score: hybridScore, exactPolicyId, matchType: exactPolicyId ? "policy_id" as const : "hybrid" as const };
  }).sort((left, right) => Number(right.exactPolicyId) - Number(left.exactPolicyId) || right.score - left.score || left.chunk.id.localeCompare(right.chunk.id));

  const evidence = ranked.filter((item) => item.score >= query.minScore).slice(0, query.topK);
  return retrievalResultSchema.parse({
    status: evidence.length ? "ok" : "insufficient_evidence",
    query: query.query,
    hits: evidence.map(({ chunk, score, matchType }) => ({
      chunkText: chunk.chunkText,
      policyId: chunk.policyId,
      title: chunk.title,
      version: chunk.version,
      section: chunk.section,
      sourcePath: chunk.sourcePath,
      chunkId: chunk.chunkId, sectionId: chunk.sectionId, sectionTitle: chunk.sectionTitle,
      ruleId: chunk.ruleId, policyDomain: chunk.policyDomain, effectiveStatus: chunk.effectiveStatus,
      score: Number(score.toFixed(4)),
      citationId: chunk.citationId,
      matchType,
    })),
  });
}

function asHit(chunk: PolicyIndex["chunks"][number], score: number, matchType: "rule_id" | "section_id" | "policy_id" | "hybrid") {
  return {
    chunkText: chunk.chunkText, policyId: chunk.policyId, title: chunk.title, version: chunk.version,
    section: chunk.section, sourcePath: chunk.sourcePath, chunkId: chunk.chunkId,
    sectionId: chunk.sectionId, sectionTitle: chunk.sectionTitle, ruleId: chunk.ruleId,
    policyDomain: chunk.policyDomain, effectiveStatus: chunk.effectiveStatus,
    score: Number(score.toFixed(4)), citationId: chunk.citationId, matchType,
  };
}

export function retrieveDecisionEvidence(input: {
  query: string;
  requiredEvidenceIds: string[];
  triggeredRuleIds?: string[];
  index: PolicyIndex;
  supplementalLimit?: number;
}) {
  const query = retrievalQuerySchema.shape.query.parse(input.query);
  const index = policyIndexSchema.parse(input.index);
  const requiredEvidenceIds = z.array(z.string().min(1)).parse(input.requiredEvidenceIds);
  const exactChunks: Array<{ chunk: PolicyIndex["chunks"][number]; evidenceId: string; matchType: "rule_id" | "section_id" }> = [];
  const missingEvidenceIds: string[] = [];

  for (const evidenceId of [...new Set(requiredEvidenceIds)]) {
    const sectionReference = evidenceId.match(/^(CP-KB-\d{3})#(.+)$/);
    const chunk = sectionReference
      ? index.chunks.find((item) => item.policyId === sectionReference[1] && item.sectionId === sectionReference[2] && item.effectiveStatus === "active")
      : index.chunks.find((item) => item.ruleId === evidenceId && item.effectiveStatus === "active");
    if (chunk) exactChunks.push({ chunk, evidenceId, matchType: sectionReference ? "section_id" : "rule_id" });
    else missingEvidenceIds.push(evidenceId);
  }

  const semantic = retrievePolicyEvidence({ query, topK: Math.max(3, input.supplementalLimit ?? 0), minScore: 0.12, index });
  const selectedBySection = new Set<string>();
  const hits = exactChunks.flatMap(({ chunk, matchType }) => {
    const key = `${chunk.policyId}|${chunk.version}|${chunk.sectionId}`;
    if (selectedBySection.has(key)) return [];
    selectedBySection.add(key);
    return [asHit(chunk, 1, matchType)];
  });
  const supplementalLimit = input.supplementalLimit ?? 0;
  for (const candidate of semantic.hits) {
    if (hits.length >= exactChunks.length + supplementalLimit) break;
    const key = `${candidate.policyId}|${candidate.version}|${candidate.sectionId}`;
    if (!selectedBySection.has(key) && candidate.effectiveStatus === "active") {
      selectedBySection.add(key);
      hits.push(candidate);
    }
  }

  const selectedIds = new Set(hits.map((hit) => hit.chunkId));
  const candidateMap = new Map<string, ReturnType<typeof asHit>>();
  for (const item of exactChunks) candidateMap.set(item.chunk.chunkId, asHit(item.chunk, 1, item.matchType));
  for (const item of semantic.hits) candidateMap.set(item.chunkId, item);
  const candidates = [...candidateMap.values()].map((candidate) => ({
    chunkId: candidate.chunkId, citationId: candidate.citationId, policyId: candidate.policyId,
    section: candidate.section, ruleId: candidate.ruleId, rawScore: candidate.score,
    rerankScore: selectedIds.has(candidate.chunkId) && candidate.matchType !== "hybrid" ? 1 : candidate.score,
    selected: selectedIds.has(candidate.chunkId),
    rejectionReason: selectedIds.has(candidate.chunkId) ? null : "Not required by a deterministic rule and supplemental evidence limit reached.",
  }));

  return decisionRetrievalResultSchema.parse({
    status: missingEvidenceIds.length || !hits.length ? "insufficient_evidence" : "ok",
    query, hits: missingEvidenceIds.length ? [] : hits,
    requiredEvidenceIds, missingEvidenceIds,
    trace: { query, triggeredRuleIds: input.triggeredRuleIds ?? [], candidates },
  });
}
