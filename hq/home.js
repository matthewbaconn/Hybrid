"use strict";
/* HQ home — Redesign B (Whop Obsidian): top KPI strip + side-by-side Needs Matthew & Anything Broken,
   then Growth, Retention, Experiments, System health, Activity log. All numbers come live from v2.js (HQ.v2.homeCtx). */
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

// ---------- Top 4 KPI strip with live sparklines ----------
function kpiSpark(vals, color){
  const a = Array.isArray(vals) && vals.length >= 2 ? vals.map(v => +v || 0) : null;
  if (!a) return `<svg class="kpi-spark" viewBox="0 0 120 26" aria-hidden="true"><line x1="0" y1="18" x2="120" y2="18" stroke="#242731" stroke-width="1.5" stroke-dasharray="3 3"/></svg>`;
  const mn = Math.min(...a), mx = Math.max(...a), span = Math.max(1, mx - mn);
  const pts = a.map((v, i) => `${((i / (a.length - 1)) * 120).toFixed(1)},${(22 - ((v - mn) / span) * 18).toFixed(1)}`).join(" ");
  return `<svg class="kpi-spark" viewBox="0 0 120 26" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="${pts}"/></svg>`;
}
function kpiCell(label, val, badge, meta, series, color){
  return `<div class="kpi-cell"><div class="kpi-lbl"><span>${esc(label)}</span>${badge || ""}</div><div class="kpi-val num">${esc(val)}</div>${kpiSpark(series, color)}<div class="kpi-meta"><span>${esc(meta)}</span></div></div>`;
}
function kpiStrip(C){
  const hs = C.M.hs, a = (hs && hs.activation) || {}, su = (hs && hs.signups) || {}, tr = (hs && hs.training) || null, f = (hs && hs.founding) || {};
  const hist = (hs && hs.history) || [], daily = hist.length && C.dailyNew ? C.dailyNew(hist).slice(-14) : [];
  const sSignups = daily.length ? daily.map(d => d[1]) : null;
  const sTrained = daily.length ? daily.map(d => d[2]) : null;
  const ad = adsLine(C), waitN = needs(C).n;
  return `<div class="kpi-strip">` +
    kpiCell("Members", hs ? nf(a.signed_up) : "–", su.d7 != null ? `<span class="badge green">+${esc(nf(su.d7))} 7d</span>` : "", hs && a.first_workout != null ? nf(a.first_workout) + " trained ever" : locked() ? "Locked" : "Waiting", sSignups, "#10B981") +
    kpiCell("Active (7d)", tr ? nf(tr.trained_7d) : "–", tr && a.signed_up ? `<span class="badge blue">${esc(pc(tr.trained_7d, a.signed_up))}%</span>` : "", tr ? plural(tr.workouts_7d, "workout") + " (7d)" : locked() ? "Locked" : "Not reported", sTrained, "#38BDF8") +
    kpiCell("Founding 100", f.max ? `${nf(f.claimed)}/${nf(f.max)}` : "–", f.max ? `<span class="badge amber">${esc(Math.max(0, (+f.max || 0) - (+f.claimed || 0)))} left</span>` : "", f.max ? `${nf(Math.max(0, (+f.max || 0) - (+f.claimed || 0)))} spots left · free for life` : "Founding cohort", sSignups, "#F59E0B") +
    kpiCell("Ad Spend", ad.big, waitN ? `<span class="badge red">${esc(waitN)} waiting</span>` : `<span class="badge green">Queue clear</span>`, ad.sub, null, waitN ? "#E5484D" : "#10B981") +
    `</div>`;
}

