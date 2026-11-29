"use strict";
/* Mileset HQ v2 (Nov 29): a calm command center in three tabs, drawn from HQ's core (core.js) and the one live read
   /api/hq-state (api/hq_state.mjs). Plain English up top, raw logs only in System & Logs.
   Guardrail: no button here sends, spends, merges or changes anything by itself. Approve and Reject hand his decision
   to Vesper through the encrypted mailbox (HQ.send), and Vesper's own approval path does the rest. */
(() => {
const {S, plain, ago, when, money} = HQ;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const cut = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const toMs = t => t == null || t === "" ? NaN : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
const now = () => Date.now() + (S.telSkew || 0);
const pct = (a, b) => b > 0 ? Math.round(1000 * a / b) / 10 : null;
const DAY_CAP = 5, ACTIONS_CAP = 2000;
function dur(ms){ if (!(ms > 0)) return "now"; const m = Math.round(ms / 60e3), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mm = m % 60;
  return d ? d + "d " + h + "h" : h ? h + "h " + mm + "m" : mm + "m"; }
function agoS(sec){ return sec < 60 ? Math.round(sec) + "s ago" : sec < 3600 ? Math.round(sec / 60) + " min ago" : sec < 86400 ? Math.round(sec / 3600) + " h ago" : Math.round(sec / 86400) + " days ago"; }
function nextMonday(){ const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return d.getTime(); }
// plain words for anything that arrives as a raw key (snake_case, short codes, ISO dates)
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const words = s => cap1(String(s == null ? "" : s).replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b(hq|ai|api|seo|ig|mrr|e2e)\b/gi, m => m.toUpperCase()));
const DS = {w: "working", i: "idle", f: "failed", x: "failed", p: "paused", o: "off", r: "retired"}, dst = d => DS[d.s] || words(d.s).toLowerCase();
const dayLbl = d => { const t = Date.parse(String(d).length === 10 ? d + "T12:00:00" : d); return isNaN(t) ? String(d || "") : new Date(t).toLocaleDateString([], {month: "short", day: "numeric"}); };
const RUNST = {success: "Passed", failure: "Failed", timed_out: "Timed out", cancelled: "Cancelled", in_progress: "Running", queued: "Waiting to run", running: "Running", skipped: "Skipped", neutral: "Passed", action_required: "Needs a look", startup_failure: "Didn't start"};
const runSt = s => RUNST[s] || words(s);
const EVK = {push: "Push notifications", email: "Emails", emails: "Emails", weekly: "Weekly member email", cron: "Hourly job", strava: "Strava sync", garmin: "Garmin sync", signup: "Sign-ups", ask: "Coach questions"};
const evKind = k => EVK[k] || words(String(k || "").replace(/[-.]/g, " "));
const SRCN = {ig: "Instagram", insta: "Instagram", instagram: "Instagram", ig_bio: "Instagram bio link", fb: "Facebook", facebook: "Facebook", meta: "Meta ads", ad: "Meta ads", ads: "Meta ads",
  tt: "TikTok", tiktok: "TikTok", unknown: "Not tagged (came in directly)", none: "Not tagged (came in directly)", direct: "Not tagged (came in directly)", "": "Not tagged (came in directly)",
  google: "Google search", seo: "Google search", email: "Email", outreach: "Outreach email", referral: "Member referral", calc: "Website calculator"};
function srcName(k){ k = String(k == null ? "" : k).trim(); const lk = k.toLowerCase();
  if (SRCN[lk] != null) return SRCN[lk];
  if (/^said-/.test(lk)) return "They told us: " + words(k.slice(5).replace(/-/g, " ")).toLowerCase();
  let m = lk.match(/^member_invite_([a-z0-9]+)(?:_\d+)?$/); if (m) return "Invite from member " + cap1(m[1]);
  m = lk.match(/^(ig|fb|tt|insta|meta)[_-](.+)$/); if (m) return SRCN[m[1]] + ": " + words(m[2].replace(/-/g, " ")).toLowerCase();
  return words(k.replace(/-/g, " ")); }
const VERD = {up: "trending up", down: "trending down", flat: "holding steady"};
const DST0 = {queued: "With Vesper", sending: "Sending", awaiting_telegram_approval: "Waiting for your OK", running: "Vesper is on it", completed: "Done",
  rejected: "Vesper didn't run it", failed: "It failed", manual: "Copied for you to send", offline: "Sends when you're back online"};
const cmdSt = s => DST0[s] || words(s);
const ROLE = r => HQ.ROLE[r] || String(r || "").replace(/[-_]/g, " ").replace(/^\w/, c => c.toUpperCase());

// his decisions on this device (so a card leaves at once and says what happened), kept a day
const DEC = HQ.ls.get("hq2-dec", {}); for (const k of Object.keys(DEC)) if (Date.now() - DEC[k].at > 864e5) delete DEC[k];
const UI = {tab: HQ.ls.get("hq2-tab", "overview"), open: new Set(), q: "", arm: "", armT: 0};
let M = null, fin = null, finRec = null;

// ---------- the live model this page draws ----------
function build(){
  const m = HQ.model(), hs = m.hs || null, h2 = m.h2 || {}, P = m.P || {}, t = now();
  const sc = h2.scorecard || P.sc || null;
  // heartbeat
  const beats = [], alerts = [];
  let age = HQ.relayAge(); const seen = hs && hs.vesper && hs.vesper.relay_last_seen;
  if (age == null && seen) age = Math.max(0, (t - Date.parse(seen)) / 1000);
  const unlocked = !!HQ.keyStr();
  beats.push({id: "relay", name: "Vesper Relay", h: age == null ? (unlocked ? "bad" : "off") : age <= 180 ? "ok" : age <= 900 ? "warn" : "bad",
    note: age == null ? (unlocked ? "no heartbeat yet" : "locked") : "seen " + agoS(age)});
  if (age != null && age > 900) alerts.push({h: "bad", text: "Vesper Relay hasn't checked in for " + dur(age * 1000) + ". It normally checks in every minute, so the numbers here may be old and nothing new will run until it's back."});
  else if (age == null && unlocked && hs) alerts.push({h: "bad", text: "Vesper Relay hasn't sent a heartbeat to HQ yet, so its live status is unknown."});
  const cl = h2.claude || null, reset = cl && cl.reset_at ? toMs(cl.reset_at) : nextMonday();
  beats.push({id: "claude", name: "Claude · Duet", h: cl && cl.pct != null ? (cl.pct >= 90 ? "bad" : cl.pct >= 75 ? "warn" : "ok") : "off",
    note: (cl && cl.pct != null ? Math.round(cl.pct) + "% of Ultra used" : "usage not connected") + " · resets in " + dur(reset - Date.now())});
  const dev = h2.dev || {};
  for (const [id, name] of [["mac", "Mac"], ["stark", "Stark"], ["govee", "Govee lights"]]){ const d = dev[id];
    if (!d){ beats.push({id, name, h: "off", note: "not reporting yet"}); continue; }
    const a = (t - toMs(d.ts || d.at)) / 1000, ok = d.ok !== false;
    beats.push({id, name, h: !ok || !(a >= 0) ? "bad" : a <= 900 ? "ok" : a <= 86400 ? "warn" : "bad",
      note: (a >= 0 ? (a <= 900 ? "online · " : a <= 86400 ? "idle · " : "offline · ") + "seen " + agoS(a) : "no check-in time") + (d.busy ? " · busy" : "") + (d.on === true ? " · on" : d.on === false ? " · off" : "")}); }
  // workers: the scorecard's active vs auto-retired growth workers, plus every scheduled desk's heartbeat window
  const retired = new Set(((sc && sc.retired) || []).map(r => typeof r === "string" ? r : r.key || r.name));
  // a run counts as missed only when Vesper has published since it was due and still hasn't moved it
  const desks = Object.values(m.desks || {}), late = [], pubT = Math.max(toMs(m.pub && m.pub.t) || 0, toMs(P.t) || 0);
  for (const d of desks){ if (/retired|off|disabled/i.test(dst(d))) retired.add(d.id);
    const nx = toMs(d.next); if (nx > 0 && nx < pubT - 30 * 60e3 && !/paused|offline|retired|off/i.test(dst(d))) late.push({d, by: t - nx}); }
  const scoreActive = sc && sc.cards ? sc.cards.filter(c => !retired.has(c.key)).length : null;
  const active = scoreActive != null ? scoreActive : desks.filter(d => !retired.has(d.id)).length;
  beats.push({id: "workers", name: "Workers", h: !desks.length && !sc ? "off" : late.length ? "warn" : desks.some(d => dst(d) === "failed") ? "warn" : "ok",
    note: (desks.length || sc ? active + " active · " + retired.size + " retired" : "no roster yet") + (late.length ? " · " + late.length + " late" : "")});
  for (const x of late.slice(0, 3)) alerts.push({h: "warn", text: ROLE(x.d.id) + " missed its " + when(toMs(x.d.next)) + " run (" + dur(x.by) + " late)."});
  // money
  const sp = m.spend, ps = HQ.pauseState(), spCap = sp.cap || DAY_CAP;
  const spPct = sp.known ? Math.round(100 * sp.today / spCap) : null;
  if (spPct != null && spPct >= 100) alerts.push({h: "bad", text: "Today's spend reached the " + money(spCap) + " cap, so Vesper's paid work is paused until the day resets."});
  else if (spPct != null && spPct >= 80) alerts.push({h: "warn", text: "Today's spend is at " + spPct + "% of the " + money(spCap) + " cap. Vesper pauses paid work at 100%."});
  const act = h2.actions || null;
  if (act && act.used != null && act.used >= (act.cap || ACTIONS_CAP)) alerts.push({h: "bad", text: "GitHub Actions minutes for the month are used up (" + act.used + " of " + (act.cap || ACTIONS_CAP) + ")."});
  for (const r of m.incidents || []) if (r[1] === "critical") alerts.push({h: "bad", text: plain(r[3] || r[0] || "A critical incident is open.")});
  return {m, hs, h2, P, sc, beats, alerts, late, retired, active, sp, spCap, spPct, ps, act, gate: gateItems(m), autos: autos(m), fails: failing(m)}; }

function gateItems(m){ const P = m.P || {}, out = [], t = Date.now();
  for (const p of m.needs) out.push({key: "pr:" + p.n, kind: "pr", n: p.n, pr: p, url: p.url, title: plain(p.t),
    why: plain(String(p.b || "").replace(/^\s*NEEDS MATTHEW:?\s*/i, "").split(/\n\s*\n/)[0]).slice(0, 260)});
  for (const a of P.a || []){
    if (a.k === "pr" && a.repo === "Hybrid") continue;            // app changes come from GitHub's own list above
    const kind = a.k === "pr" ? "upgrade" : a.k === "email" ? "email" : /spend|ads?|budget/i.test(a.k || "") ? "spend" : /server|infra|upgrade/i.test(a.k || "") ? "server" : "ask";
    out.push({key: (a.k || "x") + ":" + (a.repo || "") + (a.id || a.n || String(a.title || "").replace(/\d+/g, "#")), kind, n: a.n, ref: a.id || "", url: a.url,
      title: plain(a.title), why: plain(a.why || ""), who: a.who ? String(a.who).split(/[\s@]/)[0] : "", trigger: plain(a.trigger || ""), preview: String(a.preview || ""), cost: a.cost}); }
  return out.filter(c => !DEC[c.key] && HQ.optv("ship:" + c.n) !== 1 && HQ.optv("hold:" + c.n) !== 1 && !(HQ.optv("defer:" + c.key) > t)); }
function autos(m){ const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  return ((m.pub && m.pub.tl) || []).filter(r => toMs(r[0]) >= d0.getTime()).sort((a, b) => toMs(b[0]) - toMs(a[0])); }
function failing(m){ const seen = {}, bad = [];
  for (const r of S.runs || []){ if (seen[r.name]) continue; seen[r.name] = 1; if (/failure|timed_out|cancelled/.test(r.st)) bad.push(r); }
  return bad; }

// ---------- pieces ----------
const dotb = (h, name, note, id) => `<div class="beat" role="listitem" data-h="${h}" data-beat="${esc(id)}" title="${esc(name + ": " + note)}"><i class="dot"></i><div><b>${esc(name)}</b><span>${esc(note)}</span></div></div>`;
const meter = (p, h) => `<div class="meter" data-h="${h || "ok"}"><u style="width:${Math.max(0, Math.min(100, p || 0))}%"></u></div>`;
const hOf = p => p >= 100 ? "bad" : p >= 80 ? "warn" : "ok";
const empty = t => `<div class="empty">${t}</div>`;
const nc = (what, why) => `<p class="nc"><span class="pill" data-h="off">Not connected yet</span> ${esc(what)}${why ? ": " + esc(why) : ""}</p>`;
// every bar carries its own number; with many bars (30 days) the numbers stand upright so they still fit on a phone
function bars(days, valIdx, cls, what){ const v = days.map(d => +d[valIdx] || 0), mx = Math.max(0.0001, ...v), n = v.length, dense = n > 16, isMoney = cls === "money";
  const fmt = x => isMoney ? (x >= 100 ? "$" + Math.round(x) : money(x)) : x >= 10000 ? Math.round(x / 1000) + "k" : x >= 1000 ? (Math.round(x / 100) / 10) + "k" : String(Math.round(x * 10) / 10);
  const top = dense ? 66 : 80, mid = Math.floor((n - 1) / 2);
  const lbl = i => days[i] ? dayLbl(days[i][0]) : "";
  return `<figure class="chart${dense ? " dense" : ""}" role="img" aria-label="${esc((what || "Daily chart") + ", " + lbl(0) + " to " + lbl(n - 1))}"><div class="bars ${cls || ""}">${v.map((x, i) =>
      `<div class="col" title="${esc(lbl(i) + ": " + fmt(x))}"><span class="val${x ? "" : " z"}">${esc(fmt(x))}</span><i class="${x ? "" : "zero"}" style="height:${x ? Math.max(3, Math.round(top * x / mx)) : 1.5}%"></i></div>`).join("")}</div>
    <div class="axis"><span>${esc(lbl(0))}</span>${n > 4 ? `<span>${esc(lbl(mid))}</span>` : ""}<span>${esc(lbl(n - 1))}</span></div></figure>`; }

function drawBar(){ $("#beats").innerHTML = M.beats.map(b => dotb(b.h, b.name, b.note, b.id)).join("");
  const a = S.hsAt || S.telAt || S.at; $("#synced").textContent = S.busy ? "Syncing…" : a ? "Updated " + ago(a) : "";
  $("#alerts").innerHTML = M.alerts.map(x => `<div class="alert ${x.h === "warn" ? "warn" : ""}" data-h="${x.h}" role="alert"><i class="dot"></i><div>${esc(x.text)}</div></div>`).join(""); }

// ---------- Tab 1: Overview ----------
function vBrief(){ const g = M.gate.length, urgent = M.alerts.filter(a => a.h === "bad").length, night = new Date(); night.setHours(-3, 0, 0, 0);
  const shipped = (M.m.shipped || []).filter(p => Date.parse(p.m) >= night.getTime()).length, runs = ((M.m.pub && M.m.pub.tl) || []).filter(r => toMs(r[0]) >= night.getTime());
  const runBad = runs.filter(r => r[2] === false || r[2] === 0).length;
  const parts = [];
  parts.push(urgent ? urgent + " urgent issue" + (urgent > 1 ? "s" : "") + " below." : "Everything that reports to HQ is running.");
  parts.push(g ? g + " thing" + (g > 1 ? "s need" : " needs") + " your OK in the Ship Gate." : "Nothing needs your OK.");
  if (M.sp.known) parts.push("Spend today is " + money(M.sp.today) + " of " + money(M.spCap) + ".");
  const lines = M.h2.brief && Array.isArray(M.h2.brief.lines) ? M.h2.brief.lines : [];
  return `<section class="card" id="brief"><p class="say">${esc(parts.join(" "))}</p><div class="tiles">
    <div class="tile"><span>Overnight</span><b class="num">${shipped + runs.length}</b><em>${esc(shipped + " change" + (shipped === 1 ? "" : "s") + " went live, " + runs.length + " background run" + (runs.length === 1 ? "" : "s") + (runBad ? " (" + runBad + " failed)" : ""))}</em></div>
    <div class="tile" data-h="${g ? "warn" : "ok"}"><span>Waiting for your OK</span><b class="num">${g}</b><em>${g ? "in the Ship Gate below" : "all clear"}</em></div>
    <div class="tile" data-h="${M.spPct == null ? "off" : hOf(M.spPct)}"><span>Spend today</span><b class="num">${M.sp.known ? esc(money(M.sp.today)) : "–"}</b><em>${M.sp.known ? "of the " + esc(money(M.spCap)) + " cap (" + M.spPct + "%)" : "arrives with Vesper's heartbeat"}</em></div>
    <div class="tile" data-h="${urgent ? "bad" : "ok"}"><span>Urgent issues</span><b class="num">${urgent}</b><em>${urgent ? "see the red notes above" : "none"}</em></div>
  </div>${lines.length ? `<p class="mut sm" style="margin:12px 0 0">${esc(lines.slice(0, 2).map(plain).join(" "))}</p>` : ""}</section>`; }

function checksLine(it){ if (it.kind !== "pr") return "";
  if (!it.pr.sha) return `<div class="k"><span class="pill" data-h="off">Checks not available</span></div>`;
  const c = S.checks[it.pr.sha]; if (!c){ HQ.loadChecks(it.pr); return `<span class="pill" data-h="off">Checking the Ship Gate Guard…</span>`; }
  const g = c.runs.find(r => /ship.?gate.?guard/i.test(r.name)), gs = g ? g.st : null;
  const guard = gs == null ? `<span class="pill" data-h="off">Ship Gate Guard: not run</span>` : gs === "running" ? `<span class="pill" data-h="warn">Ship Gate Guard: running</span>`
    : ["success", "neutral", "skipped"].includes(gs) ? `<span class="pill" data-h="ok">Ship Gate Guard: Pass</span>` : `<span class="pill" data-h="bad">Ship Gate Guard: Fail</span>`;
  const all = c.bad ? `<span class="pill" data-h="bad">Other checks: failing</span>` : c.ok ? `<span class="pill" data-h="ok">All checks pass</span>` : c.runs.length ? `<span class="pill" data-h="warn">Checks still running</span>` : "";
  return `<div class="k">${guard}${all}</div>`; }
const KIND = {pr: "App change", upgrade: "Vesper upgrade", email: "Founder email", spend: "Spend", server: "Server change", ask: "Decision"};
function vItem(it){ const armed = UI.arm && UI.arm.startsWith(it.key + "|") && Date.now() - UI.armT < 5e3 ? UI.arm.slice(it.key.length + 1) : "";
  const blocked = HQ.pauseState().paused && it.kind !== "pr";
  return `<article class="item" data-key="${esc(it.key)}"><div class="k">${esc(KIND[it.kind])}${it.n ? " #" + esc(it.n) : ""}${it.cost ? ` <span class="pill" data-h="warn">about ${esc(money(it.cost))}</span>` : ""}</div>
    <p class="t">${esc(it.kind === "email" && it.who ? "Email to " + it.who : it.title)}</p>
    ${it.kind === "email" ? `<p class="why">${esc(it.trigger || "No workout 72 hours after joining")}${it.title ? " · " + esc(it.title) : ""}</p>` : it.why ? `<p class="why">${esc(cut(it.why, 260))}</p>` : ""}
    ${checksLine(it)}
    ${it.preview ? `<details class="pv" data-open="pv:${esc(it.key)}"${UI.open.has("pv:" + it.key) ? " open" : ""}><summary>Read the email</summary><div>${esc(it.preview)}</div></details>` : ""}
    ${it.url ? `<p class="xs"><a href="${esc(it.url)}" target="_blank" rel="noopener">Details</a></p>` : ""}
    <div class="acts"><button class="btn yes" data-dec="yes" data-k="${esc(it.key)}"${blocked ? " disabled title=\"Paused: today's spend cap is reached\"" : ""}>${armed === "yes" ? "Tap again to approve" : "Approve"}</button>
      <button class="btn no" data-dec="no" data-k="${esc(it.key)}">${armed === "no" ? "Tap again to reject" : "Reject"}</button></div></article>`; }
function decRow(d){ const r = S.out.find(x => x.id === d.id), st = r ? cmdSt(r.st) : "Sent";
  return `<div class="row"><div class="g done"><b>${esc(d.label)}</b><span>${esc(st + " · " + ago(d.at))}</span></div></div>`; }
function vGate(){ const G = M.gate, dec = Object.entries(DEC).sort((a, b) => b[1].at - a[1].at).slice(0, 5);
  const A = M.autos, ok = A.filter(r => r[2] !== false && r[2] !== 0).length;
  let h = `<section class="card" id="gate"><h2>Ship Gate</h2><p class="sub">Only the things waiting for your OK. Tap Approve or Reject and Vesper carries it out.</p><div class="gate">`;
  h += G.length ? G.map(vItem).join("") : empty(HQ.keyStr() ? "Nothing is waiting for you. New founder emails, app changes that need you, and spend or server changes land here." : "Unlock HQ to see what's waiting for you.");
  if (dec.length) h += `<div class="rows">${dec.map(([, d]) => decRow(d)).join("")}</div>`;
  h += `<details class="auto" data-open="autos"${UI.open.has("autos") ? " open" : ""}><summary>${A.length} background task${A.length === 1 ? "" : "s"} ran automatically today${A.length && ok < A.length ? " (" + (A.length - ok) + " didn't finish)" : ""} ▾</summary>${A.length ? `<ul>${A.slice(0, 40).map(r => `<li>${esc(when(toMs(r[0])))} · ${esc(ROLE(r[1]))}${r[2] === false || r[2] === 0 ? " · didn't finish" : ""}</li>`).join("")}</ul>` : ""}</details>`;
  return h + `</div></section>`; }

function vMoney(){ const sp = M.sp, F = fin, hs = M.hs;
  let h = `<section class="card" id="money"><h2>Money</h2><p class="sub">What Vesper's AI costs, against the limits you set.</p>`;
  h += `<div class="m"><div class="l"><span>Today's spend</span><b class="num">${sp.known ? esc(money(sp.today)) + " of " + esc(money(M.spCap)) : "–"}</b></div>${meter(M.spPct, M.spPct == null ? "off" : hOf(M.spPct))}
    <p class="xs mut" style="margin:6px 0 0">${M.ps.paused ? "Paused now: " + esc(M.ps.reason || "cap reached") + "." : "Turns amber at 80%. At 100% Vesper pauses anything that costs money until tomorrow."}</p></div>`;
  if (sp.month != null && sp.monthCap) h += `<div class="m"><div class="l"><span>This month</span><b class="num">${esc(money(sp.month))} of ${esc(money(sp.monthCap))}</b></div>${meter(100 * sp.month / sp.monthCap, hOf(100 * sp.month / sp.monthCap))}</div>`;
  const A = M.act; h += A && A.used != null ? `<div class="m"><div class="l"><span>GitHub Actions minutes</span><b class="num">${esc(A.used)} of ${esc(A.cap || ACTIONS_CAP)}</b></div>${meter(100 * A.used / (A.cap || ACTIONS_CAP), hOf(100 * A.used / (A.cap || ACTIONS_CAP)))}</div>`
    : `<div class="m"><div class="l"><span>GitHub Actions minutes</span><b class="num">– of ${ACTIONS_CAP.toLocaleString()}</b></div>${nc("Vesper doesn't send this number yet", "the app's own checks are free because its code is public")}</div>`;
  h += `<h3>AI spend per day, last 30 days</h3>` + (F && F.days && F.days.length > 1 ? bars(F.days, 1, "money", "AI spend per day") + `<p class="xs mut" style="margin:6px 0 0">${esc(money(F.burn))} in 30 days · about ${esc(money(F.run30))} a month at this rate</p>` : empty(finRec && /failed|rejected/.test(finRec.st) ? "Vesper couldn't read its spend ledger just now." : HQ.keyStr() ? "Asking Vesper for its spend ledger (a few seconds, $0)." : "Unlock HQ to see the burn."));
  const runners = hs && hs.activation ? hs.activation.first_workout : null;
  h += `<div class="kv" style="margin-top:12px"><div><span>AI cost per member who trained</span><b class="num">${F && runners ? esc(money(F.burn / runners)) : "–"}</b><span>${F && runners ? "30 days of AI spend split across the " + runners + " members who did a first workout" : runners === 0 ? "no member has done a first workout yet" : "shows once the spend and member numbers arrive"}</span></div>
    <div><span>Monthly revenue (MRR)</span>${M.h2.mrr != null ? `<b class="num">${esc(money(M.h2.mrr))}</b>` : `<b>–</b><span class="pill" data-h="off">Not connected yet</span>`}<span>${esc(F && F.revenue_note ? plain(F.revenue_note) : "No pricing data reaches HQ yet.")}</span></div></div>`;
  return h + `</section>`; }

function vFounding(){ const hs = M.hs;
  let h = `<section class="card" id="founding"><h2>Members</h2><p class="sub">Live from the app. Real members only, so test accounts and yours are left out.</p>`;
  if (!hs) return h + empty(HQ.keyStr() ? "Waiting for the live numbers." : "Unlock HQ to see the live numbers.") + `</section>`;
  const f = hs.founding || {}, a = hs.activation || {}, r = hs.retention || {};
  h += `<div class="m"><div class="l"><span>Founding 100 spots claimed</span><b class="num">${esc(f.claimed)} / ${esc(f.max)} · ${esc(f.left)} left</b></div>${meter(100 * f.claimed / (f.max || 100), "ok")}</div>`;
  h += `<div class="m"><div class="l"><span>Did a first workout</span><b class="num">${esc(a.first_workout)} / ${esc(a.signed_up)} · ${a.rate != null ? esc(a.rate) + "%" : "–"}</b></div>${meter(a.rate, a.rate < 30 ? "bad" : a.rate < 60 ? "warn" : "ok")}
    ${a.within_72h && a.within_72h.eligible ? `<p class="xs mut" style="margin:6px 0 0">${esc(a.within_72h.trained)} of ${esc(a.within_72h.eligible)} recent members did it within 3 days of joining.</p>` : ""}</div>`;
  h += `<h3>Still training</h3>` + (r.eligible ? `<div class="hbar"><span>Week 1</span>${meter(100 * r.week1 / r.eligible, "ok")}<span class="v num">${esc(pct(r.week1, r.eligible))}%</span></div>
    <div class="hbar"><span>Week 2</span>${meter(100 * r.week2 / r.eligible, r.week2 < r.week1 * 0.6 ? "warn" : "ok")}<span class="v num">${esc(pct(r.week2, r.eligible))}%</span></div>
    <p class="xs mut" style="margin:4px 0 0">Of the ${esc(r.eligible)} members with a plan who joined 2+ weeks ago, how many trained in week 1 and in week 2.</p>` : empty("No member with a plan is 14 days in yet."));
  return h + `</section>`; }

const CH = [["ig", "Instagram", /^(said-)?(ig|insta)/i], ["fb", "Facebook / Meta", /^(said-)?(fb|facebook|meta|ad)/i], ["tt", "TikTok", /^(said-)?(tt|tiktok)/i]];
function social(){ const so = M.h2.social || {}, src = (M.hs && M.hs.sources) || {};
  return CH.map(([k, name, re]) => { const s = so[k] || {}; let su = 0; for (const [key, v] of Object.entries(src)) if (re.test(key)) su += v.signed_up || 0;
    return {k, name, reach: s.reach != null ? +s.reach : null, clicks: s.clicks != null ? +s.clicks : null, signups: M.hs ? su : null}; }); }
function vSocial(){ const L = social(), mx = k => Math.max(1, ...L.map(c => c[k] || 0)), col = {reach: "var(--sky)", clicks: "var(--ink2)", signups: "var(--brand)"};
  const row = (c, k, l) => `<div class="r"><span>${l}</span>${c[k] == null ? `<span class="nc2">Not connected yet</span>` : `<div class="meter"><u style="width:${Math.round(100 * c[k] / mx(k))}%;background:${col[k]}"></u></div><span class="num v">${esc(c[k])}</span>`}</div>`;
  return `<section class="card" id="social"><h2>Social channels</h2><p class="sub">Sign-ups are counted by the app from tagged links, all time. Reach and link clicks show up once each channel's data is connected.</p>
    <div class="gb">${L.map(c => `<div class="ch"><b>${esc(c.name)}</b><div class="ms">${row(c, "reach", "Reach")}${row(c, "clicks", "Link clicks")}${row(c, "signups", "Sign-ups")}</div></div>`).join("")}</div></section>`; }

function blockers(){ const parts = [], f = M.fails, needs = M.m.needs.length, heldFail = M.gate.filter(it => it.kind === "pr" && S.checks[it.pr.sha] && S.checks[it.pr.sha].bad).length;
  if (f.length) parts.push("the " + f.slice(0, 2).map(r => "“" + words(r.name) + "”").join(" and ") + " check" + (f.length > 1 ? "s" : "") + " failed on the live app");
  if (heldFail) parts.push(heldFail + " change" + (heldFail > 1 ? "s" : "") + " waiting for you " + (heldFail > 1 ? "have" : "has") + " failing checks");
  if (M.ps.paused) parts.push("paid work is paused by the spend cap");
  if (M.late.length) parts.push(M.late.length + " worker" + (M.late.length > 1 ? "s are" : " is") + " late");
  const inc = (M.m.incidents || []).length; if (inc) parts.push(inc + " incident" + (inc > 1 ? "s are" : " is") + " open");
  if (!parts.length) return needs ? "Nothing is broken. " + needs + " app change" + (needs > 1 ? "s wait" : " waits") + " only for your OK." : "Nothing is blocked and the latest checks on the live app passed.";
  const s = parts.join(", "); return s.charAt(0).toUpperCase() + s.slice(1) + "."; }
function vMissing(){ const hs = M.hs, st = hs && hs.stalled_72h, NC = (hs && hs.not_connected) || [];
  return `<section class="grid three" id="missing" aria-label="What we're missing">
    <div class="card"><h2>Haven't trained yet</h2><p class="sub">Members who joined 3+ days ago and haven't logged a workout.</p>${st ? `<p class="big num">${esc(st.total)}</p>
      <p class="mut sm" style="margin:6px 0 0">${esc(st.with_plan)} of them built a plan. The app already sent its own first-workout email to ${esc(st.app_emailed)}.</p>` : empty("Waiting for the live numbers.")}</div>
    <div class="card"><h2>Numbers HQ can't see yet</h2><p class="sub">And why.</p><div class="miss">${NC.length ? NC.map(n => `<p class="sm"><b>${esc(n.what)}</b><br><span class="mut">${esc(n.why)}</span></p>`).join("") : empty("Arrives with the live numbers.")}</div></div>
    <div class="card"><h2>Anything broken?</h2><p class="sub">Blockers and failed checks, in one sentence.</p><p style="margin:0;font-size:16px">${esc(blockers())}</p></div></section>`; }

function vOverview(){ return vBrief() + `<div class="grid two gap"><div class="stack">${vGate()}${vFounding()}</div><div class="stack">${vMoney()}${vSocial()}</div></div><div class="gap">${vMissing()}</div>`; }

// ---------- Tab 2: Growth & Money ----------
function vScore(){ const sc = M.sc;
  let h = `<section class="card" id="score"><h2>Growth workers</h2><p class="sub">Each worker owns one number. Ranked by how close it is to its target. Blue is on track, amber is behind, red is slipping, gray is retired.</p>`;
  if (!sc || !sc.cards) return h + empty("The scorecard reaches HQ once Vesper adds it to the private office (see HQ_CONTEXT.md).") + `</section>`;
  // the worker's own KPI when it has one (value, of, rate and target belong together), else its card number
  const L = sc.cards.map(c => { const k = c.kpi && c.kpi.value != null ? c.kpi : {value: c.value, of: c.of}, v = k.value, of = k.of || null;
    const r = k.rate_pct != null ? k.rate_pct : of ? Math.round(100 * v / of) : null, tgt = k.target_pct || null;
    const prog = r == null ? 0 : tgt ? Math.min(100, Math.round(100 * r / tgt)) : r; return {c, v, of, r, tgt, prog, ret: M.retired.has(c.key)}; }).sort((a, b) => (a.ret - b.ret) || (b.prog - a.prog));
  for (const x of (sc.retired || [])) if (!L.some(l => l.c.key === (x.key || x))) L.push({c: {name: x.name || x.key || x, kpi: {}}, v: 0, of: 0, r: 0, prog: 0, ret: true});
  h += L.map(x => `<div class="row" style="display:block;padding:10px 0;border-top:1px solid var(--line)"><div class="hbar" style="padding:0"><b>${esc(x.c.name)}</b>${meter(x.prog, x.ret ? "off" : x.c.verdict === "up" || (x.tgt && x.r >= x.tgt) ? "ok" : x.c.verdict === "down" ? "bad" : "warn")}<span class="v num">${x.of ? esc(x.v) + " / " + esc(x.of) : esc(x.v)}</span></div>
    <p class="xs mut" style="margin:4px 0 0">${esc(plain((x.c.kpi && x.c.kpi.kpi) || x.c.number || ""))}${x.tgt && x.r != null ? " · " + esc(x.r) + "% vs a " + esc(x.tgt) + "% target" : ""}${x.ret ? " · retired" : x.c.verdict ? " · " + esc(VERD[x.c.verdict] || words(x.c.verdict).toLowerCase()) : ""}</p></div>`).join("");
  return h + `${sc.at || sc.day ? `<p class="xs dim" style="margin:10px 0 0">Scored ${esc(sc.at ? when(sc.at) : dayLbl(sc.day))}.</p>` : ""}</section>`; }
function vChannels(){ const so = M.h2.social || {}, fol = so.ig_followers, ads = so.ads;
  let h = `<section class="card" id="channels"><h2>Social accounts</h2><p class="sub">Mileset's own Instagram, Facebook, Meta ads and TikTok.</p><div class="kv">
    <div><span>Instagram followers</span><b class="num">${fol ? esc(fol[0]) : "–"}</b><span>${fol ? "counted " + esc(dayLbl(fol[1])) : "not counted yet"}</span></div>
    <div><span>Posts scheduled</span><b class="num">${so.queue ? so.queue.length : "–"}</b><span>${so.queue ? "in the post queue" : "queue not reported yet"}</span></div></div>`;
  h += `<h3>Meta Ads</h3>` + (ads ? `<div class="kv"><div><span>Spend</span><b class="num">${esc(money(ads.spend))}</b></div><div><span>Clicks</span><b class="num">${esc(ads.clicks)}</b></div><div><span>Sign-ups</span><b class="num">${esc(ads.conv)}</b></div></div>`
    : nc("Meta Ads", "Vesper can't reach Meta yet, and no ad runs without your OK"));
  h += `<h3>TikTok</h3>` + (so.tt ? `<div class="kv"><div><span>Reach</span><b class="num">${esc(so.tt.reach)}</b></div><div><span>Link clicks</span><b class="num">${esc(so.tt.clicks)}</b></div></div>` : nc("TikTok", "no live numbers yet"));
  return h + `</section>`; }
function vSources(){ const src = (M.hs && M.hs.sources) || {}, L = Object.entries(src).sort((a, b) => b[1].signed_up - a[1].signed_up);
  return `<section class="card" id="sources"><h2>Where sign-ups come from</h2><p class="sub">All time, real members. "Trained" means they did at least one workout.</p>` + (L.length ? `<table><thead><tr><th>Came from</th><th>Signed up</th><th>Trained</th><th>2+ workouts in week 1</th></tr></thead><tbody>${L.slice(0, 20).map(([k, v]) => `<tr><td title="${esc(k)}">${esc(srcName(k))}</td><td class="num">${esc(v.signed_up)}</td><td class="num">${esc(v.trained)}</td><td class="num">${esc(v.w2_7d)}</td></tr>`).join("")}</tbody></table>` : empty("Waiting for the live numbers.")) + `</section>`; }
function vHistory(){ const hs = M.hs, F = fin;
  let h = `<section class="card" id="history"><h2>Day by day</h2><p class="sub">AI spend, visits and new members, one day at a time.</p><h3>AI spend per day</h3>`;
  h += F && F.days && F.days.length > 1 ? bars(F.days, 1, "money", "AI spend per day") : empty("Waiting for Vesper's spend numbers.");
  if (F && F.by_job && Object.keys(F.by_job).length){ const tot = Object.values(F.by_job).reduce((a, b) => a + b, 0) || 1;
    h += `<h3>What the last 30 days of spend went on</h3>` + Object.entries(F.by_job).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `<div class="hbar"><span>${esc(ROLE(k))}</span>${meter(100 * v / tot, "ok")}<span class="v num">${esc(money(v))}</span></div>`).join(""); }
  const V = hs && hs.visits; h += `<h3>Visits per day, last 14 days</h3>` + (V && V.days && V.days.length ? bars(V.days.map(d => [d[0], d[1] + d[2]]), 1, "", "Visits per day") + `<p class="xs mut" style="margin:6px 0 0">Website plus app sign-in page. Last 7 days: ${esc(V.site_7d)} website and ${esc(V.app_7d)} app visits.</p>` : empty("No visit counts yet."));
  const H = (hs && hs.history) || [];
  h += `<h3>Members so far, by day</h3>` + (H.length ? `<table><thead><tr><th>Day</th><th>Signed up</th><th>Built a plan</th><th>Trained</th><th>Stuck</th></tr></thead><tbody>${H.slice(-14).reverse().map(r => `<tr><td>${esc(dayLbl(r[0]))}</td>${r.slice(1).map(x => `<td class="num">${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : empty("No funnel history yet."));
  return h + `</section>`; }
function vGrowth(){ return `<div class="grid two"><div class="stack">${vScore()}${vSources()}${vPartners()}</div><div class="stack">${vChannels()}${vHistory()}</div></div>`; }
// Partner run clubs and gyms (Nov 29): each has a Founding page whose links tag sign-ups club_<slug> / gym_<slug>
// (tools/partner-pages.mjs, home/founding/partners.json). Joins that list to the live per-source counts, so a partner
// that has brought nobody yet still shows. Counts only, never names of members.
let PARTNERS = null, partnersAsked = false;
function partnerList(){ if (!partnersAsked){ partnersAsked = true;
    fetch("/home/founding/partners.json", {cache: "no-store"}).then(r => r.ok ? r.json() : null).then(j => { PARTNERS = j && Array.isArray(j.partners) ? j.partners : []; draw(); }).catch(() => { PARTNERS = []; draw(); }); }
  return PARTNERS || []; }
function partnerRows(src, list){ const R = new Map(), KIND = {club: "Run club", gym: "Gym"};
  for (const p of list) if (p && KIND[p.kind] && p.slug) R.set(p.kind + "_" + p.slug, {tag: p.kind + "_" + p.slug, name: String(p.name || p.slug), kind: KIND[p.kind], s: 0, t: 0, w: 0});
  for (const [k, v] of Object.entries(src || {})){ const m = /^(club|gym)_([a-z0-9-]+)$/.exec(k); if (!m) continue;
    const r = R.get(k) || {tag: k, name: m[2].replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()), kind: KIND[m[1]], s: 0, t: 0, w: 0};
    r.s = +(v && v.signed_up) || 0; r.t = +(v && v.trained) || 0; r.w = +(v && v.w2_7d) || 0; R.set(k, r); }
  return [...R.values()].sort((a, b) => b.t - a.t || b.s - a.s || a.name.localeCompare(b.name)); }
function vPartners(){ const hs = M.hs, L = partnerRows(hs && hs.sources, partnerList()), tot = L.reduce((a, r) => [a[0] + r.s, a[1] + r.t], [0, 0]);
  let h = `<section class="card" id="partners"><h2>Partner clubs and gyms</h2><p class="sub">Sign-ups through each partner's Founding page, all time, real members. "Trained" means they did at least one workout.</p>`;
  if (!L.length) return h + empty(hs ? "No partner pages yet. Outreach adds one with tools/partner-pages.mjs once a club or gym says yes." : "Waiting for the live numbers.") + `</section>`;
  h += `<table><thead><tr><th>Partner</th><th>Signed up</th><th>Trained</th><th>Trained rate</th></tr></thead><tbody>${L.map(r => `<tr><td title="${esc(r.tag)}">${esc(r.name)} <span class="xs mut">${esc(r.kind)}</span></td><td class="num">${esc(r.s)}</td><td class="num">${esc(r.t)}</td><td class="num">${r.s ? esc(pct(r.t, r.s)) + "%" : "–"}</td></tr>`).join("")}</tbody></table>`;
  return h + `<p class="xs mut" style="margin:8px 0 0">${esc(L.length)} partner${L.length === 1 ? "" : "s"} · ${esc(tot[0])} signed up · ${esc(tot[1])} trained.</p></section>`; }

// ---------- Tab 3: System & Logs ----------
const TOOLS = [["read_ceo_state", "Read the whole business state"], ["read_worker_scorecard", "Read the worker scorecard"], ["refresh_scorecard", "Re-score the workers"], ["read_lessons", "Read lessons learned"],
  ["read_roadmap", "Read the roadmap"], ["save_idea", "Park an idea"], ["read_next_moves", "Read the next moves"], ["mark_move_done", "Tick off a move"], ["read_stalled_members", "Count members with no first workout"],
  ["log_experiment", "Log an experiment"], ["read_experiments", "Read experiments"], ["log_event", "Log an event"], ["read_recent_events", "Read recent events"], ["read_member_voice", "Read what members say"],
  ["read_device_results", "Read Mac and Stark results"], ["trigger_mac", "Run a job on the Mac"], ["trigger_stark", "Run a job on Stark"], ["control_govee", "Control the Govee lights"], ["alert", "Alert you"]];
function vDevices(){ const B = id => M.beats.find(b => b.id === id);
  const dev = (id, name, what, extra) => { const b = B(id); return `<div class="item" data-dev="${id}"><div class="k"><span class="pill" data-h="${b.h}">${esc(b.note)}</span></div><p class="t">${esc(name)}</p><p class="why">${esc(what)}</p>
    <div class="ctl"><input type="text" id="ask-${id}" placeholder="Ask the ${esc(name)} to…" autocomplete="off" aria-label="Job for the ${esc(name)}"></div><div class="ctl">${extra || ""}<button class="btn small" data-devsend="${id}">Send to Vesper</button></div></div>`; };
  return `<section class="card" id="devices"><h2>Devices</h2><p class="sub">Type a job and Vesper asks you to confirm before anything runs.</p><div class="gate">
    ${dev("mac", "Mac", "Your Mac. Vesper can run research jobs on it.", "")}${dev("stark", "Stark", "Your Windows laptop. Vesper can run browser and file jobs on it.", "")}
    ${dev("govee", "Govee lights", "Your smart lights.", `<button class="btn small" data-govee="on">Lights on</button><button class="btn small" data-govee="off">Lights off</button>`)}</div></section>`; }
function vMailbox(){ const on = S.box.on, out = S.out.slice(0, 12);
  return `<section class="card" id="mailbox"><h2>Private line to Vesper</h2><p class="sub">Everything you tap here is locked with your key on this device before it's sent, so only Vesper can read it.</p>
    <div class="kv"><div><span>Connection</span><b>${on === true ? "Live" : on === false ? "Off" : "Checking"}</b></div><div><span>Key on this device</span><b>${HQ.keyStr() ? "Yes" : "No"}</b></div><div><span>Waiting to send</span><b class="num">${HQ.offlineCount()}</b></div></div>
    <h3>What you sent recently</h3>${out.length ? `<div class="rows">${out.map(r => `<div class="row"><div class="g"><b>${esc(r.label)}</b><span>${esc(cmdSt(r.st))} · ${esc(ago(r.at))}${r.say && plain(r.say).replace(/\.$/, "") !== cmdSt(r.st) ? " · " + esc(plain(r.say)) : ""}</span></div></div>`).join("")}</div>` : empty("No commands from this device in the last 3 days.")}</section>`; }
function vTools(){ const relay = M.beats.find(b => b.id === "relay"), T = M.h2.tools || {};
  return `<section class="card" id="tools"><h2>What Vesper can do</h2><p class="sub">The skills Vesper gives Claude. They're ready whenever Vesper is online.</p><div class="rows tools">${TOOLS.map(([k, w]) => { const t = T[k], h = t && t.ok === false ? "bad" : relay.h === "ok" ? "ok" : relay.h === "warn" ? "warn" : relay.h === "off" ? "off" : "bad";
    return `<div class="row" data-tool="${esc(k)}"><div class="g"><b>${esc(w)}</b></div><span class="pill" data-h="${h}">${h === "ok" ? "Ready" : h === "warn" ? "Slow" : h === "off" ? "Unknown" : "Unavailable"}</span></div>`; }).join("")}</div></section>`; }
function vWorkers(){ const D = Object.values(M.m.desks || {}).sort((a, b) => String(a.id).localeCompare(b.id)), late = new Set(M.late.map(x => x.d.id));
  return `<section class="card" id="workers"><h2>Scheduled workers</h2><p class="sub">Every worker that runs on a timer, and when it runs next.</p>` + (D.length ? `<table><thead><tr><th>Worker</th><th>Status</th><th>Last run</th><th>Next run</th></tr></thead><tbody>${D.map(d => `<tr><td>${esc(ROLE(d.id))}</td><td><span class="pill" data-h="${M.retired.has(d.id) ? "off" : late.has(d.id) || dst(d) === "failed" ? "bad" : /working|ok|idle/.test(dst(d)) ? "ok" : "warn"}">${esc(M.retired.has(d.id) ? "retired" : late.has(d.id) ? "late" : dst(d) === "failed" ? "last run failed" : dst(d) || "–")}</span></td><td>${esc(d.last ? ago(d.last) : "–")}</td><td>${esc(d.next ? when(d.next) : "–")}</td></tr>`).join("")}</tbody></table>` : empty("No worker roster yet.")) + `</section>`; }
function vServer(){ const sv = M.hs && M.hs.server, R = S.runs || [];
  return `<section class="card" id="server"><h2>Server and app checks</h2><p class="sub">The app server's own jobs, and the latest automatic tests on the live app.</p>
    <div class="kv"><div><span>Server's hourly job</span><b>${sv && sv.cron_last_ok ? esc(ago(sv.cron_last_ok)) : "–"}</b><span>last finished</span></div></div>
    ${sv && sv.events_24h && sv.events_24h.length ? `<h3>Server jobs, last 24 hours</h3><table><thead><tr><th>Job</th><th>Worked</th><th>Failed</th></tr></thead><tbody>${sv.events_24h.map(e => `<tr><td>${esc(evKind(e.kind))}</td><td class="num">${esc(e.ok)}</td><td class="num">${esc(e.failed)}</td></tr>`).join("")}</tbody></table>` : ""}
    <h3>Tests on the live app</h3>${R.length ? `<table><thead><tr><th>Test</th><th>Result</th><th>When</th></tr></thead><tbody>${R.slice(0, 12).map(r => `<tr><td>${esc(words(r.name))}</td><td><span class="pill" data-h="${r.st === "success" ? "ok" : /failure|timed_out|cancelled/.test(r.st) ? "bad" : "warn"}">${esc(runSt(r.st))}</span></td><td>${esc(ago(r.at))}</td></tr>`).join("")}</tbody></table>` : empty("No check results yet.")}</section>`; }
function feedRows(){ const L = [];
  for (const f of M.m.feed || []) L.push({at: toMs(f[0]), who: f[1], text: f[3] || f[2] || "", bad: /fail|error|alert/i.test(f[2] || "")});
  for (const r of (M.m.pub && M.m.pub.tl) || []) L.push({at: toMs(r[0]), who: r[1], text: r[2] === false || r[2] === 0 ? "run did not finish" : "run finished", bad: r[2] === false || r[2] === 0});
  for (const r of S.out) L.push({at: r.at, who: "hq", text: r.label + " → " + r.st, bad: /failed|rejected/.test(r.st)});
  for (const r of S.runs || []) L.push({at: toMs(r.at), who: "github", text: r.name + ": " + r.st + (r.title ? " (" + r.title + ")" : ""), bad: /failure|timed_out|cancelled/.test(r.st)});
  return L.filter(x => x.at > 0).sort((a, b) => b.at - a.at); }
function feedHTML(){ const q = UI.q.trim().toLowerCase(), L = feedRows().filter(x => !q || (x.who + " " + x.text).toLowerCase().includes(q)).slice(0, 300);
  return L.length ? L.map(x => `<div class="${x.bad ? "bad" : ""}"><time>${esc(new Date(x.at).toLocaleString([], {month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}))}</time> · ${esc(x.who)} · ${esc(x.text)}</div>`).join("") : `<div>Nothing matches.</div>`; }
function vFeed(){ return `<section class="card" id="rawfeed"><details class="fold" data-open="feed"${UI.open.has("feed") ? " open" : ""}><summary><h2>Technical log</h2><p class="sub">The raw, unfiltered activity, for when something needs digging into. Tap to open.</p></summary><input type="search" id="q" placeholder="Search the log" value="${esc(UI.q)}" aria-label="Search the activity feed"><div class="feed" id="feedlist">${feedHTML()}</div></details></section>`; }
function vSystem(){ return `<div class="grid two"><div class="stack">${vDevices()}${vWorkers()}${vMailbox()}</div><div class="stack">${vServer()}${vTools()}</div></div><div class="gap">${vFeed()}</div>`; }

// ---------- lock ----------
function drawLock(){ const el = $("#lock"), need = !HQ.keyStr(); el.hidden = !need; if (!need || el.dataset.on) return; el.dataset.on = 1;
  el.innerHTML = `<h2>Unlock HQ on this device</h2><p class="mut" style="margin:0">Open HQ from Vesper's private link, or paste that link here. Once per device. The key stays on this device.</p>
    <div class="row2"><input id="ukey" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste your private HQ link" aria-label="Private HQ link"><button id="ugo" class="btn small yes" type="button">Unlock</button></div><p id="umsg" class="dim sm" style="margin:8px 0 0"></p>`; }
function tryUnlock(){ const inp = $("#ukey"), msg = $("#umsg"), m = String((inp && inp.value) || "").trim().match(/(?:k=)?([A-Za-z0-9_-]{40,})\s*$/);
  if (!m){ msg.textContent = "That doesn't look like the private link. Copy the whole link."; return; }
  try { localStorage.setItem("hq-k", m[1]); } catch(e){ msg.textContent = "This browser won't let HQ remember the key (private browsing?)."; return; }
  inp.value = ""; msg.textContent = "Unlocking…"; $("#lock").hidden = true; location.hash = "k=" + m[1]; }

// ---------- draw ----------
const PANES = {overview: vOverview, growth: vGrowth, system: vSystem}, last = {};
let queued = false;
function draw(){ if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; M = build(); drawBar(); drawLock();
  for (const b of $$("#tabs button")) b.setAttribute("aria-selected", String(b.dataset.tab === UI.tab));
  for (const k of Object.keys(PANES)){ const el = $("#t-" + k); el.hidden = k !== UI.tab; }
  const el = $("#t-" + UI.tab), act = document.activeElement, keep = act && act.id && el.contains(act) && /^(q|ask-)/.test(act.id) ? {id: act.id, v: act.value, s: act.selectionStart} : null;
  const typed = {}; for (const i of $$("input[id^=ask-]", el)) typed[i.id] = i.value;
  const html = PANES[UI.tab](); if (last[UI.tab] !== html){ last[UI.tab] = html; el.innerHTML = html;
    for (const id in typed){ const i = $("#" + id); if (i) i.value = typed[id]; }
    if (keep){ const i = $("#" + keep.id); if (i){ i.value = keep.v; i.focus(); try { i.setSelectionRange(keep.s, keep.s); } catch(e){} } } }
  if (HQ.keyStr() && !finRec && S.box.on !== false) loadFin(); }); }
function loadFin(){ finRec = {st: "sending"}; HQ.ask({t: "read", q: "finance", range: "30d"}).then(r => { finRec = r || {st: "failed"}; if (!r) setTimeout(() => { finRec = null; draw(); }, 120e3); }); }
HQ.on(() => { if (finRec && finRec.result && finRec.result.fin) fin = finRec.result.fin; draw(); });

function setTab(t){ if (!PANES[t]) return; UI.tab = t; HQ.ls.set("hq2-tab", t); scrollTo(0, 0); draw(); }
$("#tabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) setTab(b.dataset.tab); });
$("#tabs").addEventListener("keydown", e => { if (!/Arrow(Left|Right)/.test(e.key)) return; const T = Object.keys(PANES), i = T.indexOf(UI.tab), n = T[(i + (e.key === "ArrowRight" ? 1 : T.length - 1)) % T.length]; setTab(n); $(`#tabs [data-tab=${n}]`).focus(); });
document.addEventListener("toggle", e => { const d = e.target; if (d.dataset && d.dataset.open){ d.open ? UI.open.add(d.dataset.open) : UI.open.delete(d.dataset.open); } }, true);
document.addEventListener("input", e => { if (e.target.id === "q"){ UI.q = e.target.value; const f = $("#feedlist"); if (f) f.innerHTML = feedHTML(); } });
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "ukey") tryUnlock(); if (e.key === "Enter" && e.target.id && e.target.id.startsWith("ask-")) devSend(e.target.id.slice(4)); });
async function decide(it, yes){ let cmd, label;
  if (it.kind === "pr"){ cmd = yes ? {t: "ship", n: it.n} : {t: "hold", n: it.n}; label = (yes ? "Approved" : "Rejected") + " app change #" + it.n; }
  else if (it.kind === "upgrade"){ cmd = yes ? {t: "install", n: it.n} : {t: "text", text: "Rejected in HQ: don't install Vesper upgrade #" + it.n + "."}; label = (yes ? "Approved" : "Rejected") + " Vesper upgrade #" + it.n; }
  else { const what = it.kind === "email" && it.who ? "the email to " + it.who + (it.title ? " (" + it.title + ")" : "") : it.title;
    cmd = {t: "text", text: (yes ? "Approved in HQ: " : "Rejected in HQ: ") + what + (it.ref ? " [" + it.ref + "]" : "")}; label = (yes ? "Approved: " : "Rejected: ") + cut(what, 70); }
  const rec = await HQ.send(cmd, label); if (!rec) return;
  DEC[it.key] = {v: yes ? "yes" : "no", at: Date.now(), label, id: rec.id}; HQ.ls.set("hq2-dec", DEC); draw(); }
