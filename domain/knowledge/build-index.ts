import { z } from "zod";
import { buildEmbeddingConfig, embedText } from "./embedding";
import { knowledgeChunkSchema, policyIndexSchema, type PolicyIndex } from "./schemas";

const buildIndexInputSchema = z.object({
  chunks: z.array(knowledgeChunkSchema).min(1),
  builtAt: z.iso.datetime(),
});

export function buildPolicyIndex(input: z.input<typeof buildIndexInputSchema>): PolicyIndex {
  const { chunks, builtAt } = buildIndexInputSchema.parse(input);
  const corpus = chunks.map((chunk) => `${chunk.policyId} ${chunk.ruleId ?? ""} ${chunk.title} ${chunk.section} ${chunk.policyDomain} ${chunk.keywords.join(" ")} ${chunk.tags.join(" ")} ${chunk.chunkText}`);
  const embedding = buildEmbeddingConfig(corpus);
  return policyIndexSchema.parse({
    schemaVersion: "2.0",
    builtAt,
    embedding,
    chunks: chunks.map((chunk, index) => ({
      ...chunk,
      embedding: embedText({ text: corpus[index], config: embedding }),
    })),
  });
}
