"use strict";
/* HQ live board (Dec 1, Matthew: "would it be beneficial to have a spot in hq that shows the tunnel of all the
   workers/vesper/stark and evrything runing in my business ... i feel like theres so much going on but i cant really see
   it", then "build it but make it smooth and steady and live, it shouldnt be confusing").
   One card at the top of the Office tab:
   - the business flow: people find us > join > first workout > keep training, with today's agent jobs at the stage each helps
   - three lanes: Running now, Waiting on you, Done today
   - your team: tap anyone (Claude Duet, Vesper, Stark, the Mac, each worker) for what they did today, their next run and
     anything that failed.
   Data: Vesper's minute heartbeat carries the shared activity feed (the one read_recent_events reads) and the workers
   mid-run (vesper-relay hqfloor._board_tel); Approvals' waiting list; the office desks; /api/hq-state counts.
   Steady by design: the card is built once, then patched in place. Rows are keyed, so a new one fades in, a finished
   one fades out and the rest glide to their new place; numbers count to their new value; nothing is ever redrawn
   wholesale, so nothing jumps or flickers. Old data is said out loud and dimmed. Read-only: nothing here sends,
   approves or changes anything. */
(() => {
const {S, plain, ago, when} = HQ;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const cut = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const toMs = t => t == null || t === "" ? NaN : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
const now = () => Date.now() + (S.telSkew || 0);
const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const plural = (n, one, many) => n + " " + (n === 1 ? one : many || one + "s");
const AG = {duet: ["Claude Duet", "CD"], vesper: ["Vesper", "V"], stark: ["Stark", "S"], mac: ["Mac", "M"]};
const name = id => { const k = C && C.desks.find(d => d.id === id); return k ? k.name : AG[id] ? AG[id][0] : nameRaw(id); };
const nameRaw = id => HQ.ROLE[id] || String(id || "").replace(/[-_]/g, " ").replace(/^\w/, c => c.toUpperCase());
const init = id => AG[id] ? AG[id][1] : name(id).replace(/[^A-Za-z ]/g, " ").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
// one plain line from whatever an agent wrote: no leading emoji, "Claude Code:" prefixes, emails, raw dates or snake_case
const tidy = s => plain(String(s || "").replace(/^[^A-Za-z0-9#$"(]+/u, "").replace(/^Claude Code:\s*/i, "").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "someone")
  .replace(/\b(\d{4})-(\d\d)-(\d\d)(?:T[\d:.]+Z?)?\b/g, (m, y, mo, d) => new Date(+y, +mo - 1, +d).toLocaleDateString([], {month: "short", day: "numeric"})).replace(/_/g, " ")) || "Update";
const BAD = /\b(fail(ed|ure)?|error|crash(ed)?|stuck|didn'?t (finish|run)|timed out|red)\b/i;

// which stage of the business a job helps (first match wins; jobs that help none, like code checks, stay off the flow)
const STAGES = [
  {id: "visits", label: "People find us", unit: "site visits · 7 days", re: /\b(post(s|ed)?|reels?|instagram|ig|facebook|fb|tiktok|run ?clubs?|seo|google|search|meta|ads?|boost|windsor|social|content|graphics|carousel|clarity|domain)\b/i},
  {id: "join", label: "They join", unit: "sign-ups · 7 days", re: /\b(outreach|invites?|ambassadors?|sign ?-?ups?|founding|referrals?|tracker|follow-?ups?|prospects?|emails? sent)\b/i},
  {id: "first", label: "First workout", unit: "members who've trained", re: /\b(day ?1|day one|first workout|onboarding|setup|plan builder|build-your-week|goal box|calculator|calc)\b/i},
  {id: "keep", label: "Keep training", unit: "active this week", re: /\b(recap|retention|stalled|nudges?|member emails?|power users?|weekly email|day ?7|streak|keep-mileage|pause plan)\b/i}];
const stageOf = e => { const t = e.cat + " " + e.text; for (const s of [STAGES[1], STAGES[2], STAGES[3], STAGES[0]]) if (s.re.test(t)) return s.id; return ""; };

const UI = {more: false, stage: "", sheet: "", lastFocus: null};
let C = null;      // the latest context from v2 (its model, desks, approvals)

// ---------- the model the board draws ----------
function events(){ const out = [], tel = S.tel || {}, t0 = now() - 864e5;
  for (const e of Array.isArray(tel.ev) ? tel.ev : []){ const at = toMs(e[0]); if (!(at > t0)) continue;
    out.push({key: "e" + e[0] + e[1] + String(e[3] || "").slice(0, 24), at, agent: String(e[1] || "vesper"), cat: String(e[2] || ""), text: tidy(e[3]), bad: BAD.test(e[2] + " " + e[3]) && !/\bnot (the app|a failure)\b/i.test(e[3])}); }
  for (const f of (C.M.m.feed || [])){ const at = toMs(f[0]); if (!(at > t0)) continue;        // Vesper's own worker runs
    out.push({key: "f" + f[0] + f[1], at, agent: String(f[1] || "vesper"), cat: "run", text: tidy(f[3] || f[2]) , bad: f[2] === "failed"}); }
  return out.sort((a, b) => b.at - a.at); }

function freshness(){ const a = C.relayAge;
  if (!HQ.keyStr()) return {h: "off", say: "Locked", stale: true};
  if (a == null) return {h: "off", say: "Waiting for Vesper's first heartbeat", stale: true};
  if (a <= 150) return {h: "ok", say: "Live · updated " + (a < 60 ? Math.max(1, Math.round(a)) + "s" : Math.round(a / 60) + " min") + " ago", live: true};
  if (a <= 900) return {h: "warn", say: "Updated " + Math.round(a / 60) + " min ago", stale: false};
  return {h: "bad", say: "Not live · last update " + ago(now() - a * 1000), stale: true}; }

function running(E){ const out = [], seen = new Set(), t = now();
  for (const k of C.desks){ if (k.st !== "work" || k.id === "vesper") continue;
    let text = k.line || "Working";
    if (k.id === "duet"){ const e = E.find(x => x.agent === "duet"); text = e ? e.text : "Working on your requests"; }
    out.push({key: "r" + k.id, agent: k.id, tone: "work", title: name(k.id), text: cut(text.replace(/^Now:\s*/, ""), 120), time: k.id === "duet" && E.find(x => x.agent === "duet") ? ago(E.find(x => x.agent === "duet").at) : ""}); seen.add(k.id); }
  for (const r of (S.tel && Array.isArray(S.tel.run) ? S.tel.run : [])){ if (seen.has(r[0])) continue; seen.add(r[0]);
    out.push({key: "r" + r[0], agent: r[0], tone: "work", title: name(r[0]), text: C.JOB[r[0]] || "On a run", time: "started " + ago(toMs(r[1]))}); }
  for (const id of ["stark", "mac"]){ if (seen.has(id)) continue; const e = E.find(x => x.agent === id && !x.bad && t - x.at < 10 * 60e3);
    if (e){ seen.add(id); out.push({key: "r" + id, agent: id, tone: "work", title: name(id), text: cut(e.text, 120), time: ago(e.at)}); } }
  let next = null;
  for (const d of Object.values(C.M.m.desks || {})){ const n = toMs(d.next); if (n > t && !/^[por]$/.test(d.s) && !d.drill && (!next || n < next.at)) next = {at: n, id: d.id}; }
  return {list: out, next: next ? "Next up: " + name(next.id) + " at " + when(next.at) : ""}; }

function waiting(){ const out = [], nums = new Set();
  if (C.waiting){ for (const it of C.waiting){ if (it.n) nums.add(it.kind + ":" + it.n);
    const kind = it.kind === "install" ? "Vesper upgrade" : it.kind === "ship" ? "App change" : "Vesper is asking";
    out.push({key: "w" + it.id, go: "approvals", tone: it.own_tap ? "wait2" : "wait", title: kind + (it.n ? " #" + it.n : ""), text: cut(tidy(it.title || it.what), 120), time: "waiting " + ago(toMs(it.at)).replace(/ ago$/, "")}); } }
  for (const g of C.gate){ if (g.n && (nums.has("ship:" + g.n) || nums.has("install:" + g.n))) continue; if (C.waiting && (g.kind === "pr" || g.kind === "upgrade")) continue;
    const kind = {pr: "App change", upgrade: "Vesper upgrade", email: "Email", spend: "Spend", server: "Server change"}[g.kind] || "Decision";
    out.push({key: "g" + g.key, go: "approvals", tone: "wait", title: kind + (g.n ? " #" + g.n : ""), text: cut(g.title || g.why, 120), time: ""}); }
  return out; }

function flow(E){ const hs = C.M.hs || {}, v = hs.visits || {}, a = hs.activation || {}, m = hs.members || {}, sg = hs.signups || {};
  const val = {visits: v.site_7d, join: sg.d7, first: a.first_workout, keep: m.active_d7};
  const today = E.filter(e => e.at >= midnight());
  return STAGES.map(s => ({...s, n: val[s.id] == null ? null : +val[s.id], jobs: today.filter(e => stageOf(e) === s.id)})); }

// a fixed order (front office, computers, then workers A to Z) so nobody hops around when their status changes
function team(E){ const ROOM = {front: 0, devices: 1, team: 2};
  return C.desks.filter(k => k.st !== "retired").map(k => ({...k, fails: E.filter(e => e.agent === k.id && e.bad && e.at >= midnight()).length}))
    .sort((a, b) => (ROOM[a.room] - ROOM[b.room]) || (a.room === "team" ? a.name.localeCompare(b.name) : 0)); }

// ---------- steady drawing ----------
const raf2 = f => requestAnimationFrame(() => requestAnimationFrame(f));
/** Keyed patch of a list: new rows fade in, gone rows fade out and fold away, moved rows glide (FLIP). */
function patch(ul, items, row){ const old = new Map(), first = new Map();
  for (const el of ul.children) if (!el.dataset.leaving){ old.set(el.dataset.key, el); first.set(el.dataset.key, el.getBoundingClientRect().top); }
  let prev = null;
  for (const it of items){ let el = old.get(it.key); const h = row(it);
    if (el){ old.delete(it.key); if (el._h !== h){ el.innerHTML = h; el._h = h; } }
    else { el = document.createElement("li"); el.dataset.key = it.key; el.innerHTML = h; el._h = h; el.className = "bi" + (calm.matches || !ul._ready ? "" : " enter"); if (!calm.matches && ul._ready) raf2(() => el.classList.remove("enter")); }
    for (const k of ["tone", "agent", "go"]) { if (it[k]) el.dataset[k] = it[k]; else delete el.dataset[k]; }
    if (it.agent || it.go){ el.tabIndex = 0; el.setAttribute("role", "button"); } else { el.removeAttribute("tabindex"); el.removeAttribute("role"); }
    const want = prev ? prev.nextSibling : ul.firstChild; if (el !== want) ul.insertBefore(el, want); prev = el; }
  for (const el of old.values()){ el.dataset.leaving = 1;
    if (calm.matches || !ul._ready){ el.remove(); continue; }
    el.style.height = el.offsetHeight + "px"; el.classList.add("leave"); el.offsetHeight;      // eslint-disable-line no-unused-expressions
    el.style.height = "0px"; setTimeout(() => el.remove(), 420); }
  if (!calm.matches && ul._ready) for (const el of ul.children){ const f = first.get(el.dataset.key); if (f == null || el.dataset.leaving) continue;
    const dy = f - el.getBoundingClientRect().top; if (Math.abs(dy) < 1) continue;
    el.style.transition = "none"; el.style.transform = `translateY(${dy}px)`; raf2(() => { el.style.transition = ""; el.style.transform = ""; }); }
  ul._ready = true; }
/** A number that counts to its new value instead of snapping. */
function count(el, v){ const to = v == null || !isFinite(v) ? null : +v;
  if (to == null){ el.textContent = "–"; el._v = null; return; }
  const from = el._v; el._v = to; if (from == null || from === to || calm.matches){ el.textContent = to.toLocaleString(); return; }
  const t0 = performance.now(), D = 700, step = t => { const p = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - p, 3);
    if (el._v !== to) return; el.textContent = Math.round(from + (to - from) * e).toLocaleString(); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step); }
const setText = (el, s) => { if (el && el.textContent !== s) el.textContent = s; };
const setAttr = (el, k, v) => { if (!el) return; if (v == null || v === false) { if (el.hasAttribute(k)) el.removeAttribute(k); } else if (el.getAttribute(k) !== String(v)) el.setAttribute(k, v); };

const rowHTML = it => `<span class="av" aria-hidden="true">${esc(it.agent ? init(it.agent) : "!")}</span><span class="bt"><b>${esc(it.title)}</b><span>${esc(it.text)}</span></span>${it.time ? `<time>${esc(it.time)}</time>` : ""}`;
const chipHTML = k => `<i class="dot" data-h="${esc(k.dh)}"></i><b>${esc(k.name)}</b><span>${esc(k.word)}</span>${k.fails ? `<em class="pill" data-h="warn">${esc(k.fails)}</em>` : ""}`;

// The day sheet makes itself, so "Open" works on pages without the live board.
function sheetShell(){
  if (!$("#lb-sheet")){ const sh = document.createElement("div"); sh.id = "lb-sheet"; sh.hidden = true;
    sh.innerHTML = `<div class="lbs-bg" data-lb-close></div><div class="lbs" role="dialog" aria-modal="true" aria-labelledby="lbs-name"><div class="lbs-h"><span class="av lg" aria-hidden="true"></span><div><b id="lbs-name"></b><span class="lbs-job"></span></div><button type="button" class="lbs-x" data-lb-close aria-label="Close">×</button></div>
      <div class="lbs-st"></div><div class="lbs-fail"></div><h3>Today</h3><ul class="bl" data-list="sheet"></ul><p class="l0 lbs-0">Nothing logged today yet.</p></div>`;
    document.body.appendChild(sh); } }

function shell(host){
  host.innerHTML = `<section class="card" id="live" aria-label="Live board">
    <div class="lv-h"><h2>Live board</h2><span class="lv-st" data-h="off" role="status" aria-live="polite"><i class="dot"></i><span class="lv-say"></span></span></div>
    <p class="sub">Everything running in Mileset right now. Tap any stage, row or teammate to see more.</p>
    <div class="flow" role="list">${STAGES.map(s => `<button type="button" class="stage" role="listitem" data-stage="${s.id}" aria-expanded="false"><span class="sl">${esc(s.label)}</span><b class="num" data-n></b><span class="su">${esc(s.unit)}</span><span class="sj"></span></button>`).join("")}</div>
    <div class="sjobs" aria-live="polite"><div><p class="sjh"></p><ul class="bl" data-list="stage"></ul></div></div>
    <div class="lanes">
      <div class="lane" data-lane="run"><h3>Running now <span class="cnt num"></span></h3><ul class="bl" data-list="run"></ul><p class="l0"></p><p class="lnext"></p></div>
      <div class="lane" data-lane="wait"><h3>Waiting on you <span class="cnt num"></span></h3><ul class="bl" data-list="wait"></ul><p class="l0"></p><button type="button" class="lgo" data-lb-go="approvals">Open Approvals</button></div>
      <div class="lane" data-lane="done"><h3>Done today <span class="cnt num"></span></h3><ul class="bl" data-list="done"></ul><p class="l0"></p><button type="button" class="lgo" data-lb-more></button></div>
    </div>
    <h3 class="tm">Your team</h3><ul class="chips" data-list="team" aria-label="Tap someone for their day"></ul>
  </section>`;
  sheetShell();
  host.dataset.built = "1"; }

function draw(host, ctx){ if (!host) return; C = ctx; if (!host.dataset.built) shell(host);
  const E = events(), F = freshness(), root = $("#live", host);
  root.classList.toggle("stale", !!F.stale && !!HQ.keyStr());
  const st = $(".lv-st", root); setAttr(st, "data-h", F.h); st.classList.toggle("on", !!F.live); setText($(".lv-say", root), F.say);
  // flow
  const FL = flow(E);
  for (const s of FL){ const b = $(`.stage[data-stage="${s.id}"]`, root); count($("[data-n]", b), s.n);
    setText($(".sj", b), s.jobs.length ? plural(s.jobs.length, "job") + " today" : "No jobs yet today"); b.classList.toggle("has", !!s.jobs.length);
    setAttr(b, "aria-expanded", String(UI.stage === s.id)); b.classList.toggle("open", UI.stage === s.id); }
  const sel = FL.find(s => s.id === UI.stage), sj = $(".sjobs", root); sj.classList.toggle("open", !!sel);
  if (sel){ setText($(".sjh", sj), sel.jobs.length ? "Today's work that helps " + sel.label.toLowerCase() : "Nothing today has worked on " + sel.label.toLowerCase() + " yet.");
    patch($("[data-list=stage]", sj), sel.jobs.slice(0, 8).map(e => ({key: e.key, agent: e.agent, tone: e.bad ? "bad" : "ok", title: name(e.agent), text: cut(e.text, 120), time: ago(e.at)})), rowHTML); }
  // lanes
  const R = running(E), W = waiting(), D = E.filter(e => e.at >= midnight()), lane = id => $(`[data-lane="${id}"]`, root);
  patch($("[data-list=run]", root), R.list, rowHTML); setText($(".cnt", lane("run")), R.list.length ? String(R.list.length) : "");
  setText($(".l0", lane("run")), R.list.length ? "" : "Nobody is mid-job this minute."); setText($(".lnext", lane("run")), R.next);
  patch($("[data-list=wait]", root), W.slice(0, 5), rowHTML); setText($(".cnt", lane("wait")), W.length ? String(W.length) : "");
  setText($(".l0", lane("wait")), W.length ? (W.length > 5 ? plural(W.length - 5, "more") + " in Approvals." : "") : C.waiting || C.gate ? "Nothing needs you right now." : "");
  $("[data-lb-go]", lane("wait")).hidden = !W.length;
  const show = UI.more ? D.slice(0, 40) : D.slice(0, 6);
  patch($("[data-list=done]", root), show.map(e => ({key: e.key, agent: e.agent, tone: e.bad ? "bad" : "ok", title: name(e.agent), text: cut(e.text, 140), time: ago(e.at)})), rowHTML);
  setText($(".cnt", lane("done")), D.length ? String(D.length) : "");
  const noFeed = !(S.tel && Array.isArray(S.tel.ev));
  setText($(".l0", lane("done")), D.length ? (noFeed ? "Workers only for now: the rest of the team shows here once Vesper's live board update installs." : "") : noFeed ? "Shows here once Vesper's live board update installs." : "Nothing finished yet today.");
  const mb = $("[data-lb-more]", lane("done")); mb.hidden = D.length <= 6; setText(mb, UI.more ? "Show fewer" : "Show all " + D.length);
  // team
  const T = team(E).map(k => ({...k, key: "t" + k.id, agent: k.id, dh: {work: "brand", stuck: "warn", warn: "warn", idle: "ok"}[k.st] || "off", word: k.label}));
  patch($("[data-list=team]", root), T, chipHTML);
  if (UI.sheet) sheet(UI.sheet, E); }

function sheet(id, E){ const el = $("#lb-sheet"), k = C.desks.find(d => d.id === id); if (!el) return;
  if (!k){ close(); return; }
  E = E || events(); const t0 = midnight(), mine = E.filter(e => e.agent === id && e.at >= t0), fails = mine.filter(e => e.bad);
  const av = $(".lbs-h .av", el); setText(av, init(id)); setAttr(av, "data-st", k.st);
  setText($("#lbs-name", el), name(id)); setText($(".lbs-job", el), k.job || "");
  const facts = [k.label, k.next, k.line && !/^Now:|^Last:/.test(k.line) ? k.line : ""].filter(Boolean);
  const stH = facts.map((f, i) => i ? `<span>${esc(f)}</span>` : `<span class="pill" data-h="${esc({work: "brand", stuck: "warn", warn: "warn", idle: "ok"}[k.st] || "off")}">${esc(f)}</span>`).join("");
  const sb = $(".lbs-st", el); if (sb._h !== stH){ sb.innerHTML = stH; sb._h = stH; }
  const fb = $(".lbs-fail", el), fH = fails.length ? `<b>${esc(plural(fails.length, "thing", "things"))} went wrong today</b>${fails.slice(0, 3).map(e => `<span>${esc(cut(e.text, 160))} · ${esc(ago(e.at))}</span>`).join("")}` : "";
  if (fb._h !== fH){ fb.innerHTML = fH; fb._h = fH; } fb.hidden = !fails.length;
  const hist = (k.hist || []).filter(r => toMs(r.at) >= t0 && !mine.some(e => Math.abs(e.at - toMs(r.at)) < 90e3)).map(r => ({key: "h" + r.at, at: toMs(r.at), text: r.what, bad: !r.ok}));
  const rows = [...mine, ...hist].sort((a, b) => b.at - a.at).slice(0, 30).map(e => ({key: e.key, tone: e.bad ? "bad" : "ok", title: when(e.at), text: cut(e.text, 180), time: ""}));
  patch($("[data-list=sheet]", el), rows, it => `<span class="bt"><b>${esc(it.title)}</b><span>${esc(it.text)}</span></span>`);
  $(".lbs-0", el).hidden = !!rows.length; }

function open(id, from, ctx){ if (ctx) C = ctx; if (!C) return; sheetShell(); UI.sheet = id; UI.lastFocus = from || document.activeElement; const el = $("#lb-sheet"); $("[data-list=sheet]", el)._ready = false;
  sheet(id); el.hidden = false; document.documentElement.classList.add("lb-lock"); raf2(() => el.classList.add("in")); setTimeout(() => { const x = $(".lbs-x", el); if (x) x.focus({preventScroll: true}); }, 30); }
function close(){ const el = $("#lb-sheet"); if (!el || el.hidden) { UI.sheet = ""; return; } UI.sheet = ""; el.classList.remove("in"); document.documentElement.classList.remove("lb-lock");
  setTimeout(() => { if (!UI.sheet) el.hidden = true; }, calm.matches ? 0 : 260); if (UI.lastFocus && UI.lastFocus.isConnected) UI.lastFocus.focus({preventScroll: true}); }

function act(t){ if (!C) return false;
  if (t.closest("[data-lb-close]")){ close(); return true; }
  const st = t.closest("#live .stage"); if (st){ UI.stage = UI.stage === st.dataset.stage ? "" : st.dataset.stage; draw($("#lb"), C); return true; }
  if (t.closest("#live [data-lb-more]")){ UI.more = !UI.more; draw($("#lb"), C); return true; }
  const go = t.closest("#live [data-go], #live [data-lb-go]"); if (go){ C.setTab(go.dataset.go || go.dataset.lbGo); return true; }
  const ag = t.closest("#live [data-agent]"); if (ag && C.desks.some(d => d.id === ag.dataset.agent)){ open(ag.dataset.agent, ag); return true; }
  return false; }
document.addEventListener("click", e => { if (e.target.closest && (e.target.closest("#live") || e.target.closest("#lb-sheet"))) act(e.target); });
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && UI.sheet){ close(); return; }
  if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("#live li[role=button]")){ e.preventDefault(); act(e.target); }
  if (e.key === "Tab" && UI.sheet){ const f = [...document.querySelectorAll("#lb-sheet button")]; if (f.length && !e.target.closest("#lb-sheet")){ e.preventDefault(); f[0].focus(); } } });

HQ.board = {draw, open, close, events: () => C ? events() : [], stageOf: e => stageOf({cat: e.cat || "", text: e.text || ""})};
})();
