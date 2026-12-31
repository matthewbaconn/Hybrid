import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const app = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const block = (start, end) => {
  const i = app.indexOf(start), j = app.indexOf(end, i);
  assert(i >= 0 && j > i, start);
  return app.slice(i, j + end.length);
};
const line = name => block("const " + name + " =", ";");
const day = {date: "2026-12-31", sessions: [{type: "swim", title: "Pool swim"}]};
const identity = x => x;
const {IC, row, names} = vm.runInNewContext([
  block("const IC = {", "const emptyState =").split("const emptyState =")[0], line("ic"),
  ...["ACT_IC", "CHG_IC", "SET_IC", "OB_GOAL_IC"].map(line),
  block("const PV6_RUN =", "function pv6Week(wi){").split("function pv6Week(")[0],
  block("function pv6Day(d, k)", "\n}"),
  `({IC, row: pv6Day(day, 0), names: [
    ...[ACT_IC, CHG_IC, SET_IC, PV6_GL].flatMap(Object.values),
    ...Object.values(OB_GOAL_IC).map(([name]) => name)
  ]})`
].join("\n"), {
  day, TODAY: "2026-12-30", DAYF: ["Thursday"], DAYS: ["Thu"],
  dayMatches: () => ({}), movedNote: () => "", sessDone: () => false,
  pv6Did: () => "", uX: identity, esc: identity, fmtD: identity, parseD: s => new Date(s)
});
for (const [, name] of app.matchAll(/\b(?:ic|emptyState)\(\s*["']([\w-]+)["']/g)) names.push(name);
assert.deepEqual([...new Set(names)].filter(name => !IC[name]), [], "missing icons");
assert(row.includes('class="pv6-gl c-swim"') && row.includes(IC.wave), "Plan swim day needs wave artwork");
