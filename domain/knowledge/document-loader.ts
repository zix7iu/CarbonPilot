import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  knowledgeChunkSchema,
  knowledgeDocumentSchema,
  knowledgeMetadataSchema,
  type KnowledgeChunk,
  type KnowledgeDocument,
} from "./schemas";

const loadDocumentsInputSchema = z.object({ directory: z.string().min(1) });
const loadDocumentsOutputSchema = z.array(knowledgeDocumentSchema);
const parseDocumentInputSchema = z.object({ raw: z.string().min(1), sourcePath: z.string().min(1) });
const chunkDocumentsInputSchema = z.object({
  documents: z.array(knowledgeDocumentSchema).min(1),
  maxChars: z.number().int().min(300).max(1_400).default(900),
});
const chunkDocumentsOutputSchema = z.array(knowledgeChunkSchema).min(1);
const DOMAIN_BY_POLICY = {
  "CP-KB-001": "travel_governance", "CP-KB-002": "rail_first", "CP-KB-003": "cabin_class", "CP-KB-004": "advance_booking",
  "CP-KB-005": "budget", "CP-KB-006": "approval", "CP-KB-007": "emissions", "CP-KB-008": "faq",
} as const;

function parseScalar(value: string): string | string[] {
  const trimmed = value.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed.slice(1, -1).split(",").map((item) => item.trim()).filter(Boolean);
  }
  return trimmed.replace(/^['"]|['"]$/g, "");
}

export function cleanMarkdown(input: string): string {
  return input
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function parseKnowledgeDocument(input: z.input<typeof parseDocumentInputSchema>): KnowledgeDocument {
  const parsedInput = parseDocumentInputSchema.parse(input);
  const match = parsedInput.raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`${parsedInput.sourcePath}: missing YAML frontmatter.`);

  const rawMetadata: Record<string, string | string[]> = {};
  for (const line of match[1].split("\n")) {
    const separator = line.indexOf(":");
    if (separator < 1) throw new Error(`${parsedInput.sourcePath}: invalid frontmatter line.`);
    rawMetadata[line.slice(0, separator).trim()] = parseScalar(line.slice(separator + 1));
  }

  return knowledgeDocumentSchema.parse({
    metadata: knowledgeMetadataSchema.parse({
      policyId: rawMetadata.document_id,
      title: rawMetadata.title,
      version: rawMetadata.version,
      effectiveDate: rawMetadata.effective_date,
      owner: rawMetadata.owner,
      audience: rawMetadata.audience,
      classification: rawMetadata.classification,
      tags: rawMetadata.tags,
      policyDomain: DOMAIN_BY_POLICY[rawMetadata.document_id as keyof typeof DOMAIN_BY_POLICY] ?? "travel_governance",
      effectiveStatus: "active",
      keywords: Array.isArray(rawMetadata.tags) ? rawMetadata.tags : [String(rawMetadata.tags)],
    }),
    body: cleanMarkdown(match[2]),
    sourcePath: parsedInput.sourcePath,
  });
}

export async function loadKnowledgeDocuments(input: z.input<typeof loadDocumentsInputSchema>): Promise<KnowledgeDocument[]> {
  const { directory } = loadDocumentsInputSchema.parse(input);
  const filenames = (await readdir(directory)).filter((name) => name.endsWith(".md")).sort();
  const documents = await Promise.all(filenames.map(async (filename) => {
    const raw = await readFile(path.join(directory, filename), "utf8");
    return parseKnowledgeDocument({ raw, sourcePath: `data/knowledge/${filename}` });
  }));
  return loadDocumentsOutputSchema.parse(documents);
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function stableChunkId(policyId: string, version: string, sectionId: string, childIdentity: string): string {
  return createHash("sha256").update(`${policyId}|${version}|${sectionId}|${childIdentity}`).digest("hex").slice(0, 16);
}

function splitSections(body: string): Array<{ section: string; text: string }> {
  const sections: Array<{ section: string; text: string }> = [];
  let section = "Overview";
  let lines: string[] = [];
  const flush = () => {
    const text = cleanMarkdown(lines.join("\n"));
    if (text) sections.push({ section, text });
    lines = [];
  };

  for (const line of body.split("\n")) {
    const heading = line.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      flush();
      section = heading[1].trim();
    } else {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

function splitToMaxChars(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\n\n+/).map((paragraph) => paragraph.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const paragraph of paragraphs) {
    if (paragraph.length > maxChars) {
      if (current) chunks.push(current);
      for (let offset = 0; offset < paragraph.length; offset += maxChars) chunks.push(paragraph.slice(offset, offset + maxChars).trim());
      current = "";
    } else if (!current || current.length + paragraph.length + 2 <= maxChars) {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    } else {
      chunks.push(current);
      current = paragraph;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function chunkKnowledgeDocuments(input: z.input<typeof chunkDocumentsInputSchema>): KnowledgeChunk[] {
  const { documents, maxChars } = chunkDocumentsInputSchema.parse(input);
  const chunks = documents.flatMap((document) => splitSections(document.body).flatMap(({ section, text }) =>
    splitToMaxChars(text, maxChars).map((chunkText, index) => {
      const ruleId = section.match(/^Rule\s+([A-Z]{2,4}-\d{2})\b/)?.[1] ?? null;
      const sectionId = ruleId ?? slug(section);
      const childIdentity = index === 0 ? "primary" : createHash("sha256").update(chunkText.split(/\n\n/)[0] ?? chunkText).digest("hex").slice(0, 8);
      const chunkId = `${document.metadata.policyId}@${document.metadata.version}:${sectionId}${index ? `:${childIdentity}` : ""}`;
      return knowledgeChunkSchema.parse({
      id: stableChunkId(document.metadata.policyId, document.metadata.version, sectionId, childIdentity),
      chunkId, citationId: chunkId,
      chunkText,
      policyId: document.metadata.policyId,
      documentId: document.metadata.policyId,
      title: document.metadata.title,
      documentTitle: document.metadata.title,
      version: document.metadata.version,
      documentVersion: document.metadata.version,
      section,
      sectionId, sectionTitle: section, ruleId,
      policyDomain: document.metadata.policyDomain, effectiveStatus: document.metadata.effectiveStatus,
      keywords: [...new Set([...document.metadata.keywords, ...document.metadata.tags, ...section.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)])],
      sourcePath: document.sourcePath,
      tags: document.metadata.tags,
    });}),
  ));
  return chunkDocumentsOutputSchema.parse(chunks);
}
