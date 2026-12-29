// HQ > Creators (Boss, Dec 26, 2026: a list "on my phone and computer and it brings up new leads", with the ways to contact each one,
// buckets for old and new, and offers; and "just add them to my hq automatically"). One row per person in creator_leads.
// Read and changed only by the owner's own sign-in, or by Vesper's signed request (api/worker.js checks both before calling here).
// Nothing here sends a message: he sends every DM himself. No email address or phone number is kept: a field that holds one is refused.
// tests/hq_leads.mjs
export const STATUSES = ["new", "messaged", "talking", "joined", "promoting", "no"], PLATFORMS = ["instagram", "tiktok", "youtube", "email", "other"];
export const PER_DAY = 10, MOST_NEW = 20, LOW = 20;   // up to 10 new people a day, never more than 20 he hasn't dealt with; under 20 waiting = find more
export const SWITCH = "2027-01-01T05:00:00.000Z";      // midnight Jan 1 Eastern: "free for life" ends, so msg_2027 takes over. Only the date decides: everyone who joins before it stays free, even past the 100 spots (Boss, Dec 28, #981)
const isLate = t => t >= Date.parse(SWITCH);
const offerNow = o => o ? (s => s ? s[0].toUpperCase() + s.slice(1) : null)(o.replace(/^free for life(\s*(\+|and)\s*)?/i, "")) : o;   // from then on the offer can't say "Free for life" either
const MAX = {name: 80, niche: 80, why: 400, offer: 60, comment: 600, msg: 4000, msg_2027: 4000, note: 1000};
const WORDS = Object.keys(MAX), bad = m => Object.assign(new Error(m), {status: 400});
const ADDRESS = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i, phone = s => (s.replace(/20\d\d-\d\d-\d\d/g, " ").match(/\+?\d[\d ().-]{8,}\d/g) || []).some(m => m.replace(/\D/g, "").length >= 10);
const isDay = s => /^20\d\d-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s + "T12:00:00Z")) && new Date(s + "T12:00:00Z").toISOString().slice(0, 10) === s;
const text = (v, k) => { const s = String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim(); if (!s) return null;
  if (s.length > MAX[k]) throw bad("That's too long (" + k + ")."); if (ADDRESS.test(s) || k !== "msg" && k !== "msg_2027" && phone(s)) throw bad("Leave out email addresses and phone numbers."); return s; };
const HOSTS = {instagram: /^(www\.)?instagram\.com$/, tiktok: /^(www\.)?tiktok\.com$/, youtube: /^(www\.|m\.)?youtube\.com$/};

/** What he pastes or Claude sends ("@name", "name" or a profile link) -> {platform, handle, url}. */
export function whoIs(v, platform){
  const s = String(v || "").trim(); let p = platform || "instagram", h = s;
  if (/^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}\//i.test(s) || /^https?:/i.test(s)){
    let u; try { u = new URL(/^https?:/i.test(s) ? s : "https://" + s); } catch(e){ throw bad("That link didn't work."); }
    const f = Object.keys(HOSTS).find(k => HOSTS[k].test(u.hostname.toLowerCase())), seg = u.pathname.split("/").filter(Boolean)[0] || "";
    if (!f){ if (u.protocol !== "https:" || u.username || s.length > 300) throw bad("That link didn't work."); return {platform: platform && platform !== "instagram" ? platform : "other", handle: null, url: u.origin + u.pathname}; }
    if (/^(p|reel|reels|stories|explore|watch|shorts|channel)$/i.test(seg) || !seg) throw bad("Paste the link to their profile, not to a post.");
    p = f; h = seg; }
  h = h.replace(/^@/, "").toLowerCase(); if (!/^[a-z0-9._-]{1,60}$/.test(h)) throw bad("That doesn't look like a username.");
  return {platform: p, handle: h, url: p === "instagram" ? "https://www.instagram.com/" + h + "/" : p === "tiktok" ? "https://www.tiktok.com/@" + h : p === "youtube" ? "https://www.youtube.com/@" + h : null}; }

function clean(b){
  const platform = b.platform == null ? undefined : String(b.platform); if (platform !== undefined && !PLATFORMS.includes(platform)) throw bad("Unknown platform.");
  const src = b.handle || b.url, o = src ? whoIs(src, platform) : {platform: platform || "other", handle: null, url: null};
  if (b.handle && b.url && !o.url) o.url = whoIs(b.url, "other").url;
  for (const k of WORDS) o[k] = text(b[k], k);
  if (!o.handle && !o.name) throw bad("Add a username or a name.");
  o.who = o.handle || o.name.toLowerCase().replace(/\s+/g, " ");
  o.followers = b.followers == null || b.followers === "" ? null : Math.round(+b.followers); if (o.followers !== null && !(o.followers >= 0 && o.followers < 1e10)) throw bad("Followers must be a number.");
  o.tag = b.tag ? String(b.tag).trim().toLowerCase() : null; if (o.tag && !/^[a-z0-9][a-z0-9_-]{0,59}$/.test(o.tag)) throw bad("That link tag didn't work.");
  o.status = b.status ? String(b.status) : "new"; if (!STATUSES.includes(o.status)) throw bad("Unknown bucket.");
  for (const k of ["first_at", "last_at"]){ o[k] = b[k] ? String(b[k]).slice(0, 10) : null; if (o[k] && !isDay(o[k])) throw bad("Dates look like 2026-12-26."); }
  return o; }

