// The Friday member email (Matthew, Dec 11, 2026: "I want people to be like damn this is personalized to me from Mileset",
// "I want the email to have style and like list the new things, aesthetically like their own box", then he picked the
// light design: "Make sure we are always using the biggest changes/features so people will wanna use them").
// Light page, small Mileset mark, "THIS WEEK IN MILESET" and a headline, then "Hey <name>," with one short line about the
// member's own week. Under it, one big box for the week's biggest feature (with a drawn picture of that screen), two
// smaller boxes (one is always food), one red Open Mileset button, the week's closing words, and the unsubscribe footer.
// The boxes are picked in api/weekly_features.mjs. It goes from "Matthew at Mileset", still from hello@milesetapp.com.
// Gmail doesn't show drawn (SVG) icons, so each box's icon is a small picture: brand/email/ic-<icon>.png, made from
// the app's own icons (IC in index.html) as a red rounded tile.
// The week line comes from the member's own plan and workouts (no AI, nothing made up):
//   - last 7 days: what they did, in their plan's own unit (miles, riding time, yards or sessions), as the Monday push counts it
//   - next key session in the coming 7 days (a workout, long run or race; for a plan without those, the next session), with the day
//   - one coach's note: the plan's own feedback for an upcoming session (e.g. easy runs too fast), or else why that key
//     session is in the plan
// A member with no plan yet (or whose plan hasn't started) gets the email without the week line.
// plan.js (HP) and units.js (HU) must be loaded first, as api/worker.js does. tests/weekly_mail.mjs
import { weeklySummary } from "./weekly_push.mjs";
const HP = () => globalThis.HP;
const HU = () => globalThis.HU;
const RED = "#BE383E";
export const WEEKLY_FROM = "The Mileset Team <hello@milesetapp.com>";
const esc = x => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const KEY = new Set(["workout", "long", "race"]);

/** The member's week, or null when there is nothing true to show. U = loadUser(...), today = "YYYY-MM-DD". */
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
  const tip = noted ? txt(fbk.notes[noted.date + "-" + noted.i]) : key && key.s.why ? txt(key.s.why) : null;
  if (!lastLine && !next && !tip) return null;
  return {last: lastLine, next, tip};
}

const F = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const ICONS = "https://app.milesetapp.com/brand/email/";
const ICON_KEYS = new Set(["run", "swap", "fork", "heart", "sun", "watch", "gauge", "timer", "spark", "check", "bars", "bolt", "bike", "gear", "cal", "moon", "share", "help", "dumbbell", "pencil", "flag"]);
const NUM = ["", "One", "Two", "Three"];

/** One short sentence about the member's week, from weekCard(...): "you got in all 24 miles this week. Next up is ..." */
export function weekLine(card){
  if (!card) return null;
  const done = String(card.last || "").split(/ · |, /).map(x => /^([\d.]+) of ([\d.]+) (\S.*)$/.exec(x.trim())).filter(Boolean)
    .filter(m => +m[1] > 0).map(m => (m[1] === m[2] ? "all " + m[2] : m[1] + " of " + m[2]) + " " + (m[3] === "mi" ? "miles" : m[3]));
  let next = null;
  const n = /^([A-Za-z]+): (.+)$/.exec(card.next || "");
  if (n){
    const parts = n[2].split(" · "), name = parts[0].length > 1 && /[a-z]/.test(parts[0][1]) ? parts[0][0].toLowerCase() + parts[0].slice(1) : parts[0];
    next = "your " + name + (n[1] === "Today" ? " today" : " on " + n[1]) + (parts.length > 1 ? " (" + parts.slice(1).join(", ") + ")" : "");
  }
  const a = done.length ? "you got in " + done.join(" and ") + " this week." : "";
  const b = next ? (a ? "Next up is " : "next up is ") + next + "." : "";
  return (a + " " + b).trim() || null;
}

// A drawn picture of the hero feature's screen, in the app's look (tables only, so every mail app shows it).
const cell = (h, bg, label, hi) => '<td valign="bottom" align="center" style="padding:0 3px;' + F + '"><div style="height:' + h + 'px;background:' + bg + ';border-radius:5px 5px 2px 2px"></div>' +
  '<div style="font-size:10px;line-height:1.2;color:' + (hi ? RED : "#999") + ';font-weight:' + (hi ? 700 : 500) + ';padding-top:5px;height:12px">' + label + '</div></td>';
const panel = (title, inner) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #EEE6E6;border-radius:14px;margin-top:16px"><tr><td style="padding:14px 14px 12px;' + F + '">' +
  '<div style="font-size:11px;font-weight:700;letter-spacing:.08em;color:#999;margin-bottom:10px">' + title + '</div>' + inner + '</td></tr></table>';
