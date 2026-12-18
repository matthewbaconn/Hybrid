import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const root = new URL(process.argv[2] === "ios" ? "../www/" : "../", import.meta.url);
const read = file => readFileSync(new URL(file, root), "utf8");
const html = read("index.html");
const fn = name => {
  const start = html.indexOf("function " + name + "(");
  assert.ok(start >= 0);
  return html.slice(start, html.indexOf("\n}", start) + 2);
};
const hours = ["2026-12-18", "2026-12-19"].flatMap((day, i) =>
  Array.from({length: 20}, (_, h) => ({
    t: day + "T" + String(h).padStart(2, "0") + ":00",
    temp_f: i ? 50 : h >= 17 ? 64 : h < 6 ? 40 : 70
  })));
for (const zone of ["America/New_York", "Asia/Tokyo"]) {
  process.env.TZ = zone;
  let hour = 6, done = false;
  const ctx = vm.createContext({
    Date: class extends Date { constructor(...args){ super(...(args.length ? args : [2026, 11, 18, hour, 30])); } },
    wx: {hours, now: {temp_f: 64, cond: "Partly cloudy"}}, wxState: "ok",
    plan: {}, dayOf: () => ({sessions: [{type: "easy"}]}), dayMatches: () => [], sessDone: () => done,
    wxLoc: () => ({}), runWord: () => "run", esc: String, ic: String, uTn: String
  });
  vm.runInContext(read("plan.js"), ctx);
  vm.runInContext(["const {isoLocal, addDays} = HP;", html.match(/const hr12 = .*/)[0],
    fn("weatherWindow"), fn("wxStrip")].join("\n"), ctx);
  const card = () => vm.runInContext("wxStrip()", ctx);
  assert.match(card(), /Best time to run: today 5–8 PM/);
  done = true;
  assert.match(card(), /Best time to run: tomorrow 5–8 AM/);
  done = false;
  hour = 18;
  assert.match(card(), /Best time to run: tomorrow 5–8 AM/);
  console.log(zone, "passed");
}
