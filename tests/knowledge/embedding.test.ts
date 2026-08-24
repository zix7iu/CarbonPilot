import { describe, expect, it } from "vitest";
import { buildEmbeddingConfig, cosineSimilarity, embedText } from "@/domain/knowledge/embedding";

describe("local query embeddings", () => {
  const config = buildEmbeddingConfig([
    "rail travel door to door",
    "business class flight duration",
    "carbon budget emissions",
  ]);

  it("creates fixed-size vectors without an external API", () => {
    const vector = embedText({ text: "train travel time", config });
    expect(vector).toHaveLength(384);
    expect(vector.some((value) => value > 0)).toBe(true);
  });

  it("returns one for identical vectors", () => {
    const vector = embedText({ text: "carbon budget", config });
    expect(cosineSimilarity({ left: vector, right: vector })).toBeCloseTo(1, 8);
  });

  it("returns zero when one vector has no indexed terms", () => {
    expect(cosineSimilarity({ left: [0, 0], right: [1, 0] })).toBe(0);
  });

  it("rejects vectors of different lengths", () => {
    expect(() => cosineSimilarity({ left: [1], right: [1, 0] })).toThrow();
  });
});