const bar = (label, pct) => '<tr><td style="' + F + 'font-size:12px;color:#555;padding:4px 10px 4px 0;white-space:nowrap" width="56">' + label + '</td><td style="padding:4px 0"><div style="background:#F1ECEC;border-radius:4px;height:8px"><div style="width:' + pct + '%;background:' + RED + ';border-radius:4px;height:8px"></div></div></td></tr>';
const pill = (t, on) => '<td style="padding-right:6px"><div style="' + F + 'font-size:12px;font-weight:700;border-radius:999px;padding:6px 12px;' + (on ? "background:" + RED + ";color:#fff" : "background:#F1ECEC;color:#333") + '">' + t + '</div></td>';
const row = (name, state) => '<tr><td style="' + F + 'font-size:13px;font-weight:600;color:#111;padding:7px 0;border-bottom:1px solid #F3EEEE">' + name + '</td><td align="right" style="' + F + 'font-size:12px;color:#2E8B57;font-weight:600;padding:7px 0;border-bottom:1px solid #F3EEEE">' + state + '</td></tr>';
const MOCKS = {
  plan: () => panel("YOUR PLAN, WEEK BY WEEK", '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>' +
    [[26, "1"], [32, "2"], [38, "3"], [30, "4"], [44, "5"], [52, "6"], [62, "Peak"], [34, "Race"]].map(([h, l], i) => cell(h, i === 6 ? RED : i === 7 ? "#E8B4B6" : "#EAD9DA", l, i === 6)).join("") + '</tr></table>'),
  move: () => panel("TODAY", '<div style="font-size:16px;font-weight:700;color:#111">Tempo run</div><div style="font-size:12px;color:#777;margin:2px 0 12px">Warm up, 20 min steady, cool down</div>' +
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr>' + pill("Start", true) + pill("Move") + pill("Skip") + '</tr></table>'),
  food: () => panel("TODAY'S FOOD", '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + bar("Protein", 72) + bar("Carbs", 58) + bar("Fat", 46) + '</table>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px"><tr>' + pill("+ Add food", true) + pill("Scan") + pill("Photo") + '</tr></table>'),
  timer: () => panel("GUIDED", '<div style="font-size:34px;line-height:1;font-weight:800;color:#111;letter-spacing:-.02em">1:30</div><div style="font-size:12px;color:#777;margin:4px 0 10px">Rest, then set 2 of 4</div>' +
    '<div style="background:#F1ECEC;border-radius:4px;height:8px"><div style="width:40%;background:' + RED + ';border-radius:4px;height:8px"></div></div>'),
  device: () => panel("DEVICES AND APPS", '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + row("Your watch", "Synced") + row("Strava", "Synced") + '</table>'),
  progress: () => panel("WEEKLY HOURS", '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>' +
    [[22, "M"], [34, "T"], [16, "W"], [40, "T"], [12, "F"], [50, "S"], [28, "S"]].map(([h, l], i) => cell(h, i === 5 ? RED : "#EAD9DA", l, i === 5)).join("") + '</tr></table>'),
  coach: () => panel("YOUR COACH", '<div style="background:#F7F4F4;border-radius:12px 12px 12px 4px;padding:10px 12px;font-size:13px;color:#333;display:inline-block">Message your coach</div>'),
};
const mockFor = f => f.icon === "swap" || f.icon === "cal" ? MOCKS.move() : f.icon === "timer" || f.icon === "dumbbell" ? MOCKS.timer() : MOCKS[f.kind] ? MOCKS[f.kind]() : "";

/**
 * The email for one member. body: this week's words with {name} already filled in; card: weekCard(...) or null;
 * features: pickFeatures(...) (the hero first) or none; assets: where the box icons live (previews use local copies).
 */
export function weeklyMail({body, card, features, unsub, addr, app, assets}){
  const link = app || "https://app.milesetapp.com/?m=1", icons = assets || ICONS, feats = (features || []).slice(0, 3);
  const paras = String(body).trim().split(/\n{2,}/);
  const hey = paras.findIndex(x => /^Hey\b/.test(x)), at = hey < 0 ? -1 : hey;
  const pre = at > 0 ? paras.slice(0, at) : [], rest = paras.slice(at + 1);
  const sign = rest.length && /^(?:The Mileset Team|Matthew\nMileset)$/.test(rest[rest.length - 1].trim()) ? rest.pop() : null;
  const line = weekLine(card), name = at >= 0 ? paras[at].replace(/,\s*$/, "") : null;
  const greet = name ? name + ", " + (line || (feats.length ? "here's what's worth opening in Mileset this week." : "")) : "";
  const linkify = t => t.replace(/https?:\/\/[^\s<]+/g, u => '<a href="' + u + '" style="color:' + RED + '">' + u + '</a>');
  const p = (t, css) => '<p style="' + F + 'margin:0 0 14px;' + (css || "font-size:15px;line-height:1.55;color:#333") + '">' + linkify(esc(t)).replace(/\n/g, "<br>") + '</p>';
  const tile = (f, size) => '<img src="' + icons + "ic-" + (ICON_KEYS.has(f.icon) ? f.icon : "spark") + '.png" width="' + size + '" height="' + size + '" alt="" style="display:block;border:0;border-radius:' + Math.round(size / 4) + 'px">';
  const tag = f => '<div style="font-size:11px;font-weight:700;letter-spacing:.1em;color:' + RED + ';margin-bottom:4px">' + (f.fresh ? "NEW" : "WORTH A TRY") + '</div>';
  const open = (f, big) => '<a href="' + esc(f.link || link) + '" style="display:inline-block;margin-top:' + (big ? 14 : 8) + 'px;font-size:' + (big ? 14 : 13) + 'px;font-weight:700;color:' + RED + ';text-decoration:none">Open &rarr;</a>';
  const hero = f => '<tr><td style="padding:0 0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F4F4;border-radius:18px"><tr><td style="padding:20px;' + F + '">' +
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle">' + tile(f, 44) + '</td><td valign="middle" style="padding-left:12px;' + F + '">' + tag(f).replace("margin-bottom:4px", "margin:0") + '</td></tr></table>' +
    '<div style="font-size:22px;line-height:1.2;font-weight:800;color:#111;letter-spacing:-.01em;margin:14px 0 6px">' + esc(f.title) + '</div>' +
    '<div style="font-size:15px;line-height:1.55;color:#555">' + esc(f.line) + '</div>' + mockFor(f) + open(f, true) + '</td></tr></table></td></tr>';
  const small = f => '<tr><td style="padding:0 0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F4F4;border-radius:16px"><tr>' +
    '<td width="40" valign="top" style="padding:18px 0 18px 18px">' + tile(f, 40) + '</td>' +
    '<td valign="top" style="padding:16px 18px 16px 14px;' + F + '">' + tag(f) + '<div style="font-size:16px;font-weight:700;color:#111;margin-bottom:3px">' + esc(f.title) + '</div>' +
    '<div style="font-size:14px;line-height:1.5;color:#555">' + esc(f.line) + '</div>' + open(f) + '</td></tr></table></td></tr>';
  const fresh = feats.filter(f => f.fresh).length;
  const headline = !feats.length ? "" : fresh === feats.length ? NUM[fresh] + " new thing" + (fresh > 1 ? "s" : "") + " for your training"
    : !fresh ? "Worth a try this week" : NUM[fresh] + " new thing" + (fresh > 1 ? "s" : "") + ", and " + NUM[feats.length - fresh].toLowerCase() + " worth a try";
  const button = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td align="center" bgcolor="' + RED + '" style="border-radius:12px">' +
    '<a href="' + link + '" style="' + F + 'display:block;padding:15px 20px;font-size:16px;font-weight:700;color:#fff;text-decoration:none;border-radius:12px">Open Mileset</a></td></tr></table>';
  const html = '<div style="background:#fff;max-width:560px;margin:0 auto;padding:28px 20px;color:#111">' +
    pre.map(t => p(t, "font-size:13px;line-height:1.5;color:#555;background:#F4F4F4;border-radius:10px;padding:10px 12px")).join("") +
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="https://app.milesetapp.com/brand/mileset-mark-192.png" width="30" height="30" alt="Mileset" style="display:block;border-radius:8px;border:0"></td>' +
    '<td style="padding-left:10px;' + F + 'font-weight:800;font-size:13px;letter-spacing:.12em;color:' + RED + '">MILESET</td></tr></table>' +
    (feats.length ? '<div style="' + F + 'margin:26px 0 6px;font-size:12px;font-weight:700;letter-spacing:.12em;color:' + RED + '">THIS WEEK IN MILESET</div>' +
      '<div style="' + F + 'font-size:28px;line-height:1.15;font-weight:800;color:#111;letter-spacing:-.02em;margin-bottom:12px">' + headline + '</div>' : '<div style="height:22px"></div>') +
    (greet ? p(greet, "font-size:15px;line-height:1.55;color:#444;margin-bottom:20px") : "") +
    (feats.length ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + hero(feats[0]) + feats.slice(1).map(small).join("") + '</table>' : "") +
    button + rest.map(t => p(t)).join("") +
    (sign ? '<p style="' + F + 'font-size:15px;line-height:1.55;color:#333;margin:6px 0 0"><b>The Mileset Team</b></p>' : "") +
    '<p style="' + F + 'font-size:12px;line-height:1.5;color:#999;margin:28px 0 0;text-align:center">You\'re getting this because you have a Mileset account.' + (addr ? '<br>' + esc(addr) + '.' : '') + '<br><a href="' + unsub + '" style="color:#999">Unsubscribe</a></p></div>';
  const fText = feats.map(f => (f.fresh ? "New: " : "Worth a try: ") + f.title + "\n" + f.line + "\nOpen: " + (f.link || link));
  const text = pre.concat(greet ? [greet] : [], fText, ["Open Mileset: " + link], rest, sign ? [sign] : []).join("\n\n") + "\n\n" + (addr ? addr + "\n" : "") + "Unsubscribe: " + unsub;
  return {html, text};
}
