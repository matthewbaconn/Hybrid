"use strict";
/* HQ > Growth > Emails (Boss, Dec 25: "make it a way to see all the emails in one spot that go/are going out"; layout A).
   Going out on top, then everything sent, one row per email, tap to read it. Owner-only reads (/api/admin/emails, api/hq_emails.mjs)
   with the same Mileset sign-in as Members. Nothing here can send, change or cancel an email, and what it reads stays in memory. */
(() => {
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const $ = (s, r = document) => r.querySelector(s), TZ = "America/New_York", STEP = 30;
const E = {d: null, at: 0, busy: false, err: "", bad: "", f: "all", n: STEP, auto: false, rows: new Map(), copies: {}, more: null, oldest: "", ok: false, tags: {}, tagging: false};
const O = {ref: "", list: null, back: null, title: "", line: "", note: "", body: null, err: "", from: null};   // the open email
const fmt = (t, o) => new Date(t).toLocaleString("en-US", {timeZone: TZ, ...o}).replace(/\u202f/g, " ");
const clock = t => fmt(t, {hour: "numeric", minute: "2-digit"}), dkey = t => new Date(t).toLocaleDateString("en-CA", {timeZone: TZ});
const day = t => fmt(t, {weekday: "short", month: "short", day: "numeric", ...(dkey(t).slice(0, 4) !== dkey(Date.now()).slice(0, 4) && Math.abs(t - Date.now()) > 60 * 864e5 ? {year: "numeric"} : {})});
const dayHead = t => dkey(t) === dkey(Date.now()) ? "Today, " + fmt(t, {month: "short", day: "numeric"}) : day(t);
const many = (n, w) => n + " " + w + (+n === 1 ? "" : "s"), redraw = () => HQ.v2 && HQ.v2.redraw();

// ---------- reading ----------
function take(m, first){ if (first){ E.rows = new Map(); E.copies = {}; E.oldest = ""; E.ok = !!m.ok; }
  for (const r of m.rows || []){ const h = E.rows.get(r.key); if (h){ h.n += r.n; if (r.at < h.at) h.at = r.at; } else E.rows.set(r.key, r); }
  for (const [id, c] of Object.entries(m.copies || {})) if (!E.copies[id] || c.own) E.copies[id] = c;
  if (m.oldest) E.oldest = m.oldest; if (m.ok || first) E.more = m.after; }
async function get(path){ const t = HQ.members.token(); try { return await HQ.members.api("GET", "/api/admin/emails" + path, null, t); }
  catch(e){ if (e.status === 401 || e.status === 403){ E.bad = t; E.d = null; HQ.members.refuse(e); } throw e; } }
const said = e => e.status ? HQ.plain(e.message) : "Couldn't reach Mileset. Check the connection and try again.";
async function load(force){ if (E.busy || !HQ.keyStr() || !HQ.members.token()) return; if (!force && E.at && Date.now() - E.at < 5 * 60e3) return;
  E.busy = true;
  try { const j = await get(""); E.d = j; E.err = ""; E.bad = ""; take(j.mail || {}, true); } catch(e){ E.err = said(e); }
  E.at = Date.now(); E.busy = false; redraw(); tag(); }
async function earlier(){ const all = shown().length; if (E.n < all || !E.more || E.busy){ E.n += STEP; return redraw(); }
  E.busy = true; redraw();
  try { const j = await get("?after=" + encodeURIComponent(E.more)); if (j.mail && j.mail.ok){ take(j.mail); E.n += STEP; E.err = ""; } else E.err = "Earlier emails couldn't be read right now. Try again in a minute."; } catch(e){ E.err = said(e); }
  E.busy = false; redraw(); tag(); }
/** Which emails to other people were outreach: Resend says so one email at a time, so this fills in after the list shows. */
async function tag(){ if (E.tagging) return; E.tagging = true;
  try { for (let i = 0; i < 20; i++){ const ids = [...E.rows.values()].map(r => r.ask).filter(id => id && !(id in E.tags)).slice(0, 6); if (!ids.length) break;
      const j = await get("/tags?ids=" + ids.join(",")); for (const id of ids) E.tags[id] = (j.tags || {})[id] || null; redraw(); } } catch(e){}
  E.tagging = false; }

// ---------- the list ----------
function sent(){ const rs = [...E.rows.values()].map(r => { const t = r.ask && E.tags[r.ask]; return t ? {...r, kind: "outreach", label: "Outreach", to: t.to} : r; }), out = [], seen = new Set(), groups = new Map();
  for (const a of (E.d && E.d.sent) || []){
    if (E.ok && E.more && a.at < E.oldest) continue;                       // not read that far back yet
    if (a.vesper && E.ok && a.at >= E.oldest) continue;                    // Resend's own rows show these with their subject
    const c = a.key.startsWith("b:") ? E.copies[a.key.slice(2)] : null, r = E.rows.get(a.key); seen.add(a.key);
    out.push({...a, title: a.title || (c && c.title) || "Update to every member", ref: (c && c.ref) || (r && r.ref) || a.ref, own: !!(c && c.own), real: !!(c || r)}); }
  for (const r of rs){ if (seen.has(r.key)) continue;
    if (r.kind !== "outreach"){ out.push({...r, real: true}); continue; }
    const k = dkey(Date.parse(r.at)) + (r.to || ""), g = groups.get(k); if (g) g.push(r); else groups.set(k, [r]); }
  for (const g of groups.values()) out.push(g.length === 1 ? {...g[0], real: true} : {key: "g:" + g[g.length - 1].key, kind: "outreach", label: "Outreach", title: "Emails to " + (g[0].to && g[0].to !== "others" ? g[0].to : "new people"), to: g[0].to, at: g.reduce((a, r) => r.at < a ? r.at : a, g[0].at), n: g.length, list: g});
  return out.sort((a, b) => a.at < b.at ? 1 : -1); }
const F = [["all", "All"], ["members", "Members"], ["replies", "Replies"], ["outreach", "Outreach"], ["other", "Other"]];
const shown = () => sent().filter(r => E.f === "all" || r.kind === E.f);
const who = r => r.list ? r.n + (r.to === "clubs" ? " clubs" : " sent") : r.kind === "members" || r.member ? many(r.n, "member") : "";
const chev = `<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m5 2 5 5-5 5"/></svg>`;
const row = (attr, title, line, right, note) => `<button type="button" class="em-r" ${attr}><b>${esc(title)}</b><em>${esc(right || "")}</em>${chev}<i>${esc(line)}</i>${note ? `<span>${esc(note)}</span>` : ""}</button>`;
const nextLine = r => { const t = Date.parse(r.at); return day(t) + ", " + clock(t) + (r.earliest ? " at the earliest" : "") + ". " + (r.who || "About " + many(r.n, "member")); };
const autoLine = a => (a.starts ? "Starts " + fmt(Date.parse(a.starts + "T17:00:00Z"), {month: "short", day: "numeric"}) + ". " : "") + a.when;
const sentLine = r => [r.label, r.dom, clock(Date.parse(r.at))].filter(Boolean).join(", ");
function view(){
  if (!HQ.members) return "";
  if (!HQ.keyStr()) return `<section class="card" id="em-next"><p class="sub">Unlock HQ to see your emails.</p></section>`;
  const t = HQ.members.token(); if (!t || t === E.bad) return HQ.members.signIn("your emails");
  if (!E.busy) setTimeout(load, 0);
  if (!E.d) return `<section class="card" id="em-next"><p class="sub">${E.err && !E.busy ? esc(E.err) : "Loading your emails…"}</p>${E.err && !E.busy ? `<button type="button" class="row-btn" data-em-again>Try again</button>` : ""}</section>`;
  const N = E.d.next || [], A = E.d.auto || [], L = shown(), top = L.slice(0, E.n); let last = "";
  return `<section class="card em" id="em-next"><div class="card-hd"><h2>Going out</h2><button type="button" class="row-btn" data-em-again>Refresh</button></div><p class="sub">Eastern times. Tap one to read it.</p>${
      N.map((r, i) => row(`data-em-next="${i}"`, r.title, nextLine(r), "", r.note)).join("") || `<p class="h0">Nothing is set to go out to everyone.</p>`}
      <button type="button" class="em-r em-auto" data-em-auto aria-expanded="${E.auto}"><b>${A.length} more send on their own</b><em></em>${chev}<i>Welcome, password reset, workout reminders and others, one member at a time</i></button>${
      E.auto ? `<div class="em-sub">${A.map((a, i) => row(`data-em-a="${i}"`, a.title, autoLine(a))).join("")}</div>` : ""}</section>
    <section class="card em" id="em-sent"><h2>Sent</h2><div class="em-f" role="group" aria-label="Show">${F.map(([k, l]) => `<button type="button" data-em-f="${k}" aria-pressed="${E.f === k}">${l}</button>`).join("")}</div>${
      E.ok ? "" : `<p class="em-w">Replies, outreach and welcomes can't be read right now, so this shows only what the app recorded.</p>`}${E.err ? `<p class="mb-err" role="alert">${esc(E.err)}</p>` : ""}${
      top.map(r => { const d = dayHead(Date.parse(r.at)), h = d === last ? "" : `<h3>${esc(d)}</h3>`; last = d; return h + row(`data-em-s="${esc(r.key)}"`, r.title, sentLine(r), who(r)); }).join("") || `<p class="h0">None here${E.more ? " in the emails read so far" : ""}.</p>`}${
      L.length > top.length || E.more ? `<button type="button" class="btn em-more" data-em-more${E.busy ? " disabled" : ""}>${E.busy ? "Loading…" : "Show earlier"}</button>` : ""}</section>`; }

// ---------- one email ----------
const page = b => b.html ? b.html : `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;padding:22px 18px;background:#fff;color:#1c1c1e;font:16px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere">${esc(b.text || "This email has no words.")}`;
function draw(){ let el = $("#em-sheet"); if (!O.title) return;
  if (!el){ el = document.createElement("div"); el.id = "em-sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "em-t"); document.body.appendChild(el); }
  const b = O.body;
  el.innerHTML = `<header><button type="button" class="em-bk" data-em-close>‹ ${O.back ? "Outreach" : "Emails"}</button><h2 id="em-t" tabindex="-1">${esc(O.title)}</h2><p>${esc(O.line)}</p>${O.note ? `<p class="em-w">${esc(O.note)}</p>` : ""}</header>${
    O.list ? `<div class="em em-g">${O.list.map((r, i) => row(`data-em-g="${i}"`, r.title, [r.dom, clock(Date.parse(r.at))].filter(Boolean).join(", "))).join("")}</div>`
    : O.err ? `<div class="em-m"><p>${esc(O.err)}</p><button type="button" class="row-btn" data-em-retry>Try again</button></div>` : !b ? `<div class="em-m"><p>Loading…</p></div>` : b.unwritten ? `<div class="em-m"><p>${esc(b.say)}</p></div>` : `<iframe title="The email" sandbox="" referrerpolicy="no-referrer"></iframe>`}`;
  const f = $("iframe", el); if (f) f.srcdoc = page(b);
  el.hidden = false; document.documentElement.classList.add("lb-lock"); }
async function open(x){ const el = document.activeElement; Object.assign(O, {ref: "", list: null, back: null, title: "", line: "", note: "", body: null, err: "", say: true}, x); if (!O.from) O.from = el; draw(); $("#em-t").focus({preventScroll: true}); if (!O.list) await fetchOne(); }
async function fetchOne(){ const ref = O.ref, base = O.line; if (!ref){ O.body = {unwritten: true, say: "The words of this one weren't kept."}; return draw(); }
  O.err = ""; O.body = null; draw();
  try { const j = await get("/read?ref=" + encodeURIComponent(ref)); if (O.ref !== ref || !O.title) return; O.body = j; if (O.say && j.say && !j.unwritten) O.line = base + " " + j.say; }
  catch(e){ if (O.ref !== ref || !O.title) return; O.err = said(e); }
  draw(); }
function close(){ if (O.back){ const b = O.back; O.back = null; return open(b); } const el = $("#em-sheet"), f = O.from; O.title = ""; O.ref = ""; O.from = null; if (el){ el.hidden = true; el.innerHTML = ""; } document.documentElement.classList.remove("lb-lock"); redraw();
  if (f){ const a = [...f.attributes].find(a => a.name.startsWith("data-em-")), b = f.isConnected ? f : a && document.querySelector(`[${a.name}="${CSS.escape(a.value)}"]`); if (b) b.focus({preventScroll: true}); } }
function openSent(r){ const t = Date.parse(r.at), today = dkey(t) === dkey(Date.now()), when = "Sent " + (today ? "today" : day(t)) + ", " + clock(t);
  if (r.list) return open({title: r.title, line: when + ". " + r.n + " emails, each written for one of them.", list: r.list});
  const to = r.kind === "members" || r.member ? " to " + many(r.n, "member") : r.dom ? " to someone at " + r.dom : "";
  open({ref: r.ref, title: r.title, line: r.label + ". " + when + to + "." + (r.key.startsWith("b:") && r.real ? (r.own ? " This is your own copy." : " This is one member's copy.") : r.real && r.n > 1 ? " This is one of them." : ""), say: !r.real,
    note: r.real ? "" : "The exact copy isn't available, so this is redrawn from " + (r.key.startsWith("b:") ? "the saved words." : "today's version.")}); }

document.addEventListener("keydown", e => { if (!O.title) return; if (e.key === "Escape"){ e.preventDefault(); return close(); }
  if (e.key === "Tab"){ const f = [...document.querySelectorAll("#em-sheet button, #em-sheet iframe")], a = document.activeElement; if (!f.length) return;
    if (!a.closest("#em-sheet") || (!e.shiftKey && a === f[f.length - 1])){ e.preventDefault(); f[0].focus(); } else if (e.shiftKey && (a === f[0] || a.id === "em-t")){ e.preventDefault(); f[f.length - 1].focus(); } } });
document.addEventListener("click", e => { const c = s => e.target.closest && e.target.closest(s); let b, r;
  if (c("[data-em-close]")) return close();
  if (c("[data-em-retry]")) return fetchOne();
  if ((b = c("[data-em-g]"))){ r = O.list[+b.dataset.emG]; const back = {title: O.title, line: O.line, list: O.list}; return open({ref: r.ref, title: r.title, line: r.label + ". Sent " + day(Date.parse(r.at)) + ", " + clock(Date.parse(r.at)) + (r.dom ? " to someone at " + r.dom : "") + ".", back, say: false}); }
  if ((b = c("[data-em-next]"))){ r = E.d.next[+b.dataset.emNext]; return r && open({ref: r.ref, title: r.title, line: "Going out " + nextLine(r) + ".", note: r.note || ""}); }
  if ((b = c("[data-em-a]"))){ r = E.d.auto[+b.dataset.emA]; return r && open({ref: r.ref, title: r.title, line: autoLine(r) + "."}); }
  if ((b = c("[data-em-s]"))){ r = sent().find(x => x.key === b.dataset.emS); return r && openSent(r); }
  if (c("[data-em-auto]")){ E.auto = !E.auto; return redraw(); }
  if ((b = c("[data-em-f]"))){ E.f = b.dataset.emF; E.n = STEP; return redraw(); }
  if (c("[data-em-more]")) return earlier();
  if (c("[data-em-again]")){ E.err = ""; E.n = STEP; load(true); HQ.toast("Refreshing your emails."); return; } });
HQ.emails = {view, load};
})();