const COLS = ["platform", "who", "handle", "name", "url", "niche", "followers", "why", "offer", "tag", "comment", "msg", "msg_2027", "note", "status", "first_at", "last_at"];
const waiting = async env => +((await env.DB.prepare("SELECT COUNT(*) AS n FROM creator_leads WHERE status = 'new' AND up_on IS NULL").first()) || {}).n || 0;
const newId = () => [...crypto.getRandomValues(new Uint8Array(10))].map(x => x.toString(16).padStart(2, "0")).join("");

/** Bring up today's new people: the oldest waiting first, PER_DAY a day, and none while MOST_NEW are still untouched. One statement, so two screens opening at once can't bring up twice as many. */
export const bringUp = (env, day) => env.DB.prepare("UPDATE creator_leads SET up_on = ?1 WHERE id IN (SELECT id FROM creator_leads WHERE status = 'new' AND up_on IS NULL ORDER BY created, rowid LIMIT max(0, min(" +
  PER_DAY + " - (SELECT COUNT(*) FROM creator_leads WHERE up_on = ?1), " + MOST_NEW + " - (SELECT COUNT(*) FROM creator_leads WHERE status = 'new' AND up_on IS NOT NULL))))").bind(day).run();

/** Add people. Someone already on the list is never added twice: only blanks are filled in, and his bucket, note and dates stay. */
export async function addLeads(env, list, by, t, day){
  if (!Array.isArray(list) || !list.length || list.length > 50) throw bad("Send 1 to 50 people at a time.");
  const rows = list.map((b, i) => { try { return clean(b || {}); } catch(e){ e.message = (list.length > 1 ? "Person " + (i + 1) + ": " : "") + e.message; throw e; } }), at = new Date(t).toISOString(), out = {added: 0, filled: 0, already: 0, ids: []};
  for (const o of rows){
    const h = await env.DB.prepare("SELECT * FROM creator_leads WHERE platform = ? AND who = ?").bind(o.platform, o.who).first();
    if (h){ const fill = ["name", "url", "niche", "followers", "why", "offer", "tag", "comment", "msg", "msg_2027"].filter(k => h[k] == null && o[k] != null);
      if (fill.length) await env.DB.prepare("UPDATE creator_leads SET " + fill.map(k => k + " = ?").join(", ") + ", updated = ? WHERE id = ?").bind(...fill.map(k => o[k]), at, h.id).run();
      out[fill.length ? "filled" : "already"]++; out.ids.push(h.id); continue; }
    const id = newId(), up = o.status !== "new" ? o.first_at || day : by === "hq" ? day : null;   // one he adds himself is there at once
    const r = await env.DB.prepare("INSERT INTO creator_leads (id, " + COLS.join(", ") + ", up_on, created, updated) VALUES (?, " + COLS.map(() => "?").join(", ") + ", ?, ?, ?) ON CONFLICT DO NOTHING").bind(id, ...COLS.map(k => o[k]), up, at, at).run();
    if (!r.meta.changes){ out.already++; continue; }
    out.added++; out.ids.push(id);
    if (o.status !== "new") await env.DB.prepare("INSERT INTO creator_lead_log (lead_id, at, status, by_who) VALUES (?, ?, ?, ?)").bind(id, (o.last_at || o.first_at || day) + "T12:00:00.000Z", o.status, by).run(); }
  return {...out, waiting: await waiting(env)}; }

