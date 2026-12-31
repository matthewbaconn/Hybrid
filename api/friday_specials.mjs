// The Fridays that aren't the usual what's-new email (the member email plan, Dec 23, 2026; Matthew: "maybe sometimes have like a
// surprise challenge ... people should want to open the emails"). They take Friday's spot, never an extra email:
//   Jan 8, 2027   the Quitter's Day challenge: 3 workouts and food on 3 days, Jan 8 to 14. Everyone, long-quiet members too.
//   Jan 15, 2027  its results on top of the usual email. The count is only shown when 5 or more finished.
//   the last Friday of each month from January 2027: "Your January", each member's own month. Nobody who didn't train that month
//                 gets it: they get the usual email.
// Everything is counted from what the member logged or a connected watch brought in. Strava workouts are never counted
// (api/trained.mjs), so a session checked off because of one isn't either, and the challenge email tells Strava members to log by hand.
// No AI. worker.js decides who and when (weeklyAuto, sendUpdate). tests/friday_specials.mjs
import { COUNTED, COUNTED_DONE } from "./trained.mjs";
import { button, esc, firstName, h1, mailPage, p, box, shot, sign, steps } from "./mail_look.mjs";
import { weekLine } from "./weekly_mail.mjs";
import { askedHtml, askedText } from "./you_asked.mjs";
export const CHALLENGE = {email: "2027-01-08", results: "2027-01-15", from: "2027-01-08", to: "2027-01-14", workouts: 3, foodDays: 3, show: 5};
export const MONTH_FROM = "2027-01";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = d => MONTHS[+d.slice(5, 7) - 1];
const nextDay = (d, n = 1) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/** What this Friday is: "challenge", "results", "month" or null (the usual email). */
export function specialFor(date){
  if (date === CHALLENGE.email) return "challenge";
  if (date === CHALLENGE.results) return "results";
  return date.slice(0, 7) >= MONTH_FROM && nextDay(date, 7).slice(0, 7) !== date.slice(0, 7) ? "month" : null;
}

/** One day's workouts. acts: that day's workouts [{type}], Strava left out; taps: sessions checked off, Strava's left out; matched: how many of
    those checks belong to a synced or logged workout (done_auto); lift: sets were logged. The same workout is never counted twice. */
export function dayCount({acts = [], taps = 0, matched = 0, lift = false}){
  const n = Math.max(acts.length + taps - matched, taps);
  return n + (lift && !taps && !acts.some(a => a.type === "lift") ? 1 : 0);
}

/** What members logged from lo to hi (YYYY-MM-DD, both included), never before they joined: Map(id -> {workouts, food, run, ride, top}).
    food = days with food; run, ride = miles; top = the longest run, else ride, else workout by time. */
export async function logged(env, lo, hi){
  const own = a => "JOIN users u ON u.id = " + a + ".user_id AND ", since = "max(substr(u.created, 1, 10), ?1)";
  const [acts, taps, lifts, food] = (await env.DB.batch([
    env.DB.prepare("SELECT a.user_id AS id, a.date AS d, COALESCE(a.type_set, a.type) AS type, a.mi, a.minutes FROM activities a " + own("a") + COUNTED("a") + " AND a.source != 'sample' AND a.date >= " + since + " AND a.date <= ?2").bind(lo, hi),
    env.DB.prepare("SELECT x.user_id AS id, substr(x.key, 1, 10) AS d, COUNT(*) AS n, SUM(EXISTS(SELECT 1 FROM done_auto da WHERE da.user_id = x.user_id AND da.key = x.key)) AS matched FROM done x " + own("x") + COUNTED_DONE("x") + " AND substr(x.key, 1, 10) >= " + since + " AND substr(x.key, 1, 10) <= ?2 GROUP BY 1, 2").bind(lo, hi),
    env.DB.prepare("SELECT DISTINCT l.user_id AS id, l.date AS d FROM lift_logs l " + own("l") + "l.date >= " + since + " AND l.date <= ?2").bind(lo, hi),
    env.DB.prepare("SELECT f.user_id AS id, COUNT(DISTINCT f.date) AS n FROM food f " + own("f") + "f.date >= " + since + " AND f.date <= ?2 GROUP BY 1").bind(lo, hi)])).map(r => r.results || []);
  const out = new Map(), days = new Map();
  const me = id => { if (!out.has(id)) out.set(id, {workouts: 0, food: 0, run: 0, ride: 0, top: null}); return out.get(id); };
  const day = r => { const k = r.id + " " + r.d; if (!days.has(k)) days.set(k, {id: r.id, acts: []}); return days.get(k); };
  const best = {}, rank = {run: 3, bike: 2};
  for (const a of acts){
    const m = me(a.id), r = a.mi > 0 ? rank[a.type] || 1 : 1; day(a).acts.push(a);
    if (a.type === "run") m.run += a.mi || 0; if (a.type === "bike") m.ride += a.mi || 0;
    const v = r > 1 ? a.mi : a.minutes || 0, b = best[a.id];
    if (v > 0 && (!b || r > b.r || (r === b.r && v > b.v))){ best[a.id] = {r, v}; m.top = {kind: r === 3 ? "run" : r === 2 ? "ride" : "workout", mi: r > 1 ? a.mi : null, minutes: a.minutes || 0, date: a.d}; }
  }
  for (const t of taps) Object.assign(day(t), {taps: t.n, matched: t.matched || 0});
  for (const l of lifts) day(l).lift = true;
  for (const d of days.values()) me(d.id).workouts += dayCount(d);
  for (const f of food) me(f.id).food = f.n;
  return out;
}
export const finished = m => !!m && m.workouts >= CHALLENGE.workouts && m.food >= CHALLENGE.foodDays;

