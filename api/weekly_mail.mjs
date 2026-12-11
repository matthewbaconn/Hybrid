// The Friday member email, personal and light (Matthew, Dec 11, 2026: "why is it going in the promotions tab? I want it
// in primary, jsut like everything else" / "I don't want it to look like spam though, I want people to be like damn
// this is personalized to me from Mileset").
// Gmail files mail that looks like a newsletter (big banner, button, heavy HTML) under Promotions. This email reads like a
// note from Matthew: a small Mileset mark, one short "Your week" box built from the member's own plan and workouts, the
// week's words as plain paragraphs, and one text link back into the app. It goes from "Matthew at Mileset", still from
// hello@milesetapp.com, and keeps the unsubscribe link and one-click unsubscribe header.
// Everything in the box comes from the member's own plan and workouts (no AI, nothing made up):
//   - last 7 days: what they did, in their plan's own unit (miles, riding time, yards or sessions), as the Monday push counts it
//   - next key session in the coming 7 days (a workout, long run or race; for a plan without those, the next session), with the day
//   - one coach's note: the plan's own feedback for an upcoming session (e.g. easy runs too fast), or else why that key
//     session is in the plan
// A member with no plan yet (or whose plan hasn't started) gets the email without the box.
// plan.js (HP) and units.js (HU) must be loaded first, as api/worker.js does. tests/weekly_mail.mjs
import { weeklySummary } from "./weekly_push.mjs";
const HP = () => globalThis.HP;
const HU = () => globalThis.HU;
const RED = "#BE383E";
export const WEEKLY_FROM = "Matthew at Mileset <hello@milesetapp.com>";
const esc = x => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const KEY = new Set(["workout", "long", "race"]);

/** The member's "Your week" box, or null when there is nothing true to show. U = loadUser(...), today = "YYYY-MM-DD". */
export function weekCard(U, today, units){
  const H = HP();
  if (!U || !U.plan || !Array.isArray(U.plan.weeks) || H.preStart(U.plan, today)) return null;
  const metric = units === "metric", txt = s => metric && HU() ? HU().text(s, units) : s;
  const sum = weeklySummary(U, today, units);
  const last = String(sum.title || "").replace(/^Week done:?\s*/, "").trim();
  const sess = (String(sum.body || "").split("\n").find(l => /^\d+ of \d+ sessions done/.test(l)) || "").replace(/ · .*/, "").replace(/ done$/, "");
  const lastLine = last && !/^0 of 0\b/.test(last) ? last + (sess && !last.includes("sessions") ? " · " + sess : "") : sess || null;
  // the coming 7 days, sessions not done yet
  const fbk = H.feedback(U.plan, U.acts || [], today), end = H.addDays(today, 6);
  const up = [];
  for (let d = today; d <= end; d = H.addDays(d, 1)){
    const day = H.dayOf(U.plan, d); if (!day) continue; const m = H.dayMatches(U.plan, U.acts || [], d);
    day.sessions.forEach((s, i) => { if (!m[i]) up.push({date: d, i, s}); });
  }
  // a running plan's next workout, long run or race; a lifting or everyday plan's next session of any kind
  const key = up.find(x => KEY.has(x.s.type)) || up.find(x => x.s.type !== "rest" && x.s.title);
  const when = x => (x.date === today ? "Today" : H.DAYF ? H.DAYF[H.dow(x.date)] : H.DAYS[H.dow(x.date)]);
  const next = key ? when(key) + ": " + txt(key.s.title) : null;
  const noted = up.find(x => fbk.notes[x.date + "-" + x.i]);
  const tip = noted ? txt(fbk.notes[noted.date + "-" + noted.i]) : key && key.s.why ? key.s.why : null;
  if (!lastLine && !next && !tip) return null;
  return {last: lastLine, next, tip};
}

/** The email for one member. body: this week's words with {name} already filled in; card: weekCard(...) or null. */
export function weeklyMail({body, card, unsub, addr, app}){
  const link = app || "https://app.milesetapp.com/?m=1";
  const paras = String(body).trim().split(/\n{2,}/);
  const hey = paras.findIndex(x => /^Hey\b/.test(x)), at = hey < 0 ? 0 : hey;   // the box sits right under the greeting
  const linkify = t => t.replace(/https?:\/\/[^\s<]+/g, u => '<a href="' + u + '" style="color:' + RED + '">' + u + '</a>');
  const p = t => '<p style="margin:0 0 14px">' + linkify(esc(t)).replace(/\n/g, "<br>") + '</p>';
  const row = (label, value) => value ? '<tr><td style="padding:3px 12px 3px 0;color:#777;font-size:14px;white-space:nowrap;vertical-align:top">' + label + '</td><td style="padding:3px 0;font-size:15px;color:#111">' + esc(value) + '</td></tr>' : "";
  const box = card ? '<div style="border-left:3px solid ' + RED + ';background:#faf7f7;padding:12px 16px;margin:4px 0 18px;border-radius:0 6px 6px 0">' +
    '<div style="font-size:12px;font-weight:700;letter-spacing:.08em;color:' + RED + ';margin-bottom:6px">YOUR WEEK</div>' +
    '<table role="presentation" cellpadding="0" cellspacing="0">' + row("Last 7 days", card.last) + row("Up next", card.next) + '</table>' +
    (card.tip ? '<div style="font-size:15px;color:#111;margin-top:8px">' + esc(card.tip) + '</div>' : "") + '</div>' : "";
  // the greeting stays first, then the box, then the rest
  const html = '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111;font-size:16px;line-height:1.55">' +
    '<div style="margin-bottom:18px"><img src="https://app.milesetapp.com/brand/mileset-mark-192.png" width="28" height="28" alt="Mileset" style="display:inline-block;vertical-align:middle;border-radius:7px;border:0"> ' +
    '<span style="vertical-align:middle;font-weight:800;font-size:13px;letter-spacing:.1em;color:' + RED + '">MILESET</span></div>' +
    paras.slice(0, at + 1).map(p).join("") + box + paras.slice(at + 1).map(p).join("") +
    '<p style="margin:18px 0 0"><a href="' + link + '" style="color:' + RED + ';font-weight:600;text-decoration:none">Open your plan in Mileset &rarr;</a></p>' +
    '<p style="font-size:12px;color:#999;margin-top:28px">You\'re getting this because you have a Mileset account.' + (addr ? ' ' + esc(addr) + '.' : '') + ' <a href="' + unsub + '" style="color:#999">Unsubscribe</a></p></div>';
  const cardText = card ? ["Your week", card.last ? "Last 7 days: " + card.last : null, card.next ? "Up next: " + card.next : null, card.tip].filter(Boolean).join("\n") : null;
  const text = paras.slice(0, at + 1).concat([cardText], paras.slice(at + 1)).filter(Boolean).join("\n\n") + "\n\nOpen your plan in Mileset: " + link + "\n\n" + (addr ? addr + "\n" : "") + "Unsubscribe: " + unsub;
  return {html, text};
}
