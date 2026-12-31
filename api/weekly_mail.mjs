// The Friday member email (Matthew, Dec 11, 2026: "I want people to be like damn this is personalized to me from Mileset",
// "I want the email to have style and like list the new things, aesthetically like their own box", then he picked the
// light design: "Make sure we are always using the biggest changes/features so people will wanna use them").
// Since Dec 23, 2026 it shares one look with every member email (mail_look.mjs): the Mileset mark
// and a headline, then "Hey <name>," with one short line about the member's own week. Under it, one big box for the week's biggest feature (with a picture of that screen), two
// smaller boxes (one is always food), one red Open Mileset button, the week's closing words, and the unsubscribe footer.
// The boxes are picked in api/weekly_features.mjs. It goes from "The Mileset Team", still from hello@milesetapp.com.
// Gmail doesn't show drawn (SVG) icons, so each box's icon is a small picture: brand/email/ic-<icon>.png, made from
// the app's own icons (IC in index.html) as a red rounded tile.
// The week line comes from the member's own plan and workouts (no AI, nothing made up):
//   - last 7 days: what they did, in their plan's own unit (miles, riding time, yards or sessions), as the Monday push counts it
//   - next key session in the coming 7 days (a workout, long run or race; for a plan without those, the next session), with the day
//   - one coach's note: the plan's own feedback for an upcoming session (e.g. easy runs too fast), or else why that key
//     session is in the plan
// A member with no plan yet (or whose plan hasn't started) gets the email without the week line.
// plan.js (HP) and units.js (HU) must be loaded first, as api/worker.js does. tests/weekly_mail.mjs
import { askedHtml, askedText } from "./you_asked.mjs";
import { weeklySummary } from "./weekly_push.mjs";
import { APP, BRAND, F, RED, box, button, esc, h1, mailPage, p, shot, sign } from "./mail_look.mjs";
const HP = () => globalThis.HP;
const HU = () => globalThis.HU;
export const WEEKLY_FROM = "Mileset <hello@milesetapp.com>";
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

const ICON_KEYS = new Set(["run", "swap", "fork", "heart", "sun", "watch", "gauge", "timer", "spark", "check", "bars", "bolt", "bike", "gear", "cal", "moon", "share", "help", "dumbbell", "pencil", "flag"]);
const NEXT = "Want to be next? Reply and tell us what you're training for.";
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

// The big box carries a real screen of the app (Dec 23: the drawn ones showed the old look), picked by the feature's icon or
// kind. Oura, WHOOP and the like show Recovery, the screen they feed. No match: Today.
const SHOT = {plan: "plan", food: "food", progress: "recovery", device: "recovery", share: "friends"};
const shotFor = f => f.shot ? f.shot : f.icon === "swap" || f.icon === "cal" ? "plan" : SHOT[f.kind] || "today";

/**
 * The email for one member. body: this week's words with {name} already filled in; card: weekCard(...) or null;
 * features: pickFeatures(...) (the hero first) or none; story: a member's story (storyFor) or none; opening: words that take the week line's place (friday_specials.mjs); assets: where the box icons live (previews use local copies).
 */
