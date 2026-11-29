import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import nextConfig, { MOVED_PAGES } from "../next.config.mjs";
import { AGENT_STYLE, AGENT_ORDER } from "../components/agent-style.js";
import { AGENT_LABELS } from "../lib/run-state.js";
import { AGENT_ORDER_FULL } from "../lib/agents/describe.js";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const pageExists = (path) => existsSync(join(root, "app", path === "/" ? "" : path, "page.js"));

function sourceFiles(dir) {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (rel === "app/api") return [];
    return statSync(join(root, rel)).isDirectory() ? sourceFiles(rel) : rel.endsWith(".js") ? [rel] : [];
  });
}

test("the landing page is at / and the app pages live under /app", () => {
  assert.ok(pageExists("/"), "landing page");
  for (const p of ["/app", "/app/plan", "/app/run", "/app/business", "/app/businesses", "/app/businesses/edit", "/app/history", "/app/agents"]) {
    assert.ok(pageExists(p), `${p} should be a page`);
  }
  assert.ok(existsSync(join(root, "app", "app", "layout.js")), "the /app sidebar layout");
});

test("every old address is redirected to a page that exists, and the API is left alone", async () => {
  const rules = await nextConfig.redirects();
  assert.equal(rules.length, MOVED_PAGES.length);
  for (const r of rules) {
    assert.ok(pageExists(r.destination), `${r.source} -> ${r.destination} must exist`);
    assert.notEqual(r.source, r.destination);
    assert.ok(!r.source.startsWith("/api"), "API routes are never redirected");
    assert.ok(!pageExists(r.source), `${r.source} must no longer be a page of its own`);
  }
  const sources = rules.map((r) => r.source);
  for (const old of ["/run", "/plan", "/business", "/businesses", "/businesses/edit", "/history", "/agents"]) assert.ok(sources.includes(old), `${old} redirects`);
});

test("every /app link written in the code points at a page that exists", () => {
  const found = new Map();
  for (const file of [...sourceFiles("app"), ...sourceFiles("components"), ...sourceFiles("lib")]) {
    const text = readFileSync(join(root, file), "utf8");
    for (const m of text.matchAll(/["'`](\/app(?:\/[a-z]+)*)(?=[?#"'`$ ])/g)) found.set(m[1], file);
  }
  assert.ok(found.size >= 6, "the code links to the app pages");
  for (const [path, file] of found) assert.ok(pageExists(path), `${file} links to ${path}, which is not a page`);
});

test("no page link still points at the old, unprefixed addresses", () => {
  const old = /["'`]\/(run|plan|history|agents|businesses|business)(?=[?#"'`$ /])/;
  const bad = [];
  for (const file of [...sourceFiles("app"), ...sourceFiles("components"), ...sourceFiles("lib")]) {
    if (file === "next.config.mjs") continue;
    readFileSync(join(root, file), "utf8").split("\n").forEach((line, i) => old.test(line) && bad.push(`${file}:${i + 1}`));
  }
  assert.deepEqual(bad, []);
});

test("the six agents each have a colour, an icon and a label, in the order they work", () => {
  assert.deepEqual(AGENT_ORDER, AGENT_ORDER_FULL);
  assert.deepEqual(Object.keys(AGENT_STYLE), AGENT_ORDER_FULL);
  for (const a of AGENT_ORDER_FULL) {
    const s = AGENT_STYLE[a];
    assert.equal(s.label, AGENT_LABELS[a], `${a} label matches the run labels`);
    assert.ok(s.Icon, `${a} has an icon`);
    for (const k of ["text", "soft", "solid", "halo"]) assert.match(s[k], new RegExp(a), `${a}.${k} names the agent colour`);
  }
});
