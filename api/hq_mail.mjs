/* HQ > Members: writing to members, and who is on a trial, paying, on Pro for free or on Free (Boss, Jan 1, 2027: "an easier way to
   message people ... easier way to see if someones on the trial, or paying, or just on free, and a way to send them a email").
   Owner only: the Worker checks his own Mileset sign-in before any of this runs. Nothing is sent without `n`, the number of people he
   was shown: if that number has changed since, nothing goes out and he is asked again.
   Who never gets one: anyone who unsubscribed, and any address Resend stopped because it bounced or called us spam. In a group, anyone
   who has or gets another email that Eastern day is left out too; for one person that is a warning, and he decides.
   The record is lifecycle_mail, kind "h:<id>", so the automatic emails keep their distance. tests/hq_write.mjs */
import { noteContent } from "./member_mail.mjs";
import { hadToday, mailName } from "./mail_rules.mjs";

const iso = ms => new Date(ms).toISOString(), ID = /^[A-Za-z0-9_-]{6,64}$/, KEY = /^[a-f0-9]{16}$/;
export const PEOPLE_MAX = 1000, DAY_MAX = 20;

// ---------- who pays ----------
/** ent: entitlementOf(). subs: the member's subscription_status rows. paid: they have a real payment. -> what HQ shows. Pure.
    group: "trial", "paying", "pro" (Pro without paying) or "free". A purchase in Apple's test store is Pro for free: no money moved. */
export function payOf(ent, subs, paid, nowMs = Date.now()){
  const real = subs.filter(s => !+s.test && (ent.tier !== "paid" || s.source === ent.source)).sort((a, b) => String(a.updated) < String(b.updated) ? 1 : -1), s = real[0] || {};
  if (ent.tier === "paid"){
    if (subs.length && subs.every(x => +x.test)) return {group: "pro", test: true};
    return {group: ent.trial ? "trial" : "paying", via: ent.source === "stripe" ? "web" : "apple", ends: ent.expires_at || null, stops: !!s.cancelled_at, failed: !!s.failed_at};
  }
  if (ent.tier !== "free") return {group: "pro"};
  const over = real.map(x => x.trial_ends).filter(t => t && Date.parse(t) <= nowMs).sort().pop() || null;
  return {group: "free", was: paid ? "paid" : over ? "trial" : null, at: paid ? null : over};
}
export async function payRows(env){
  const all = async q => { try { return (await env.DB.prepare(q).all()).results || []; } catch(e){ return []; } }, subs = new Map();
  for (const s of await all("SELECT user_id, source, test, trial_ends, cancelled_at, failed_at, updated FROM subscription_status")) subs.set(s.user_id, [...(subs.get(s.user_id) || []), s]);
  return {subs, paid: new Set((await all("SELECT DISTINCT user_id FROM subscription_payments WHERE test = 0 AND amount_cents > 0")).map(r => r.user_id))};
}

// ---------- who can get it ----------
const base = env => (env.RESEND_URL || "https://api.resend.com/emails").replace(/\/emails\/?$/, "");
/** The addresses Resend no longer sends to (a bounce, a spam report, or stopped by hand), among `mails`. null = Resend didn't say. */
async function stopped(env, mails){
  const ask = async tail => { const r = await fetch(base(env) + "/suppressions" + tail, {headers: {Authorization: "Bearer " + env.RESEND_API_KEY}, signal: AbortSignal.timeout(8000)}).catch(() => null);
    return !r ? null : r.status === 404 ? {} : r.ok ? await r.json().catch(() => null) : null; };
  const hit = new Set(), bad = x => x && x.email && hit.add(String(x.email).toLowerCase());
  if (mails.length === 1){ const j = await ask("/" + encodeURIComponent(mails[0])); if (!j) return null; bad(j); return hit; }
  for (let i = 0, after = ""; i < 20; i++){
    const j = await ask("?limit=100" + after); if (!j || !Array.isArray(j.data)) return null;
    j.data.forEach(bad); if (!j.has_more || !j.data.length) return hit;
    after = "&after=" + encodeURIComponent(j.data[j.data.length - 1].id);
  }
  return null;   // a list longer than 2,000 was not read to its end
}
/** d: {real: SQL for a real member, day: ms -> Eastern date, ahead: what else goes out today (mailAhead), friday: the Friday email is still to come today}
    -> {to: [users], out: [{id, name, why}], warn: [words]}. why: "unsubscribed", "bounced", "today" or "gone". */
export async function audience(env, ids, at, d){
  const want = new Set(ids), U = ((await env.DB.prepare("SELECT u.id, u.name, u.email, u.no_mail FROM users u WHERE " + d.real + " ORDER BY u.created").all()).results || []).filter(u => want.has(u.id));
  const one = ids.length === 1, out = ids.filter(id => !U.some(u => u.id === id)).map(id => ({id, name: "", why: "gone"})), warn = [], to = [];
  const open = U.filter(u => !u.no_mail), stop = open.length ? await stopped(env, open.map(u => u.email)) : new Set();
  if (!stop) warn.push("We couldn't check for addresses that bounced before. Our email service still won't send to them.");
  const had = await hadToday(env, at, d.day, {gap: 0}), busy = u => had.ids.has(u.id) || d.ahead.ids.has(u.id), all = had.all || d.ahead.all;
  for (const u of U){
    const why = u.no_mail ? "unsubscribed" : stop && stop.has(u.email.toLowerCase()) ? "bounced" : !one && (all || busy(u)) ? "today" : "";
    if (why) out.push({id: u.id, name: u.name || u.email, why}); else to.push(u);
  }
  if (one && to.length) for (const w of [
    had.ids.has(to[0].id) && "They already got an email from us today.", had.all && "An email to every member already went out today.",
    d.ahead.ids.has(to[0].id) && "Their trial-ending notice is due today.", !had.all && d.ahead.all && "An email to every member goes out today."]) if (w) warn.push(w);
  if (d.friday && to.length) warn.push(one ? "The Friday email goes out today. If you send this first, they won't get it." : "The Friday email goes out today. Whoever gets this one first won't get it.");
  return {to, out, warn};
}

