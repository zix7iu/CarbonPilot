import { z } from "zod";
import { embeddingConfigSchema } from "./schemas";

const textInputSchema = z.string().min(1).max(5_000);
const corpusInputSchema = z.array(textInputSchema).min(1);
const vectorSchema = z.array(z.number().finite());
const EMBEDDING_DIMENSIONS = 384;

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for", "from", "how", "i", "if",
  "in", "is", "it", "me", "my", "of", "on", "or", "the", "this", "to", "under", "what", "when", "which", "with",
]);

const SYNONYMS: Record<string, string> = {
  airplane: "flight",
  airfare: "flight",
  book: "booking",
  booked: "booking",
  business: "business-class",
  emission: "emissions",
  emissions: "co2e",
  exceed: "exceeds",
  flying: "flight",
  plane: "flight",
  remote: "virtual",
  reserve: "booking",
  train: "rail",
};

function hashToken(token: string): number {
  let hash = 2_166_136_261;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0) % EMBEDDING_DIMENSIONS;
}

export function tokenize(input: string): string[] {
  const text = textInputSchema.parse(input).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const words = text.match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
  const useful = words.filter((word) => word.length > 1 && !STOP_WORDS.has(word));
  const components = useful.flatMap((word) => word.includes("-") ? word.split("-").filter((part) => part.length > 1 && !STOP_WORDS.has(part)) : []);
  const expanded = useful.flatMap((word) => SYNONYMS[word] ? [word, SYNONYMS[word]] : [word]);
  const bigrams = useful.slice(0, -1).map((word, index) => `${word}_${useful[index + 1]}`);
  return [...expanded, ...components, ...bigrams];
}

export function buildEmbeddingConfig(input: z.input<typeof corpusInputSchema>) {
  const corpus = corpusInputSchema.parse(input);
  const tokenized = corpus.map(tokenize);
  const documentFrequency = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0);
  for (const tokens of tokenized) {
    for (const dimension of new Set(tokens.map(hashToken))) documentFrequency[dimension] += 1;
  }
  const idf = documentFrequency.map((frequency) => Math.log((corpus.length + 1) / (frequency + 1)) + 1);
  return embeddingConfigSchema.parse({
    provider: "local",
    model: "local-hash-tfidf-v1",
    dimensions: EMBEDDING_DIMENSIONS,
    idf,
  });
}

export function embedText(input: { text: string; config: z.input<typeof embeddingConfigSchema> }): number[] {
  const text = textInputSchema.parse(input.text);
  const config = embeddingConfigSchema.parse(input.config);
  const counts = new Map<number, number>();
  for (const token of tokenize(text)) {
    const dimension = hashToken(token) % config.dimensions;
    counts.set(dimension, (counts.get(dimension) ?? 0) + 1);
  }
  const maximum = Math.max(1, ...counts.values());
  const vector = Array.from({ length: config.dimensions }, (_, index) => ((counts.get(index) ?? 0) / maximum) * config.idf[index]);
  return vectorSchema.length(config.dimensions).parse(vector);
}

export function cosineSimilarity(input: { left: number[]; right: number[] }): number {
  const left = vectorSchema.parse(input.left);
  const right = vectorSchema.length(left.length).parse(input.right);
  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;
  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index];
    leftMagnitude += left[index] ** 2;
    rightMagnitude += right[index] ** 2;
  }
  if (leftMagnitude === 0 || rightMagnitude === 0) return 0;
  return dot / (Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude));
}