// ---------- 1. Needs Matthew: Approvals + Emails awaiting reply + Alerts ----------
const WKIND = {install: "Vesper upgrade", ship: "App change", golive: "Goes live when you approve", card: "Vesper is asking"};
function needs(C){ const L = [];
  if (C.waiting){ for (const it of C.waiting) L.push({id: it.id, kind: WKIND[it.kind] || "Vesper is asking", rawKind: it.kind, own_tap: !!it.own_tap, title: plain(it.title) || String(it.title || it.what || ""), n: it.n, url: it.url || "", go: "approvals"});
    return {L, n: L.length}; }
  if (C.apvLive){ for (const it of C.apvW || []) L.push({id: it.id, kind: WKIND[it.kind] || "Vesper is asking", rawKind: it.kind, own_tap: !!it.own_tap, title: "", n: it.n, url: it.url || "", go: "approvals"});
    return {L, n: Math.max(L.length, C.apvN || 0)}; }
  for (const it of C.gate || []) L.push({id: it.key, kind: {pr: "App change", upgrade: "Vesper upgrade", email: "Founder email", spend: "Spend", server: "Server change", ask: "Decision"}[it.kind] || "Decision", rawKind: it.kind, title: it.title, n: it.n, url: it.url || "", go: "approvals"});
  return {L, n: L.length}; }
function mailTurn(){ const B = HQ.inbox && HQ.inbox.badge ? HQ.inbox.badge() : null; return B && B.ready && B.turn ? B.turn : 0; }
function retryMeta(kind, id){ return HQ.v2 && HQ.v2.retryInfo ? HQ.v2.retryInfo(kind, id) : {cool: false, label: "Retry"}; }

function vNeeds(C, N){
  const A = (C.M.alerts || []).filter(a => a.h === "bad" || a.h === "warn").sort((a, b) => (a.h === "bad" ? 0 : 1) - (b.h === "bad" ? 0 : 1)), mt = mailTurn();
  const threads = HQ.inbox && HQ.inbox.rows ? HQ.inbox.rows().filter(r => r && r.turn === true) : [];
  const total = N.n + A.length + (mt ? Math.max(1, threads.length) : 0);
  if (!total) return `<section class="hsec hneeds" id="hneeds" aria-label="Needs Matthew" data-n="0">${head("Needs Matthew", "", "")}<p class="hclear"><i aria-hidden="true"></i>Nothing needs you.</p></section>`;
  const apCan = !!C.apCan;
  const apRows = N.L.slice(0, 5).map(x => {
    const canAct = !!(x.id && apCan && C.waiting);
    const openBtn = /^https:\/\//.test(x.url || "")
      ? `<a class="row-btn" href="${esc(x.url)}" target="_blank" rel="noopener">Open</a>`
      : `<button type="button" class="row-btn" data-go="${esc(x.go)}">Open</button>`;
    const actBtns = canAct
      ? `<button type="button" class="row-btn primary" data-home-ap="yes" data-apid="${esc(x.id)}">Approve</button><button type="button" class="row-btn" data-home-ap="no" data-apid="${esc(x.id)}">Decline</button>`
      : "";
    return `<li><div class="hitem"><div class="hitem-main"><span class="hk">${esc(x.kind + (x.n ? " #" + x.n : ""))}${x.own_tap ? ` <span class="badge amber">Own tap</span>` : ""}</span><span class="htitle">${esc(cut(x.title, 90) || "Open Approvals to review")}</span></div><div class="row-acts">${openBtn}${actBtns}</div></div></li>`;
  }).join("");
  const mailRows = threads.length
    ? threads.slice(0, 3).map(th => `<li><div class="hitem"><div class="hitem-main"><span class="hk">Email · ${esc(th.who || th.dom || "Member")}</span><span class="htitle">${esc(cut(th.s || th.sub || "(No subject)", 85))}</span></div><div class="row-acts"><button type="button" class="row-btn primary" data-mail="${esc(th.id)}">Reply</button></div></div></li>`).join("")
    : (mt ? `<li><div class="hitem"><div class="hitem-main"><span class="hk">Mail desk</span><span class="htitle">${esc(plural(mt, "reply", "replies"))} waiting on you</span></div><div class="row-acts"><button type="button" class="row-btn primary" data-mail="1">Reply</button></div></div></li>` : "");
  const alertRows = A.map(a => `<li class="halert" data-h="${a.h}"><i aria-hidden="true"></i><span>${esc(a.text)}</span></li>`).join("");
  const say = [N.n ? plural(N.n, "item") + " waiting for your OK" : "", mt ? plural(mt, "email") + " awaiting reply" : "", A.length ? plural(A.length, "alert") : ""].filter(Boolean).join(" · ");
  return `<section class="hsec hneeds on" id="hneeds" aria-label="Needs Matthew" data-n="${esc(N.n)}">${head("Needs Matthew", N.n ? "approvals" : "", "Approvals", `<b class="hcount" aria-label="${esc(total)} in all">${esc(total)}</b>`)}
    <p class="hoff">${esc(cap(say))}.</p><ul class="hlist">${apRows}${N.L.length > 5 ? `<li class="hmore">+ ${esc(N.L.length - 5)} more in Approvals</li>` : ""}${mailRows}${alertRows}</ul></section>`;
}