/** Change one person: bucket, note, offer, reminder. Moving to a new bucket is kept with its day. */
export async function changeLead(env, id, b, by, t, day){
  const h = await env.DB.prepare("SELECT * FROM creator_leads WHERE id = ?").bind(id).first(); if (!h) throw Object.assign(new Error("That person isn't on the list."), {status: 404});
  const set = {}, at = new Date(t).toISOString();
  for (const k of ["note", "offer", "comment", "msg", "msg_2027", "why", "niche"]) if (b[k] !== undefined) set[k] = text(b[k], k);
  if (b.next_on !== undefined){ set.next_on = b.next_on ? String(b.next_on) : null; if (set.next_on && !isDay(set.next_on)) throw bad("Dates look like 2026-12-26."); }
  const st = b.status === undefined ? h.status : String(b.status); if (!STATUSES.includes(st)) throw bad("Unknown bucket.");
  if (st !== h.status){ set.status = st; if (!h.up_on) set.up_on = day;
    if (st === "new"){ const was = await env.DB.prepare("SELECT 1 FROM creator_lead_log WHERE lead_id = ? AND at < ?").bind(id, day).first(); if (!was) set.first_at = set.last_at = null; }   // he took back a tap made today
    else if (st !== "no"){ set.last_at = day; if (!h.first_at) set.first_at = day; }
    if (h.status === "new" && st === "messaged" && isLate(t)){ if (h.msg_2027) set.msg = h.msg_2027; if (!("offer" in set) && offerNow(h.offer) !== h.offer) set.offer = offerNow(h.offer); } }   // the words that really went out
  const ks = Object.keys(set); if (!ks.length) return one(env, id, t);
  await env.DB.batch([env.DB.prepare("UPDATE creator_leads SET " + ks.map(k => k + " = ?").join(", ") + ", updated = ? WHERE id = ?").bind(...ks.map(k => set[k]), at, id),
    ...(set.status ? [env.DB.prepare("INSERT INTO creator_lead_log (lead_id, at, status, by_who) VALUES (?, ?, ?, ?)").bind(id, at, st, by)] : [])]);
  return one(env, id, t); }

const show = (r, t, log) => { const {who, msg, msg_2027, created, updated, ...o} = r, late = r.status === "new" && isLate(t);
  return {...o, ...(late ? {offer: offerNow(o.offer)} : {}), msg: r.status === "new" ? (late ? msg_2027 : msg) || null : msg || msg_2027 || null, ...(late && !msg_2027 && msg ? {old_msg: true} : {}), log: log || []}; };
async function one(env, id, t){ const L = (await env.DB.prepare("SELECT at, status, by_who FROM creator_lead_log WHERE lead_id = ? ORDER BY id").bind(id).all()).results || [];
  return show(await env.DB.prepare("SELECT * FROM creator_leads WHERE id = ?").bind(id).first(), t, L.map(l => [l.at, l.status])); }

/** The whole list for HQ, today's new people brought up first, with sign-ups per link tag. REAL: the Worker's "real members only" rule. */
export async function readLeads(env, t, day, REAL){
  await bringUp(env, day);
  const [L, G, S] = await Promise.all([env.DB.prepare("SELECT * FROM creator_leads WHERE status != 'new' OR up_on IS NOT NULL ORDER BY COALESCE(last_at, up_on) DESC, created DESC, rowid LIMIT 3000").all(),
    env.DB.prepare("SELECT lead_id, at, status FROM creator_lead_log ORDER BY id").all(),
    env.DB.prepare("SELECT LOWER(u.src) AS tag, COUNT(*) AS n FROM users u WHERE u.src IS NOT NULL AND LOWER(u.src) IN (SELECT tag FROM creator_leads WHERE tag IS NOT NULL) AND " + REAL("u.") + " GROUP BY LOWER(u.src)").all()]);
  const by = new Map(); for (const g of G.results || []){ if (!by.has(g.lead_id)) by.set(g.lead_id, []); by.get(g.lead_id).push([g.at, g.status]); }
  return {day, leads: (L.results || []).map(r => show(r, t, by.get(r.id))), joined: Object.fromEntries((S.results || []).map(s => [s.tag, s.n])), waiting: await waiting(env)}; }

/** Vesper's side of it (the add_creator_leads, update_creator_lead and read_creator_leads tools). p: {op, ...}. */
export async function vesperLeads(env, p, t, day){
  if (p.op === "add") return addLeads(env, p.leads, "vesper", t, day);
  if (p.op === "change"){ const w = whoIs(p.handle, p.platform), h = await env.DB.prepare("SELECT id FROM creator_leads WHERE platform = ? AND who = ?").bind(w.platform, w.handle || String(p.handle).trim().toLowerCase()).first();
    if (!h) throw Object.assign(new Error("That person isn't on the list."), {status: 404});
    const {op, handle, platform, ...rest} = p, r = await changeLead(env, h.id, rest, "vesper", t, day); return {ok: true, status: r.status, last_at: r.last_at}; }
  if (p.op === "read"){ const st = p.status ? String(p.status) : "", n = Math.min(500, Math.max(1, +p.limit || 200)); if (st && !STATUSES.includes(st)) throw bad("Unknown bucket.");
    const R = (await env.DB.prepare("SELECT platform, handle, name, niche, followers, offer, tag, status, up_on, first_at, last_at, next_on, note FROM creator_leads" + (st ? " WHERE status = ?1" : "") + " ORDER BY updated DESC, id LIMIT " + n).bind(...(st ? [st] : [])).all()).results || [];
    const C = (await env.DB.prepare("SELECT status, COUNT(*) AS n FROM creator_leads GROUP BY status").all()).results || [];
    return {counts: Object.fromEntries(C.map(c => [c.status, c.n])), waiting: await waiting(env), low: LOW, leads: R}; }
  throw bad("Unknown request."); }
