import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  saveBusiness, listBusinesses, findBusiness, deleteBusiness, duplicateBusiness, loadBusinessOnce, parseBusinesses, fromForm, toForm, BLANK_FORM,
  isSavedId, MAX_BUSINESSES, BUSINESSES_KEY,
} from "../lib/businesses.js";
import { SAMPLE_BUSINESSES } from "../lib/samples.js";
import { cleanBusiness } from "../lib/agents/service.js";

function fakeStorage(limit = Infinity) {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      if (String(v).length > limit) throw new Error("QuotaExceededError");
      data.set(k, String(v));
    },
    removeItem: (k) => data.delete(k),
  };
}
beforeEach(() => {
  globalThis.localStorage = fakeStorage();
});

const goodForm = (over = {}) => ({ ...BLANK_FORM, name: "Brightside Bikes", description: "A small made-up bike shop that fixes commuter bikes in a day.", ...over });
const made = (over = {}) => fromForm(goodForm(over)).value;

test("a business is saved with its own id, listed, and found again", () => {
  const out = saveBusiness(made());
  assert.equal(out.ok, true);
  assert.ok(isSavedId(out.business.id));
  assert.equal(out.business.sample, false);
  assert.deepEqual(listBusinesses().map((b) => b.name), ["Brightside Bikes"]);
  assert.equal(findBusiness(out.business.id).name, "Brightside Bikes");
});

test("editing keeps the same business: same id and creation time, new details, newest first", async () => {
  const first = saveBusiness(made()).business;
  await new Promise((r) => setTimeout(r, 5));
  saveBusiness(made({ name: "Other Shop" }));
  await new Promise((r) => setTimeout(r, 5));
  const edited = saveBusiness({ ...fromForm(goodForm({ name: "Brightside Bikes & Repair" }), first).value, id: first.id });
  assert.equal(edited.business.id, first.id);
  assert.equal(edited.business.createdAt, first.createdAt);
  assert.ok(edited.business.updatedAt > first.updatedAt);
  assert.equal(listBusinesses().length, 2);
  assert.equal(listBusinesses()[0].name, "Brightside Bikes & Repair");
});

test("a built-in sample can never be overwritten, and saved ids cannot collide with sample ids", () => {
  for (const s of SAMPLE_BUSINESSES) {
    assert.equal(saveBusiness({ ...made(), id: s.id }).reason, "invalid");
    assert.equal(isSavedId(s.id), false);
  }
  assert.equal(listBusinesses().length, 0);
  assert.equal(saveBusiness({ name: "" }).reason, "invalid");
});

test("at most 20 businesses are kept, but an existing one can still be edited at the limit", () => {
  let last;
  for (let i = 0; i < MAX_BUSINESSES; i++) last = saveBusiness(made({ name: `Shop ${i}` })).business;
  assert.equal(saveBusiness(made({ name: "One too many" })).reason, "limit");
  assert.equal(saveBusiness({ ...last, name: "Renamed" }).ok, true);
  assert.equal(listBusinesses().length, MAX_BUSINESSES);
});

test("delete removes only that business", () => {
  const a = saveBusiness(made({ name: "A Shop" })).business;
  const b = saveBusiness(made({ name: "B Shop" })).business;
  deleteBusiness(a.id);
  assert.deepEqual(listBusinesses().map((x) => x.id), [b.id]);
  deleteBusiness("ironleaf"); // a sample id is ignored
  assert.equal(listBusinesses().length, 1);
});

test("duplicating a sample makes an editable saved copy that keeps its hidden details", () => {
  const sample = SAMPLE_BUSINESSES[0];
  const copy = duplicateBusiness(sample).business;
  assert.ok(isSavedId(copy.id));
  assert.equal(copy.name, `${sample.name} (copy)`);
  assert.equal(copy.sample, false);
  assert.equal(copy.offer_details, sample.offer_details);
  assert.deepEqual(copy.colors, sample.colors);
  assert.equal(copy.linkedin_format_mix, sample.linkedin_format_mix);
});

test("the form is validated: name, description, post counts and colours, each with a plain message", () => {
  const bad = fromForm({ ...BLANK_FORM, name: "A", description: "short", posts_per_week_linkedin: "0", posts_per_week_instagram: "0", color_accent: "red" });
  assert.ok(bad.errors.name && bad.errors.description && bad.errors.posts && bad.errors.colors);
  assert.ok(fromForm(goodForm({ posts_per_week_linkedin: "9" })).errors.posts);
  assert.ok(fromForm(goodForm({ posts_per_week_linkedin: "abc" })).errors.posts);
  const ok = fromForm(goodForm({ name: "  Acme  ", posts_per_week_linkedin: "3", posts_per_week_instagram: "1" }));
  assert.equal(ok.value.name, "Acme");
  assert.deepEqual([ok.value.posts_per_week_linkedin, ok.value.posts_per_week_instagram], [3, 1]);
  assert.equal(ok.value.proof_points, "");
});

test("the form round-trips a business: editing and saving changes only what the form shows", () => {
  const sample = SAMPLE_BUSINESSES[1];
  const form = toForm(sample);
  assert.equal(form.name, sample.name);
  assert.equal(form.color_primary, sample.colors.primary);
  const out = fromForm({ ...form, cta_default: "Start a free trial" }, sample).value;
  assert.equal(out.cta_default, "Start a free trial");
  assert.equal(out.offer_details, sample.offer_details);
  assert.equal(out.posts_per_week_linkedin, sample.posts_per_week_linkedin);
  assert.equal("id" in out || "sample" in out, false);
});

test("a run reads its business once; saving or deleting makes the next read see the change", () => {
  const b = saveBusiness(made()).business;
  const first = loadBusinessOnce(b.id);
  assert.equal(loadBusinessOnce(b.id), first); // the same object, so a running page never restarts
  saveBusiness({ ...b, name: "Changed name" });
  assert.equal(loadBusinessOnce(b.id).name, "Changed name");
  deleteBusiness(b.id);
  assert.equal(loadBusinessOnce(b.id), false);
  assert.equal(loadBusinessOnce("ironleaf").name, "Ironleaf Coffee Roasters");
  assert.equal(loadBusinessOnce("nope"), false);
});

test("a full or blocked browser store reports a reason instead of throwing", () => {
  globalThis.localStorage = fakeStorage(100);
  assert.equal(saveBusiness(made()).reason, "storage");
  globalThis.localStorage = undefined;
  assert.equal(saveBusiness(made()).reason, "storage");
  assert.deepEqual(listBusinesses(), []);
  assert.deepEqual(parseBusinesses("not json"), []);
  assert.deepEqual(parseBusinesses(JSON.stringify([{ id: "ironleaf", name: "spoof" }, { id: "biz_1", name: "ok" }])).map((b) => b.id), ["biz_1"]);
});

test("the server only accepts valid brand colours for a saved business, and a sample comes from its own copy", () => {
  const saved = cleanBusiness({ ...made(), id: "biz_x", colors: { primary: "#112233", secondary: "javascript:alert(1)", accent: "#GGGGGG", extra: "#ffffff" } });
  assert.deepEqual(saved.colors, { primary: "#112233" });
  assert.equal(saved.id, "custom");
  const spoof = cleanBusiness({ ...made(), id: "ironleaf", name: "Hacked", colors: { primary: "#000000" } });
  assert.equal(spoof.name, "Ironleaf Coffee Roasters");
  assert.equal(spoof.colors.primary, SAMPLE_BUSINESSES[0].colors.primary);
  assert.ok(BUSINESSES_KEY.length > 0);
});