// ---------- Anything Broken: stuck tasks, failed runs, incidents + safe Retry ----------
function brokenItems(C){
  const out = [];
  for (const inc of C.incidents || []){
    if (!inc || inc.status === "resolved" || inc.status === "closed") continue;
    const sevRaw = String(inc.severity || "").toLowerCase();
    const sev = sevRaw === "red" || sevRaw === "critical" ? "Critical" : sevRaw === "amber" || sevRaw === "warn" ? "Watch" : (inc.severity || "Incident");
    out.push({kind: "incident", id: String(inc.id || inc.key || inc.title || "inc"), sev, h: sevRaw === "amber" || sevRaw === "warn" ? "warn" : "bad", title: plain(inc.title || inc.summary || "Open incident"), url: inc.url || ""});
  }
  for (const r of S.runs || []){
    if (!/failure|timed_out|cancelled/.test(r.st || "")) continue;
    out.push({kind: "run", id: String(r.id || r.name), sev: "Failed check", h: "bad", title: r.name + (r.title ? " — " + cut(plain(r.title), 70) : ""), url: r.url || ""});
  }
  for (const d of (C.desks || []).filter(x => x.room !== "front" && (x.st === "stuck" || x.st === "warn"))){
    out.push({kind: "worker", id: String(d.id), sev: d.st === "stuck" ? "Stuck agent" : "Watch", h: d.st === "stuck" ? "bad" : "warn", title: d.name + (d.line ? " — " + cut(plain(d.line), 70) : ""), url: ""});
  }
  const sv = C.M.hs && C.M.hs.server;
  for (const ev of (sv && Array.isArray(sv.events_24h) ? sv.events_24h : [])){
    if (+ev.failed > 0) out.push({kind: "task", id: String(ev.kind), sev: `${ev.failed} failed (24h)`, h: "warn", title: "Server job: " + String(ev.kind).replace(/[_-]+/g, " "), url: ""});
  }
  return out;
}
function vBroken(C){
  const B = brokenItems(C);
  if (!B.length) return `<article class="hsec hbroken" id="hbroken" aria-label="Anything Broken">${head("Anything Broken", "app", "App & Errors")}<p class="hclear"><i aria-hidden="true"></i>Nothing is broken. No failed runs or open incidents.</p></article>`;
  const rows = B.slice(0, 6).map(x => {
    const rt = retryMeta(x.kind, x.id);
    const openBtn = /^https:\/\//.test(x.url || "") ? `<a class="row-btn" href="${esc(x.url)}" target="_blank" rel="noopener">Open</a>` : "";
    return `<li><div class="hitem"><div class="hitem-main"><span class="hk"><span class="badge ${x.h === "bad" ? "red" : "amber"}">${esc(x.sev)}</span><span>${esc(x.kind)}</span></span><span class="htitle">${esc(cut(x.title, 90))}</span></div><div class="row-acts">${openBtn}<button type="button" class="row-btn" data-retry-kind="${esc(x.kind)}" data-retry-id="${esc(x.id)}" data-retry-title="${esc(x.title)}"${rt.cool ? " disabled" : ""}>${esc(rt.label)}</button></div></div></li>`;
  }).join("");
  return `<article class="hsec hbroken on" id="hbroken" aria-label="Anything Broken">${head("Anything Broken", "app", "App & Errors", `<span class="badge red">${esc(B.length)} open</span>`)}<ul class="hlist">${rows}</ul></article>`;
}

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
  const a = hs.activation || {}, su = hs.signups || {}, f = hs.founding || {}, mem = +a.signed_up || 0, fw = pc(a.first_workout, mem), ad = adsLine(C), seo = seoLine(C);
  const T = [tile("members", "Members", nf(a.signed_up), (su.d7 != null ? "+" + nf(su.d7) + " this week" : "this week: –") + (f.max ? " · " + nf(f.claimed) + " of " + nf(f.max) + " Founding" : ""), "", "members"),
    tile("firstrate", "First workout rate", fw == null ? "–" : fw + "%", mem ? nf(a.first_workout) + " of " + plural(mem, "member") + " ever trained" : "no members yet", "", "members"),
    tile("ads", "Ads spend", ad.big, ad.sub, "", "growth#adscard"),
    tile("seo", "Google search clicks", seo.big, seo.sub, "", "growth#search")];
  const src = (C.srcGroups ? C.srcGroups(hs.sources).map(r => ({name: r.name, s: r.signed_up})) : Object.entries(hs.sources || {}).map(([k, v]) => ({name: C.srcName ? C.srcName(k) : k, s: +v.signed_up || 0}))).filter(r => r.s).sort((x, y) => y.s - x.s);
  const top = src.slice(0, 5), rest = src.slice(5).reduce((m, r) => m + r.s, 0); if (rest) top.push({name: "Everything else", s: rest});
  const mx = Math.max(1, ...top.map(r => r.s));
  const bars = top.length ? `<h3 class="hsub">Sign-ups by source</h3><ul class="hbars">${top.map(r => `<li><span class="hbn">${esc(r.name)}</span><span class="hbt" aria-hidden="true"><u style="width:${Math.max(3, Math.round(100 * r.s / mx))}%"></u></span><b>${esc(nf(r.s))}</b></li>`).join("")}</ul>` : `<h3 class="hsub">Sign-ups by source</h3>` + none("No sign-up sources yet.");
  return sec("hgrowth", "Growth", "growth", "Growth", tiles(T) + bars); }

