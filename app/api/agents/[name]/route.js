import { prepareInput, serveAgent } from "../../../../lib/agents/service.js";
import { clientIp, gate } from "../../../../lib/limits.js";

export const maxDuration = 180; // seconds; three attempts of at most 45 seconds each fit inside this

const MAX_BODY = 200_000;

// POST /api/agents/<name>  { ...agent input }  ->  newline-delimited JSON events, the last one "done" or "error".
// A request that can never work (unknown agent, missing input, not JSON, too big) gets a plain HTTP error before anything streams.
export async function POST(request, { params }) {
  const { name } = await params;
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY) return Response.json({ error: "Request too large." }, { status: 413 });
  const text = await request.text();
  if (text.length > MAX_BODY) return Response.json({ error: "Request too large." }, { status: 413 });
  let body;
  try {
    body = JSON.parse(text || "{}");
  } catch {
    return Response.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const prepared = prepareInput(name, body);
  if (prepared.error) return Response.json({ error: prepared.error }, { status: prepared.status });

  // Only a request that is valid and would reach a model counts: the visitor's hourly allowance, the Claude budget guard and the kill switch.
  const allowed = await gate({ ip: clientIp(request), mode: body?.mode === "free" ? "free" : "main" });
  if (!allowed.ok) return Response.json({ error: allowed.message }, { status: allowed.status, headers: { "Retry-After": String(allowed.retryAfter || 60) } });

  const encoder = new TextEncoder();
  let beat;
  const stream = new ReadableStream({
    cancel() {
      clearInterval(beat);
    },
    async start(controller) {
      const send = (ev) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify({ ...ev, ts: Date.now() }) + "\n"));
        } catch {
          /* the browser went away */
        }
      };
      // A model can take a minute without saying anything; a ping every 15 seconds keeps the connection from looking idle.
      beat = setInterval(() => send({ t: "ping" }), 15_000);
      try {
        await serveAgent(name, body, send);
      } finally {
        clearInterval(beat);
      }
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
}
