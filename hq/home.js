"use strict";
/* The pieces of Home and the pages that need more than a number: what needs him (approvals, emails, problem reports), what is
   broken, and today's active members. hq/pages.js puts them on the page (Dec 31). Everything comes live from v2.js (HQ.v2.homeCtx). */
(() => {
const {S, plain, money} = HQ;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const cut = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const toMs = t => t == null || t === "" ? NaN : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
const nf = n => n == null || n === "" || !isFinite(+n) ? "–" : Math.round(+n).toLocaleString();
const plural = (n, one, many) => nf(n) + " " + (+n === 1 ? one : many || one + "s");
const tidy = s => plain(String(s || "").replace(/^[^A-Za-z0-9#$"(]+/u, "").replace(/^Claude Code:\s*/i, "").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "a member").replace(/_/g, " "));
const WHO = {duet: "Duet", vesper: "Vesper", stark: "Stark", mac: "Mac", hq: "HQ", gate: "Ship gate", app: "The app"};
const who = id => WHO[id] || (HQ.ROLE && HQ.ROLE[id]) || String(id || "").replace(/[-_]/g, " ").replace(/^\w/, c => c.toUpperCase());
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

const head = (title, go, goLabel) => `<div class="pg-h"><h2>${esc(title)}</h2>${go ? `<button type="button" class="pgo" data-go="${esc(go)}">${esc(goLabel)}<i class="hchev" aria-hidden="true"></i></button>` : ""}</div>`;
// ---------- Number tiles (Home and the section pages) ----------
function kpiSpark(vals){
  const a = Array.isArray(vals) ? vals.slice(-30).map(v => +v || 0) : [];
  if (a.length < 3) return "";
  const mn = Math.min(...a), span = Math.max(...a) - mn || 1;
  return `<svg class="kpi-spark" viewBox="0 0 120 26" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" vector-effect="non-scaling-stroke" points="${a.map((v, i) => `${((i / (a.length - 1)) * 120).toFixed(1)},${(23 - ((v - mn) / span) * 20).toFixed(1)}`).join(" ")}"/></svg>`; }
const kpiCells = L => L.map(x => `<div class="kpi-cell"${x.h ? ` data-h="${x.h}"` : ""}><div class="kpi-lbl">${esc(x.label)}</div><div class="kpi-val num">${esc(x.val)}</div><div class="kpi-meta">${esc(x.meta || "")}</div>${
  x.series ? kpiSpark(x.series) : x.pct != null ? `<div class="kpi-bar" aria-hidden="true"><u style="width:${Math.max(0, Math.min(100, x.pct))}%"></u></div>` : ""}</div>`).join("");
const kpis = L => `<div class="kpi-strip" data-n="${L.length}">${kpiCells(L)}</div>`;
/** Dec 30 (Boss: "see the people active today ... in the overview, but don't overwhelm it"): one row under the top numbers.
    Yesterday is counted up to the same time of day. Tapping it opens Members > Active today with everyone and the rest. */
const slot = hm => { const h = +String(hm).slice(0, 2), m = String(hm).slice(3, 5); return (h % 12 || 12) + ":" + m + (h < 12 ? " AM" : " PM"); };
const TODAY3 = [["active", "Active"], ["trained", "Trained"], ["food", "Logged food"]];
const today3 = A => { const y = A.yesterday; return TODAY3.map(([k, l]) => `<span class="td-c"><span class="kpi-lbl">${l}</span><b class="kpi-val num">${esc(nf(A[k]))}</b><span class="kpi-meta">${y ? "Yesterday " + esc(nf(y[k])) : "&nbsp;"}</span></span>`).join(""); };
const sinceLine = A => A.yesterday ? "Yesterday is counted up to " + slot(A.yesterday.hm) + ", to match the time now." : "Yesterday's numbers show once there's a full day to compare.";
// ---------- 1. Needs you: approvals, emails waiting on us, alerts ----------
const WKIND = {install: "Vesper upgrade", ship: "App change", golive: "Goes live when you approve", card: "Vesper is asking"};
function needs(C){ const L = [];
  if (C.waiting){ for (const it of C.waiting) L.push({id: it.id, kind: WKIND[it.kind] || "Vesper is asking", rawKind: it.kind, own_tap: !!it.own_tap, title: plain(it.title) || String(it.title || it.what || ""), n: it.n, url: it.url || "", go: "approvals"});
    return {L, n: L.length}; }
  if (C.apvLive){ for (const it of C.apvW || []) L.push({id: it.id, kind: WKIND[it.kind] || "Vesper is asking", rawKind: it.kind, own_tap: !!it.own_tap, title: "", n: it.n, url: it.url || "", go: "approvals"});
    return {L, n: Math.max(L.length, C.apvN || 0)}; }
  for (const it of C.gate || []) L.push({id: it.key, kind: {pr: "App change", upgrade: "Vesper upgrade", email: "Founder email", spend: "Spend", server: "Server change", ask: "Decision"}[it.kind] || "Decision", rawKind: it.kind, title: it.title, n: it.n, url: it.url || "", go: "approvals"});
  return {L, n: L.length}; }
function mailTurn(){ const B = HQ.inbox && HQ.inbox.badge ? HQ.inbox.badge() : null; return B && B.ready && B.turn ? B.turn : 0; }
const canDo = k => !!(HQ.v2 && HQ.v2.can && HQ.v2.can(k));
const link = x => HQ.v2 && HQ.v2.openBtn ? HQ.v2.openBtn(x) : "";
const item = (k, title, acts, badge) => `<li><div class="hitem"><div class="hitem-main"><span class="hk">${k}${badge || ""}</span><span class="htitle">${esc(title)}</span></div><div class="row-acts">${acts}</div></div></li>`;

function vNeeds(C){ const N = needs(C);
  const mt = mailTurn();
  const T = mt && HQ.inbox.all ? HQ.inbox.all().filter(r => r.turn) : [];
  const pr = (C.M.hs && C.M.hs.problems && +C.M.hs.problems.waiting) || 0;   // Dec 22: problems members reported, until marked done
  const total = N.n + mt + pr;
  if (!total) return `<section class="hsec hneeds" id="hneeds" aria-label="Needs you" data-n="0">${head("Needs you", "", "")}<p class="hclear"><i aria-hidden="true"></i>Nothing needs you.</p></section>`;
  const ap = N.L.slice(0, 5).map(x => item(esc(x.kind + (x.n ? " #" + x.n : "")), cut(x.title, 90) || "Open Approvals to see it",
    (/^https:/.test(x.url) ? link(x) : link({go: "approvals"})) + (x.id && C.apCan && C.waiting && !x.own_tap ? `<button type="button" class="row-btn primary" data-home-ap="yes" data-apid="${esc(x.id)}">Approve</button><button type="button" class="row-btn" data-home-ap="no" data-apid="${esc(x.id)}">Decline</button>` : ""),
    x.own_tap ? ` <span class="badge amber">Needs its own tap</span>` : "")).join("");
  const lb = canDo("reply") ? "Reply" : "Open";
  const mail = T.length ? T.slice(0, 3).map(t => item("Email from " + esc(t.who || t.dom || "someone"), cut(t.s || "(no subject)", 85), `<button type="button" class="row-btn" data-mail="${esc(t.id)}">${lb}</button>`)).join("") + (mt > 3 ? `<li class="hmore"><button type="button" class="hgo" data-go="growth#growth-emails">${esc(mt - 3)} more in Emails</button></li>` : "")
    : mt ? item("Mail desk", plural(mt, "reply is", "replies are") + " waiting on us", `<button type="button" class="row-btn" data-mail="1">Open</button>`) : "";
  const prob = pr ? item("From members", plural(pr, "problem") + " reported", `<button type="button" class="row-btn" data-go="members#problems">Open</button>`) : "";
  const say = [N.n ? plural(N.n, "item") + " waiting for your OK" : "", mt ? plural(mt, "email") + " to answer" : "", pr ? plural(pr, "problem") + " reported" : ""].filter(Boolean).join(", ");
  return `<section class="hsec hneeds on" id="hneeds" aria-label="Needs you" data-n="${esc(N.n)}">${head("Needs you", N.n ? "approvals" : "", "Approvals")}
    <p class="hoff">${esc(cap(say))}.</p><ul class="hlist">${ap}${N.L.length > 5 ? `<li class="hmore">${esc(N.L.length - 5)} more in Approvals</li>` : ""}${prob}${mail}</ul></section>`; }

// ---------- Anything broken: the one list Home and "What's broken" both show ----------
// retry: only what Vesper can safely run again (a worker's run, a failed coding task, a re-check of an open incident).
// GitHub's checks and the app's own jobs open where they can be read; HQ has no safe way to re-run those.
const INCST = {open: "Open", fixing: "Being fixed"};
// Dec 23 (Matthew: "Fix the list"): a problem that stopped and is being watched for a day is not broken now. It leaves the
// list and shows as one line under it (watching); if it fails again Vesper reopens it and it is back on the list.
const isWatched = r => Array.isArray(r) && /verifying/.test(r[2] || "");
const watching = C => (C.incidents || []).filter(isWatched).map(r => tidy(r[5])).filter(Boolean);
const watchLine = C => { const W = watching(C); return W.length ? `<p class="hoff" data-watching="${W.length}">Not happening any more, still being watched: ${esc(W.slice(0, 4).join("; "))}${W.length > 4 ? "; and " + (W.length - 4) + " more" : ""}.</p>` : ""; };
// Garmin saying no to one member's data is Garmin's answer, not our server failing; Vesper opens an incident when it is many
const REFUSED = /^garmin_(perms|backfill_refused)$/;
function broken(C){ const out = [], late = (C.M && C.M.late) || [];
  for (const r of C.incidents || []){ if (!Array.isArray(r) || /resolved|closed/.test(r[2] || "") || isWatched(r)) continue; const at = toMs(r[7]);
    out.push({kind: "incident", id: String(r[0] || ""), h: /critical|high/.test(r[1] || "") ? "bad" : "warn", state: INCST[r[2]] || "Open", title: tidy(r[5]) || "Open incident", note: tidy(r[6]), when: at ? "Opened " + C.ago(at) : "", url: r[9] || "", retry: !/^background-/.test(r[0] || "")}); }     // a missed background job runs again by itself, nothing to check
  for (const t of C.tasks || []) if (t && t.id) out.push({kind: "task", id: String(t.id), h: "bad", state: "Task failed", title: tidy(t.title) || "Coding task", when: toMs(t.at) ? C.ago(toMs(t.at)) : "", retry: true});
  const seen = new Set();
  for (const d of (C.desks || []).filter(x => x.room !== "front" && (x.st === "stuck" || x.st === "warn"))){ seen.add(d.id);
    out.push({kind: "run", id: String(d.id), h: d.st === "stuck" ? "bad" : "warn", state: d.st === "stuck" ? "Stuck" : d.label || "Look at it", title: d.name, note: tidy(d.line), go: d.room === "team" ? "#team-ops" : "#devices", retry: d.room === "team"}); }
  for (const x of late) if (!seen.has(x.d.id)) out.push({kind: "run", id: String(x.d.id), h: "warn", state: "Late", title: who(x.d.id), note: "Missed its " + HQ.when(toMs(x.d.next)) + " run", go: "#team-ops", retry: true});
  for (const r of C.fails || []) out.push({kind: "check", id: "", h: "bad", state: "Check failed", title: r.name, note: plain(r.title || ""), when: toMs(r.at) ? C.ago(toMs(r.at)) : "", url: r.url || ""});
  const ev = C.M.hs && C.M.hs.server && C.M.hs.server.events_24h;
  const known = new Set((C.incidents || []).filter(r => Array.isArray(r) && !/resolved|closed/.test(r[2] || "")).map(r => String(r[0] || "").replace(/^fail-/, "")));
  // a job that has worked again since (e.working, api/hq_state.mjs) or is already on the list as an incident isn't listed
  // twice; every count stays in the Server jobs table
  for (const e of Array.isArray(ev) ? ev : []) if (+e.failed > 0 && e.working !== true && !known.has(e.kind) && !REFUSED.test(e.kind || "")) out.push({kind: "job", id: "", h: "warn", state: nf(e.failed) + (e.kind === "slow_answer" ? " today" : " failed today"), title: e.kind === "slow_answer" ? "Slow app opens or sign-ups" : C.evKind ? C.evKind(e.kind) : String(e.kind), note: "Part of the app's own server work", go: "#server"});
  return out.sort((a, b) => (a.h === "bad" ? 0 : 1) - (b.h === "bad" ? 0 : 1)); }
// ---------- 2. Growth ----------
function adsLine(C){ const A = C.M.h2 && C.M.h2.ads, Cd = A && A.card;
  if (Cd && Cd.mode === "live" && Array.isArray(Cd.campaigns)){ let sp = 0, im = 0; for (const c of Cd.campaigns){ const l = c.life || {}; sp += +l.spend || 0; im += +l.impressions || 0; }
    return {big: money(sp), sub: sp || im ? nf(im) + " views, all time" : "No ad has delivered yet"}; }
  if (A && A.ready) return {big: money(A.spend_total || 0), sub: nf(A.clicks_total || 0) + " clicks · " + nf(A.signups_total || 0) + " sign-ups"};
  return {big: "–", sub: "Not connected yet"}; }
function seoLine(C){ const d = C.M.P && C.M.P.srch, L = d && Array.isArray(d.sites) ? d.sites.filter(s => s && s.tracked) : [];
  if (!L.length) return {big: "–", sub: d ? "No site tracked yet" : "Not reported yet"};
  const wk = L.filter(s => s.wk && s.wk.clicks), now = wk.reduce((t, s) => t + (+s.wk.clicks[0] || 0), 0), prev = wk.reduce((t, s) => t + (+s.wk.clicks[1] || 0), 0);
  if (wk.length) return {big: nf(now), sub: "this week · " + nf(prev) + " the week before"};
  return {big: nf(L.reduce((t, s) => t + (+s.clicks || 0), 0)), sub: "recent clicks from Google"}; }
// ---------- Taps ----------
document.addEventListener("click", e => { const t = e.target.closest && e.target.closest("#home button"); if (!t) return;
  if (t.dataset.homeAp && HQ.v2 && HQ.v2.actRow){ HQ.v2.actRow(t.dataset.apid, t.dataset.homeAp); return; }
  if (t.dataset.mail){ if (HQ.inbox){ const id = t.dataset.mail; HQ.inbox.open(t); if (id && id !== "1" && HQ.inbox.thread) HQ.inbox.thread(id); } return; }
});

HQ.home = {today3, sinceLine, vNeeds, needs, broken, watchLine, kpis, kpiSpark, adsLine, seoLine};
})();
