"use strict";
/* HQ mail desk (Dec 3, Matthew: "i wanna add a interactive email inbox in the office on hq, make it so i can see if
   there are any actuall people responses to our outreach emails and i can see the thread of messages you reply with").

   A sheet over HQ, opened from the mail desk in the Office (or its Mail button):
   - the real replies to our emails first: people, never bounces, out-of-office notes, newsletters or service mail
   - "Your turn" when the last word in a thread is theirs and nobody has answered yet
   - every email we sent with where it stands: replied, still waiting (under a week), no answer, bounced
   - filters by status and by outreach batch (the ?src= tag on our links)
   - tap a thread for the whole conversation: what we sent, their reply, what we sent after
   - "Reply in Gmail" opens the thread in Gmail; nothing here sends, drafts or changes any email

   Data: one sealed Tier 1 read (q "mail", vesper/hqmail.py on the server, $0) over HQ's own mailbox, so it stays
   behind HQ's key. Mail text lives in memory only and is never logged; this device keeps only which threads you've
   opened (thread ids and times, under hq-mail-seen). Tested in tests/hq_v2.mjs (6e). */
(() => {
if (typeof HQ === "undefined" || !HQ.ask) return;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const FINAL = ["completed", "rejected", "failed"];
const ST = {replied: "Replied", inbound: "Wrote to us", waiting: "Waiting", no_answer: "No answer", bounced: "Bounced"};
const FILTERS = [["replies", "Replies"], ["turn", "Your turn"], ["waiting", "Waiting"], ["no_answer", "No answer"], ["bounced", "Bounced"], ["all", "All sent"]];
const M = {rec: null, at: 0, f: "replies", tag: "", open: "", th: {}, busy: false, ret: null, err: ""};
let seen = {}; try { seen = JSON.parse(localStorage.getItem("hq-mail-seen") || "{}") || {}; } catch(e){ seen = {}; }
const fresh0 = (() => { try { return localStorage.getItem("hq-mail-seen") === null; } catch(e){ return false; } })();
function firstSeen(){ if (!fresh0 || M.seeded) return; M.seeded = true; const old = Date.now() / 1000 - 7 * 86400; for (const r of rows()) if (r.lp > 0 && r.lp < old) seen[r.id] = r.lp; saveSeen(); }
const saveSeen = () => { try { const ks = Object.keys(seen); if (ks.length > 400) for (const k of ks.slice(0, ks.length - 400)) delete seen[k]; localStorage.setItem("hq-mail-seen", JSON.stringify(seen)); } catch(e){} };
const res = () => M.rec && M.rec.st === "completed" && M.rec.result && Array.isArray(M.rec.result.rows) ? M.rec.result : null;
const rows = () => (res() || {}).rows || [];
const real = r => r.st === "replied" || r.st === "inbound";
const isNew = r => real(r) && r.lp > 0 && r.lp > (seen[r.id] || 0);
const ago = s => { const d = Math.max(0, Date.now() / 1000 - s); return d < 90 ? "just now" : d < 3600 ? Math.round(d / 60) + "m ago" : d < 86400 ? Math.round(d / 3600) + "h ago" : d < 7 * 86400 ? Math.round(d / 86400) + "d ago"
  : new Date(s * 1000).toLocaleDateString([], {month: "short", day: "numeric"}); };
const stamp = s => new Date(s * 1000).toLocaleString([], {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});
const safe = (u, pre) => typeof u === "string" && u.startsWith(pre) ? u : "";

// ---------- the read ----------
function wait(rec, done){ const t0 = Date.now(); const iv = setInterval(() => { if (!rec || FINAL.includes(rec.st) || Date.now() - t0 > 60e3){ clearInterval(iv); done(rec); } }, 300); }
function load(fresh){ if (M.busy) return; M.busy = true; M.err = ""; M.tried = Date.now(); draw();
  Promise.resolve(HQ.ask({t: "read", q: "mail"}, fresh)).then(rec => {
    if (!rec){ M.busy = false; M.err = "locked"; draw(); return; }
    wait(rec, r => { M.busy = false; if (r.st === "completed" && r.result && Array.isArray(r.result.rows)){ M.rec = r; M.at = Date.now(); for (const k in M.th) if (fresh || M.th[k].st !== "ok") delete M.th[k]; firstSeen();
        const o = M.open && rows().find(x => x.id === M.open); if (o && !o.msgs) setTimeout(() => loadThread(o.id), 0); }
      else M.err = r.st === "completed" ? (r.result && r.result.lines && r.result.lines[0]) || "No mail came back." : "slow"; draw(); tellOffice(); }); },
    () => { M.busy = false; M.err = "slow"; draw(); }); }
function loadThread(id){ if (M.th[id] && M.th[id].st !== "failed") return; M.th[id] = {st: "sending"}; draw();
  Promise.resolve(HQ.ask({t: "read", q: "mail", tid: id})).then(rec => { if (!rec){ M.th[id] = {st: "failed"}; draw(); return; }
    wait(rec, r => { M.th[id] = r.st === "completed" && r.result && r.result.thread ? {st: "ok", t: r.result.thread} : {st: "failed"}; draw(); }); }, () => { M.th[id] = {st: "failed"}; draw(); }); }
// the office's mail desk shows the count; it asks for a fresh desk at most every 5 minutes
function tellOffice(){ try { if (HQ.office && HQ.office.mail) HQ.office.mail(); } catch(e){} try { if (HQ.v2 && HQ.v2.redraw) HQ.v2.redraw(); } catch(e){} }   // Dec 7: Home's "Needs you" shows the mail count too
// Dec 7 (Matthew: "the inbox is laggy and not up to date"): mail was only read every 5 minutes and only while the Office tab was open, so the
// first look was always stale. Now it is read as soon as HQ opens (Home asks too) and again every 90 seconds while HQ is on screen.
function warm(){ if (document.visibilityState === "hidden" || M.busy || Date.now() - M.at < 90e3) return; if (M.err && Date.now() - (M.tried || 0) < 60e3) return; load(M.at > 0); }

// ---------- the sheet ----------
function sheet(){ let el = $("#mi-sheet"); if (el) return el;
  const css = document.createElement("style"); css.textContent = `
#mi-sheet{position:fixed;inset:0;z-index:70;display:flex;align-items:flex-end;justify-content:center;background:rgba(5,7,12,.62)}
#mi-sheet[hidden]{display:none}
#mi-sheet .mi-p{position:relative;width:min(980px,100%);height:min(92vh,880px);background:#111620;border:1px solid #2c374c;border-bottom:0;border-radius:20px 20px 0 0;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto auto minmax(0,1fr);overflow:hidden;color:var(--ink,#f3f3f6);
  padding-bottom:var(--sb,0px);box-shadow:0 -18px 50px rgba(0,0,0,.5)}
@media (min-width:760px){ #mi-sheet{align-items:center;padding:24px} #mi-sheet .mi-p{border-radius:20px;border-bottom:1px solid #2c374c;height:min(86vh,860px)} }
.mi-h{display:flex;align-items:center;gap:8px;padding:14px 16px 6px;min-width:0} .mi-h h2{min-width:0;white-space:nowrap}
.mi-h h2{margin:0;font-size:19px;font-weight:750;letter-spacing:-.01em;display:flex;align-items:center;gap:8px}
.mi-h h2 svg{width:20px;height:20px;color:#ff8f73}
.mi-h .mi-sp{flex:1}
.mi-b{min-width:44px;height:40px;border-radius:12px;background:#1a2130;border:1px solid #2c374c;color:inherit;font:inherit;font-size:14px;font-weight:650;padding:0 12px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none}
@media (max-width:420px){ .mi-h .mi-b{padding:0 9px;font-size:13px;height:38px} .mi-h h2{font-size:17px} }
.mi-b:hover{border-color:var(--sky,#47b8ff)} .mi-b[disabled]{opacity:.5;cursor:default} .mi-x{font-size:22px;padding:0}
.mi-sum{padding:0 16px 10px;color:var(--ink2,#cfd2db);font-size:14px;line-height:1.4}
.mi-sum small{color:var(--dim,#6f7282);font-size:12.5px;margin-left:6px}
.mi-f{display:flex;gap:6px;overflow-x:auto;padding:0 16px 10px;scrollbar-width:none;align-items:center;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 32px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 32px),transparent)}
.mi-f::-webkit-scrollbar{display:none}
.mi-f button{flex:none;height:34px;padding:0 12px;border-radius:999px;background:#161c28;border:1px solid #2a3346;color:var(--mut,#a3a6b4);font:inherit;font-size:13.5px;font-weight:650;cursor:pointer;white-space:nowrap}
.mi-f button[aria-pressed=true]{background:rgba(229,72,77,.16);border-color:#e5484d;color:#fff}
.mi-f button i{font-style:normal;margin-left:5px;opacity:.75;font-variant-numeric:tabular-nums}
.mi-f select{flex:none;height:34px;border-radius:999px;background:#161c28;border:1px solid #2a3346;color:var(--ink2,#cfd2db);font:inherit;font-size:13.5px;padding:0 10px}
.mi-m{display:grid;grid-template-columns:minmax(0,1fr);min-height:0;min-width:0;border-top:1px solid #222a3a}
@media (min-width:900px){ .mi-m{grid-template-columns:minmax(300px,380px) minmax(0,1fr)} .mi-m .mi-l{border-right:1px solid #222a3a} .mi-back{display:none!important} }
.mi-l{overflow:auto;min-height:0;overscroll-behavior:contain}
.mi-l ul{list-style:none;margin:0;padding:4px 0}
.mi-l li button{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:2px 10px;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #1b2231;color:inherit;font:inherit;padding:11px 16px;cursor:pointer}
.mi-l li button:hover,.mi-l li button[aria-current=true]{background:#161d2a}
.mi-av{grid-row:span 3;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:750;font-size:14px;color:#0d1119;margin-top:2px}
.mi-who{font-weight:700;font-size:14.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;align-items:center;gap:6px}
.mi-who em{font-style:normal;font-weight:500;color:var(--dim,#6f7282);font-size:12.5px;overflow:hidden;text-overflow:ellipsis}
.mi-t{color:var(--dim,#6f7282);font-size:12.5px;white-space:nowrap;text-align:right}
.mi-s{grid-column:2 / span 2;font-size:13.5px;color:var(--ink2,#cfd2db);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mi-n{grid-column:2 / span 2;font-size:13px;color:var(--mut,#a3a6b4);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;gap:6px;align-items:center}
.mi-n span{overflow:hidden;text-overflow:ellipsis}
.mi-pill{flex:none;font-size:11.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:#222a3a;color:var(--ink2,#cfd2db);white-space:nowrap}
.mi-pill[data-st=replied],.mi-pill[data-st=inbound]{background:rgba(71,184,255,.16);color:#8fd0ff}
.mi-pill[data-st=waiting]{background:rgba(245,184,74,.14);color:#f5c76e}
.mi-pill[data-st=bounced]{background:rgba(255,90,106,.15);color:#ff8a96}
.mi-pill.turn{background:#e5484d;color:#fff}
.mi-dot{width:8px;height:8px;border-radius:50%;background:#e5484d;flex:none}
.mi-v{overflow:auto;min-height:0;overscroll-behavior:contain;display:flex;flex-direction:column}
.mi-v[hidden]{display:none}
@media (max-width:899px){ .mi-m.th .mi-l{display:none} .mi-m:not(.th) .mi-v{display:none} }
.mi-vh{position:sticky;top:0;background:#111620;border-bottom:1px solid #222a3a;padding:10px 16px;display:flex;gap:10px;align-items:flex-start;z-index:1}
.mi-vh div{flex:1;min-width:0} .mi-vh h3{margin:2px 0 3px;font-size:16px;line-height:1.3;overflow-wrap:anywhere}
.mi-vh p{margin:0;font-size:13px;color:var(--mut,#a3a6b4);display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.mi-msgs{padding:14px 16px 24px;display:flex;flex-direction:column;gap:12px}
.mi-g{max-width:86%;display:flex;flex-direction:column;gap:3px}
.mi-g.us{align-self:flex-end;align-items:flex-end} .mi-g.them{align-self:flex-start}
.mi-g header{font-size:12px;color:var(--dim,#6f7282)} .mi-g header b{color:var(--ink2,#cfd2db);font-weight:650}
.mi-g .bub{white-space:pre-wrap;overflow-wrap:anywhere;font-size:14.5px;line-height:1.45;padding:10px 13px;border-radius:16px}
.mi-g.them .bub{background:#1c2433;border:1px solid #2a3346;border-top-left-radius:6px}
.mi-g.us .bub{background:rgba(229,72,77,.15);border:1px solid rgba(229,72,77,.35);border-top-right-radius:6px}
.mi-sys{align-self:center;font-size:12.5px;color:var(--mut,#a3a6b4);background:#171d29;border:1px dashed #2c374c;border-radius:999px;padding:5px 12px;text-align:center}
.mi-sys.bounce{color:#ff8a96;border-color:rgba(255,90,106,.4)}
.mi-foot{margin-top:auto;padding:12px 16px 16px;border-top:1px solid #222a3a;display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:12.5px;color:var(--dim,#6f7282)}
.mi-foot .mi-b{background:#e5484d;border-color:#e5484d;color:#fff}
.mi-empty{padding:40px 22px;text-align:center;color:var(--mut,#a3a6b4);font-size:14.5px;line-height:1.5}
.mi-empty b{display:block;color:var(--ink,#f3f3f6);font-size:16px;margin-bottom:4px}
.mi-pick{margin:auto;padding:40px 24px;text-align:center;color:var(--dim,#6f7282);font-size:14px}
html.mi-lock,html.mi-lock body{overflow:hidden}
@media (prefers-reduced-motion:no-preference){ #mi-sheet .mi-p{animation:mi-up .22s ease-out} @keyframes mi-up{from{transform:translateY(24px);opacity:.6}to{transform:none;opacity:1}} }`;
  document.head.appendChild(css);
  el = document.createElement("div"); el.id = "mi-sheet"; el.hidden = true;
  el.innerHTML = `<div class="mi-p" role="dialog" aria-modal="true" aria-labelledby="mi-title" tabindex="-1">
    <div class="mi-h"><h2 id="mi-title"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="M3 5.5l7 5.5 7-5.5"/></svg>Mail desk</h2><span class="mi-sp"></span>
      <a class="mi-b" data-mi-tracker target="_blank" rel="noopener noreferrer" hidden>Tracker</a>
      <button type="button" class="mi-b" data-mi-refresh aria-label="Refresh">Refresh</button><button type="button" class="mi-b mi-x" data-mi-close aria-label="Close">×</button></div>
    <div><p class="mi-sum" aria-live="polite"></p><div class="mi-f" role="toolbar" aria-label="Show"></div></div>
    <div class="mi-m"><div class="mi-l"></div><div class="mi-v"></div></div></div>`;
  document.body.appendChild(el);
  el.addEventListener("click", onClick); el.addEventListener("change", e => { if (e.target.matches("[data-mi-tag]")){ M.tag = e.target.value; draw(); } });
  el.addEventListener("keydown", onKey); return el; }

const COLORS = ["#ff8f73", "#47b8ff", "#f5b84a", "#33d1c1", "#c9a7ff", "#ff9aa0", "#8fd0ff"];
const av = name => { let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `<span class="mi-av" style="background:${COLORS[h % COLORS.length]}" aria-hidden="true">${esc((name.trim()[0] || "?").toUpperCase())}</span>`; };
const pick = r => M.f === "all" ? true : M.f === "replies" ? real(r) : M.f === "turn" ? r.turn : r.st === M.f;
const shown = () => rows().filter(r => pick(r) && (!M.tag || r.tag === M.tag));
const count = f => rows().filter(r => f === "all" ? true : f === "replies" ? real(r) : f === "turn" ? r.turn : r.st === f).length;

function draw(){ const el = $("#mi-sheet"); if (!el || el.hidden) return; const R = res(), p = $(".mi-p", el);
  const tr = $("[data-mi-tracker]", el), tu = R && safe(R.tracker, "https://docs.google.com/spreadsheets/"); tr.hidden = !tu; if (tu) tr.href = tu;
  $("[data-mi-refresh]", el).disabled = M.busy; $("[data-mi-refresh]", el).textContent = M.busy ? "Checking…" : "Refresh";
  const sum = $(".mi-sum", el);
  if (R){ const c = R.counts || {}, nw = rows().filter(isNew).length;
    sum.innerHTML = esc(`${c.replied || 0} ${c.replied === 1 ? "person has" : "people have"} replied to our emails` + (R.turn ? `, ${R.turn} waiting on us` : "") + (nw ? ` (${nw} new)` : "") + ".")
      + (R.synced ? `<small>Inbox checked ${esc(ago(R.synced))}</small>` : ""); }
  else sum.textContent = M.busy ? "Checking the inbox…" : "";
  const tags = R && Array.isArray(R.tags) ? R.tags : [];
  $(".mi-f", el).innerHTML = R ? FILTERS.map(([k, t]) => `<button type="button" data-mi-f="${k}" aria-pressed="${M.f === k}">${esc(t)}<i>${count(k)}</i></button>`).join("")
    + (tags.length ? `<select data-mi-tag aria-label="Outreach batch"><option value="">All batches</option>${tags.map(t => `<option value="${esc(t)}"${M.tag === t ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>` : "") : "";
  const list = $(".mi-l", el), m = $(".mi-m", el);
  if (!R){ list.innerHTML = M.err === "locked" ? `<div class="mi-empty"><b>HQ is locked on this device</b>Open HQ from your private link to read mail.</div>`
      : M.err && M.err !== "slow" ? `<div class="mi-empty"><b>No mail yet</b>${esc(M.err)}</div>`
      : M.err ? `<div class="mi-empty"><b>Vesper didn't answer in time</b>Try Refresh in a minute.</div>` : `<div class="mi-empty">Checking the inbox…</div>`;
    $(".mi-v", el).innerHTML = ""; m.classList.remove("th"); return; }
  const items = shown();
  const sel = M.open;
  list.innerHTML = items.length ? `<ul>${items.map(r => `<li><button type="button" data-mi-open="${esc(r.id)}"${r.id === sel ? ' aria-current="true"' : ""}>${av(r.who)}
      <span class="mi-who">${isNew(r) ? '<i class="mi-dot" aria-label="New"></i>' : ""}${esc(r.who)}${r.dom ? `<em>${esc(r.dom)}</em>` : ""}</span><span class="mi-t">${esc(ago(r.ts))}</span>
      <span class="mi-s">${esc(r.s)}</span>
      <span class="mi-n">${r.turn ? '<b class="mi-pill turn">Your turn</b>' : `<b class="mi-pill" data-st="${esc(r.st)}">${esc(ST[r.st] || r.st)}</b>`}${r.tag ? `<b class="mi-pill">${esc(r.tag)}</b>` : ""}<span>${esc(r.snip)}</span></span></button></li>`).join("")}</ul>`
    : `<div class="mi-empty"><b>${M.f === "replies" || M.f === "turn" ? "No replies yet" : "Nothing here"}</b>${M.f === "replies" ? "When someone answers one of our emails, it shows up here with the whole thread." : M.f === "turn" ? "Every reply has an answer from us." : "No emails in this group."}</div>`;
  m.classList.toggle("th", !!sel);
  $(".mi-v", el).innerHTML = sel ? thread(sel) : `<div class="mi-pick">Pick a conversation to read the whole thread.</div>`;
  if (p && !p.contains(document.activeElement)) p.focus({preventScroll: true}); }

function thread(id){ const r = rows().find(x => x.id === id), th = M.th[id];
  const t = r && r.msgs ? r : th && th.st === "ok" ? th.t : null;
  if (!r && !t) return `<div class="mi-pick">That conversation isn't in the list any more.</div>`;
  const head = r || t, gm = safe(head.gm, "https://mail.google.com/");
  const msgs = t ? t.msgs.map(m => m.k === "us" || m.k === "them" ? `<div class="mi-g ${m.k}"><header><b>${esc(m.k === "us" ? "We wrote" : m.by)}</b> · ${esc(stamp(m.ts))}</header><div class="bub">${esc(m.t)}</div></div>`
      : `<div class="mi-sys${m.k === "bounce" ? " bounce" : ""}">${esc(m.t)} · ${esc(ago(m.ts))}</div>`).join("")
    : th && th.st === "failed" ? `<div class="mi-pick">Couldn't load this thread. <button type="button" class="mi-b" data-mi-retry="${esc(id)}">Try again</button></div>` : `<div class="mi-pick">Loading the thread…</div>`;
  return `<div class="mi-vh"><button type="button" class="mi-b mi-back" data-mi-back aria-label="Back to the list">‹</button><div><h3>${esc(head.s)}</h3>
      <p>${esc(head.who)}${head.dom ? " · " + esc(head.dom) : ""} ${head.turn ? '<b class="mi-pill turn">Your turn</b>' : `<b class="mi-pill" data-st="${esc(head.st)}">${esc(ST[head.st] || head.st)}</b>`}${head.tag ? ` <b class="mi-pill">${esc(head.tag)}</b>` : ""}</p></div></div>
    <div class="mi-msgs">${msgs}</div>
    <div class="mi-foot">${gm ? `<a class="mi-b" href="${esc(gm)}" target="_blank" rel="noopener noreferrer">Reply in Gmail</a>` : ""}<span>Nothing sends from HQ. Replies go out from Gmail.</span></div>`; }

function openThread(id){ const r = rows().find(x => x.id === id); M.open = id; if (r){ delete seen[id]; seen[id] = Math.max(r.lp || 0, r.ts || 0); saveSeen(); if (!r.msgs) loadThread(id); }
  draw(); tellOffice(); const v = $("#mi-sheet .mi-v"); if (v) v.scrollTop = 0; const b = $("#mi-sheet [data-mi-back]"); if (b && b.offsetParent) b.focus({preventScroll: true}); }
function onClick(e){ const t = e.target, el = $("#mi-sheet");
  if (t === el || t.closest("[data-mi-close]")){ close(); return; }
  if (t.closest("[data-mi-refresh]")){ load(true); return; }
  const f = t.closest("[data-mi-f]"); if (f){ M.f = f.dataset.miF; M.open = ""; draw(); return; }
  const o = t.closest("[data-mi-open]"); if (o){ openThread(o.dataset.miOpen); return; }
  const rt = t.closest("[data-mi-retry]"); if (rt){ delete M.th[rt.dataset.miRetry]; loadThread(rt.dataset.miRetry); return; }
  if (t.closest("[data-mi-back]")){ const id = M.open; M.open = ""; draw(); const b = id && $(`#mi-sheet [data-mi-open="${CSS.escape(id)}"]`); if (b) b.focus({preventScroll: true}); } }
function onKey(e){ if (e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); if (M.open && innerWidth < 900){ M.open = ""; draw(); } else close(); return; }
  if (e.key !== "Tab") return; const f = [...$("#mi-sheet").querySelectorAll("button:not([disabled]),a[href]:not([hidden]),select")].filter(x => x.offsetParent);
  if (!f.length) return; const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0){ e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1){ e.preventDefault(); f[0].focus(); } }

function open(from){ const el = sheet(); M.ret = from || document.activeElement; el.hidden = false; document.documentElement.classList.add("mi-lock");
  if (!res() || Date.now() - M.at > 30e3) load(!!res()); draw(); }
function close(){ const el = $("#mi-sheet"); if (!el || el.hidden) return; el.hidden = true; document.documentElement.classList.remove("mi-lock");
  const b = M.ret; if (b && b.isConnected && b.focus) b.focus({preventScroll: true}); }

HQ.inbox = {open, close, isOpen: () => { const el = $("#mi-sheet"); return !!el && !el.hidden; }, warm, load,
  // what the office's mail desk shows: new replies since you last opened them, and replies still waiting on us
  badge: () => ({n: rows().filter(isNew).length, turn: (res() || {}).turn || 0, ready: !!res(), replies: rows().filter(real).length}),
  filter: f => { M.f = f; M.open = ""; draw(); }, thread: id => openThread(id), rows: () => shown().map(r => ({id: r.id, who: r.who, st: r.st, turn: r.turn, tag: r.tag, isNew: isNew(r)}))};
})();