// ---------- 3. Retention ----------
function vRetention(C){ const hs = C.M.hs;
  if (!hs) return sec("hretention", "Retention", "members", "Members", none(locked() ? "Unlock HQ to see the live numbers." : "Waiting for the live numbers from the app."));
  const a = hs.activation || {}, tr = hs.training, r = hs.retention || {}, st = hs.stalled_72h, w72 = a.within_72h || {}, mem = +a.signed_up || 0;
  const act = tr ? pc(tr.trained_7d, mem) : null, w72p = pc(w72.trained, w72.eligible), wk2 = pc(r.week2, r.eligible);
  const meal = a.first_meal != null ? a.first_meal : null;
  const T = [tile("active", "Active this week", tr ? nf(tr.trained_7d) : "–", tr ? (act != null ? act + "% of members · " : "") + plural(tr.workouts_7d, "workout") + " done" : "Not reported yet"),
    tile("stalled", "Stalled members", st ? nf(st.total) : "–", st ? "joined 3+ days ago, no workout yet" : "Not reported yet", st && +st.total ? "warn" : ""),
    tile("w72", "First workout in 3 days", w72p == null ? "–" : w72p + "%", w72.eligible ? nf(w72.trained) + " of " + nf(w72.eligible) + " new members" : "no one 3 days in yet"),
    tile("meal", "First meal logged", meal == null ? "–" : nf(meal), meal == null ? "Not measured yet" : mem ? pc(meal, mem) + "% of members" : ""),
    tile("wk2", "Still training in week 2", wk2 == null ? "–" : wk2 + "%", r.eligible ? nf(r.week2) + " of " + nf(r.eligible) + " with a plan" : "no one 14 days in yet")];
  return sec("hretention", "Retention", "members", "Members", tiles(T)); }

