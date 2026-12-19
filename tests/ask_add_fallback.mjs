// Build 11 (Dec 18): an "add a workout" question always gets its Add card, even when the model leaves the add action out
// (api/worker.js askAddFromText, checked by askAddAction like any model action). Reads the shipped function itself.
import fs from "node:fs";
import "../units.js";
import "../plan.js";
const HP = globalThis.HP, W = fs.readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
const i = W.indexOf("const ADD_Q ="), j = W.indexOf("function askAddAction(");
const {askAddFromText, askMoveFromText} = new Function("HP", W.slice(i, j) + "; return {askAddFromText, askMoveFromText};")(HP);
let bad = 0; const t = (ok, name, got) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  got " + JSON.stringify(got))); if (!ok) bad++; };
const today = "2026-12-18";   // a Friday
let a = askAddFromText("Add a 3 mile easy run Saturday.", today); t(a && a.date === "2026-12-19" && a.kind === "easy" && a.mi === 3, "3 mile easy run Saturday -> Saturday, easy, 3 mi", a);
a = askAddFromText("Add an extra strength session today.", today); t(a && a.date === today && a.kind === "lift", "extra strength session today -> today, lift", a);
a = askAddFromText("can you add a 5 km run tomorrow", today); t(a && a.date === "2026-12-19" && a.km === 5 && !a.mi, "5 km run tomorrow -> km kept for the server to convert", a);
a = askAddFromText("Add a 30 min ride on Monday", today); t(a && a.date === "2026-12-21" && a.kind === "bike" && a.min === 30, "30 min ride Monday -> next Monday, bike, 30 min", a);
a = askAddFromText("Add a long run Friday", today); t(a && a.date === today && a.kind === "long", "Friday on a Friday is today", a);
t(askAddFromText("Should I add a run Saturday?", today) === null, "a question about whether to add gets no card", null);
t(askAddFromText("Don't add a run Saturday", today) === null, "don't add -> no card", null);
t(askAddFromText("Move my long run to Sunday", today) === null, "a move is not an add", null);
t(askAddFromText("Add a run", today) === null, "no day named -> no card (the coach asks)", null);
// swaps and moves (the model once wrote "the button below makes the swap" with no button)
let m = askMoveFromText("Swap today and tomorrow for me.", today); t(m && m.from === today && m.to === "2026-12-19", "swap today and tomorrow -> today to tomorrow", m);
m = askMoveFromText("Move tomorrow's workout to the day after tomorrow.", today); t(m && m.from === "2026-12-19" && m.to === "2026-12-20", "tomorrow's workout to the day after tomorrow", m);
t(askMoveFromText("Move my long run to Sunday", today) === null, "no from-day named: left to the coach (it knows which day the long run is)", null);
t(askMoveFromText("Can I move my run to Sunday?", today) === null, "a can-I question gets no button", null);
t(askMoveFromText("Add a 3 mile easy run Saturday.", today) === null, "an add is not a move", null);
console.log(bad ? bad + " failed" : "ALL PASS");
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("ask_add_fallback.mjs")) process.exit(bad ? 1 : 0);
export default bad;
