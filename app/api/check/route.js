import { checkDraft } from "../../../lib/agents/service.js";

// POST /api/check { business, platform, format, post } -> { post, issues, fixes }. Used by the Edit button; no model call.
export async function POST(request) {
  const text = await request.text();
  if (text.length > 100_000) return Response.json({ error: "Request too large." }, { status: 413 });
  let body;
  try {
    body = JSON.parse(text || "{}");
  } catch {
    return Response.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const out = checkDraft(body);
  return Response.json(out.error ? { error: out.error } : out, { status: out.status || 200 });
}
