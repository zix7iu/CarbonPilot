import path from "node:path";
import { describe, expect, it } from "vitest";
import policyIndexJson from "@/data/knowledge-index.json";
import { buildPolicyIndex } from "@/domain/knowledge/build-index";
import { chunkKnowledgeDocuments, loadKnowledgeDocuments } from "@/domain/knowledge/document-loader";
import { policyIndexSchema } from "@/domain/knowledge/schemas";

describe("committed policy index", () => {
  it("matches the current knowledge documents", async () => {
    const committed = policyIndexSchema.parse(policyIndexJson);
    const documents = await loadKnowledgeDocuments({ directory: path.join(process.cwd(), "data", "knowledge") });
    const chunks = chunkKnowledgeDocuments({ documents, maxChars: 900 });
    const rebuilt = buildPolicyIndex({ chunks, builtAt: committed.builtAt });
    expect(rebuilt).toEqual(committed);
  });
});
