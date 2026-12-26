"use strict";
/* HQ > Creators (Boss, Dec 26: "for the crm is there a way I can have it on my phone and computer and it brings up new leads and then
   it has like the options I can do to contact them ... buckets of old and new and different offers"). One list of people who could
   promote Mileset: up to 10 new ones come up each day, and each one opens to why they fit, the message to copy and their page.
   Same owner sign-in as Members (/api/admin/leads, api/leads.mjs). It never sends anything: he sends every message himself.
   Names stay in memory, never on this device. Tested in tests/hq_leads.mjs. */
(() => {
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const $ = (s, r = document) => r.querySelector(s), DAY = 864e5, PAGE = 40, OLD = 14, WIDE = "(min-width:1200px)";
const D = {list: null, day: "", joined: {}, waiting: 0, at: 0, busy: false, err: "", bad: "", b: "new", offer: "", q: "", n: PAGE};   // the list and what's picked on it
const T = {id: "", step: 0, note: null, busy: false, err: "", last: null, add: false, addErr: ""};                    // the open person
const redraw = () => { if (HQ.v2) HQ.v2.redraw(); drawSheet(); };
const wide = () => matchMedia(WIDE).matches;
const day = s => { const d = new Date(String(s).slice(0, 10) + "T12:00:00"); return isNaN(d) ? "" : d.toLocaleDateString("en-US", {month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() && Date.now() - d > 200 * DAY ? {year: "numeric"} : {})}); };
const ago = s => Math.round((Date.parse(D.day + "T12:00:00Z") - Date.parse(String(s).slice(0, 10) + "T12:00:00Z")) / DAY);
const when = s => { const n = ago(s); return n === 0 ? "today" : n === 1 ? "yesterday" : n === -1 ? "tomorrow" : day(s); };
const plus = n => new Date(Date.parse(D.day + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const many = (n, w, ws) => n + " " + (+n === 1 ? w : ws || w + "s");
const APP = {instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube"};
const name = l => l.name || (l.handle ? "@" + l.handle : "Someone"), first = l => l.name ? l.name.split(/\s+/)[0] : name(l);

// ---------- buckets ----------
const quiet = l => l.status === "messaged" && l.last_at && ago(l.last_at) >= OLD, due = l => !!l.next_on && l.next_on <= D.day && l.status !== "no";
const B = [["due", "Follow up", due], ["new", "New", l => l.status === "new"], ["messaged", "Messaged", l => l.status === "messaged" && !quiet(l)], ["talking", "Talking", l => l.status === "talking"],
  ["joined", "Joined", l => l.status === "joined"], ["promoting", "Promoting", l => l.status === "promoting"], ["old", "Older, no answer", quiet], ["no", "Not a fit", l => l.status === "no"]];
const SAY = {due: "You asked to be reminded about these.", messaged: "Sent in the last two weeks.", talking: "They answered.", joined: "They have the app.", promoting: "They've posted about Mileset or have a deal with us.",
  old: "Messaged two weeks ago or more, and no answer noted.", no: "Skipped. Nobody here comes up again."};
const TO = [["new", "New"], ["messaged", "Messaged"], ["talking", "Talking"], ["joined", "Joined"], ["promoting", "Promoting"], ["no", "Not a fit"]], label = k => (TO.find(x => x[0] === k) || ["", k])[1];
const inB = k => { const f = (B.find(x => x[0] === k) || B[1])[2]; return D.list.filter(f); };
const shown = () => { const q = D.q.trim().toLowerCase().replace(/^@/, ""); return (q ? D.list : inB(D.b)).filter(l => (!D.offer || l.offer === D.offer) && (!q || [l.name, l.handle, l.niche, l.note].join(" ").toLowerCase().includes(q))); };
const find = id => (D.list || []).find(l => l.id === id);

// ---------- reading and saving ----------
async function api(m, path, b){ const t = HQ.members.token(); try { return await HQ.members.api(m, "/api/admin/leads" + path, b || null, t); }
  catch(e){ if (e.status === 401 || e.status === 403){ D.bad = t; D.list = null; T.id = ""; HQ.members.refuse(e); } throw e; } }
const said = e => e.status ? HQ.plain(e.message) : "Couldn't reach Mileset. Check the connection and try again.";
async function load(force){ if (D.busy || !HQ.keyStr() || !HQ.members.token()) return; if (!force && D.at && Date.now() - D.at < 5 * 60e3) return;
  D.busy = true;
  try { const j = await api("GET", ""); D.list = j.leads || []; D.day = j.day; D.joined = j.joined || {}; D.waiting = +j.waiting || 0; D.err = ""; D.bad = ""; } catch(e){ D.err = said(e); }
  D.at = Date.now(); D.busy = false; redraw(); }
async function save(l, b){ if (T.busy) return false; T.busy = true; T.err = ""; redraw(); let ok = false;
  try { const j = await api("POST", "/" + l.id, b), i = D.list.findIndex(x => x.id === l.id); if (i >= 0) D.list[i] = j.lead; ok = true; } catch(e){ T.err = e.status ? said(e) : "That didn't save. Check the connection and try again."; }
  T.busy = false; redraw(); return ok; }
/** Move someone to another bucket. From New, the next new person opens, so he can go straight down the list. */
async function move(id, to){ const l = find(id); if (!l || l.status === to) return; const was = l.status, L = shown(), i = L.findIndex(x => x.id === id), next = was === "new" && D.b === "new" && !D.q ? L[i + 1] || L[i - 1] : null;
  if (!(await save(l, {status: to}))) return;
  T.last = {id, name: name(l), was, to};
  if (was === "new" && D.b === "new" && !D.q){ if (next) pick(next.id, true); else pick("", true); }
  redraw(); }
async function undo(){ const u = T.last; T.last = null; if (!u) return; const l = find(u.id); if (l && await save(l, {status: u.was})) pick(u.id, true); }

// ---------- one person ----------
const btn = (attr, words, main, cls) => `<button type="button" class="btn ${main ? "yes" : ""} ${cls || ""}" ${attr}${T.busy ? " disabled" : ""}>${words}</button>`;
const opt = (v, w, on) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(w)}</option>`;
function lines(l){ const L = [], n = l.tag && D.joined[l.tag], share = l.tag ? D.list.filter(x => x.tag === l.tag).length : 0;
  for (const [at, st] of l.log || []) L.push([day(at), st === "new" ? "Put back in New" : label(st)]);
  if (!L.length && l.first_at) L.push([day(l.first_at), "First message"]);
  return (L.length ? `<h3>So far</h3><dl>${L.map(([d, w]) => `<div><dt>${esc(d)}</dt><dd>${esc(w)}</dd></div>`).join("")}</dl>` : "") +
    (l.tag ? `<p class="ld-tag">${n ? `<b>${many(n, "person", "people")} joined</b> from ${share > 1 ? "the link " + share + " of them got" : "their link"}.` : share > 1 ? "Nobody has joined from the link they got yet." : "Nobody has joined from their link yet."}</p>` : ""); }
function moved(){ const u = T.last; return u ? `<p class="ld-done" role="status"><span>${esc(u.name)} is in ${esc(label(u.to))} now.</span><button type="button" data-ld-undo>Undo</button></p>` : ""; }
function person(l){ const app = APP[l.platform], fresh = l.status === "new", s = T.step, page = l.url ? `<a class="btn ${fresh && s === 1 ? "yes" : ""}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" data-ld-open>Open ${app || "their page"}</a>` : "";
  const err = T.err ? `<p class="mb-err" role="alert">${esc(T.err)}</p>` : "", note = T.note == null ? l.note || "" : T.note;
  return `${moved()}<header><h2 id="ld-t" tabindex="-1">${esc(name(l))}</h2><p>${esc([l.name && l.handle ? "@" + l.handle : "", l.niche, l.followers ? l.followers.toLocaleString("en-US") + " followers" : ""].filter(Boolean).join(" · "))}</p></header>
    ${l.why ? `<p class="ld-why">${esc(l.why)}</p>` : ""}${l.offer ? `<p class="ld-offer"><span>Offer</span><b>${esc(l.offer)}</b></p>` : ""}${err}
    ${fresh ? `${l.comment ? `<div class="ld-say"><h3>Leave a comment first</h3><p>${esc(l.comment)}</p><button type="button" class="row-btn" data-ld-copy="comment">Copy comment</button></div>` : ""}
      ${l.msg ? `<div class="ld-say"><h3>Your message</h3><p>${esc(l.msg)}</p></div>` : `<p class="ld-none">${l.old_msg ? "Their message offered the free spot that ended December 31, so it needs new words first." : "No message is written for them yet."}</p>`}
      <div class="ld-acts">${l.msg ? btn(`data-ld-copy="msg"`, s ? "Copied" : "Copy message", !s) : ""}${page}${btn(`data-ld-to="messaged"`, "I sent it", s >= 2 || !page && s === 1)}${btn(`data-ld-to="no"`, "Not a fit", false, "no")}</div>`
    : `<div class="ld-acts">${page}${l.msg ? btn(`data-ld-copy="msg"`, "Copy message") : ""}</div>${l.platform === "email" ? `<p class="ld-none">This one is by email. Ask Claude to answer them.</p>` : ""}${l.msg ? `<details class="ld-old"><summary>What we wrote</summary><p>${esc(l.msg)}</p></details>` : ""}`}
    <div class="ld-two"><label class="mb-fld"><span>Where they stand</span><select id="ld-st" data-k="${esc(l.id + l.status)}"${T.busy ? " disabled" : ""}>${TO.map(([k, w]) => opt(k, w, l.status === k)).join("")}</select></label>
      <label class="mb-fld"><span>Remind me</span><select id="ld-nx" data-k="${esc(l.id + (l.next_on || ""))}"${T.busy ? " disabled" : ""}>${opt("", "No reminder", !l.next_on)}${l.next_on ? opt(l.next_on, cap(when(l.next_on)), true) : ""}${[[1, "Tomorrow"], [3, "In 3 days"], [7, "In a week"], [14, "In two weeks"]].map(([n, w]) => plus(n) === l.next_on ? "" : opt(plus(n), w)).join("")}</select></label></div>
    <label class="mb-fld ld-note"><span>Your note</span><textarea id="ld-note" data-k="${esc(l.id)}" rows="2" maxlength="1000">${esc(note)}</textarea></label>${T.note != null && T.note.trim() !== (l.note || "") ? `<button type="button" class="row-btn primary" data-ld-savenote${T.busy ? " disabled" : ""}>Save note</button>` : ""}
    ${lines(l)}`; }
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- the page ----------
const under = l => l.status === "new" ? "" : l.next_on && due(l) ? "Reminder " + when(l.next_on) : l.last_at ? label(l.status) + " " + when(l.last_at) : label(l.status);
const card = l => `<li data-k="${esc(l.id)}"><button type="button" class="ld-r" data-ld="${esc(l.id)}"${T.id === l.id ? ` aria-current="true"` : ""}><b>${esc(name(l))}</b><i>${esc([l.niche, l.followers ? l.followers.toLocaleString("en-US") : ""].filter(Boolean).join(" · ") || (l.handle ? "@" + l.handle : APP[l.platform] || "By email"))}</i>${l.status === "new" && l.why ? `<span>${esc(l.why)}</span>` : ""}${
  under(l) || l.offer ? `<em>${under(l) ? `<u>${esc(under(l))}</u>` : ""}${l.offer ? `<s>${esc(l.offer)}</s>` : ""}</em>` : ""}</button></li>`;
function view(){
  if (!HQ.members) return "";
  if (!HQ.keyStr()) return `<section class="card" id="leads"><p class="sub">Unlock HQ to see your creators.</p></section>`;
  const t = HQ.members.token(); if (!t || t === D.bad) return HQ.members.signIn("your creators");
  if (!D.busy) setTimeout(load, 0);
  if (!D.list) return `<section class="card" id="leads"><p class="sub">${D.err && !D.busy ? esc(D.err) : "Loading your creators…"}</p>${D.err && !D.busy ? `<button type="button" class="row-btn" data-ld-again>Try again</button>` : ""}</section>`;
  if (D.b === "due" && !inB("due").length) D.b = "new";
  const offers = [...new Set(D.list.map(l => l.offer).filter(Boolean))].sort(), L = shown(), top = L.slice(0, D.n); let open = null;
  if (wide()){ open = find(T.id) || null; if (!open && top.length){ open = top[0]; Object.assign(T, {id: open.id, step: 0, note: null, err: ""}); } }
  if (D.offer && !offers.includes(D.offer)) D.offer = "";
  const say = D.q ? many(L.length, "person", "people") + " found in every bucket." : D.b === "new" ? (D.waiting ? D.waiting + " more waiting. Up to 10 come up each day." : "Up to 10 come up each day.") : SAY[D.b];
  return `<section class="card" id="leads"><div class="ld-bk" role="group" aria-label="Buckets">${B.filter(([k]) => k !== "due" || inB(k).length).map(([k, w]) => `<button type="button" data-ld-b="${k}" aria-pressed="${!D.q && D.b === k}"><span>${w}</span><b class="num">${inB(k).length}</b></button>`).join("")}</div>
    <div class="ld-main"><div class="ld-tools"><input id="ap-ld-q" type="search" autocomplete="off" placeholder="Search everyone" aria-label="Search everyone" value="${esc(D.q)}"><select id="ld-offer" data-k="${esc(D.offer)}" aria-label="Offer">${opt("", "Every offer", !D.offer)}${offers.map(o => opt(o, o, D.offer === o)).join("")}</select><button type="button" class="row-btn" data-ld-add aria-expanded="${T.add}">Add</button></div>
      ${T.add ? `<form id="ld-form" class="ld-form"><input id="ap-ld-new" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="@username or a link to their page" aria-label="Username or link"><button type="submit" class="btn yes"${T.busy ? " disabled" : ""}>Add them</button>${T.addErr ? `<p class="mb-err" role="alert">${esc(T.addErr)}</p>` : ""}</form>` : ""}
      ${D.err ? `<p class="mb-err" role="alert">${esc(D.err)}</p>` : ""}<p class="ld-sub">${esc(say)}</p>${!open && !T.id ? moved() : ""}
      ${top.length ? `<ul class="ld-l">${top.map(card).join("")}</ul>${L.length > top.length ? `<button type="button" class="btn mb-more" data-ld-more>Show ${Math.min(PAGE, L.length - top.length)} more</button>` : ""}`
      : `<p class="ld-empty">${D.q || D.offer ? "Nobody matches that." : D.b === "new" ? "You're through everyone for today." : "Nobody here yet."}</p>`}</div>
    ${wide() ? `<div class="ld-p" id="ld-pane">${open ? person(open) : ""}</div>` : ""}</section>`; }

// ---------- the sheet on a phone ----------
function drawSheet(){ let el = $("#ld-sheet"); const l = (window.LAYOUT_B ? innerWidth > 700 : !wide()) && T.id && find(T.id), on = l && $("#leads") && !$("#leads").closest("[hidden]");
  if (!on){ if (el && !el.hidden){ el.hidden = true; el.innerHTML = ""; delete el.dataset.h; document.documentElement.classList.remove("lb-lock"); } return; }
  if (!el){ el = document.createElement("div"); el.id = "ld-sheet"; document.body.appendChild(el); }
  const h = `<div class="mb-bg" data-ld-close></div><div class="mb-p ld-p" role="dialog" aria-modal="true" aria-labelledby="ld-t"><button type="button" class="lbs-x" data-ld-close aria-label="Close">×</button>${person(l)}</div>`;
  if (el.dataset.h !== h){ HQ.v2.morph(el, h); el.dataset.h = h; }      // patched in place: the note he is typing and the scroll stay put
  el.hidden = false; document.documentElement.classList.add("lb-lock"); }
function pick(id, keep){ if (!keep) T.last = null; Object.assign(T, {id, step: 0, note: null, err: ""}); redraw(); if (id) requestAnimationFrame(() => requestAnimationFrame(() => { const t = $("#ld-t"), p = $("#ld-pane") || $("#ld-sheet .mb-p"); if (p) p.scrollTop = 0; if (t) t.focus({preventScroll: true}); })); }
function close(){ const id = T.id; T.id = ""; T.last = null; redraw(); const b = id && document.querySelector(`[data-ld="${CSS.escape(id)}"]`); if (b) b.focus({preventScroll: true}); }
async function copy(s){ try { await navigator.clipboard.writeText(s); return true; } catch(e){}
  const a = document.createElement("textarea"); a.value = s; a.style.cssText = "position:fixed;top:0;left:0;opacity:0"; document.body.appendChild(a); a.focus({preventScroll: true}); a.select(); let ok = false; try { ok = document.execCommand("copy"); } catch(e){} a.remove(); return ok; }
async function add(){ const i = $("#ap-ld-new"), v = i ? i.value.trim() : ""; if (T.busy) return; if (!v){ T.addErr = "Paste their username or a link first."; return redraw(); }
  T.busy = true; T.addErr = ""; redraw();
  try { const j = await api("POST", "", {handle: v}); T.busy = false; T.add = false; HQ.toast(j.added ? "Added." : "They're already on the list.", "ok"); await load(true); const l = find(j.ids[0]); if (l){ D.q = ""; D.offer = ""; D.b = (B.slice(1).find(x => x[2](l)) || B[1])[0]; pick(l.id); } }
  catch(e){ T.busy = false; T.addErr = said(e); redraw(); } }

document.addEventListener("submit", e => { if (e.target.id === "ld-form"){ e.preventDefault(); add(); } });
document.addEventListener("input", e => { if (e.target.id === "ap-ld-q"){ D.q = e.target.value; D.n = PAGE; redraw(); } if (e.target.id === "ld-note"){ T.note = e.target.value; redraw(); } });
document.addEventListener("change", e => { const l = find(T.id);
  if (e.target.id === "ld-offer"){ D.offer = e.target.value; D.n = PAGE; redraw(); }
  if (e.target.id === "ld-st" && l) move(l.id, e.target.value).then(redraw);
  if (e.target.id === "ld-nx" && l) save(l, {next_on: e.target.value}).then(ok => { if (ok) HQ.toast(e.target.value ? "They'll be under Follow up on " + day(e.target.value) + "." : "Reminder off.", "ok"); }); });
document.addEventListener("keydown", e => { const el = $("#ld-sheet"); if (!el || el.hidden) return; if (e.key === "Escape"){ e.preventDefault(); return close(); }
  if (e.key === "Tab"){ const f = [...el.querySelectorAll("button:not([disabled]), a[href], select, textarea, summary")], a = document.activeElement; if (!f.length) return;
    if (!a.closest("#ld-sheet") || (!e.shiftKey && a === f[f.length - 1])){ e.preventDefault(); f[0].focus(); } else if (e.shiftKey && (a === f[0] || a.id === "ld-t")){ e.preventDefault(); f[f.length - 1].focus(); } } });
document.addEventListener("click", e => { const c = s => e.target.closest && e.target.closest(s); let b; const l = find(T.id);
  if ((b = c("[data-ld]")))return pick(b.dataset.ld);
  if (c("[data-ld-close]")) return close();
  if ((b = c("[data-ld-b]"))){ D.b = b.dataset.ldB; D.q = ""; const q = $("#ap-ld-q"); if (q) q.value = ""; D.n = PAGE; T.last = null; return pick(""); }
  if (c("[data-ld-more]")){ D.n += PAGE; return redraw(); }
  if (c("[data-ld-again]")){ D.err = ""; return load(true); }
  if (c("[data-ld-add]")){ T.add = !T.add; T.addErr = ""; redraw(); if (T.add) requestAnimationFrame(() => requestAnimationFrame(() => { const i = $("#ap-ld-new"); if (i) i.focus(); })); return; }
  if (c("[data-ld-undo]")) return undo();
  if ((b = c("[data-ld-copy]")) && l){ const k = b.dataset.ldCopy; return copy(l[k]).then(ok => { if (!ok) return HQ.toast("This browser wouldn't copy it. Press and hold the message instead.", "warn"); HQ.toast(k === "msg" ? "Message copied." : "Comment copied.", "ok"); if (k === "msg" && l.status === "new"){ T.step = Math.max(T.step, 1); redraw(); } }); }
  if (c("[data-ld-open]") && l && l.status === "new"){ T.step = 2; setTimeout(redraw, 0); return; }   // the link itself opens their page
  if ((b = c("[data-ld-to]")) && l) return move(l.id, b.dataset.ldTo);
  if (c("[data-ld-savenote]") && l) return save(l, {note: T.note}).then(ok => { if (ok){ T.note = null; HQ.toast("Note saved.", "ok"); redraw(); } }); });
matchMedia(WIDE).addEventListener("change", redraw);
HQ.leads = {view, load, x: {D, T, B, inB, find, person, card, moved, opt, esc, load, pick}};
})();
