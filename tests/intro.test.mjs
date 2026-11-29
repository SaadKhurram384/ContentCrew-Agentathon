import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { INTRO_SLIDES, STAGE_AGENT, slideText } from "../lib/intro-content.js";

const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;

test("there are six cards, each with its own id and label", () => {
  assert.equal(INTRO_SLIDES.length, 6);
  assert.equal(new Set(INTRO_SLIDES.map((s) => s.id)).size, 6);
  assert.deepEqual(INTRO_SLIDES.map((s) => s.id), ["problem", "value", "how", "safe", "next", "demo"]);
  for (const s of INTRO_SLIDES) assert.ok(s.label && s.title);
});

test("every card is short: a headline and a few words, never a paragraph", () => {
  for (const s of INTRO_SLIDES) {
    const n = words(slideText(s));
    const cap = s.id === "next" ? 125 : 60; // the road ahead keeps all four roadmap items and the longer view
    assert.ok(n <= cap, `"${s.id}" has ${n} words (limit ${cap})`);
    assert.ok(words(s.title) <= 9, `the headline of "${s.id}" is too long`);
  }
  const all = INTRO_SLIDES.map((s) => words(slideText(s))).reduce((a, b) => a + b, 0);
  assert.ok(all <= 345, `the whole intro has ${all} words`);
});

test("the content stays alive: the problem, six agents, the idea bank, safety and the road ahead are all still there", () => {
  const text = INTRO_SLIDES.map(slideText).join(" ");
  for (const word of ["Planner", "Researcher", "Strategist", "Writer", "Brand Critic", "Designer", "approve", "40 ideas", "budget", "Fictional", "calendar", "brand voice", "Publish"]) assert.ok(new RegExp(word, "i").test(text), word);
  assert.equal(INTRO_SLIDES.find((s) => s.id === "how").agents.length, 6);
  assert.deepEqual(Object.keys(STAGE_AGENT), ["planner", "researcher", "strategist", "writer", "critic", "designer"]);
});

test("only the last card offers the app and the demo", () => {
  INTRO_SLIDES.forEach((s, i) => assert.equal(Boolean(s.ctas), i === INTRO_SLIDES.length - 1, s.id));
  assert.deepEqual(Object.keys(INTRO_SLIDES.at(-1).ctas), ["app", "demo"]);
  assert.match(INTRO_SLIDES.at(-1).ctas.demo, /full week/i);
});

function sources(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (/\.(js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

test("no screen links to the demo except the intro's last card (the dashboard and the home page do not)", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const offenders = [...sources(join(root, "app")), ...sources(join(root, "components"))]
    .filter((f) => readFileSync(f, "utf8").includes("run?replay="))
    .map((f) => relative(root, f).split(sep).join("/"));
  assert.deepEqual(offenders, ["components/IntroSlides.js"]);
});

test("the home page is the first screen and the intro is opened from it, not from the layout", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const layout = readFileSync(join(root, "app/layout.js"), "utf8");
  assert.doesNotMatch(layout, /IntroSlides/);
  const home = readFileSync(join(root, "components/HomeHero.js"), "utf8");
  assert.match(home, /Start creating/);
  assert.match(home, /IntroSlides/);
});

test("the road-ahead card keeps all of its content: four things coming next and the longer view", () => {
  const next = INTRO_SLIDES.find((s) => s.id === "next");
  assert.deepEqual(next.items.map((i) => i[0]), ["Brand voice intelligence", "Weekly content calendar", "Performance insights", "Your business, everywhere"]);
  for (const [title, line] of next.items) assert.ok(title && line);
  assert.match(next.later[0], /further ahead/i);
  assert.match(next.later[1], /publishing/i);
  assert.match(next.later[1], /approval first/i);
  assert.match(next.foot, /Agent-A-Thon 2026/);
});

test("the demo has its own last card, and it is the only card with the app and demo buttons", () => {
  const last = INTRO_SLIDES.at(-1);
  assert.equal(last.id, "demo");
  assert.ok(last.ctas.app && last.ctas.demo);
  assert.equal(INTRO_SLIDES.filter((s) => s.ctas).length, 1);
  assert.equal(INTRO_SLIDES.find((s) => s.id === "next").ctas, undefined, "the road-ahead card is not crowded with the demo");
});

test("the road-ahead card ends with the bigger vision: a campaign builder and executor, as four steps", () => {
  const next = INTRO_SLIDES.find((s) => s.id === "next");
  assert.match(next.vision[0], /campaign builder and executor/i);
  assert.match(next.vision[1], /campaign/i);
  assert.match(next.vision[1], /approving each step/i);
  assert.deepEqual(next.visionSteps, ["Plan", "Create", "Launch", "Learn"]);
});
