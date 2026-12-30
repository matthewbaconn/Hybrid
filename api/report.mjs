/* A reported coach answer (Dec 29, 2026, Boss: "Yes, add it"): the app can say why it was reported, with a note and the question asked.
   All of it is optional: older versions of the app send only the answer, marked "[AI Coach Flag]", and that must keep working.
   Nothing here can refuse a report: what isn't recognized is left out. Used by POST /api/report. tests/coach_report.mjs */
const FLAG = /^\[AI Coach Flag\]\s*/;
const WHY = {numbers: "Wrong numbers", confusing: "Confusing", fit: "Doesn't fit me or my plan", unsafe: "Unsafe advice"};   // ASK_WHY in index.html
const line = (v, n) => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);
export function coachInfo(text, b){
  if (!FLAG.test(text)) return {};
  const o = {kind: "coach"}, note = line(b.note, 300), q = line(b.q, 600);
  if (typeof b.why === "string" && Object.hasOwn(WHY, b.why)) o.why = WHY[b.why];
  if (note) o.note = note; if (q) o.q = q; return o;
}
/* the owner's alert: the reason first, then their note or, without one, what the coach said. Never the member's question. */
export const reportAlert = (text, info, clip) => FLAG.test(text)
  ? {title: "Coach answer reported", body: clip((info.why || "No reason given") + ": " + (info.note || text.replace(FLAG, "")), 120)}
  : {title: "Problem reported", body: clip(text, 120)};