/** Jan 15: how many members finished (real members only) and whether the challenge email went out at all. real: SQL, api/worker.js REAL */
export async function challengeCount(env, real){
  if (!(await env.DB.prepare("SELECT 1 FROM mail_sent WHERE id = ? AND sent > 0").bind(CHALLENGE.email + "-weekly").first())) return null;
  const ids = new Set(((await env.DB.prepare("SELECT u.id FROM users u WHERE " + real).all()).results || []).map(r => r.id));
  return [...(await logged(env, CHALLENGE.from, CHALLENGE.to))].filter(([id, m]) => ids.has(id) && finished(m)).length;
}
export const resultsSubject = n => n >= CHALLENGE.show ? n + " of us skipped Quitter's Day" : null;
/** The first lines of the results email for one member, or null for the usual greeting (someone who joined after the challenge started). */
export function resultsOpening({mine, count, joined}){
  const many = count >= CHALLENGE.show;
  if (finished(mine)) return "you did it. Three workouts and three days of food, on the week a lot of people stop." + (many ? " " + count + " of us finished." : "") + " Here's your first say: reply with the one thing you'd add to Mileset.";
  if (!many || String(joined || "").slice(0, 10) >= CHALLENGE.from) return null;
  return count + " of us finished last week's challenge. If yours got away from you, this is a good week for those three workouts.";
}

/** This Friday's member story, only once that member said yes to the finished words and photo. */
export async function storyFor(env, date){
  const s = await env.DB.prepare("SELECT name, about, quote, stats, photo FROM member_stories WHERE date = ? AND said_yes IS NOT NULL AND said_yes != ''").bind(date).first();
  return s ? {...s, photo: /^https:\/\/[\w.-]+\/[\w./%-]+$/.test(s.photo || "") ? s.photo : null} : null;
}

const LINK = (src, tab) => "https://app.milesetapp.com/?src=" + src + "&m=1#" + tab;
const UNSUB = unsub => "\n\nUnsubscribe: " + unsub, FOOT = "You're getting this because you have a Mileset account.";
export const CHALLENGE_SUBJECT = "Today is Quitter's Day. Let's skip it.";
const CH = {
  before: ["The second Friday in January has a nickname: Quitter's Day. It's when a lot of New Year plans get dropped.", "So here's a surprise. From today through Thursday, January 14:"],
  list: [["Do 3 workouts", "Any sport, any length. Running, lifting, HYROX, riding, swimming and walking all count."], ["Log your food on 3 days", "A photo, a barcode or typing it in all work."]],
  mid: ["That's the whole challenge. Rest days are part of it, so go by your recovery and don't cram.",
    "There's nothing to sign up for. Tap Done on your workouts, or let Garmin, WHOOP, Oura or Apple Health bring them in, and we'll count them for you. On Strava? We can't count Strava workouts, so tap the + in Activities and log yours."],
  after: ["Next Friday we'll share how many of us made it. Finish, and you get first say on what we look at building next.", "Train with someone? In Activities, tap Friends and do it together."]};
