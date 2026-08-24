import { NextRequest, NextResponse } from "next/server";
import policyIndexJson from "@/data/knowledge-index.json";
import { retrievePolicyEvidence } from "@/domain/knowledge/retrieve-policy-evidence";
import { policyIndexSchema, retrievalQuerySchema } from "@/domain/knowledge/schemas";

export const runtime = "nodejs";

const policyIndex = policyIndexSchema.parse(policyIndexJson);

export async function POST(request: NextRequest) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = retrievalQuerySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "Query must contain 2–300 characters; topK must be between 1 and 10." }, { status: 400 });
  }

  const result = retrievePolicyEvidence({ ...parsed.data, index: policyIndex });
  return NextResponse.json(result, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
