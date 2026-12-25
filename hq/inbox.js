"use strict";
/* HQ mail desk (Dec 3, Matthew: "i wanna add a interactive email inbox in the office on hq, make it so i can see if
   there are any actuall people responses to our outreach emails and i can see the thread of messages you reply with").

   A sheet over HQ, opened from the mail desk in the Office (or its Mail button):
   - the real replies to our emails first: people, never bounces, out-of-office notes, newsletters or service mail
   - "Your turn" when the last word in a thread is theirs and nobody has answered yet
   - every email we sent with where it stands: replied, still waiting (under a week), no answer, bounced
   - filters by status and by outreach batch (the ?src= tag on our links)
   - tap a thread for the whole conversation: what we sent, their reply, what we sent after
   - Reply (Dec 21): his words go to Vesper, which puts them on Approvals; the email leaves from hello@milesetapp.com
     (Resend) only after his owner passcode there. The box shows only when the installed Vesper can do that.

   - #open=mail:<key> (Dec 25) is where a phone alert for a new email leads: straight to that email, also when it's from
     somebody we never wrote to. Vesper knows which email the key stands for; the link carries no name or address.

   Data: one sealed Tier 1 read (q "mail", vesper/hqmail.py on the server, $0) over HQ's own mailbox, so it stays
   behind HQ's key. Mail text lives in memory only and is never logged or stored on this device; this device keeps only
   which threads you've opened (thread ids and times, under hq-mail-seen). Tested in tests/hq_v2.mjs (6e). */
