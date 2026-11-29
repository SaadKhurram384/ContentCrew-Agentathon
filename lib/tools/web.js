// Web tools for the Researcher: web_search and read_page. Public sources only, short results, so a run stays cheap.
//   web_search tries Jina Search (needs a free JINA_API_KEY), then Tavily (needs TAVILY_API_KEY), then Wikipedia (no key).
//   read_page tries the Jina Reader (works without a key), then Wikipedia's summary or a plain fetch of the page.
const UA = "ContentCrew/1.0 (hackathon demo)";
const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

// Search sources that return real, relevant web pages. Wikipedia matches are looser, so they are never listed as sources unasked.
export const REAL_SEARCH_SOURCES = ["jina", "tavily"];

async function getJson(url, init = {}, ms = 8000, f = fetch) {
  const r = await f(url, { ...init, headers: { "User-Agent": UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).hostname}`);
  return r.json();
}

// ---------- search ----------
async function jinaSearch(query, key, f) {
  const j = await getJson(
    `https://s.jina.ai/?q=${encodeURIComponent(query)}`,
    { headers: { Accept: "application/json", Authorization: `Bearer ${key}`, "X-Respond-With": "no-content" } },
    15000,
    f,
  );
  const rows = Array.isArray(j?.data) ? j.data : [];
  return rows
    .slice(0, 5)
    .map((r) => ({ title: clip(r.title, 120), url: r.url, snippet: clip(r.description || r.content, 300) }))
    .filter((r) => r.url);
}

async function tavilySearch(query, key, f) {
  const j = await getJson(
    "https://api.tavily.com/search",
    { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify({ query, max_results: 5, search_depth: "basic" }) },
    8000,
    f,
  );
  return (j.results || []).slice(0, 5).map((r) => ({ title: clip(r.title, 120), url: r.url, snippet: clip(r.content, 300) }));
}

async function wikipediaSearch(query, f) {
  const u = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=5&format=json&origin=*`;
  const j = await getJson(u, {}, 8000, f);
  return (j.query?.search || []).map((r) => ({
    title: clip(r.title, 120),
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, "_"))}`,
    snippet: clip(r.snippet.replace(/<[^>]+>/g, ""), 300),
  }));
}

// Returns { source, results, warning? }. When a better source failed, the warning says so, so the trace shows what happened.
export async function webSearch({ query }, env = process.env, f = fetch) {
  const q = clip(query, 200);
  if (!q) throw new Error("query is empty");
  const failed = [];
  const attempts = [
    ["jina", env.JINA_API_KEY, jinaSearch],
    ["tavily", env.TAVILY_API_KEY, tavilySearch],
  ];
  for (const [name, key, run] of attempts) {
    if (!key) continue;
    try {
      const results = await run(q, key, f);
      if (results.length) return { source: name, results };
      failed.push(`${name} found nothing`);
    } catch (e) {
      failed.push(`${name} failed (${e.message})`);
    }
  }
  // Wikipedia matches words, not sentences: when a long query finds nothing, try the first few words alone.
  let results = await wikipediaSearch(q, f);
  if (!results.length) {
    const shorter = q.split(/\s+/).slice(0, 3).join(" ");
    if (shorter && shorter !== q) results = await wikipediaSearch(shorter, f);
  }
  return {
    source: "wikipedia",
    results,
    ...(failed.length ? { warning: `${failed.join("; ")}; used Wikipedia instead` } : {}),
    ...(results.length ? {} : { note: "No results. Try different words." }),
  };
}

// ---------- reading a page ----------
// Blocks addresses a public site should never fetch for a model: localhost, private ranges, metadata hosts.
export function isSafePublicUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol)) return false;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return false;
  }
  if (h.startsWith("[") || h.includes(":")) return false; // no IPv6 literals
  return true;
}

function stripHtml(html) {
  return String(html)
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

// The Jina Reader turns any public page into clean text. It works without a key (a key only raises the limit).
async function jinaRead(url, key, f) {
  const j = await getJson(`https://r.jina.ai/${url}`, { headers: { Accept: "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) } }, 15000, f);
  const text = clip(j?.data?.content, 4000);
  if (text.length < 50) throw new Error("the page had no readable text");
  return { url, title: clip(j.data.title, 120), text };
}

export async function readPage({ url }, env = process.env, f = fetch) {
  if (!isSafePublicUrl(url)) throw new Error("That address can't be read. Use a public https page.");
  try {
    return await jinaRead(url, env.JINA_API_KEY, f);
  } catch {
    /* fall back to reading the page ourselves */
  }
  const u = new URL(url);
  if (/(^|\.)wikipedia\.org$/.test(u.hostname) && u.pathname.startsWith("/wiki/")) {
    const title = decodeURIComponent(u.pathname.slice(6));
    const j = await getJson(`https://${u.hostname}/api/rest_v1/page/summary/${encodeURIComponent(title)}`, {}, 8000, f);
    return { url, title: clip(j.title, 120), text: clip(j.extract, 4000) };
  }
  const r = await f(url, { headers: { "User-Agent": UA, Accept: "text/html,text/plain" }, signal: AbortSignal.timeout(8000), redirect: "follow" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (!isSafePublicUrl(r.url)) throw new Error("The page redirected somewhere that can't be read.");
  const type = r.headers.get("content-type") || "";
  if (!/text\/(html|plain)/.test(type)) throw new Error(`Not a readable page (${type || "unknown type"}).`);
  const raw = (await r.text()).slice(0, 400_000);
  const title = clip((raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1], 120);
  return { url, title, text: clip(stripHtml(raw), 4000) };
}

export const WEB_TOOLS = [
  {
    name: "web_search",
    description: "Search the public web. Returns up to 5 results with title, url and a short snippet.",
    parameters: { type: "object", properties: { query: { type: "string", description: "What to look for" } }, required: ["query"] },
    run: (input) => webSearch(input),
  },
  {
    name: "read_page",
    description: "Read the text of one public web page (first 4000 characters). Use it on a promising search result.",
    parameters: { type: "object", properties: { url: { type: "string", description: "A public https URL" } }, required: ["url"] },
    run: (input) => readPage(input),
  },
];
