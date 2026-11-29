import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { buildZip, dataUrlToBlob } from "../lib/download.js";
import { httpHref } from "../lib/safe-url.js";
import { postText } from "../lib/post-text.js";

// A real 1x1 PNG, as a data URL, the way the slide renderer hands pictures over.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

test("a data URL becomes a real file with the right type and bytes", async () => {
  const blob = await dataUrlToBlob(PNG);
  assert.equal(blob.type, "image/png");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]); // the PNG signature
});

test("the ZIP holds every slide as a real PNG, plus the post text with its hashtags", async () => {
  const item = { post: { body: "Hook line.\n\nBody text.", cta: "Book a call" } };
  const text = postText(item, ["coffee", "morning"]);
  const blob = await buildZip([{ name: "shop-slide-01.png", url: PNG }, { name: "shop-slide-02.png", url: PNG }, { name: "post.txt", text }]);
  assert.ok(blob.size > 100);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  assert.deepEqual(Object.keys(zip.files).sort(), ["post.txt", "shop-slide-01.png", "shop-slide-02.png"]);
  assert.equal(await zip.file("post.txt").async("string"), "Hook line.\n\nBody text.\n\nBook a call\n\n#coffee #morning");
  const png = await zip.file("shop-slide-02.png").async("uint8array");
  assert.deepEqual([...png.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
});

test("an empty ZIP is still a valid ZIP", async () => {
  const zip = await JSZip.loadAsync(await (await buildZip([])).arrayBuffer());
  assert.deepEqual(Object.keys(zip.files), []);
});

test("only ordinary web addresses are made clickable", () => {
  assert.equal(httpHref("https://example.com/a?b=1"), "https://example.com/a?b=1");
  assert.equal(httpHref("http://example.com"), "http://example.com/");
  for (const bad of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "file:///etc/passwd", "ftp://example.com", "not a url", "", null, undefined]) {
    assert.equal(httpHref(bad), null, String(bad));
  }
});