function devSend(id){ const i = $("#ask-" + id), v = String((i && i.value) || "").trim(); if (!v) return HQ.toast("Type what you'd like it to do first.", "warn");
  const tool = {mac: "trigger_mac", stark: "trigger_stark", govee: "control_govee"}[id], name = {mac: "Mac", stark: "Stark", govee: "Govee lights"}[id];
  HQ.send({t: "text", text: "From HQ, for the " + name + " (" + tool + "): " + v}, name + ": " + cut(v, 60)).then(r => { if (r && i) i.value = ""; }); }
document.addEventListener("click", e => {
  if (e.target.closest("#ugo")) return tryUnlock();
  const d = e.target.closest("[data-dec]"); if (d){ const it = M.gate.find(x => x.key === d.dataset.k); if (!it) return; const want = d.dataset.dec + "";
    if (UI.arm === it.key + "|" + want && Date.now() - UI.armT < 5e3){ UI.arm = ""; d.disabled = true; decide(it, want === "yes"); return; }
    UI.arm = it.key + "|" + want; UI.armT = Date.now(); draw(); setTimeout(draw, 5100); return; }
  const ds = e.target.closest("[data-devsend]"); if (ds) return devSend(ds.dataset.devsend);
  const g = e.target.closest("[data-govee]"); if (g) HQ.send({t: "text", text: "From HQ, for the Govee lights (control_govee): turn the lights " + g.dataset.govee + "."}, "Govee lights " + g.dataset.govee);
  const b = e.target.closest("[data-beat]"); if (b) setTab(b.dataset.beat === "workers" || b.dataset.beat === "relay" || /mac|stark|govee/.test(b.dataset.beat) ? "system" : "overview"); });

let tt = null; HQ.setToast((t, kind) => { const el = $("#toast"); el.textContent = plain(t) || t; el.className = kind || ""; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => { el.hidden = true; }, 6000); });
setInterval(draw, 15e3);                                     // ages and countdowns move even when nothing new arrives
draw(); HQ.start();
HQ.v2 = {build: () => build(), blockers: () => { M = build(); return blockers(); }};     // tests/hq_v2.mjs
})();
