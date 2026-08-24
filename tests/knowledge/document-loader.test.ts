import { describe, expect, it } from "vitest";
import { chunkKnowledgeDocuments, cleanMarkdown, parseKnowledgeDocument } from "@/domain/knowledge/document-loader";

const validDocument = `---
document_id: CP-KB-099
title: Test Policy
version: 1.0-demo
effective_date: 2026-01-01
owner: Test Operations
audience: All Employees
classification: synthetic-demo
tags: [test, policy]
---

# Test Policy

## First rule

Use the validated rule.   


Do not invent a result.
`;

describe("knowledge document loading and chunking", () => {
  it("maps repository frontmatter to the validated metadata schema", () => {
    const document = parseKnowledgeDocument({ raw: validDocument, sourcePath: "data/knowledge/test-policy.md" });
    expect(document.metadata).toMatchObject({
      policyId: "CP-KB-099",
      version: "1.0-demo",
      classification: "synthetic-demo",
    });
  });

  it("cleans comments, trailing whitespace, and repeated blank lines", () => {
    expect(cleanMarkdown("First  \n\n\n<!-- hidden -->\nSecond")).toBe("First\n\nSecond");
  });

  it("creates traceable chunks with stable metadata", () => {
    const document = parseKnowledgeDocument({ raw: validDocument, sourcePath: "data/knowledge/test-policy.md" });
    const chunks = chunkKnowledgeDocuments({ documents: [document], maxChars: 300 });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({
      policyId: "CP-KB-099",
      title: "Test Policy",
      version: "1.0-demo",
      section: "First rule",
      sourcePath: "data/knowledge/test-policy.md",
    });
  });

  it("rejects malformed or incomplete metadata", () => {
    expect(() => parseKnowledgeDocument({
      raw: validDocument.replace("document_id: CP-KB-099\n", ""),
      sourcePath: "data/knowledge/test-policy.md",
    })).toThrow();
  });

  it("extracts rule metadata and keeps the chunk identity stable when rule text changes", () => {
    const ruleDocument = parseKnowledgeDocument({
      raw: validDocument.replace("## First rule", "## Rule ZZ-01: First rule"),
      sourcePath: "data/knowledge/test-policy.md",
    });
    const revisedDocument = { ...ruleDocument, body: ruleDocument.body.replace("Use the validated rule.", "Use the revised and validated rule.") };
    const first = chunkKnowledgeDocuments({ documents: [ruleDocument], maxChars: 1_400 })[0];
    const revised = chunkKnowledgeDocuments({ documents: [revisedDocument], maxChars: 1_400 })[0];
    expect(first).toMatchObject({ ruleId: "ZZ-01", sectionId: "ZZ-01", effectiveStatus: "active" });
    expect(revised.chunkId).toBe(first.chunkId);
    expect(revised.id).toBe(first.id);
  });
});