export function weeklyMail({body, card, features, opening, story, asked, unsub, addr, app, assets}){
  const link = app || APP, icons = assets || BRAND + "email/", feats = (features || []).slice(0, 3);
  const paras = String(body).trim().split(/\n{2,}/);
  const hey = paras.findIndex(x => /^Hey\b/.test(x)), at = hey < 0 ? -1 : hey;
  const pre = at > 0 ? paras.slice(0, at) : [], rest = paras.slice(at + 1);
  const signed = rest.length && /^(?:The Mileset Team|Matthew\nMileset)$/.test(rest[rest.length - 1].trim()) ? rest.pop() : null;
  const line = weekLine(card), name = at >= 0 ? paras[at].replace(/,\s*$/, "") : null;
  const greet = name ? name + ", " + (opening || line || (feats.length ? "here's what's worth opening in Mileset this week." : "")) : "";
  const tile = (f, size) => '<img src="' + icons + "ic-" + (ICON_KEYS.has(f.icon) ? f.icon : "spark") + '.png" width="' + size + '" height="' + size + '" alt="" style="display:block;border:0;border-radius:' + Math.round(size / 4) + 'px">';
  const tag = f => '<div style="font-size:13px;line-height:1.4;font-weight:600;color:' + RED + ';margin-bottom:2px">' + (f.fresh ? "New" : "Worth a try") + '</div>';
  const open = (f, big) => '<a href="' + esc(f.link || link) + '" style="display:inline-block;margin-top:' + (big ? 12 : 8) + 'px;font-size:' + (big ? 15 : 14) + 'px;font-weight:700;color:' + RED + ';text-decoration:none">Open &rarr;</a>';
  const hero = f => '<tr><td style="padding:0 0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F2EB;border-radius:16px"><tr><td style="padding:18px;' + F + '">' +
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle">' + tile(f, 44) + '</td><td valign="middle" style="padding-left:12px;' + F + '">' + tag(f).replace("margin-bottom:2px", "margin:0") + '</td></tr></table>' +
    '<div style="font-size:22px;line-height:1.2;font-weight:800;color:#0B0B0D;letter-spacing:-.01em;margin:14px 0 6px">' + esc(f.title) + '</div>' +
    '<div style="font-size:15px;line-height:1.55;color:#3A3733;margin-bottom:16px">' + esc(f.line) + '</div>' + shot(shotFor(f), assets).replace("margin:0 0 20px", "margin:0") + open(f, true) + '</td></tr></table></td></tr>';
  const small = f => '<tr><td style="padding:0 0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F2EB;border-radius:16px"><tr>' +
    '<td width="40" valign="top" style="padding:18px 0 18px 18px">' + tile(f, 40) + '</td>' +
    '<td valign="top" style="padding:16px 18px 16px 14px;' + F + '">' + tag(f) + '<div style="font-size:16px;line-height:1.35;font-weight:700;color:#0B0B0D;margin-bottom:3px">' + esc(f.title) + '</div>' +
    '<div style="font-size:14px;line-height:1.5;color:#3A3733">' + esc(f.line) + '</div>' + (f.shot ? "" : open(f)) + '</td></tr>' +
    (f.shot ? '<tr><td colspan="2" style="padding:0 18px 18px;' + F + '">' + shot(f.shot, assets).replace("margin:0 0 20px", "margin:0") + open(f, true) + '</td></tr>' : "") + '</table></td></tr>';
  const fresh = feats.filter(f => f.fresh).length;
  const headline = !feats.length ? "" : feats[0].headline ? feats[0].headline : fresh === feats.length ? NUM[fresh] + " new thing" + (fresh > 1 ? "s" : "") + " for your training"
    : !fresh ? "Worth a try this week" : NUM[fresh] + " new thing" + (fresh > 1 ? "s" : "") + ", and " + NUM[feats.length - fresh].toLowerCase() + " worth a try";
  const inner = pre.map(t => p(t, "font-size:13px;line-height:1.5;background:#F6F2EB;border-radius:12px;padding:10px 12px")).join("") +
    (feats.length ? h1(headline) : "") + (greet ? p(greet) : "") +
    (feats.length ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:4px">' + hero(feats[0]) + feats.slice(1).map(small).join("") + '</table>' : "") +
    (story ? box('<div style="font-size:20px;line-height:1.25;font-weight:800;color:#0B0B0D;padding-bottom:12px">Meet ' + esc(story.name) + '</div>' +
      (story.photo ? '<img src="' + esc(story.photo) + '" width="484" alt="' + esc(story.name) + '" style="display:block;width:100%;height:auto;border:0;border-radius:12px;margin:0 0 14px">' : "") +
      p(story.about, "font-size:15px;margin:0 0 12px") + p("\u201c" + story.quote + "\u201d", "font-size:17px;font-weight:600;color:#0B0B0D;margin:0 0 12px") + (story.stats ? p(story.stats, "font-size:15px;margin:0 0 12px") : "") + p(NEXT, "font-size:15px;margin:0")) : "") +
    askedHtml(asked) + button("Open Mileset", link) + rest.map(t => p(t)).join("") + (signed ? sign : "");
  const html = mailPage({subject: "This week in Mileset", pre: greet, inner, foot: "You're getting this because you have a Mileset account.", addr, unsub, unsubLabel: "Unsubscribe"});
  const fText = feats.map(f => (f.fresh ? "New: " : "Worth a try: ") + f.title + "\n" + f.line + "\nOpen: " + (f.link || link));
  const text = pre.concat(greet ? [greet] : [], fText, story ? ["Meet " + story.name + "\n" + story.about + "\n\u201c" + story.quote + "\u201d" + (story.stats ? "\n" + story.stats : "") + "\n" + NEXT] : [], asked ? [askedText(asked)] : [], ["Open Mileset: " + link], rest, signed ? [signed] : []).join("\n\n") + "\n\n" + (addr ? addr + "\n" : "") + "Unsubscribe: " + unsub;
  return {html, text};
}