// ---------- 4. Experiments ----------
const reviewDay = s => { const m = String(s || "").match(/(\d{4}-\d{2}-\d{2})|([A-Z][a-z]{2,8}\.? \d{1,2})/); return m ? m[0] : cut(s, 24); };
function vExperiments(C){ const X = (X0 => Array.isArray(X0) ? X0 : [])(C.M.m && C.M.m.x && C.M.m.x.exps), run = X.filter(e => e[1] === "running"), L = C.M.P && C.M.P.loop;
  if (!X.length && !L) return sec("hexp", "Experiments", "growth#score", "Growth workers", none(locked() ? "Unlock HQ to see the experiments." : "No experiments reported yet."));
  const running = run.length ? `<ul class="hlist">${run.slice(0, 4).map(e => row(e[0], cut(plain(e[2]), 90), e[4] ? "Review " + reviewDay(e[4]) : "No review date", e[4] ? "ok" : "warn", "growth#score")).join("")}</ul>` : none("Nothing running right now.");
  const R = []; if (L){ for (const x of L.won || []) R.push(["Won", "ok", x]); for (const x of L.flopped || []) R.push(["Flopped", "bad", x]); }
  const res = L ? `<h3 class="hsub">Results <span class="hsn">${esc(plural(L.measuring || 0, "still measuring", "still measuring"))}${L.week ? " · " + esc(nf(L.week.logged)) + " of " + esc(nf(L.week.quota)) + " logged this week" : ""}</span></h3>`
    + (R.length ? `<ul class="hlist">${R.slice(0, 5).map(([v, h, x]) => row(v, cut(plain(x.action || ""), 90), nf(x.signed_up) + " joined · " + nf(x.trained) + " trained", h, "growth#score")).join("")}</ul>` : none("No results yet: nothing has won or flopped this week.")) : "";
  return sec("hexp", "Experiments", "growth#score", "Growth workers", `<h3 class="hsub">Running <span class="hsn">${esc(plural(run.length, "experiment"))}</span></h3>` + running + res); }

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
  const beatL = beats.length ? `<h3 class="hsub">Systems</h3><ul class="hlist">${beats.map(b => row(b.name, plain(b.note || ""), {ok: "OK", warn: "Slow", bad: "Down", off: "Off"}[b.h] || "", b.h === "ok" ? "ok" : b.h, "system")).join("")}</ul>` : "";
  const gate = G.length ? `<div id="hgoing"><h3 class="hsub">Ship gate: approved, going live</h3><ul class="hlist">${G.slice(0, 4).map(x => row("Approved, going live" + (x.n ? " #" + x.n : ""), cut(x.title, 70), x.state, x.h, x.go || "approvals")).join("")}</ul></div>` : "";
  const deskL = team.length ? `<h3 class="hsub">Workers and computers <span class="hsn">${esc(nf(team.filter(d => d.st === "work").length))} working · ${esc(nf(team.filter(d => d.st === "idle").length))} idle</span></h3><ul class="hlist">${team.slice().sort((a, b) => (["stuck", "warn"].includes(b.st) - ["stuck", "warn"].includes(a.st)) || a.name.localeCompare(b.name)).map(d => row(d.name, cut(plain(d.line || d.job || ""), 90), d.label, DSTH[d.st] || "off", "office")).join("")}</ul>` : "";
  const lb = W && W.length ? `<div id="hworkers"><h3 class="hsub">Growth workers, closest to target first</h3><ol class="hlb">${W.slice(0, 6).map((x, i) => { const o = openW.has(x.name), tg = x.r != null && x.tgt ? `${x.r}% against a ${x.tgt}% target.` : x.r != null ? `${x.r}% so far.` : "";
      return `<li data-h="${x.h}"${o ? ' class="open"' : ""}><button type="button" class="hwb" data-w="${esc(x.name)}" aria-expanded="${o}"><span class="hrk">${i + 1}</span>
      <span class="hwm"><span class="hwt"><b>${esc(x.name)}</b><span class="hwn">${esc(x.num)}</span></span><span class="hmtr" role="img" aria-label="${esc(x.r != null && x.tgt ? x.r + "% against a " + x.tgt + "% target" : x.prog + "% of target")}"><u style="width:${Math.max(2, x.prog)}%"></u></span>
      ${x.doing ? `<span class="hwd">${esc(x.doing)}</span>` : ""}${tg || VER[x.v] ? `<span class="hwx">${esc([tg, VER[x.v] ? "Trend: " + VER[x.v].toLowerCase() + "." : ""].filter(Boolean).join(" "))}</span>` : ""}</span></button></li>`; }).join("")}</ol></div>` : "";
  const body = gate + beatL + deskL + lb || none(locked() ? "Unlock HQ to see the workers." : "Nothing reporting yet.");
  return fold("hsys", "home:sys", red > 0 || (C.isOpen && C.isOpen("home:sys")), "Workers and system health", note, body, red ? "red" : ""); }

