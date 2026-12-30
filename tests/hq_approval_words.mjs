import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const context = vm.createContext({
  TextEncoder, TextDecoder, addEventListener() {}, matchMedia: () => ({ matches: false }),
  navigator: { userAgent: "" }, window: {}, location: { hash: "" },
  document: { addEventListener() {}, getElementById: () => ({}) }
});
for (const file of ["core.js", "search.js"]) {
  vm.runInContext(readFileSync(new URL("../hq/" + file, import.meta.url), "utf8"), context, { filename: file });
}
const HQ = vm.runInContext("HQ", context);
assert.equal(HQ.ROLE.search, "Search worker");
assert.equal(HQ.ROLE.worker, "Ship gate");
const description = "Check the search worker, audit and drill.";
HQ.S.order = [
  { n: 846, t: "three search fixes on the website" },
  { n: 963, t: "two guide pages answer the way people search" }
].map(p => ({ ...p, open: true, b: description }));
const calls = HQ.model().calls;
for (const { n, t } of HQ.S.order) {
  const card = calls.find(c => c.n === n);
  assert.equal(card.title, t);
  assert.equal(card.why, description);
}
for (const id of Object.keys(HQ.ROLE)) {
  assert.equal(HQ.plain(id), id);
  assert.equal(HQ.plain("Check " + id + " today"), "Check " + id + " today");
}
