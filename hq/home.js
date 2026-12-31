"use strict";
/* HQ home, redesign B: the top numbers, then Needs you beside Anything broken, then Growth, Retention, Experiments,
   Workers and system health and the Activity log. Each number shows once on this screen, and all of them come live from
   v2.js (HQ.v2.homeCtx). A trend line is drawn only for a number HQ has a real day-by-day history of. */
(() => {
const {S, plain, money} = HQ;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const cut = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const toMs = t => t == null || t === "" ? NaN : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
const nf = n => n == null || n === "" || !isFinite(+n) ? "–" : Math.round(+n).toLocaleString();
const pc = (a, b) => b > 0 && a != null && isFinite(+a) ? Math.round(100 * a / b) : null;
const plural = (n, one, many) => nf(n) + " " + (+n === 1 ? one : many || one + "s");
const clock = ms => new Date(ms).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
const tidy = s => plain(String(s || "").replace(/^[^A-Za-z0-9#$"(]+/u, "").replace(/^Claude Code:\s*/i, "").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "a member").replace(/_/g, " "));
const WHO = {duet: "Duet", vesper: "Vesper", stark: "Stark", mac: "Mac", hq: "HQ", gate: "Ship gate", app: "The app"};
const who = id => WHO[id] || (HQ.ROLE && HQ.ROLE[id]) || String(id || "").replace(/[-_]/g, " ").replace(/^\w/, c => c.toUpperCase());
const BAD = /\b(fail(ed|ure)?|error|crash(ed)?|stuck|didn'?t (finish|run)|timed out)\b/i;
const locked = () => !HQ.keyStr();
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

const head = (title, go, goLabel, note) => `<header class="hsh"><h2>${esc(title)}</h2>${note ? `<span class="hsn">${note}</span>` : ""}${go ? `<button type="button" class="hgo" data-go="${esc(go)}">${esc(goLabel)}</button>` : ""}</header>`;
const sec = (id, title, go, goLabel, body, cls) => `<section class="hsec${cls ? " " + cls : ""}" id="${id}" aria-label="${esc(title)}">${head(title, go, goLabel)}${body}</section>`;
const fold = (id, key, open, title, note, body, cls) => `<section class="hsec hfold${cls ? " " + cls : ""}" id="${id}" aria-label="${esc(title)}"><details data-open="${esc(key)}"${open ? " open" : ""}><summary><h2>${esc(title)}</h2><span class="hsn">${note}</span><i class="hchev" aria-hidden="true"></i></summary><div class="hfb">${body}</div></details></section>`;
const tile = (k, label, big, sub, h, go) => `<${go ? `button type="button" data-go="${esc(go)}"` : "div"} class="htile" data-k="${esc(k)}"${h ? ` data-h="${h}"` : ""}><span class="htl">${esc(label)}</span><b class="htn">${esc(big)}</b><span class="hts">${esc(sub)}</span></${go ? "button" : "div"}>`;
const tiles = L => `<div class="htiles">${L.join("")}</div>`;
const none = t => `<p class="h0">${esc(t)}</p>`;
const row = (k, title, st, h, go, attr) => `<li><button type="button" class="hrow"${go ? ` data-go="${esc(go)}"` : ""}${attr || ""}><span class="hk">${esc(k)}</span><span class="htitle">${esc(title)}</span>${st ? `<span class="hst" data-h="${esc(h || "off")}">${esc(st)}</span>` : ""}</button></li>`;

// ---------- Number tiles (Home and the section pages) ----------
function kpiSpark(vals){
  const a = Array.isArray(vals) ? vals.slice(-30).map(v => +v || 0) : [];
  if (a.length < 3) return "";
  const mn = Math.min(...a), span = Math.max(...a) - mn || 1;
  return `<svg class="kpi-spark" viewBox="0 0 120 26" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" vector-effect="non-scaling-stroke" points="${a.map((v, i) => `${((i / (a.length - 1)) * 120).toFixed(1)},${(23 - ((v - mn) / span) * 20).toFixed(1)}`).join(" ")}"/></svg>`; }
const kpiCells = L => L.map(x => `<div class="kpi-cell"${x.h ? ` data-h="${x.h}"` : ""}><div class="kpi-lbl">${esc(x.label)}</div><div class="kpi-val num">${esc(x.val)}</div><div class="kpi-meta">${esc(x.meta || "")}</div>${
  x.series ? kpiSpark(x.series) : x.pct != null ? `<div class="kpi-bar" aria-hidden="true"><u style="width:${Math.max(0, Math.min(100, x.pct))}%"></u></div>` : ""}</div>`).join("");
const kpis = L => `<div class="kpi-strip" data-n="${L.length}">${kpiCells(L)}</div>`;
function vKpis(C){
  const hs = C.M.hs, a = (hs && hs.activation) || {}, su = (hs && hs.signups) || {}, tr = (hs && hs.training) || null, f = (hs && hs.founding) || {}, H = (hs && hs.history) || [];
  const mem = +a.signed_up || 0, fw = pc(a.first_workout, mem), act = tr ? pc(tr.trained_7d, mem) : null, off = locked() ? "Locked" : "Waiting for the live numbers";
  return `<section id="hkpi" class="kpi-strip" data-n="4" aria-label="Top numbers">` + kpiCells([
    {label: "Members", val: hs ? nf(a.signed_up) : "–", meta: !hs ? off : su.d7 != null ? "+" + nf(su.d7) + " this week" : "all time", series: H.map(x => x[1])},
    {label: "Trained this week", val: tr ? nf(tr.trained_7d) : "–", meta: !hs ? off : !tr ? "Not reported yet" : (act != null ? act + "% of members, " : "") + plural(tr.workouts_7d, "workout"), pct: act},
    {label: "Founding 100", val: f.max ? nf(f.claimed) : "–", meta: !hs ? off : f.max ? "of " + nf(f.max) + " spots taken, " + nf(Math.max(0, f.max - f.claimed)) + " left" : "Not reported yet", pct: f.max ? pc(f.claimed, f.max) : null},
    {label: "First workout rate", val: fw == null ? "–" : fw + "%", meta: !hs ? off : mem ? nf(a.first_workout) + " of " + plural(mem, "member") + " ever trained" : "no members yet", series: H.filter(x => +x[1] > 0).map(x => 100 * (+x[3] || 0) / x[1])}]) + `</section>`; }

/** Dec 30 (Boss: "see the people active today ... in the overview, but don't overwhelm it"): one row under the top numbers.
    Yesterday is counted up to the same time of day. Tapping it opens Members > Active today with everyone and the rest. */
const slot = hm => { const h = +String(hm).slice(0, 2), m = String(hm).slice(3, 5); return (h % 12 || 12) + ":" + m + (h < 12 ? " AM" : " PM"); };
const TODAY3 = [["active", "Active"], ["trained", "Trained"], ["food", "Logged food"]];
const today3 = A => { const y = A.yesterday; return TODAY3.map(([k, l]) => `<span class="td-c"><span class="kpi-lbl">${l}</span><b class="kpi-val num">${esc(nf(A[k]))}</b><span class="kpi-meta">${y ? "Yesterday " + esc(nf(y[k])) : "&nbsp;"}</span></span>`).join(""); };
const sinceLine = A => A.yesterday ? "Yesterday is counted up to " + slot(A.yesterday.hm) + ", to match the time now." : "Yesterday's numbers show once there's a full day to compare.";
function vToday(C){ const A = C.M.hs && C.M.hs.active_today; if (!A) return "";   // before the app's server sends it: no empty box
  return `<section id="htoday" aria-label="Today"><button type="button" class="td-b" data-go="members#active-today"><span class="td-h"><b>Today so far</b><span>See who<i class="hchev" aria-hidden="true"></i></span></span><span class="td-r">${today3(A)}</span><span class="td-n">${esc(sinceLine(A))}</span></button></section>`; }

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

function vNeeds(C, N){
  const A = (C.M.alerts || []).filter(a => !a.inc && (a.h === "bad" || a.h === "warn")).sort((a, b) => (a.h === "bad" ? 0 : 1) - (b.h === "bad" ? 0 : 1)), mt = mailTurn();
  const T = mt && HQ.inbox.all ? HQ.inbox.all().filter(r => r.turn) : [];
  const pr = (C.M.hs && C.M.hs.problems && +C.M.hs.problems.waiting) || 0;   // Dec 22: problems members reported, until marked done
  const total = N.n + A.length + mt + pr;
  if (!total) return `<section class="hsec hneeds" id="hneeds" aria-label="Needs you" data-n="0">${head("Needs you", "", "")}<p class="hclear"><i aria-hidden="true"></i>Nothing needs you.</p></section>`;
  const ap = N.L.slice(0, 5).map(x => item(esc(x.kind + (x.n ? " #" + x.n : "")), cut(x.title, 90) || "Open Approvals to see it",
    (/^https:/.test(x.url) ? link(x) : link({go: "approvals"})) + (x.id && C.apCan && C.waiting && !x.own_tap ? `<button type="button" class="row-btn primary" data-home-ap="yes" data-apid="${esc(x.id)}">Approve</button><button type="button" class="row-btn" data-home-ap="no" data-apid="${esc(x.id)}">Decline</button>` : ""),
    x.own_tap ? ` <span class="badge amber">Needs its own tap</span>` : "")).join("");
  const lb = canDo("reply") ? "Reply" : "Open";
  const mail = T.length ? T.slice(0, 3).map(t => item("Email from " + esc(t.who || t.dom || "someone"), cut(t.s || "(no subject)", 85), `<button type="button" class="row-btn" data-mail="${esc(t.id)}">${lb}</button>`)).join("") + (mt > 3 ? `<li class="hmore"><button type="button" class="hgo" data-go="growth#growth-emails">${esc(mt - 3)} more in Emails</button></li>` : "")
    : mt ? item("Mail desk", plural(mt, "reply is", "replies are") + " waiting on us", `<button type="button" class="row-btn" data-mail="1">Open</button>`) : "";
  const prob = pr ? item("From members", plural(pr, "problem") + " reported", `<button type="button" class="row-btn" data-go="members#problems">Open</button>`) : "";
  const say = [N.n ? plural(N.n, "item") + " waiting for your OK" : "", mt ? plural(mt, "email") + " to answer" : "", pr ? plural(pr, "problem") + " reported" : "", A.length ? plural(A.length, "alert") : ""].filter(Boolean).join(", ");
  return `<section class="hsec hneeds on" id="hneeds" aria-label="Needs you" data-n="${esc(N.n)}">${head("Needs you", N.n ? "approvals" : "", "Approvals")}
    <p class="hoff">${esc(cap(say))}.</p><ul class="hlist">${ap}${N.L.length > 5 ? `<li class="hmore">${esc(N.L.length - 5)} more in Approvals</li>` : ""}${prob}${mail}${A.map(a => `<li class="halert" data-h="${a.h}"><i aria-hidden="true"></i><span>${esc(a.text)}</span></li>`).join("")}</ul></section>`; }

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
  for (const e of Array.isArray(ev) ? ev : []) if (+e.failed > 0 && e.working !== true && !known.has(e.kind) && !REFUSED.test(e.kind || "")) out.push({kind: "job", id: "", h: "warn", state: nf(e.failed) + " failed today", title: C.evKind ? C.evKind(e.kind) : String(e.kind), note: "Part of the app's own server work", go: "#server"});
  return out.sort((a, b) => (a.h === "bad" ? 0 : 1) - (b.h === "bad" ? 0 : 1)); }
function vBroken(C){ const B = broken(C);
  if (!B.length) return `<section class="hsec hbroken" id="hbroken" aria-label="Anything broken">${head("Anything broken", "", "")}<p class="hclear"><i aria-hidden="true"></i>Nothing is broken right now.</p>${watchLine(C)}</section>`;
  return `<section class="hsec hbroken on" id="hbroken" aria-label="Anything broken">${head("Anything broken", "overview#incidents", B.length > 5 ? "See all " + B.length : "Details")}<ul class="hlist">${B.slice(0, 5).map(x =>
    item(`<span class="badge ${x.h === "bad" ? "red" : "amber"}">${esc(x.state)}</span>`, cut(x.title, 90), link(x) + (x.retry && HQ.v2 && HQ.v2.retryBtn ? HQ.v2.retryBtn(x.kind, x.id, x.title) : ""))).join("")}</ul>${watchLine(C)}</section>`; }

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
function vGrowth(C){ const hs = C.M.hs;
  if (!hs) return sec("hgrowth", "Growth", "growth", "Growth", none(locked() ? "Unlock HQ to see the live numbers." : "Waiting for the live numbers from the app."));
  const ad = adsLine(C), seo = seoLine(C);
  const T = [tile("ads", "Ads spend", ad.big, ad.sub, "", "growth#adscard"),
    tile("seo", "Google search clicks", seo.big, seo.sub, "", "growth#search")];
  const src = (C.srcGroups ? C.srcGroups(hs.sources).map(r => ({name: r.name, s: r.signed_up})) : Object.entries(hs.sources || {}).map(([k, v]) => ({name: C.srcName ? C.srcName(k) : k, s: +v.signed_up || 0}))).filter(r => r.s).sort((x, y) => y.s - x.s);
  const top = src.slice(0, 5), rest = src.slice(5).reduce((m, r) => m + r.s, 0); if (rest) top.push({name: "Everything else", s: rest});
  const mx = Math.max(1, ...top.map(r => r.s));
  const bars = top.length ? `<h3 class="hsub">Sign-ups by source</h3><ul class="hbars">${top.map(r => `<li><span class="hbn">${esc(r.name)}</span><span class="hbt" aria-hidden="true"><u style="width:${Math.max(3, Math.round(100 * r.s / mx))}%"></u></span><b>${esc(nf(r.s))}</b></li>`).join("")}</ul>` : `<h3 class="hsub">Sign-ups by source</h3>` + none("No sign-up sources yet.");
  return sec("hgrowth", "Growth", "growth", "Growth", tiles(T) + bars); }

// ---------- 3. Retention ----------
function vRetention(C){ const hs = C.M.hs;
  if (!hs) return sec("hretention", "Retention", "members", "Members", none(locked() ? "Unlock HQ to see the live numbers." : "Waiting for the live numbers from the app."));
  const a = hs.activation || {}, r = hs.retention || {}, st = hs.stalled_72h, w72 = a.within_72h || {}, mem = +a.signed_up || 0;
  const w72p = pc(w72.trained, w72.eligible), wk2 = pc(r.week2, r.eligible);
  const meal = a.first_meal != null ? a.first_meal : null;
  const T = [tile("stalled", "Stalled members", st ? nf(st.total) : "–", st ? "joined 3+ days ago, no workout yet" : "Not reported yet", st && +st.total ? "warn" : ""),
    tile("w72", "First workout in 3 days", w72p == null ? "–" : w72p + "%", w72.eligible ? nf(w72.trained) + " of " + nf(w72.eligible) + " new members" : "no one 3 days in yet"),
    tile("meal", "First meal logged", meal == null ? "–" : nf(meal), meal == null ? "Not measured yet" : mem ? pc(meal, mem) + "% of members" : ""),
    tile("wk2", "Still training in week 2", wk2 == null ? "–" : wk2 + "%", r.eligible ? nf(r.week2) + " of " + nf(r.eligible) + " with a plan" : "no one 14 days in yet")];
  return sec("hretention", "Retention", "members", "Members", tiles(T)); }

// ---------- 4. Experiments ----------
const reviewDay = s => { const m = String(s || "").match(/(\d{4}-\d{2}-\d{2})|([A-Z][a-z]{2,8}\.? \d{1,2})/); return m ? m[0] : cut(s, 24); };
function vExperiments(C){ const X = (X0 => Array.isArray(X0) ? X0 : [])(C.M.m && C.M.m.x && C.M.m.x.exps), run = X.filter(e => e[1] === "running"), L = C.M.P && C.M.P.loop;
  if (!X.length && !L) return sec("hexp", "Experiments", "office#score", "Growth workers", none(locked() ? "Unlock HQ to see the experiments." : "No experiments reported yet."));
  const running = run.length ? `<ul class="hlist">${run.slice(0, 4).map(e => row(e[0], cut(plain(e[2]), 90), e[4] ? "Review " + reviewDay(e[4]) : "No review date", e[4] ? "ok" : "warn", "office#score")).join("")}</ul>` : none("Nothing running right now.");
  const R = []; if (L){ for (const x of L.won || []) R.push(["Won", "ok", x]); for (const x of L.flopped || []) R.push(["Flopped", "bad", x]); }
  const res = L ? `<h3 class="hsub">Results <span class="hsn">${esc(plural(L.measuring || 0, "still measuring", "still measuring"))}${L.week ? " · " + esc(nf(L.week.logged)) + " of " + esc(nf(L.week.quota)) + " logged this week" : ""}</span></h3>`
    + (R.length ? `<ul class="hlist">${R.slice(0, 5).map(([v, h, x]) => row(v, cut(plain(x.action || ""), 90), nf(x.signed_up) + " joined · " + nf(x.trained) + " trained", h, "office#score")).join("")}</ul>` : none("No results yet: nothing has won or flopped this week.")) : "";
  return sec("hexp", "Experiments", "office#score", "Growth workers", `<h3 class="hsub">Running <span class="hsn">${esc(plural(run.length, "experiment"))}</span></h3>` + running + res); }

// ---------- 5. Workers and system health ----------
function workers(C){ const sc = C.M.sc; if (!sc || !sc.cards) return null;
  const txt = x => typeof x === "string" && x.trim() ? x.trim() : null;
  return sc.cards.filter(c => !C.M.retired.has(c.key)).map(c => { const k = c.kpi && c.kpi.value != null ? c.kpi : {value: c.value, of: c.of}, of = k.of || null;
    const r = k.rate_pct != null ? k.rate_pct : of && k.value != null ? Math.round(100 * vOr(k.value) / of) : null, tgt = k.target_pct || null;
    const prog = r == null ? 0 : tgt ? Math.min(100, Math.round(100 * r / tgt)) : Math.min(100, r);
    const num = txt(c.num) || txt(c.kpi && c.kpi.num) || (of ? nf(k.value) + " / " + nf(of) : nf(k.value));
    const h = c.verdict === "up" || (tgt && r >= tgt) ? "ok" : c.verdict === "down" ? "bad" : "warn";
    return {name: plain(c.name), doing: plain(c.doing || (c.kpi && c.kpi.kpi) || c.number || ""), num, prog, h, r, tgt, v: c.verdict}; }).sort((a, b) => b.prog - a.prog); }
const vOr = v => v == null ? 0 : v;
const VER = {up: "Up", down: "Down", flat: "Steady"};
const openW = new Set();
const DSTH = {stuck: "bad", warn: "warn", work: "ok", idle: "off", paused: "off", retired: "off", asleep: "off"};
function vSystem(C, W){ const beats = C.M.beats || [], team = (C.desks || []).filter(d => d.room !== "front"), G = C.going || [];
  const badB = beats.filter(b => b.h === "bad"), warnB = beats.filter(b => b.h === "warn"), stuck = team.filter(d => d.st === "stuck"), look = team.filter(d => d.st === "warn"), gBad = G.filter(g => g.h === "bad");
  const red = badB.length + stuck.length + gBad.length, amber = warnB.length + look.length + G.filter(g => g.h === "warn").length;
  const note = red ? `<span class="hpill" data-h="bad">${esc(plural(red, "problem"))}</span>` : amber ? `<span class="hpill" data-h="warn">${esc(plural(amber, "thing", "things"))} to look at</span>` : `<span class="hpill" data-h="ok">All normal</span>`;
  const gate = G.length ? `<div id="hgoing"><h3 class="hsub">Approved, going live</h3><ul class="hlist">${G.slice(0, 4).map(x => row("Approved, going live" + (x.n ? " #" + x.n : ""), cut(x.title, 70), x.state, x.h, x.go || "approvals")).join("")}</ul></div>` : "";
  const deskL = team.length ? `<h3 class="hsub">Workers and computers <span class="hsn">${esc(nf(team.filter(d => d.st === "work").length))} working · ${esc(nf(team.filter(d => d.st === "idle").length))} idle</span></h3><ul class="hlist">${team.slice().sort((a, b) => (["stuck", "warn"].includes(b.st) - ["stuck", "warn"].includes(a.st)) || a.name.localeCompare(b.name)).map(d => row(d.name, cut(plain(d.line || d.job || ""), 90), d.label, DSTH[d.st] || "off", "office")).join("")}</ul>` : "";
  const lb = W && W.length ? `<div id="hworkers"><h3 class="hsub">Growth workers, closest to target first</h3><ol class="hlb">${W.slice(0, 6).map((x, i) => { const o = openW.has(x.name), tg = x.r != null && x.tgt ? `${x.r}% against a ${x.tgt}% target.` : x.r != null ? `${x.r}% so far.` : "";
      return `<li data-h="${x.h}"${o ? ' class="open"' : ""}><button type="button" class="hwb" data-w="${esc(x.name)}" aria-expanded="${o}"><span class="hrk">${i + 1}</span>
      <span class="hwm"><span class="hwt"><b>${esc(x.name)}</b><span class="hwn">${esc(x.num)}</span></span><span class="hmtr" role="img" aria-label="${esc(x.r != null && x.tgt ? x.r + "% against a " + x.tgt + "% target" : x.prog + "% of target")}"><u style="width:${Math.max(2, x.prog)}%"></u></span>
      ${x.doing ? `<span class="hwd">${esc(x.doing)}</span>` : ""}${tg || VER[x.v] ? `<span class="hwx">${esc([tg, VER[x.v] ? "Trend: " + VER[x.v].toLowerCase() + "." : ""].filter(Boolean).join(" "))}</span>` : ""}</span></button></li>`; }).join("")}</ol></div>` : "";
  const body = gate + deskL + lb || none(locked() ? "Unlock HQ to see the workers." : "Nothing reporting yet.");
  return fold("hsys", "home:sys", red > 0 || (C.isOpen && C.isOpen("home:sys")), "Workers and system health", note, body, red ? "red" : ""); }

// ---------- 6. Activity log ----------
function events(C){ const out = [], tel = S.tel || {}, t0 = Date.now() - 864e5;
  for (const e of Array.isArray(tel.ev) ? tel.ev : []){ const at = toMs(e[0]); if (!(at > t0)) continue; out.push({at, who: who(e[1]), text: tidy(e[3]), bad: BAD.test(e[2] + " " + e[3]) && !/\bnot (the app|a failure)\b/i.test(e[3])}); }
  for (const f of (C.M.m.feed || [])){ const at = toMs(f[0]); if (!(at > t0)) continue; out.push({at, who: who(f[1]), text: tidy(f[3] || f[2]), bad: f[2] === "failed"}); }
  return out.filter(e => e.text).sort((a, b) => b.at - a.at); }
function vLog(C){ const E = events(C), bad = E.filter(e => e.bad).length;
  const note = esc(plural(E.length, "update")) + (bad ? ` · <span class="hwarn">${esc(plural(bad, "problem"))}</span>` : "");
  const feed = E.length ? `<ol class="hfeed">${E.slice(0, 40).map(e => `<li${e.bad ? ' class="bad"' : ""}><time>${esc(clock(e.at))}</time><div><b>${esc(e.who)}</b><span>${esc(cut(e.text, 160))}</span></div></li>`).join("")}</ol>${E.length > 40 ? `<p class="hmore">${esc(E.length - 40)} older updates in Settings, Logs.</p>` : ""}`
    : none(locked() ? "Unlock HQ to see today's work." : "Nothing reported in the last 24 hours.");
  return fold("hlog", "home:log", C.isOpen && C.isOpen("home:log"), "Activity log", note, feed + String(C.inbox || "").replace("<h2>From Vesper</h2>", '<h3 class="hsub">From Vesper</h3>'), ""); }

function html(C){ const N = needs(C), W = workers(C);
  return `<div id="home">${vKpis(C)}${vToday(C)}${vNeeds(C, N)}${vBroken(C)}${vGrowth(C)}${vRetention(C)}${vExperiments(C)}${vSystem(C, W)}${vLog(C)}</div>`; }

// ---------- Taps ----------
document.addEventListener("click", e => { const t = e.target.closest && e.target.closest("#home button"); if (!t) return;
  if (t.classList.contains("hwb")){ const k = t.dataset.w, o = !openW.has(k); o ? openW.add(k) : openW.delete(k); t.setAttribute("aria-expanded", String(o)); t.parentElement.classList.toggle("open", o); return; }
  if (t.closest("#htoday") && HQ.members) HQ.members.show("today");   // the same members list, already filtered; data-go opens it
  if (t.dataset.homeAp && HQ.v2 && HQ.v2.actRow){ HQ.v2.actRow(t.dataset.apid, t.dataset.homeAp); return; }
  if (t.dataset.mail){ if (HQ.inbox){ const id = t.dataset.mail; HQ.inbox.open(t); if (id && id !== "1" && HQ.inbox.thread) HQ.inbox.thread(id); } return; }
});

HQ.home = {today3, sinceLine, html, needs, broken, watchLine, kpis, kpiSpark};
})();