// ---------- 6. Activity log ----------
function events(C){ const out = [], tel = S.tel || {}, t0 = Date.now() - 864e5;
  for (const e of Array.isArray(tel.ev) ? tel.ev : []){ const at = toMs(e[0]); if (!(at > t0)) continue; out.push({at, who: who(e[1]), text: tidy(e[3]), bad: BAD.test(e[2] + " " + e[3]) && !/\bnot (the app|a failure)\b/i.test(e[3])}); }
  for (const f of (C.M.m.feed || [])){ const at = toMs(f[0]); if (!(at > t0)) continue; out.push({at, who: who(f[1]), text: tidy(f[3] || f[2]), bad: f[2] === "failed"}); }
  return out.filter(e => e.text).sort((a, b) => b.at - a.at); }
function vLog(C){ const E = events(C), bad = E.filter(e => e.bad).length;
  const note = esc(plural(E.length, "update")) + (bad ? ` · <span class="hwarn">${esc(plural(bad, "problem"))}</span>` : "");
  const feed = E.length ? `<ol class="hfeed">${E.slice(0, 40).map(e => `<li${e.bad ? ' class="bad"' : ""}><time>${esc(clock(e.at))}</time><div><b>${esc(e.who)}</b><span>${esc(cut(e.text, 160))}</span></div></li>`).join("")}</ol>${E.length > 40 ? `<p class="hmore">${esc(E.length - 40)} older updates on Settings → Logs.</p>` : ""}`
    : none(locked() ? "Unlock HQ to see today's work." : "Nothing reported in the last 24 hours.");
  return fold("hlog", "home:log", C.isOpen && C.isOpen("home:log"), "Activity log", note, feed + String(C.inbox || "").replace("<h2>From Vesper</h2>", '<h3 class="hsub">From Vesper</h3>'), ""); }

function html(C){ const N = needs(C), W = workers(C);
  return `<div id="home">${kpiStrip(C)}${vNeeds(C, N)}${vBroken(C)}${vGrowth(C)}${vRetention(C)}${vExperiments(C)}${vSystem(C, W)}${vLog(C)}</div>`; }

// ---------- Taps ----------
document.addEventListener("click", e => { const t = e.target.closest && e.target.closest("#home button"); if (!t) return;
  if (t.classList.contains("hwb")){ const k = t.dataset.w, o = !openW.has(k); o ? openW.add(k) : openW.delete(k); t.setAttribute("aria-expanded", String(o)); t.parentElement.classList.toggle("open", o); return; }
  if (t.dataset.homeAp && HQ.v2 && HQ.v2.actRow){ HQ.v2.actRow(t.dataset.apid, t.dataset.homeAp); return; }
  if (t.dataset.mail){ if (HQ.inbox){ const id = t.dataset.mail; HQ.inbox.open(t); if (id && id !== "1" && HQ.inbox.thread) HQ.inbox.thread(id); } return; }
  if (!t.dataset.go || !HQ.v2 || !HQ.v2.setTab) return;
  const [tab, s] = t.dataset.go.split("#"); HQ.v2.setTab(tab);
  if (s) requestAnimationFrame(() => requestAnimationFrame(() => { const el = document.getElementById(s); if (el) el.scrollIntoView({block: "start"}); })); });

HQ.home = {html, needs, kpiSpark};
})();