/** The words as one text, for Matthew's page behind the cancel link. */
export const challengeWords = () => ["Hey {name},", ...CH.before, ...CH.list.map(([t, w], i) => (i + 1) + ". " + t + ". " + w), ...CH.mid, ...CH.after, "The Mileset Team"].join("\n\n");
export function challengeMail({name, unsub, addr, note, asked}){
  const link = LINK("x-quitters-auto", "today"), hey = "Hey " + firstName(name) + ",";
  const html = mailPage({subject: CHALLENGE_SUBJECT, pre: "Three workouts and three days of food. That's it.", foot: FOOT, addr, unsub, unsubLabel: "Unsubscribe",
    inner: (note ? p(note, "font-size:13px;line-height:1.5;background:#F6F2EB;border-radius:12px;padding:10px 12px") : "") + h1("Let's skip Quitter's Day") + p(hey + "\n" + CH.before[0]) + p(CH.before[1]) + steps(CH.list) + CH.mid.map(x => p(x)).join("") + button("Start my first one", link) + CH.after.map(x => p(x)).join("") + askedHtml(asked) + sign});
  const text = (note ? note + "\n\n" : "") + challengeWords().replace("{name}", firstName(name)).replace("\n\nThe Mileset Team", "\n\nStart my first one: " + link + (asked ? "\n\n" + askedText(asked) : "") + "\n\nThe Mileset Team") + (addr ? "\n\n" + addr : "") + UNSUB(unsub);
  return {subject: CHALLENGE_SUBJECT, html, text};
}

const many = (n, one, more) => n.toLocaleString("en-US") + " " + (n === 1 ? one : more);
/** Each member's own month, or null when they didn't train (they get the usual email). mine: logged(...); card: weekCard(...); strava: they have
    Strava connected; dist: miles -> text in their own units. */
export function monthMail({name, mine, date, card, strava, dist, unsub, addr, note, asked}){
  if (!mine || !mine.workouts) return null;
  const month = monthName(date), first = firstName(name), subject = "Your " + month + (first === "there" ? " in Mileset" : ", " + first), link = LINK("x-month-auto", "training");
  const both = mine.run >= 1 && mine.ride >= 1, t = mine.top, on = t && monthName(t.date) + " " + +t.date.slice(8);
  const list = [many(mine.workouts, "workout", "workouts"), mine.run >= 1 ? dist(mine.run) + (both ? " of running" : "") : null, mine.ride >= 1 ? dist(mine.ride) + " of riding" : null,
    mine.food ? many(mine.food, "day", "days") + " of food logged" : null,
    t && mine.workouts > 1 ? "Longest " + t.kind + ": " + (t.mi ? dist(t.mi) : t.minutes + " minutes") + " on " + on : null].filter(Boolean);
  const next = weekLine(card && card.next ? {next: card.next} : null), ask = (+date.slice(5, 7) <= 2 ? "What are you training for this spring?" : "What are you training for next?") + " Reply and tell us.";
  const open = "here's your " + month + " in Mileset so far.", close = (next ? next[0].toUpperCase() + next.slice(1) + " " : "") + ask;
  const only = strava ? "Workouts that came only from Strava aren't in these numbers." : null;
  const html = mailPage({subject, pre: list.slice(0, 3).join(", "), foot: FOOT, addr, unsub, unsubLabel: "Unsubscribe",
    inner: (note ? p(note, "font-size:13px;line-height:1.5;background:#F6F2EB;border-radius:12px;padding:10px 12px") : "") + h1("Your " + month) + p("Hey " + first + ", " + open) +
      box(list.map((x, i) => '<div style="font-size:' + (i ? 17 : 24) + 'px;line-height:1.35;font-weight:' + (i ? 600 : 800) + ';color:#0B0B0D;padding:' + (i ? "8px 0 0" : "0") + '">' + esc(x) + "</div>").join("")) +
      (only ? p(only, "font-size:14px") : "") + p(close) + button("See my progress", link) + askedHtml(asked) + sign});
  const text = [note, "Hey " + first + ", " + open, list.map(x => "- " + x).join("\n"), only, close, "See my progress: " + link, askedText(asked), "The Mileset Team", addr].filter(Boolean).join("\n\n") + UNSUB(unsub);
  return {subject, html, text};
}
