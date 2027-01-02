// HQ > Growth > Emails (Boss, Dec 25, 2026: "make it a way to see all the emails in one spot that go/are going out", layout A):
// one list of what's going out and what went out, one row per email, and each one readable. Owner only, read-only: nothing here
// sends, claims or changes anything. Sources: weekly_drafts, mail_sent, lifecycle_mail and mail/outbox.json for the app's own
// emails, and Resend's sent list for everything else (replies, outreach, welcomes, Vesper's). If Resend can't be read, the app's
// own records still show. An answer never holds a full address, an unsubscribe or cancel link, or a password link.
// tests/hq_emails.mjs
import { askedFor } from "./you_asked.mjs";
import { MAIL_NAMES } from "./mail_rules.mjs";
import { editionFor } from "./weekly_features.mjs";
import { specialFor, challengeMail, monthMail, resultsOpening, CHALLENGE_SUBJECT } from "./friday_specials.mjs";
import { weeklyMail } from "./weekly_mail.mjs";
import { welcomeContent, firstWorkoutContent, smallerFirstContent, comebackContent, nudgeContent, resetContent, updateContent } from "./member_mail.mjs";
import { RACE_FROM, raceContent } from "./race_mail.mjs";
import { trialEndContent } from "./trial_mail.mjs";