// ---------- checking, seeing and sending ----------
/** What he typed, checked: {ids, subject, message} or {err: words}. */
export function draftOf(b){
  const ids = Array.isArray(b && b.ids) ? [...new Set(b.ids.map(String))] : [], subject = String((b && b.subject) || "").replace(/\s+/g, " ").trim(), message = String((b && b.message) || "").replace(/\r\n?/g, "\n").trim();
  if (!ids.length || !ids.every(x => ID.test(x))) return {err: "Pick who it goes to."};
  if (ids.length > PEOPLE_MAX) return {err: "That's more than " + PEOPLE_MAX.toLocaleString("en-US") + " people. Pick a smaller group."};
  if (!subject) return {err: "Add a subject."}; if (subject.length > 120) return {err: "Keep the subject under 120 characters."};
  if (message.length < 5) return {err: "Write a message."}; if (message.length > 8000) return {err: "Keep the message under 8,000 characters."};
  return {ids, subject, message};
}
const show = (A, draft, m) => ({n: A.to.length, to: A.to.map(u => u.name || u.email), out: A.out.map(({name, why}) => ({name, why})), warn: A.warn, subject: draft.subject, html: m ? m.html : ""});
export async function preview(env, draft, at, d){
  const A = await audience(env, draft.ids, at, d), u = A.to[0];
  return show(A, draft, u ? noteContent({name: u.name, subject: draft.subject, message: draft.message, unsub: "#", addr: env.MAIL_ADDRESS || ""}) : null);
}
/** b.key: made once per email on his screen, so a second tap or a retry can't send it twice. b.n: the number he said yes to.
    d also has send(batch) -> Resend's response or null, and unsub(id) -> their link. -> {sent, failed, unsure} or {err, code} or {again: preview} */
export async function send(env, b, draft, at, d){
  const key = String(b.key || ""); if (!KEY.test(key)) return {err: "Bad request.", code: 400};
  const already = {err: "That email was already sent. Nothing went out twice.", code: 409};
  if (await env.DB.prepare("SELECT 1 FROM hq_mail WHERE id = ?").bind(key).first()) return already;   // asked first: after a group email everyone in it "has an email today"
  const A = await audience(env, draft.ids, at, d);
  if (!A.to.length || A.to.length !== +b.n) return {again: await preview(env, draft, at, d)};
  if (+(await env.DB.prepare("SELECT COUNT(*) AS n FROM hq_mail WHERE created > ?").bind(iso(at - 864e5)).first()).n >= DAY_MAX) return {err: "That's " + DAY_MAX + " emails from HQ in a day. Send the next one tomorrow.", code: 429};
  if (!(await env.DB.prepare("INSERT OR IGNORE INTO hq_mail (id, subject, message, created) VALUES (?, ?, ?, ?)").bind(key, draft.subject, draft.message, iso(at)).run()).meta.changes) return already;
  const kind = "h:" + key, each = (sql, L) => env.DB.batch(L.map(u => env.DB.prepare(sql).bind(u.id, kind))); let sent = 0, failed = 0, unsure = 0;
  for (let i = 0; i < A.to.length; i += 100){
    const L = A.to.slice(i, i + 100);
    await env.DB.batch(L.map(u => env.DB.prepare("INSERT OR IGNORE INTO lifecycle_mail (user_id, kind, sent_at, via) VALUES (?, ?, ?, 'mail')").bind(u.id, kind, iso(at))));   // written down before it's sent
    const mails = []; for (const u of L){ const unsub = await d.unsub(u.id);
      mails.push({to: [u.email], reply_to: d.replyTo, ...noteContent({name: u.name, subject: draft.subject, message: draft.message, unsub, addr: env.MAIL_ADDRESS || ""}),
        headers: {"List-Unsubscribe": "<" + unsub + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"}}); }
    const r = await d.send(mails);
    if (r && r.ok){ sent += L.length; await each("UPDATE lifecycle_mail SET ok = 1 WHERE user_id = ? AND kind = ?", L); }
    else if (r && r.status < 500){ failed += L.length; await each("DELETE FROM lifecycle_mail WHERE user_id = ? AND kind = ?", L); }   // refused: they got nothing, so it doesn't count as an email
    else unsure += L.length;   // no clear answer: it may have gone, so the record stays and it isn't sent again
  }
  await env.DB.prepare("UPDATE hq_mail SET sent = ? WHERE id = ?").bind(sent, key).run();
  return {sent, failed, unsure};
}
/** One member's own emails, newest first: [{at, title, text, state}]. Emails to everyone aren't here: who was left out of one isn't kept. */
export async function memberMail(env, id){
  const L = (await env.DB.prepare("SELECT l.kind, l.sent_at, l.ok, h.subject, h.message FROM lifecycle_mail l LEFT JOIN hq_mail h ON l.kind = 'h:' || h.id WHERE l.user_id = ? AND l.via = 'mail' ORDER BY l.sent_at DESC LIMIT 30").bind(id).all()).results || [];
  return L.map(r => { const hq = /^h:/.test(r.kind); return {at: r.sent_at, title: hq ? r.subject || "From HQ" : /^v:/.test(r.kind) ? "Personal email" : /^u:/.test(r.kind) ? "Update to every member" : mailName(r.kind), text: hq ? r.message || "" : "",
    state: +r.ok || /^v:/.test(r.kind) ? "sent" : hq ? "unsure" : "failed"}; });
}
