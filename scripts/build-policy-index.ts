import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildPolicyIndex } from "../domain/knowledge/build-index";
import { chunkKnowledgeDocuments, loadKnowledgeDocuments } from "../domain/knowledge/document-loader";

async function main() {
  const repositoryRoot = process.cwd();
  const knowledgeDirectory = path.join(repositoryRoot, "data", "knowledge");
  const outputPath = path.join(repositoryRoot, "data", "knowledge-index.json");
  const documents = await loadKnowledgeDocuments({ directory: knowledgeDirectory });
  const chunks = chunkKnowledgeDocuments({ documents, maxChars: 1_400 });
  const index = buildPolicyIndex({ chunks, builtAt: new Date().toISOString() });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(index, null, 2)}\n`, "utf8");
  process.stdout.write(`Built ${index.chunks.length} chunks from ${documents.length} documents (${index.embedding.dimensions} dimensions).\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Unknown index build error"}\n`);
  process.exitCode = 1;
});