const DAY = 864e5, HOUR = 36e5, OURS = "milesetapp@gmail.com", NAME = "Alex", GAP = 1100;   // GAP: Resend allows few calls a second and real emails share them
const wait = ms => new Promise(r => setTimeout(r, ms));
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The emails that send themselves, one member at a time. re: how its subject starts, with or without the member's name. */
export const AUTO = [
  {kind: "welcome", title: "Welcome", when: "When someone joins", re: /^Welcome to Mileset\b/, draw: o => welcomeContent({...o, fno: null})},
  {kind: "reset", title: "Password reset", when: "When someone asks for one", re: /^Reset your Mileset password/, draw: o => resetContent({name: o.name, link: "#"})},
  {kind: "first_workout", title: MAIL_NAMES.first_workout, when: "Has a plan, no workout yet", re: /^Your first workout is ready/, draw: o => firstWorkoutContent({...o, when: "Tomorrow", title: "Easy run, 3 mi"})},
  {kind: "nudge7", title: "No plan yet", when: "A week after joining without a plan", re: /^Need a hand with your plan/, draw: nudgeContent},
  {kind: "first_workout2", title: MAIL_NAMES.first_workout2, when: "A week after the reminder, still no workout", re: /^Want a smaller first workout/, draw: smallerFirstContent},
  {kind: "trial_end", title: "Trial ending", when: "Two days before a free trial ends", re: /^Your Mileset free trial ends/, draw: (o, t) => trialEndContent({name: o.name, endsIso: new Date(t + 2 * DAY).toISOString(), tz: "America/New_York"})},
  {kind: "comeback", title: MAIL_NAMES.comeback, when: "After 10 quiet days", re: /^Ready when you are/, draw: comebackContent},
  {kind: "race", title: MAIL_NAMES.race, when: "Before a race on their plan", re: /^It's race week/, draw: (o, t) => raceContent({...o, race: {date: new Date(t + 4 * DAY).toISOString().slice(0, 10), name: "half marathon", long: false}})}];
const autoOf = kind => AUTO.find(a => a.kind === kind.replace(/^(comeback|race)_.*/, "$1"));

// Vesper's tags for emails to clubs, coaches, writers and the like (vesper-relay vesper/sender.py is_outreach)
const OUTREACH = /^((outreach|em|club|runclub|gym|campus|race|amb|ambassador|creator|partner|bump)\d*_|(cr|pr)\d{4,8}_)/;
export const kindOfTag = tag => { const t = String(tag || "").toLowerCase(); if (!OUTREACH.test(t)) return null;
  return {kind: "outreach", to: /^(run)?club/.test(t) ? "clubs" : /^(cr\d|creator)/.test(t) ? "coaches and creators" : /^pr\d/.test(t) ? "writers and review sites" : "others"}; };

/* ---------- Resend's own list ---------- */
const base = env => (env.RESEND_URL || "https://api.resend.com/emails").replace(/\/+$/, "");
async function ask(env, tail){
  for (let i = 0; i < 2; i++){
    const r = await fetch(base(env) + tail, {headers: {Authorization: "Bearer " + env.RESEND_API_KEY}, signal: AbortSignal.timeout(10000)}).catch(() => null);
    if (r && r.status === 429 && !i){ await wait(1500); continue; }
    return r && r.ok ? await r.json().catch(() => null) : null;
  }
  return null;
}
const ms = s => Date.parse(String(s || "").replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));   // "2026-04-03 22:13:42.674981+00"
const bare = a => { const m = /<([^<>]+)>/.exec(String(a || "")); return (m ? m[1] : String(a || "")).trim().toLowerCase(); };

/** One Resend row -> what the list shows, {bulk, own} for a copy of an email to everyone, or null to leave it out. Pure. */
export function sort(r, {members, owner, bulk, day}){
  const to = [].concat(r.to || []).map(bare).filter(Boolean), t = ms(r.created_at), subject = String(r.subject || "").trim() || "(no subject)";
  if (!to.length || to.includes(OURS) || !Number.isFinite(t) || /^(failed|canceled|scheduled)$/.test(r.last_event || "") || /^(\[Test\]|Sample\b)/i.test(subject)) return null;
  const member = to.some(a => members.has(a)), at = new Date(t).toISOString(), d = day(t), ref = "r:" + r.id, re = /^re:/i.test(subject);
  const auto = AUTO.find(a => a.re.test(subject));
  if (auto) return {key: "auto:" + auto.kind + ":" + d, kind: "members", label: "Sends on its own", title: auto.title, at, n: 1, ref};
  const b = !re && member && bulk.find(b => t > b.at - 2 * 6e4 && t < b.at + 10 * 6e4);
  if (b) return {bulk: b.id, own: to.includes(owner), ref, title: subject};
  if (to.includes(owner)) return null;   // Vesper's notes to Boss
  const dom = to[0].split("@").pop();
  if (re) return {key: "r:" + r.id, kind: "replies", label: "Reply", title: subject, at, n: 1, ref, member, ...(member ? {} : {dom})};
  if (member) return {key: "m:" + d + ":" + subject, kind: "members", label: "Personal email", title: subject, at, n: 1, ref};
  const out = /@outreach\./.test(bare(r.from));
  return {key: "o:" + r.id, kind: out ? "outreach" : "other", label: out ? "Outreach" : "Other", title: subject, at, n: 1, ref, dom, ...(out ? {} : {ask: r.id})};
}

/* ---------- the list ---------- */
const noonET = (date, etParts) => { const t = Date.parse(date + "T12:00:00Z"); return t + (12 - +etParts(t).hm.slice(0, 2)) * HOUR; };
const addDay = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const everyone = async env => +((await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE email NOT LIKE '%@example.com' AND no_mail = 0").first()) || {}).n || 0;
const isSent = async (env, id) => !!(await env.DB.prepare("SELECT 1 FROM mail_sent WHERE id = ?").bind(id).first());

/** What's still to go out. d: {etParts, outboxFile, bulkToday, first, from: {first_workout2, comeback, trial_end}} from the Worker. */
export async function goingOut(env, t, d){
  const et = d.etParts(t), n = await everyone(env), rows = [], m = await d.outboxFile(env).catch(() => null);
  let one = null;
  if (m && !(await isSent(env, m.id))){
    one = {ref: "out:" + m.id, title: m.subject, at: new Date(Math.max(t, m.after)).toISOString(), ...(m.garmin ? {who: "Garmin members"} : {n})};
    one.date = d.etParts(Date.parse(one.at)).date;
    if (m.store) Object.assign(one, {earliest: true, note: "Waits until Apple lists Mileset."});
    else if (m.waits) Object.assign(one, {earliest: true, note: "Waits for " + m.waits + "."});
    else if (await d.bulkToday(env, Date.parse(one.at))) Object.assign(one, {earliest: true, note: "Waits a day, because another email just went to everyone."});
    rows.push(one);
  }
  if (env.WEEKLY_AUTO !== "0") for (let k = 0; k <= 35; k++){
    const date = addDay(et.date, k), id = date + "-weekly"; if (new Date(date + "T12:00:00Z").getUTCDay() !== 5 || date < d.first || await isSent(env, id)) continue;
    const draft = await env.DB.prepare("SELECT subject, status, send_after, special FROM weekly_drafts WHERE id = ?").bind(id).first(), noon = noonET(date, d.etParts);
    if (draft && draft.status !== "ready" && draft.status !== "cancelled") continue;
    if (!draft && k === 0 && et.hm >= "10:00" && await d.bulkToday(env, t, id)) continue;   // another email already went to everyone today
    // a one-off that can go before 10 AM that Friday takes the Friday email's place
    if (!draft && one && one.date === date && d.etParts(Date.parse(one.at)).hm < "10:00"){
      if (one.earliest) one.note += " If that hasn't happened by 10 AM, the Friday email goes out at noon instead and this one waits for the next day."; continue; }
    const sp = specialFor(date), ed = editionFor(date);
    rows.push({ref: "fri:" + date, title: draft ? draft.subject : sp === "challenge" ? CHALLENGE_SUBJECT : sp === "results" ? "Friday email, with the challenge results" : sp === "month" ? "Your " + MONTHS[+date.slice(5, 7) - 1] : ed ? ed.subject : "Friday email",
      at: draft ? draft.send_after : new Date(Math.max(noon, k === 0 ? t + 2 * HOUR : 0)).toISOString(), ...(sp === "month" ? {who: "Members who trained in " + MONTHS[+date.slice(5, 7) - 1] + ". Others get the usual Friday email"} : {n}),
      ...(draft && draft.status === "cancelled" ? {note: "Cancelled. No member gets this one."} : {})});
  }
  const from = {race: RACE_FROM, ...d.from};
  return {next: rows.sort((a, b) => a.at < b.at ? -1 : 1).map(({date, ...r}) => r),
    auto: AUTO.map(a => ({ref: "auto:" + a.kind, title: a.title, when: a.when, ...(from[a.kind] > et.date ? {starts: from[a.kind]} : {})}))};
}

const bulkRows = async env => ((await env.DB.prepare("SELECT s.id, s.sent_at, s.sent, w.subject FROM mail_sent s LEFT JOIN weekly_drafts w ON w.id = s.id WHERE s.sent > 0 ORDER BY s.sent_at DESC LIMIT 200").all()).results || [])
  .map(b => ({id: b.id, at: Date.parse(b.sent_at), n: b.sent, subject: b.subject, draft: !!b.subject}));

/** What the app itself recorded as sent, newest first. Vesper's emails to members (v:) and the ones written in HQ (h:) come from Resend and are only marked here. */
export async function appSent(env, t, day){
  const L = (await env.DB.prepare("SELECT kind, sent_at FROM lifecycle_mail WHERE via = 'mail' AND (ok = 1 OR kind LIKE 'v:%') AND sent_at > ? ORDER BY sent_at").bind(new Date(t - 365 * DAY).toISOString()).all()).results || [], by = new Map();
  for (const l of L){ const v = /^[vh]:/.test(l.kind), a = v ? null : autoOf(l.kind), d = day(Date.parse(l.sent_at)), key = (a ? "auto:" + a.kind : l.kind) + ":" + d;
    if (by.has(key)) by.get(key).n++; else by.set(key, {key, kind: "members", label: a ? "Sends on its own" : "Personal email", title: a ? a.title : v ? "Personal email to members" : /^u:/.test(l.kind) ? "Update, a day later for members already emailed that day" : "Automatic email", at: l.sent_at, n: 1, ...(a ? {ref: "auto:" + a.kind} : {}), ...(v ? {vesper: true} : {})}); }
  return [...(await bulkRows(env)).map(b => ({key: "b:" + b.id, kind: "members", label: /-weekly$/.test(b.id) ? (new Date(b.id.slice(0, 10) + "T12:00:00Z").getUTCDay() === 5 ? "Friday email" : "Weekly email") : "Update to everyone",
    title: b.subject || "", at: new Date(b.at).toISOString(), n: b.n, ...(b.draft ? {ref: "b:" + b.id} : {})})), ...by.values()].sort((a, b) => a.at < b.at ? 1 : -1);
}

/** Resend's list from `after` on, up to 3 pages: {ok, rows, copies: {bulk id: {ref, title, own}}, oldest, after}. after = null at the end. */
export async function resendSent(env, after, ownerId, day){
  if (!env.RESEND_API_KEY) return {ok: false, rows: [], copies: {}, after: null};
  const U = (await env.DB.prepare("SELECT id, email FROM users").all()).results || [], members = new Set(U.map(u => bare(u.email))), owner = bare((U.find(u => u.id === ownerId) || {}).email);
  const ctx = {members, owner, bulk: await bulkRows(env), day}, by = new Map(), copies = {}; let oldest = null, ok = false, next = after || null;
  for (let i = 0; i < 3; i++){
    if (i) await wait(GAP);
    const j = await ask(env, "?limit=100" + (next ? "&after=" + encodeURIComponent(next) : ""));
    if (!j || !Array.isArray(j.data)) break;
    ok = true;
    for (const r of j.data){ const t = ms(r.created_at); if (Number.isFinite(t)) oldest = new Date(t).toISOString();
      const x = sort(r, ctx); if (!x) continue;
      if (x.bulk){ if (!copies[x.bulk] || x.own) copies[x.bulk] = {ref: x.ref, title: x.title, own: x.own}; continue; }
      const h = by.get(x.key); if (h){ h.n++; h.at = x.at; } else by.set(x.key, x); }   // newest first, so the last one seen is when it started
    next = j.has_more && j.data.length ? j.data[j.data.length - 1].id : null;
    if (!next) break;
  }
  return {ok, rows: [...by.values()], copies, oldest, after: ok ? next : after || null};
}
/** Vesper's tags for these emails: {id: {kind, to} or null}. At most 6 at a time, slowly. An id Resend didn't answer for is left out. */
export async function tagsOf(env, ids){
  const out = {}; let i = 0;
  for (const id of ids.slice(0, 6)){ if (i++) await wait(GAP); const e = await ask(env, "/" + id); if (e) out[id] = kindOfTag(((e.tags || []).find(x => x && x.name === "category") || {}).value); }
  return out;
}

/* ---------- one email ---------- */
/** No link works and no key shows: the page is for reading. */
export function clean(s, to = []){
  let x = String(s == null ? "" : s).replace(/\s(href|action|srcset|background)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, " ").replace(/<(script|iframe|object|form)\b[\s\S]*?<\/\1>/gi, "").replace(/<(meta|base|link)\b[^>]*>/gi, m => /charset/i.test(m) && !/http-equiv/i.test(m) ? m : "")
    .replace(/https?:\/\/[^\s"'<>]*\/api\/(unsubscribe|weekly)[^\s"'<>]*/gi, "(link removed)").replace(/#reset=[a-z0-9]+/gi, "#reset=removed");
  for (const a of to) if (a) x = x.replace(new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "(their email address)");
  return x;
}
/** {title, html, text, say}, or {title, unwritten} for one with no words yet, or null. ref: from the lists above. */
export async function readOne(env, ref, t, d){
  const o = {name: NAME, unsub: "#", addr: env.MAIL_ADDRESS || ""}, give = (m, say, title) => m && {title: title || m.subject, html: clean(m.html), text: clean(m.text), say};
  const [, k, id] = /^(r|b|out|fri|auto):([A-Za-z0-9_-]{2,80})$/.exec(ref) || []; if (!k) return null;
  if (k === "r"){
    const e = await ask(env, "/" + id); if (!e || !e.subject && !e.html && !e.text) return null;
    const to = [].concat(e.to || []).map(bare); return {title: String(e.subject || "(no subject)"), html: e.html ? clean(e.html, to) : null, text: clean(e.text || "", to), say: null};
  }
  if (k === "auto"){ const a = AUTO.find(x => x.kind === id); return a ? give(a.draw(o, t), "With a made-up name. Each member sees their own.", a.title) : null; }
  if (k === "out"){ const m = await d.outboxFile(env).catch(() => null); return m && m.id === id ? give(updateContent({subject: m.subject, body: m.message.replace(/\{name\}/g, NAME), ...o}), "With a made-up name. Each member sees their own.") : null; }
  const date = id.slice(0, 10), row = await env.DB.prepare("SELECT subject, message, cards, special FROM weekly_drafts WHERE id = ?").bind(k === "b" ? id : date + "-weekly").first();
  const kind = row ? (() => { try { return (JSON.parse(row.special || "null") || {}).kind || null; } catch(e){ return null; } })() : specialFor(date);
  const asked = row ? (() => { try { return (JSON.parse(row.special || "null") || {}).asked || null; } catch(e){ return null; } })() : askedFor(date);
  if (kind === "challenge") return give(challengeMail({...o, asked}), "With a made-up name. Each member sees their own.");
  if (kind === "month"){ const M = date.slice(0, 8), mi = x => Math.round(x) + " miles";
    return give(monthMail({...o, asked, date, card: null, strava: false, dist: mi, mine: {workouts: 14, food: 11, run: 41, ride: 0, top: {kind: "run", mi: 9, minutes: 88, date: M + "18"}}}), "An example with made-up numbers. Each member who trained sees their own."); }
  if (!row){ const ed = editionFor(date); return {title: ed ? ed.subject : "Friday email", unwritten: true, say: "This one is written at 10 AM Eastern that morning. You get a test copy then, and it goes out at noon unless you cancel it."}; }
  let features = null, count = null; try { features = JSON.parse(row.cards || "null"); count = (JSON.parse(row.special || "null") || {}).count; } catch(e){}
  return give({subject: row.subject, ...weeklyMail({body: row.message.replace(/\{name\}/g, NAME), card: null, features, opening: kind === "results" ? resultsOpening({mine: null, count, joined: "2026-12-01"}) : null, story: null, asked, ...o})}, "With a made-up name. Each member also sees a line about their own week.", row.subject);
}