(() => {
if (typeof HQ === "undefined" || !HQ.ask) return;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const FINAL = ["completed", "rejected", "failed"];
const ST = {replied: "Replied", inbound: "Wrote to us", waiting: "Waiting", no_answer: "No answer", bounced: "Bounced"};
const FILTERS = [["replies", "Replies"], ["turn", "Your turn"], ["waiting", "Waiting"], ["no_answer", "No answer"], ["bounced", "Bounced"], ["all", "All sent"]];
const M = {rec: null, at: 0, f: "replies", tag: "", open: "", th: {}, busy: false, ret: null, err: "", drafts: {}, sending: {}, replyMsg: {}};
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
const isLink = id => /^k[a-f0-9]{16}$/.test(id), GMAIL = "https://mail.google.com/";
const gmailBtn = u => `<a class="mi-b" href="${esc(safe(u, GMAIL) || GMAIL)}" target="_blank" rel="noopener noreferrer">Open Gmail</a>`;
const safe = (u, pre) => typeof u === "string" && u.startsWith(pre) ? u : "";

// ---------- the read ----------
function wait(rec, done, anyAck){ const t0 = Date.now(); const iv = setInterval(() => {
  if (!rec || FINAL.includes(rec.st) || (anyAck && (rec.st === "running" || rec.st === "awaiting_telegram_approval")) || Date.now() - t0 > (anyAck ? 12e3 : 60e3)){
    clearInterval(iv); done(rec); } }, 250); }
function load(fresh){ if (M.busy) return; M.busy = true; M.err = ""; M.tried = Date.now(); draw();
  Promise.resolve(HQ.ask({t: "read", q: "mail"}, fresh)).then(rec => {
    if (!rec){ M.busy = false; M.err = "locked"; draw(); return; }
    wait(rec, r => { M.busy = false; if (r.st === "completed" && r.result && Array.isArray(r.result.rows)){ M.rec = r; M.at = Date.now(); const own = !rows().some(x => x.id === M.open); for (const k in M.th) if (!(own && k === M.open) && (fresh || M.th[k].st !== "ok")) delete M.th[k]; firstSeen();
        const o = M.open && rows().find(x => x.id === M.open); if (o && !o.msgs) setTimeout(() => loadThread(o.id), 0); }
      else M.err = r.st === "completed" ? (r.result && r.result.lines && r.result.lines[0]) || "No mail came back." : "slow"; draw(); tellOffice(); }); },
    () => { M.busy = false; M.err = "slow"; draw(); }); }
function loadThread(id, fresh){ if (M.th[id] && M.th[id].st !== "failed") return; M.th[id] = {st: "sending"}; draw();
  Promise.resolve(HQ.ask({t: "read", q: "mail", tid: id}, fresh)).then(rec => { if (!rec){ M.th[id] = {st: "failed"}; draw(); return; }
    wait(rec, r => { const t = r.st === "completed" && r.result && r.result.thread; M.th[id] = t ? {st: "ok", t} : {st: "failed", none: r.st === "completed"};
      if (t && isLink(id) && t.id){ t.more = Array.isArray(r.result.more) ? r.result.more : []; M.th[t.id] = {st: "ok", t}; if (M.open === id) M.open = t.id; }   // from here on it's that conversation
      draw(); }); }, () => { M.th[id] = {st: "failed"}; draw(); }); }
function tellOffice(){ try { if (HQ.office && HQ.office.mail) HQ.office.mail(); } catch(e){} try { if (HQ.v2 && HQ.v2.redraw) HQ.v2.redraw(); } catch(e){} }
function warm(){ if (document.visibilityState === "hidden" || M.busy || Date.now() - M.at < 90e3) return; if (M.err && Date.now() - (M.tried || 0) < 60e3) return; load(M.at > 0); }

// ---------- the sheet ----------
function sheet(){ let el = $("#mi-sheet"); if (el) return el;
  const css = document.createElement("style"); css.textContent = `
#mi-sheet{position:fixed;inset:0;z-index:70;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.72)}
#mi-sheet[hidden]{display:none}
#mi-sheet .mi-p{position:relative;width:min(980px,100%);height:min(92vh,880px);background:#13151A;border:1px solid #242731;border-bottom:0;border-radius:16px 16px 0 0;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto auto minmax(0,1fr);overflow:hidden;color:var(--ink,#F3F5F8);
  padding-bottom:var(--sb,0px)}
@media (min-width:760px){ #mi-sheet{align-items:center;padding:24px} #mi-sheet .mi-p{border-radius:16px;border-bottom:1px solid #242731;height:min(86vh,860px)} }
.mi-h{display:flex;align-items:center;gap:8px;padding:14px 16px 6px;min-width:0} .mi-h h2{min-width:0;white-space:nowrap}
.mi-h h2{margin:0;font-size:18px;font-weight:700;letter-spacing:-.01em;display:flex;align-items:center;gap:8px}
.mi-h h2 svg{width:20px;height:20px;color:#BE383E}
.mi-h .mi-sp{flex:1}
.mi-b{min-width:44px;height:38px;border-radius:8px;background:#1A1D24;border:1px solid #2F3340;color:inherit;font:inherit;font-size:13px;font-weight:600;padding:0 12px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none}
@media (max-width:420px){ .mi-h .mi-b{padding:0 9px;font-size:12.5px;height:36px} .mi-h h2{font-size:16px} }
.mi-b:hover{border-color:#444a5c} .mi-b[disabled]{opacity:.5;cursor:default} .mi-x{font-size:20px;padding:0}
.mi-sum{padding:0 16px 10px;color:var(--ink2,#C9CED8);font-size:13px;line-height:1.4}
.mi-sum small{color:var(--mut,#9CA3B2);font-size:12px;margin-left:6px}
.mi-f{display:flex;gap:6px;overflow-x:auto;padding:0 16px 10px;scrollbar-width:none;align-items:center;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 32px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 32px),transparent)}
.mi-f::-webkit-scrollbar{display:none}
.mi-f button{flex:none;height:32px;padding:0 11px;border-radius:8px;background:#1A1D24;border:1px solid #242731;color:var(--mut,#9CA3B2);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap}
.mi-f button[aria-pressed=true]{background:#20242D;border-color:#2F3340;color:#F3F5F8}
.mi-f button i{font-style:normal;margin-left:5px;opacity:.75;font-variant-numeric:tabular-nums}
.mi-f select{flex:none;height:32px;border-radius:8px;background:#1A1D24;border:1px solid #242731;color:var(--ink2,#C9CED8);font:inherit;font-size:12.5px;padding:0 10px}
.mi-m{display:grid;grid-template-columns:minmax(0,1fr);min-height:0;min-width:0;border-top:1px solid #242731}
@media (min-width:900px){ .mi-m{grid-template-columns:minmax(300px,380px) minmax(0,1fr)} .mi-m .mi-l{border-right:1px solid #242731} .mi-back{display:none!important} }
.mi-l{overflow:auto;min-height:0;overscroll-behavior:contain}
.mi-l ul{list-style:none;margin:0;padding:4px 0}
.mi-l li button{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:2px 10px;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #242731;color:inherit;font:inherit;padding:11px 16px;cursor:pointer}
.mi-l li button:hover,.mi-l li button[aria-current=true]{background:#1A1D24}
.mi-av{grid-row:span 3;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:750;font-size:14px;color:#0C0D10;margin-top:2px}
.mi-who{font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;align-items:center;gap:6px}
.mi-who em{font-style:normal;font-weight:500;color:var(--mut,#9CA3B2);font-size:12px;overflow:hidden;text-overflow:ellipsis}
.mi-t{color:var(--mut,#9CA3B2);font-size:12px;white-space:nowrap;text-align:right}
.mi-s{grid-column:2 / span 2;font-size:13px;color:var(--ink2,#C9CED8);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mi-n{grid-column:2 / span 2;font-size:12.5px;color:var(--mut,#9CA3B2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;gap:6px;align-items:center}
.mi-n span{overflow:hidden;text-overflow:ellipsis}
.mi-pill{flex:none;font-size:12px;font-weight:600;padding:2px 7px;border-radius:5px;background:#1A1D24;border:1px solid #2F3340;color:var(--ink2,#C9CED8);white-space:nowrap}
.mi-pill[data-st=replied],.mi-pill[data-st=inbound]{background:rgba(16,185,129,.14);border-color:rgba(16,185,129,.35);color:#6ee7b7}
.mi-pill[data-st=waiting]{background:rgba(245,158,11,.14);border-color:rgba(245,158,11,.35);color:#fcd34d}
.mi-pill[data-st=bounced]{background:rgba(190,56,62,.14);border-color:rgba(190,56,62,.42);color:#fca5a5}
.mi-pill.turn{background:rgba(245,158,11,.14);border-color:rgba(245,158,11,.35);color:#fcd34d}
.mi-dot{width:7px;height:7px;border-radius:50%;background:#BE383E;flex:none}
.mi-v{overflow:auto;min-height:0;overscroll-behavior:contain;display:flex;flex-direction:column}
.mi-v[hidden]{display:none}
@media (max-width:899px){ .mi-m.th .mi-l{display:none} .mi-m:not(.th) .mi-v{display:none} }
.mi-vh{position:sticky;top:0;background:#13151A;border-bottom:1px solid #242731;padding:10px 16px;display:flex;gap:10px;align-items:flex-start;z-index:1}
.mi-vh div{flex:1;min-width:0} .mi-vh h3{margin:2px 0 3px;font-size:15.5px;line-height:1.3;overflow-wrap:anywhere}
.mi-vh p{margin:0;font-size:12.5px;color:var(--mut,#9CA3B2);display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.mi-msgs{padding:14px 16px 20px;display:flex;flex-direction:column;gap:12px}
.mi-g{max-width:86%;display:flex;flex-direction:column;gap:3px}
.mi-g.us{align-self:flex-end;align-items:flex-end} .mi-g.them{align-self:flex-start}
.mi-g header{font-size:12px;color:var(--mut,#9CA3B2)} .mi-g header b{color:var(--ink2,#C9CED8);font-weight:600}
.mi-g .bub{white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;line-height:1.45;padding:10px 13px;border-radius:12px}
.mi-g.them .bub{background:#1A1D24;border:1px solid #242731;border-top-left-radius:4px}
.mi-g.us .bub{background:#20242D;border:1px solid #2F3340;border-top-right-radius:4px}
.mi-sys{align-self:center;font-size:12px;color:var(--mut,#9CA3B2);background:#1A1D24;border:1px dashed #2F3340;border-radius:999px;padding:4px 12px;text-align:center}
.mi-sys.bounce{color:#fca5a5;border-color:rgba(190,56,62,.42)}
.mi-foot{margin-top:auto;padding:12px 16px 16px;border-top:1px solid #242731;background:#13151A;display:grid;gap:8px;font-size:12.5px;color:var(--mut,#9CA3B2)}
.mi-foot p{margin:0} .mi-foot textarea{width:100%;min-height:74px;resize:vertical;border-radius:8px;border:1px solid #2F3340;background:#0C0D10;color:#F3F5F8;font:inherit;font-size:16px;padding:9px 11px;line-height:1.4}
.mi-foot textarea:focus-visible{outline:2px solid #38BDF8;outline-offset:1px}
.mi-foot-bar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.mi-foot .mi-send{background:#BE383E;border-color:#BE383E;color:#fff;font-weight:600}
.mi-foot .mi-send:hover{background:#D34148;border-color:#D34148}
.mi-reply-st{font-size:12.5px;color:#C9CED8} .mi-reply-st.ok{color:#10B981} .mi-reply-st.warn{color:#F59E0B}
.mi-empty{padding:40px 22px;text-align:center;color:var(--mut,#9CA3B2);font-size:14px;line-height:1.5}
.mi-empty b{display:block;color:var(--ink,#F3F5F8);font-size:15.5px;margin-bottom:4px}
.mi-pick{margin:auto;padding:40px 24px;text-align:center;color:var(--mut,#9CA3B2);font-size:13.5px}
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
  el.addEventListener("click", onClick);
  el.addEventListener("input", e => { if (e.target.matches("[data-mi-reply-input]") && M.open) M.drafts[M.open] = e.target.value; });
  el.addEventListener("change", e => { if (e.target.matches("[data-mi-tag]")){ M.tag = e.target.value; draw(); } });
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
  if (!R){ list.innerHTML = M.err === "locked" ? `<div class="mi-empty"><b>HQ is locked in this browser</b>Open HQ from your home screen icon or your private link to read mail here.<p>${gmailBtn("")}</p></div>`
      : M.err && M.err !== "slow" ? `<div class="mi-empty"><b>No mail yet</b>${esc(M.err)}</div>`
      : M.err ? `<div class="mi-empty"><b>Vesper didn't answer in time</b>Try Refresh in a minute.</div>` : `<div class="mi-empty">Checking the inbox…</div>`;
    const one = !!M.open && M.err !== "locked"; m.classList.toggle("th", one); $(".mi-v", el).innerHTML = one ? thread(M.open) : ""; return; }   // an alert's email doesn't wait for the list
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
  if (!r && !t && th && th.st === "failed" && isLink(id)) return `<div class="mi-pick">${th.none ? "This email isn't in HQ yet. It can take a few minutes to arrive." : "Couldn't load this email."}<p><button type="button" class="mi-b" data-mi-retry="${esc(id)}">Try again</button> ${gmailBtn("")}</p></div>`;
  if (!r && !t && th) return `<div class="mi-pick">${th.st === "failed" ? `Couldn't load this thread. <button type="button" class="mi-b" data-mi-retry="${esc(id)}">Try again</button>` : "Loading the email…"}</div>`;
  if (!r && !t) return `<div class="mi-pick">That conversation isn't in the list any more.</div>`;
  const head = r || t;
  const msgs = t ? t.msgs.map(m => m.k === "us" || m.k === "them" ? `<div class="mi-g ${m.k}"><header><b>${esc(m.k === "us" ? "We wrote" : m.by)}</b> · ${esc(stamp(m.ts))}</header><div class="bub">${esc(m.t)}</div></div>`
      : `<div class="mi-sys${m.k === "bounce" ? " bounce" : ""}">${esc(m.t)} · ${esc(ago(m.ts))}</div>`).join("")
    : th && th.st === "failed" ? `<div class="mi-pick">Couldn't load this thread. <button type="button" class="mi-b" data-mi-retry="${esc(id)}">Try again</button></div>` : `<div class="mi-pick">Loading the thread…</div>`;
  const draft = M.drafts[id] || "", busy = !!M.sending[id], rm = M.replyMsg[id] || null;
  return `<div class="mi-vh"><button type="button" class="mi-b mi-back" data-mi-back aria-label="Back to the list">‹</button><div><h3>${esc(head.s)}</h3>
      <p>${esc(head.who)}${head.dom ? " · " + esc(head.dom) : ""} ${head.turn ? '<b class="mi-pill turn">Your turn</b>' : `<b class="mi-pill" data-st="${esc(head.st)}">${esc(ST[head.st] || head.st)}</b>`}${head.tag ? ` <b class="mi-pill">${esc(head.tag)}</b>` : ""}</p></div></div>
    <div class="mi-msgs">${msgs}${t && t.more && t.more.length ? `<div class="mi-sys">Also new</div>${t.more.map(x => `<button type="button" class="mi-b" data-mi-open="${esc(x.id)}">${esc(x.who)}: ${esc(x.s)}</button>`).join("")}` : ""}</div>
    ${t && t.ro ? `<div class="mi-foot"><p>This came from a help desk, so answer it from Gmail.</p><p>${gmailBtn(t.gm)}</p></div>` : canReply() ? `<div class="mi-foot">
      <textarea data-mi-reply-input rows="3" maxlength="1000" placeholder="Write your reply" aria-label="Your reply"${busy ? " disabled" : ""}>${esc(draft)}</textarea>
      <div class="mi-foot-bar">
        <span class="mi-reply-st${rm ? " " + esc(rm.tone) : ""}" role="status" aria-live="polite">${esc(rm ? rm.text : "Goes to Approvals first. It sends from hello@milesetapp.com after your passcode.")}</span>
        <button type="button" class="mi-b mi-send" data-mi-send="${esc(id)}"${busy ? " disabled" : ""}>${busy ? "Sending to Approvals" : "Send for approval"}</button>
      </div>
    </div>` : `<div class="mi-foot"><p>Replying from HQ turns on with Vesper's next upgrade. Until then, ask Duet or Vesper to draft the answer.</p></div>`}`; }
const canReply = () => !!(HQ.v2 && HQ.v2.can && HQ.v2.can("reply"));

async function sendReply(id){
  if (M.sending[id] || !canReply()) return;
  if (navigator.onLine === false){ M.replyMsg[id] = {tone: "warn", text: "You're offline. Try again when you're back."}; draw(); return; }
  const r = rows().find(x => x.id === id) || (M.th[id] && M.th[id].t);
  if (!r) return;
  const inp = $("#mi-sheet [data-mi-reply-input]");
  const text = String((inp ? inp.value : M.drafts[id]) || "").trim();
  if (!text){ M.replyMsg[id] = {tone: "warn", text: "Type your reply first."}; draw(); if (inp) inp.focus(); return; }
  M.drafts[id] = text; M.sending[id] = true; M.replyMsg[id] = {tone: "", text: "Sending it to Approvals"}; draw();
  const rec = await HQ.send({t: "reply", id, who: r.who || "", text}, "Reply to " + (r.who || "this person"));
  if (rec){
    rec.mem = true;
    if (rec.cmd) rec.cmd = {command_id: rec.id, id: rec.id, ts: rec.at, origin: "hq", t: "reply", target: id};
    if (HQ.ls && HQ.S) HQ.ls.set("hq-out", (HQ.S.out || []).filter(x => !x.mem).map(x => ({...x, env: x.st === "offline" ? x.env : undefined})));
  }
  if (!rec || rec.st === "failed" || rec.st === "rejected" || rec.st === "locked" || rec.st === "manual" || rec.st === "offline"){
    M.sending[id] = false;
    M.replyMsg[id] = {tone: "warn", text: (rec && rec.say) || "That didn't reach Vesper. Nothing was sent."};
    draw(); return;
  }
  wait(rec, done => {
    M.sending[id] = false;
    if (done && (done.st === "completed" || done.st === "running" || done.st === "awaiting_telegram_approval" || done.st === "queued")){
      delete M.drafts[id];
      M.replyMsg[id] = {tone: "ok", text: done.say || "It's on Approvals. Approve it there with your passcode to send it."};
      if (HQ.v2 && HQ.v2.refreshApprovals) HQ.v2.refreshApprovals();
    } else {
      M.replyMsg[id] = {tone: "warn", text: (done && done.say) || "Vesper didn't take that reply. Nothing was sent."};
    }
    draw();
  }, true);
}

function openThread(id){ const r = rows().find(x => x.id === id); M.open = id; if (r){ delete seen[id]; seen[id] = Math.max(r.lp || 0, r.ts || 0); saveSeen(); }
  if (!r || !r.msgs) loadThread(id);
  draw(); tellOffice(); const v = $("#mi-sheet .mi-v"); if (v) v.scrollTop = 0; const b = $("#mi-sheet [data-mi-back]"); if (b && b.offsetParent) b.focus({preventScroll: true}); }
function onClick(e){ const t = e.target, el = $("#mi-sheet");
  if (t === el || t.closest("[data-mi-close]")){ close(); return; }
  if (t.closest("[data-mi-refresh]")){ load(true); return; }
  const f = t.closest("[data-mi-f]"); if (f){ M.f = f.dataset.miF; M.open = ""; draw(); return; }
  const o = t.closest("[data-mi-open]"); if (o){ openThread(o.dataset.miOpen); return; }
  const rt = t.closest("[data-mi-retry]"); if (rt){ delete M.th[rt.dataset.miRetry]; loadThread(rt.dataset.miRetry, true); return; }
  const sn = t.closest("[data-mi-send]"); if (sn){ sendReply(sn.dataset.miSend); return; }
  if (t.closest("[data-mi-back]")){ const id = M.open; M.open = ""; draw(); const b = id && $(`#mi-sheet [data-mi-open="${CSS.escape(id)}"]`); if (b) b.focus({preventScroll: true}); } }
function onKey(e){ if (e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); if (M.open && innerWidth < 900){ M.open = ""; draw(); } else close(); return; }
  if (e.key !== "Tab") return; const f = [...$("#mi-sheet").querySelectorAll("button:not([disabled]),a[href]:not([hidden]),select,textarea:not([disabled])")].filter(x => x.offsetParent);
  if (!f.length) return; const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0){ e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1){ e.preventDefault(); f[0].focus(); } }

