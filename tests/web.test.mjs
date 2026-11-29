import { test } from "node:test";
import assert from "node:assert/strict";
import { webSearch, readPage, isSafePublicUrl, REAL_SEARCH_SOURCES } from "../lib/tools/web.js";
import { AGENTS } from "../lib/agents/definitions.js";

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, headers: new Headers({ "content-type": "application/json" }) });

// A fake network: routes by the host in the URL. handlers: { "s.jina.ai": (url, init) => response, ... }
function fakeNet(handlers) {
  const calls = [];
  const f = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ host: u.hostname, url: String(url), init });
    const h = handlers[u.hostname];
    if (!h) throw new Error(`unexpected request to ${u.hostname}`);
    return h(String(url), init);
  };
  return { f, calls };
}

const jinaRows = { code: 200, data: [{ title: "Freelance bookkeeping", url: "https://example.com/a", description: "Why freelancers dread it", content: "long ".repeat(500) }, { title: "No link", description: "skipped" }] };
const wiki = (titles) => () => json({ query: { search: titles.map((t) => ({ title: t, snippet: `About <b>${t}</b>` })) } });

test("with a Jina key, search uses Jina with the key as a bearer token and returns clean results", async () => {
  const { f, calls } = fakeNet({ "s.jina.ai": () => json(jinaRows) });
  const out = await webSearch({ query: "freelance bookkeeping pain points" }, { JINA_API_KEY: "jk" }, f);
  assert.equal(out.source, "jina");
  assert.deepEqual(out.results.map((r) => r.url), ["https://example.com/a"]); // the row without a link is dropped
  assert.ok(out.results[0].snippet.length <= 300);
  assert.equal(calls[0].init.headers.Authorization, "Bearer jk");
  assert.match(calls[0].url, /\?q=freelance%20bookkeeping%20pain%20points/);
  assert.equal(out.warning, undefined);
});

test("if Jina refuses, search falls back to Tavily when it has a key, and says what happened", async () => {
  const { f } = fakeNet({
    "s.jina.ai": () => json({ code: 401 }, 401),
    "api.tavily.com": () => json({ results: [{ title: "T", url: "https://t.example/x", content: "snippet" }] }),
  });
  const out = await webSearch({ query: "anything" }, { JINA_API_KEY: "bad", TAVILY_API_KEY: "tk" }, f);
  assert.equal(out.source, "tavily");
});

test("if Jina fails and there is no other key, Wikipedia answers and the result carries a warning for the trace", async () => {
  const { f } = fakeNet({ "s.jina.ai": () => json({}, 401), "en.wikipedia.org": wiki(["Bookkeeping"]) });
  const out = await webSearch({ query: "bookkeeping" }, { JINA_API_KEY: "bad" }, f);
  assert.equal(out.source, "wikipedia");
  assert.match(out.warning, /jina failed \(HTTP 401 from s\.jina\.ai\); used Wikipedia instead/);
  assert.equal(out.results[0].url, "https://en.wikipedia.org/wiki/Bookkeeping");
});

test("with no keys at all, search still works through Wikipedia, and Jina is never called", async () => {
  const { f, calls } = fakeNet({ "en.wikipedia.org": wiki(["Coffee"]) });
  const out = await webSearch({ query: "coffee" }, {}, f);
  assert.equal(out.source, "wikipedia");
  assert.equal(out.warning, undefined);
  assert.ok(calls.every((c) => c.host === "en.wikipedia.org"));
});

test("a long query that finds nothing is retried with its first three words, split on spaces", async () => {
  const seen = [];
  const { f } = fakeNet({
    "en.wikipedia.org": (url) => {
      const q = new URL(url).searchParams.get("srsearch");
      seen.push(q);
      return json({ query: { search: q === "specialty coffee roasters" ? [{ title: "Coffee roasting", snippet: "x" }] : [] } });
    },
  });
  const out = await webSearch({ query: "specialty coffee roasters subscription trends instagram" }, {}, f);
  assert.deepEqual(seen, ["specialty coffee roasters subscription trends instagram", "specialty coffee roasters"]);
  assert.equal(out.results.length, 1);
  await assert.rejects(webSearch({ query: "   " }, {}, f), /query is empty/);
});

test("pages are read through the Jina Reader first, which needs no key", async () => {
  const text = "A clear explanation of bookkeeping for small businesses. ".repeat(20);
  const { f, calls } = fakeNet({ "r.jina.ai": () => json({ code: 200, data: { title: "Bookkeeping", url: "https://example.com/p", content: text } }) });
  const out = await readPage({ url: "https://example.com/p" }, {}, f);
  assert.equal(out.title, "Bookkeeping");
  assert.ok(out.text.length > 100 && out.text.length <= 4000);
  assert.equal(calls[0].url, "https://r.jina.ai/https://example.com/p");
  assert.equal(calls[0].init.headers.Authorization, undefined);
  await readPage({ url: "https://example.com/p" }, { JINA_API_KEY: "jk" }, f);
  assert.equal(calls[1].init.headers.Authorization, "Bearer jk");
});

test("if the Jina Reader fails, the page is read directly, and Wikipedia pages use their summary", async () => {
  const html = "<html><head><title>Direct page</title></head><body><p>" + "Real words on the page. ".repeat(30) + "</p></body></html>";
  const direct = fakeNet({
    "r.jina.ai": () => json({}, 503),
    "example.com": () => ({ ok: true, status: 200, url: "https://example.com/p", headers: new Headers({ "content-type": "text/html" }), text: async () => html }),
  });
  const out = await readPage({ url: "https://example.com/p" }, {}, direct.f);
  assert.equal(out.title, "Direct page");
  assert.match(out.text, /Real words on the page/);
  const wikiNet = fakeNet({ "r.jina.ai": () => json({}, 503), "en.wikipedia.org": () => json({ title: "Bookkeeping", extract: "Bookkeeping is the record of financial transactions." }) });
  assert.match((await readPage({ url: "https://en.wikipedia.org/wiki/Bookkeeping" }, {}, wikiNet.f)).text, /record of financial transactions/);
});

test("addresses a public site should never fetch are refused before any request is made", async () => {
  const { f, calls } = fakeNet({});
  for (const url of ["http://localhost:3000/", "http://127.0.0.1/", "http://169.254.169.254/latest", "http://10.0.0.5/", "file:///etc/passwd", "https://intranet/"]) {
    assert.equal(isSafePublicUrl(url), false, url);
    await assert.rejects(readPage({ url }, {}, f), /can't be read/);
  }
  assert.equal(calls.length, 0);
  assert.equal(isSafePublicUrl("https://example.com/page"), true);
});

test("Jina results count as real sources in the research brief, Wikipedia matches do not", () => {
  assert.ok(REAL_SEARCH_SOURCES.includes("jina") && REAL_SEARCH_SOURCES.includes("tavily") && !REAL_SEARCH_SOURCES.includes("wikipedia"));
  const input = { business: {}, plan: { questions: ["q"], goals: ["g"] } };
  AGENTS.researcher.tools(input);
  input._seen.set("https://j.example/1", { title: "Jina page", url: "https://j.example/1", source: "jina" });
  input._seen.set("https://w.example/2", { title: "Loose match", url: "https://w.example/2", source: "wikipedia" });
  const brief = { audience: {}, icp: {}, competitors: [], what_gets_shared: {}, sources: [] };
  assert.deepEqual(AGENTS.researcher.finalize(brief, input).sources.map((s) => s.url), ["https://j.example/1"]);
});
