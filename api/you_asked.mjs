// "You asked, we built it" (Matthew's yes, Dec 30, 2026): one line in the Friday member email when something a member asked for
// went live that week. No member is ever named, here or in the email. A week with nothing real has no line.
// To add one: put an entry in ASKED in the same pull request that makes the thing live for everyone.
//   live  the day it works on BOTH the website app and the iPhone app members have (YYYY-MM-DD, Eastern). Something that still
//         waits for an iPhone build isn't live yet: add it with the release that carries it. A server-only change is live on both.
//   line  one sentence to the member, up to 120 characters: what they can do now.
// Example: {live: "2027-02-03", line: "You can add food photos with the AI coach turned off."}
// worker.js (weeklyAuto) picks the line at 10 AM and keeps it with the draft, so what Matthew reads is what members get.
// tests/you_asked.mjs
import { p } from "./mail_look.mjs";
export const ASKED = [];
export const LABEL = "You asked, we built it:";
const back = (d, n) => new Date(Date.parse(d + "T12:00:00Z") - n * 864e5).toISOString().slice(0, 10);

/** This Friday's one line, or null. The newest that went live since last Friday; shown: lines members already got. */
export function askedFor(date, {shown = [], list = ASKED} = {}){
  const from = back(date, 7), ok = list.filter(a => a.live >= from && a.live <= date && !shown.includes(a.line));
  return ok.length ? ok.reduce((a, b) => b.live > a.live ? b : a).line : null;
}
export const askedHtml = line => line ? p(LABEL + " " + line).replace(LABEL, '<strong style="color:#0B0B0D">' + LABEL + "</strong>") : "";
export const askedText = line => line ? LABEL + " " + line : null;
