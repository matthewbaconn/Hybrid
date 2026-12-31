import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = file => fs.readFileSync(new URL("../home/" + file, import.meta.url), "utf8");
const cutoff = Date.parse("2027-01-01T05:00:00Z");
const offer = "Everyone who joins before January 1, 2027 gets Mileset free for life, including paid features.";
const plans = "Mileset has a free plan. Mileset Pro is $12.99 a month or $79.99 a year with 7 days free.";
const guide = read("running-and-strength-training-plan.html");
assert.ok(guide.includes(offer) && read("llms.txt").includes(offer));
for (const now of [cutoff - 1, cutoff]) {
  const before = now < cutoff;
  const link = {href: "https://app.milesetapp.com/?src=guide"};
  const inserted = [];
  const text = {nodeValue: offer, parentNode: {nodeName: "P"}};
  const meta = {content: offer};
  const document = {
    currentScript: {
      getAttribute: () => "guide",
      previousElementSibling: {querySelector: () => link},
      parentNode: {insertBefore: p => inserted.push(p.textContent)}
    },
    createElement: () => ({}),
    createTreeWalker() {
      const nodes = [text];
      return {nextNode: () => nodes.shift()};
    },
    querySelector: () => null,
    querySelectorAll: selector => selector === "meta[content]" ? [meta] : []
  };
  const context = {document, URL, location: {hostname: "milesetapp.com"},
    NodeFilter: {SHOW_TEXT: 4}, Date: {parse: Date.parse, now: () => now}};
  vm.runInNewContext(read("offer.js"), context);
  vm.runInNewContext(read("launch.js").replace("var ON = true;", "var ON = false;"), context);
  assert.deepEqual(inserted, before ? [offer] : []);
  assert.equal(text.nodeValue, before ? offer : plans);
  assert.equal(meta.content, text.nodeValue);
  const share = read("train-together.html").match(/var F=(.*?);/)[1];
  assert.equal(vm.runInNewContext(share, context), before ? offer : "It's free to start.");   // a friend's invite doesn't read out prices
}
console.log("Offer, metadata and invite passed immediately before and at midnight in New York.");
