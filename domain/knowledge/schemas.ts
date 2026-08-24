import { z } from "zod";

export const knowledgeMetadataSchema = z.object({
  policyId: z.string().regex(/^CP-KB-\d{3}$/),
  title: z.string().min(3).max(120),
  version: z.string().regex(/^\d+\.\d+(?:\.\d+)?(?:-[a-z0-9-]+)?$/),
  effectiveDate: z.iso.date(),
  owner: z.string().min(2).max(120),
  audience: z.string().min(2).max(160),
  classification: z.literal("synthetic-demo"),
  tags: z.array(z.string().min(1).max(60)).min(1).max(20),
  policyDomain: z.enum(["travel_governance", "rail_first", "cabin_class", "advance_booking", "budget", "approval", "emissions", "faq"]),
  effectiveStatus: z.enum(["active", "superseded", "draft"]),
  keywords: z.array(z.string().min(1).max(80)).min(1).max(40),
});

export const knowledgeDocumentSchema = z.object({
  metadata: knowledgeMetadataSchema,
  body: z.string().min(1),
  sourcePath: z.string().regex(/^data\/knowledge\/[a-z0-9-]+\.md$/),
});

export const knowledgeChunkSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{16}$/),
  chunkId: z.string().min(1).max(220),
  citationId: z.string().min(1).max(260),
  chunkText: z.string().min(1).max(1_400),
  policyId: knowledgeMetadataSchema.shape.policyId,
  documentId: knowledgeMetadataSchema.shape.policyId,
  title: knowledgeMetadataSchema.shape.title,
  documentTitle: knowledgeMetadataSchema.shape.title,
  version: knowledgeMetadataSchema.shape.version,
  documentVersion: knowledgeMetadataSchema.shape.version,
  section: z.string().min(1).max(160),
  sectionId: z.string().min(1).max(160),
  sectionTitle: z.string().min(1).max(160),
  ruleId: z.string().regex(/^[A-Z]{2,4}-\d{2}$/).nullable(),
  policyDomain: knowledgeMetadataSchema.shape.policyDomain,
  effectiveStatus: knowledgeMetadataSchema.shape.effectiveStatus,
  keywords: knowledgeMetadataSchema.shape.keywords,
  sourcePath: knowledgeDocumentSchema.shape.sourcePath,
  tags: knowledgeMetadataSchema.shape.tags,
});

export const embeddingConfigSchema = z.object({
  provider: z.literal("local"),
  model: z.literal("local-hash-tfidf-v1"),
  dimensions: z.number().int().positive(),
  idf: z.array(z.number().finite().positive()),
});

export const indexedKnowledgeChunkSchema = knowledgeChunkSchema.extend({
  embedding: z.array(z.number().finite()),
});

export const policyIndexSchema = z.object({
  schemaVersion: z.literal("2.0"),
  builtAt: z.iso.datetime(),
  embedding: embeddingConfigSchema,
  chunks: z.array(indexedKnowledgeChunkSchema).min(1),
}).superRefine((index, context) => {
  if (index.embedding.idf.length !== index.embedding.dimensions) {
    context.addIssue({ code: "custom", message: "Embedding IDF and dimensions must have equal lengths." });
  }
  index.chunks.forEach((chunk, chunkIndex) => {
    if (chunk.embedding.length !== index.embedding.dimensions) {
      context.addIssue({ code: "custom", message: `Chunk ${chunkIndex} has the wrong embedding size.` });
    }
  });
});

export const retrievalQuerySchema = z.object({
  query: z.string().trim().min(2).max(300),
  topK: z.number().int().min(1).max(10).default(5),
  minScore: z.number().min(0).max(1).default(0.12),
});

export const retrievalHitSchema = knowledgeChunkSchema.pick({
  chunkText: true,
  policyId: true,
  title: true,
  version: true,
  section: true,
  sourcePath: true,
  chunkId: true,
  sectionId: true,
  sectionTitle: true,
  ruleId: true,
  policyDomain: true,
  effectiveStatus: true,
}).extend({
  score: z.number().min(0).max(1),
  citationId: z.string().min(1),
  matchType: z.enum(["rule_id", "section_id", "policy_id", "hybrid"]),
});

export const retrievalResultSchema = z.object({
  status: z.enum(["ok", "insufficient_evidence"]),
  query: retrievalQuerySchema.shape.query,
  hits: z.array(retrievalHitSchema),
});

export const retrievalTraceItemSchema = z.object({
  chunkId: z.string().min(1), citationId: z.string().min(1), policyId: knowledgeMetadataSchema.shape.policyId,
  section: z.string().min(1), ruleId: z.string().nullable(), rawScore: z.number().min(0).max(1),
  rerankScore: z.number().min(0).max(1), selected: z.boolean(), rejectionReason: z.string().nullable(),
});
export const decisionRetrievalResultSchema = retrievalResultSchema.extend({
  requiredEvidenceIds: z.array(z.string().min(1)),
  missingEvidenceIds: z.array(z.string().min(1)),
  trace: z.object({ query: z.string(), triggeredRuleIds: z.array(z.string()), candidates: z.array(retrievalTraceItemSchema) }),
});

export type KnowledgeMetadata = z.output<typeof knowledgeMetadataSchema>;
export type KnowledgeDocument = z.output<typeof knowledgeDocumentSchema>;
export type KnowledgeChunk = z.output<typeof knowledgeChunkSchema>;
export type PolicyIndex = z.output<typeof policyIndexSchema>;
export type RetrievalResult = z.output<typeof retrievalResultSchema>;
export type DecisionRetrievalResult = z.output<typeof decisionRetrievalResultSchema>;