function open(from){ const el = sheet(); M.ret = from || document.activeElement; el.hidden = false; document.documentElement.classList.add("mi-lock");
  if (!res() || Date.now() - M.at > 30e3) load(!!res()); draw(); }
function close(){ const el = $("#mi-sheet"); if (!el || el.hidden) return; el.hidden = true; document.documentElement.classList.remove("mi-lock");
  const b = M.ret; if (b && b.isConnected && b.focus) b.focus({preventScroll: true}); }

// ---------- a phone alert's link ----------
function fromAlert(o){ const m = /^mail:([a-f0-9]{16})$/.exec(o || ""); if (!m) return; const id = "k" + m[1]; delete M.th[id]; M.open = id; open(); loadThread(id); }
addEventListener("hashchange", () => fromAlert((location.hash.match(/(?:^#|&)open=([A-Za-z0-9:_-]{1,60})/) || [])[1]));

HQ.inbox = {open, close, isOpen: () => { const el = $("#mi-sheet"); return !!el && !el.hidden; }, warm, load,
  badge: () => ({n: rows().filter(isNew).length, turn: (res() || {}).turn || 0, ready: !!res(), replies: rows().filter(real).length}),
  filter: f => { M.f = f; M.open = ""; draw(); }, thread: id => openThread(id), all: () => rows().map(brief), rows: () => shown().map(brief)};
fromAlert(HQ.OPEN);
function brief(r){ return {id: r.id, who: r.who, dom: r.dom, s: r.s, ts: r.ts, st: r.st, turn: r.turn, tag: r.tag, isNew: isNew(r)}; }
})();
