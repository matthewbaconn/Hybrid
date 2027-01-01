"use strict";
/* Mileset HQ v2 (Nov 29): a calm command center in seven sections, drawn from HQ's core (core.js) and the one live read
   /api/hq-state (api/hq_state.mjs). Plain English up top, raw logs only in System & Logs.
   Guardrail: no button here sends, spends, merges or changes anything by itself. Approve and Reject hand his decision
   to Vesper through the encrypted mailbox (HQ.send), and Vesper's own approval path does the rest. The Approvals tab
   (Nov 29, "I don't ever want to do anything on telegram anymore") says yes only with his owner passcode, asked for each action (Dec 3). */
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
// Dec 2, 5:54 PM (Matthew: "every time I scroll on the app it just moves me and refreshes"): a tab used to be rebuilt
// from scratch whenever any of its text changed, and "seen 12s ago" changes every second, so every few seconds the whole
// page under his thumb was thrown away and drawn again (a swiped strip snapped back, pictures reloaded, a scroll in
// progress stopped or jumped). morph() changes only what is different and keeps every other element as it is.
// Kept as they are: a canvas, anything marked data-live (a clock that ticks by itself), the state a script sets at run
// time (data-on, data-hi, data-c, and a style that only sets --custom properties), and what is typed in a field.
const MKEEP = new Set(["data-on", "data-hi", "data-c"]);
function morph(el, html){ const t = document.createElement("template"); t.innerHTML = html; mKids(el, t.content); }
function mSame(a, b){ return a.nodeType === b.nodeType && (a.nodeType !== 1 || (a.tagName === b.tagName && (a.id || "") === (b.id || "") && (a.getAttribute("data-k") || "") === (b.getAttribute("data-k") || "")
  && (a.getAttribute("data-apid") || "") === (b.getAttribute("data-apid") || ""))); }
function mKids(a, b){ const B = [...b.childNodes];
  for (let i = 0; i < B.length; i++){ const n = B[i], o = a.childNodes[i];
    if (!o) a.appendChild(n); else if (mSame(o, n)) mNode(o, n); else a.replaceChild(n, o); }
  while (a.childNodes.length > B.length) a.removeChild(a.lastChild); }
function mNode(o, n){
  if (o.nodeType !== 1){ if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
  if (o.tagName === "CANVAS") return;
  for (const {name} of [...o.attributes]) if (!n.hasAttribute(name) && !MKEEP.has(name) && !(name === "style" && /^\s*(--[\w-]+\s*:[^;]*;?\s*)+$/.test(o.getAttribute("style") || ""))) o.removeAttribute(name);
  for (const {name, value} of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
  if (o.tagName === "INPUT" && (o.type === "checkbox" || o.type === "radio")) o.checked = n.hasAttribute("checked");
  if (o.tagName === "TEXTAREA" || o.hasAttribute("data-live")) return;      // typed text, or a clock that ticks by itself
  mKids(o, n); }
function nextMonday(){ const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return d.getTime(); }
// plain words for anything that arrives as a raw key (snake_case, short codes, ISO dates)
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const words = s => cap1(String(s == null ? "" : s).replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b(hq|ai|api|seo|ig|mrr|e2e)\b/gi, m => m.toUpperCase()));
const DS = {w: "working", i: "idle", f: "failed", x: "failed", p: "paused", o: "off", r: "retired"}, dst = d => DS[d.s] || words(d.s).toLowerCase();
const dayLbl = d => { const t = Date.parse(String(d).length === 10 ? d + "T12:00:00" : d); return isNaN(t) ? String(d || "") : new Date(t).toLocaleDateString([], {month: "short", day: "numeric"}); };
const RUNST = {success: "Passed", failure: "Failed", timed_out: "Timed out", cancelled: "Cancelled", in_progress: "Running", queued: "Waiting to run", running: "Running", skipped: "Skipped", neutral: "Passed", action_required: "Needs a look", startup_failure: "Didn't start"};
const runSt = s => RUNST[s] || words(s);
const EVK = {push: "Push notifications", email: "Emails", emails: "Emails", weekly: "Weekly member email", cron: "Hourly job", strava: "Strava sync", garmin: "Garmin sync", garmin_push: "Garmin data in (sleep, daily health)", garmin_workout: "Workouts sent to Garmin", signup: "Sign-ups", ask: "Coach questions", signup_from: "Sign-ups by app or website", auth_refused: "Sign-ups and log-ins turned away"};
const evKind = k => EVK[k] || words(String(k || "").replace(/[-.]/g, " "));
// Dec 22 (Boss: "I want the tags to be simplified"): plain names come from hq/srcname.js, and every tag of one kind adds up
// into one line ("Instagram"), with what each link was under it. The raw tag stays in the row's tooltip.
// Dec 15: every ad tag (meta_<name>, any <channel>_ad, x-scale-<name>, and the "said-ad" answer) is one "Meta ads" line.
const SRC = globalThis.MilesetSrc, SCOLS = ["signed_up", "trained", "w1_7d", "w2_7d"], srcName = k => SRC.from(k).name;
function srcGroups(src){ const by = new Map();
  for (const [k, v] of Object.entries(src || {})){ const r = {k, name: SRC.part(k)}, name = srcName(k); for (const c of SCOLS) r[c] = +(v && v[c]) || 0;
    if (!by.has(name)) by.set(name, []); by.get(name).push(r); }
  return [...by].map(([name, tags]) => { tags.sort((a, b) => b.signed_up - a.signed_up);
    const g = {k: name === "Meta ads" ? "meta-ads" : tags.map(t => t.k).join(", "), name}; for (const c of SCOLS) g[c] = tags.reduce((n, t) => n + t[c], 0);
    if (tags.length > 1 || name === "Meta ads") g.tags = tags; return g; }).sort((a, b) => b.signed_up - a.signed_up); }
const VERD = {up: "trending up", down: "trending down", flat: "holding steady"};
const DST0 = {queued: "With Vesper", sending: "Sending", awaiting_telegram_approval: "Waiting for your OK", running: "Vesper is on it", completed: "Done",
  rejected: "Vesper didn't run it", failed: "It failed", manual: "Copied for you to send", offline: "Sends when you're back online"};
const cmdSt = s => DST0[s] || words(s);
const ROLE = r => HQ.ROLE[r] || String(r || "").replace(/[-_]/g, " ").replace(/^\w/, c => c.toUpperCase());

// his decisions on this device (so a card leaves at once and says what happened), kept a day
const DEC = HQ.ls.get("hq2-dec", {}); for (const k of Object.keys(DEC)) if (Date.now() - DEC[k].at > 864e5) delete DEC[k];
const SECTIONS = {
  overview: {title: "Home", subs: [["overview", "Overview"], ["launch", "Launch day"], ["incidents", "What's broken"]]},
  approvals: {title: "Approvals", subs: [["queue", "Waiting"], ["approved", "Going live"]]},
  members: {title: "Members", subs: [["people", "Everyone"], ["all", "Sign-up steps"], ["training", "Training"], ["quiet", "Quiet"], ["problems", "Problems"]]},
  app: {title: "App", subs: [["builds", "Changes"], ["shipped", "Shipped"], ["checks", "Checks"], ["store", "App Store"]]},
  growth: {title: "Growth", subs: [["revenue", "Revenue"], ["emails", "Emails"], ["founding", "Founding 100"], ["social", "Social"], ["outreach", "Outreach"], ["search", "Search"], ["ads", "Ads"]]},
  leads: {title: "Creators", subs: [["list", "List"]]},
  office: {title: "Team", subs: [["agents", "Agents"], ["live", "Live office"], ["workers", "Growth workers"], ["usage", "Usage"]]},
  system: {title: "Settings", subs: [["budgets", "Budgets"], ["devices", "Devices"], ["keys", "Keys"], ["logs", "Logs"]]}
};
// Where each card lives, so a link to a card ("growth#search", a tapped heartbeat, "#socials") opens the right sub-tab.
const WHERE = {launch: ["overview", "launch"], incidents: ["overview", "incidents"], apv: ["approvals", "queue"], passcode: ["approvals", "queue"], addkey: ["approvals", "queue"], "ap-approved": ["approvals", "approved"],
  people: ["members", "people"], problems: ["members", "problems"], "member-funnel": ["members", "all"], syncs: ["members", "training"], quiet: ["members", "quiet"],
  "app-builds": ["app", "builds"], "app-shipped": ["app", "shipped"], server: ["app", "checks"], appstore: ["app", "store"],
  revenue: ["growth", "revenue"], pulse: ["growth", "founding"], socials: ["growth", "social"], channels: ["growth", "social"], partners: ["growth", "outreach"], creators: ["growth", "outreach"], sources: ["growth", "outreach"],
  search: ["growth", "search"], "growth-emails": ["growth", "emails"], leads: ["leads", "list"], adscard: ["growth", "ads"], pixel: ["growth", "ads"],
  "team-ops": ["office", "agents"], live: ["office", "live"], ao: ["office", "live"], office: ["office", "live"], score: ["office", "workers"], directive: ["office", "workers"], usage: ["office", "usage"],
  money: ["system", "budgets"], pnl: ["system", "budgets"], "app-ai": ["system", "budgets"], devices: ["system", "devices"], mailbox: ["system", "devices"], missing: ["system", "keys"], "ads-setup": ["system", "keys"], tools: ["system", "keys"], history: ["system", "logs"], rawfeed: ["system", "logs"]};
const UI = {tab: HQ.OPEN === "approvals" ? "approvals" : (SECTIONS[HQ.ls.get("hq2-tab", "overview")] ? HQ.ls.get("hq2-tab", "overview") : "overview"),
  sub: {}, open: new Set(), q: "", arm: "", armT: 0};
const activeSub = (tab = UI.tab) => { const S0 = SECTIONS[tab] && SECTIONS[tab].subs; if (!S0) return "";
  const cur = UI.sub && UI.sub[tab]; return S0.some(([k]) => k === cur) ? cur : S0[0][0]; };
// What the installed Vesper can carry out, from its heartbeat (vesper/hqfloor.py `can`). A button whose command Vesper
// doesn't know yet is never shown, so nothing here can look like it worked when it didn't.
const can = k => { const L = S.tel && S.tel.can; return Array.isArray(L) && L.includes(k); };
// Retry: Vesper's own safe retries only (a worker's run, a failed coding task, a re-check of an open incident). Vesper
// enforces the limit of one per item per hour; the button also rests for that hour on this device.
const RETRY_KINDS = new Set(["task", "run", "incident"]), RETRY_TTL = 3600e3, RT = [];
function retryMap(){ const raw = HQ.ls.get("hq-retry-at", {}), t = Date.now(), out = {};
  if (raw && typeof raw === "object") for (const [k, v] of Object.entries(raw)) if (+v && t - +v < RETRY_TTL) out[k] = +v;
  return out; }
function retryFree(key){ const m = retryMap(); delete m[key]; HQ.ls.set("hq-retry-at", m); }
function retryInfo(kind, id){ const label = kind === "incident" ? "Check again" : "Retry", at = RETRY_KINDS.has(kind) && id ? retryMap()[kind + ":" + id] : 0;
  if (!at) return {cool: false, label};
  const mins = Math.max(1, Math.ceil((RETRY_TTL - (Date.now() - at)) / 60e3));
  return {cool: true, mins, label: "Retried, again in " + mins + "m"}; }
async function sendRetry(kind, id, title){
  id = String(id || "").trim(); if (!RETRY_KINDS.has(kind) || !id || !can("retry")){ HQ.toast("That can't be retried from HQ.", "warn"); return null; }
  const key = kind + ":" + id, info = retryInfo(kind, id);
  if (info.cool){ HQ.toast("Already retried in the last hour. Try again in " + info.mins + "m.", "warn"); return null; }
  const map = retryMap(); map[key] = Date.now(); HQ.ls.set("hq-retry-at", map); draw();
  const rec = await HQ.send({t: "retry", kind, id}, (kind === "incident" ? "Check again: " : "Retry: ") + cut(plain(title || id), 60));
  if (!rec || rec.st === "failed" || rec.st === "manual"){ retryFree(key); draw(); } else RT.push({rec, key});     // never went out: the button comes back
  return rec; }
function retrySettle(){ for (const w of RT.splice(0)) if (!HQ.FINAL.includes(w.rec.st)) RT.push(w); else if (w.rec.st !== "completed") retryFree(w.key); }   // Vesper didn't run it: free again
function retryBtn(kind, id, title){ if (!can("retry") || !RETRY_KINDS.has(kind) || !id) return "";
  if (kind === "run" && S.tel && Array.isArray(S.tel.runs) && !S.tel.runs.includes(id)) return "";     // Vesper says this one is never run again by hand (paused, or a send)
  const rt = retryInfo(kind, id);
  return `<button type="button" class="row-btn" data-retry-kind="${esc(kind)}" data-retry-id="${esc(id)}" data-retry-title="${esc(title || id)}"${rt.cool ? " disabled" : ""}>${esc(rt.label)}</button>`; }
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
  // Dec 1 (Matthew: "why is duet not connected"): there is no usage feed for the Claude plan, so the tile showed
  // "usage not connected", which read as Duet being down. It now shows Duet's last activity in Vesper's shared feed
  // (hq2.duet), and plan usage only if a real number ever arrives.
  const cl = h2.claude || null, du = h2.duet || null, duA = du && du.t ? (t - toMs(du.t)) / 1000 : NaN;
  if (cl && cl.pct != null){ const reset = cl.reset_at ? toMs(cl.reset_at) : nextMonday();
    beats.push({id: "claude", name: "Claude · Duet", h: cl.pct >= 90 ? "bad" : cl.pct >= 75 ? "warn" : "ok", note: Math.round(cl.pct) + "% of Ultra used · resets in " + dur(reset - Date.now())}); }
  else beats.push({id: "claude", name: "Claude · Duet", h: duA >= 0 && duA <= 86400 ? "ok" : "off",
    note: (duA >= 0 ? (duA <= 86400 ? "active · " : "quiet · ") + "last activity " + agoS(duA) + " · " : "") + (useToday(P) != null ? "jobs " + useToday(P).toLocaleString() + " min" + (duetToday(P) != null ? " · Duet " + duetToday(P).toLocaleString() + " done" : "") + " today" : du && du.n24 != null ? "Duet " + du.n24 + " done in 24h" : "usage not tracked")});
  // his Mac and Stark's laptop sleep or get shut: a day without a check-in is "asleep or off" (grey), never an error
  const dev = h2.dev || {};
  for (const [id, name] of [["mac", "Mac"], ["stark", "Stark"], ["govee", "Govee lights"]]){ const d = dev[id];
    if (!d){ beats.push({id, name, h: "off", note: "not reporting yet"}); continue; }
    const a = (t - toMs(d.ts || d.at)) / 1000, ok = d.ok !== false;
    beats.push({id, name, h: !ok || !(a >= 0) ? "bad" : a <= 900 ? "ok" : a <= 86400 ? "warn" : "off",
      note: (a >= 0 ? (a <= 900 ? "online · " : a <= 86400 ? "idle · " : "asleep or off · ") + "seen " + agoS(a) : "no check-in time") + (d.busy ? " · busy" : "") + (d.on === true ? " · on" : d.on === false ? " · off" : "")}); }
  // workers: the scorecard's active vs auto-retired growth workers, plus every scheduled desk's heartbeat window
  const retired = new Set(((sc && sc.retired) || []).map(r => typeof r === "string" ? r : r.key || r.name));
  // a run counts as missed only when Vesper has published since it was due and still hasn't moved it; a role he paused
  // (or one retired) has no run due (Dec 1: Social, Scorecard and Sunday Graphics showed "missed" after he turned them off)
  const desks = Object.values(m.desks || {}), late = [], pubT = Math.max(toMs(m.pub && m.pub.t) || 0, toMs(P.t) || 0);
  const paused = desks.filter(d => dst(d) === "paused").length;
  for (const d of desks){ if (/retired|off|disabled/i.test(dst(d))) retired.add(d.id);
    const nx = toMs(d.next); if (nx > 0 && nx < pubT - 30 * 60e3 && !/paused|offline|retired|off/i.test(dst(d))) late.push({d, by: t - nx}); }
  const scoreActive = sc && sc.cards ? sc.cards.filter(c => !retired.has(c.key)).length : null;
  const active = scoreActive != null ? scoreActive : desks.filter(d => !retired.has(d.id) && dst(d) !== "paused").length;
  beats.push({id: "workers", name: "Workers", h: !desks.length && !sc ? "off" : late.length ? "warn" : desks.some(d => dst(d) === "failed") ? "warn" : "ok",
    note: (desks.length || sc ? active + " active · " + (paused ? paused + " paused · " : "") + retired.size + " retired" : "no roster yet") + (late.length ? " · " + late.length + " late" : "")});
  for (const x of late.slice(0, 3)) alerts.push({h: "warn", text: ROLE(x.d.id) + " missed its " + when(toMs(x.d.next)) + " run (" + dur(x.by) + " late).", inc: true});
  // money
  const sp = m.spend, ps = HQ.pauseState(), spCap = sp.cap || DAY_CAP;
  const spPct = sp.known ? Math.round(100 * sp.today / spCap) : null;
  if (spPct != null && spPct >= 100) alerts.push({h: "bad", text: "Today's spend reached the " + money(spCap) + " cap, so Vesper's paid work is paused until the day resets."});
  else if (spPct != null && spPct >= 80) alerts.push({h: "warn", text: "Today's spend is at " + spPct + "% of the " + money(spCap) + " cap. Vesper pauses paid work at 100%."});
  const act = h2.actions || null;
  if (act && act.used != null && act.used >= (act.cap || ACTIONS_CAP)) alerts.push({h: "bad", text: "GitHub Actions minutes for the month are used up (" + act.used + " of " + (act.cap || ACTIONS_CAP) + ")."});
  for (const r of m.incidents || []) if (r[1] === "critical") alerts.push({h: "bad", inc: true, text: plain(r[5]) || "A critical incident is open."});
  if (window.HQ_SIGNUP_TEST) for (const a of window.HQ_SIGNUP_TEST()) alerts.push(a);   // daily sign-up test (hq/signup-test.js)
  return {m, hs, h2, P, sc, beats, alerts, late, retired, active, sp, spCap, spPct, ps, act, gate: gateItems(m), autos: autos(m), fails: failing(m)}; }

// today's minutes of scheduled Claude work (Vesper's run log, P.use), for the heartbeat tile; null when Vesper hasn't sent it
function useToday(P){ const U = P && P.use; if (!U || !Array.isArray(U.days) || !U.days.length || !U.roles) return null;
  return Object.values(U.roles).reduce((a, v) => a + (+((v[U.days.length - 1] || [])[1]) || 0), 0); }
function duetToday(P){ const D = P && P.use && P.use.duet; return D && Array.isArray(D.days) && D.days.length ? +D.days[D.days.length - 1] || 0 : null; }
function gateItems(m){ const P = m.P || {}, out = [], t = Date.now();
  for (const p of m.needs) out.push({key: "pr:" + p.n, kind: "pr", n: p.n, pr: p, url: p.url, title: plain(p.t),
    why: plain(String(p.b || "").replace(/^\s*NEEDS MATTHEW:?\s*/i, "").split(/\n\s*\n/)[0]).slice(0, 260)});
  for (const a of P.a || []){
    if (a.k === "pr" && a.repo === "Hybrid") continue;            // app changes come from GitHub's own list above
    const kind = a.k === "pr" ? "upgrade" : a.k === "email" ? "email" : /spend|ads?|budget/i.test(a.k || "") ? "spend" : /server|infra|upgrade/i.test(a.k || "") ? "server" : "ask";
    out.push({key: (a.k || "x") + ":" + (a.repo || "") + (a.id || a.n || String(a.title || "").replace(/\d+/g, "#")), kind, ak: a.k || "", n: a.n, ref: a.id || "", url: a.url,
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

function drawBar(){ $("#beats").hidden = UI.tab !== "overview" || activeSub("overview") !== "overview"; morph($("#beats"), M.beats.map(b => dotb(b.h, b.name, b.note, b.id)).join(""));
  const a = S.hsAt || S.telAt || S.at; $("#synced").textContent = S.busy ? "Syncing…" : a ? "Updated " + ago(a) : "";
  { const al = $("#alerts"), onHome = UI.tab === "overview" && activeSub("overview") === "overview" && !!HQ.home; if (al.hidden !== onHome){ al.hidden = onHome; al.style.display = onHome ? "none" : ""; } }   // Dec 9: Home lists them under Needs you
  morph($("#alerts"), M.alerts.map(x => `<div class="alert ${x.h === "warn" ? "warn" : ""}" data-h="${x.h}" role="alert"><i class="dot"></i><div>${esc(x.text)}</div></div>`).join("")); }

// ---------- Tab 1: Overview ----------
function vBrief(){ const g = M.gate.length, urgent = M.alerts.filter(a => a.h === "bad").length, night = new Date(); night.setHours(-3, 0, 0, 0);
  const shipped = (M.m.shipped || []).filter(p => Date.parse(p.m) >= night.getTime()).length, runs = ((M.m.pub && M.m.pub.tl) || []).filter(r => toMs(r[0]) >= night.getTime());
  const runBad = runs.filter(r => r[2] === false || r[2] === 0).length;
  const parts = [];
  parts.push(urgent ? urgent + " urgent issue" + (urgent > 1 ? "s" : "") + " below." : "Everything that reports to HQ is running.");
  parts.push(g ? g + " thing" + (g > 1 ? "s need" : " needs") + " your OK in " + (apvLive() ? "Approvals." : "the Ship Gate.") : "Nothing needs your OK.");
  if (M.sp.known) parts.push("Spend today is " + money(M.sp.today) + " of " + money(M.spCap) + ".");
  const lines = M.h2.brief && Array.isArray(M.h2.brief.lines) ? M.h2.brief.lines : [];
  return `<section class="card" id="brief"><p class="say">${esc(parts.join(" "))}</p><div class="tiles">
    <div class="tile"><span>Overnight</span><b class="num">${shipped + runs.length}</b><em>${esc(shipped + " change" + (shipped === 1 ? "" : "s") + " went live, " + runs.length + " background run" + (runs.length === 1 ? "" : "s") + (runBad ? " (" + runBad + " failed)" : ""))}</em></div>
    <div class="tile" data-h="${g ? "warn" : "ok"}"><span>Waiting for your OK</span><b class="num">${g}</b><em>${g ? (apvLive() ? "in Approvals" : "in the Ship Gate below") : "all clear"}</em></div>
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
  return `<article class="item" data-key="${esc(it.key)}"><div class="k">${esc(KIND[it.kind])}${it.n ? " #" + esc(it.n) : ""}${it.cost ? ` <span class="pill" data-h="warn">${it.ak === "ad" ? esc(money(it.cost)) + "/day" : "about " + esc(money(it.cost))}</span>` : ""}</div>
    <p class="t">${esc(it.kind === "email" && it.who ? "Email to " + it.who : it.title)}</p>
    ${it.kind === "email" ? `<p class="why">${esc(it.trigger || "No workout 72 hours after joining")}${it.title ? " · " + esc(it.title) : ""}</p>` : it.why ? `<p class="why">${esc(cut(it.why, 260))}</p>` : ""}
    ${checksLine(it)}
    ${it.preview ? `<details class="pv" data-open="pv:${esc(it.key)}"${UI.open.has("pv:" + it.key) ? " open" : ""}><summary>Read the email</summary><div>${esc(it.preview)}</div></details>` : ""}
    ${/^https:\/\//.test(it.url || "") ? `<p class="xs"><a href="${esc(it.url)}" target="_blank" rel="noopener">Details</a></p>` : ""}
    <div class="acts"><button class="btn yes" data-dec="yes" data-k="${esc(it.key)}"${blocked ? " disabled title=\"Paused: today's spend cap is reached\"" : ""}>${armed === "yes" ? "Tap again to approve" : "Approve"}</button>
      <button class="btn no" data-dec="no" data-k="${esc(it.key)}">${armed === "no" ? "Tap again to reject" : "Reject"}</button></div></article>`; }
function decRow(d){ const r = S.out.find(x => x.id === d.id) || S.sig.find(x => x.id === d.id), st = r ? cmdSt(r.st) : "Sent";
  return `<div class="row"><div class="g done"><b>${esc(d.label)}</b><span>${esc(st + " · " + ago(d.at))}</span></div></div>`; }
function vGate(){ const G = M.gate, dec = Object.entries(DEC).sort((a, b) => b[1].at - a[1].at).slice(0, 5);
  const A = M.autos, ok = A.filter(r => r[2] !== false && r[2] !== 0).length;
  let h = `<section class="card" id="gate"><h2>Ship Gate</h2><p class="sub">Only the things waiting for your OK. Tap Approve or Reject and Vesper carries it out.</p><div class="gate">`;
  h += G.length ? G.map(vItem).join("") : empty(HQ.keyStr() ? "Nothing is waiting for you. New founder emails, app changes that need you, and spend or server changes land here." : "Unlock HQ to see what's waiting for you.");
  if (dec.length) h += `<div class="rows">${dec.map(([, d]) => decRow(d)).join("")}</div>`;
  h += `<details class="auto" data-open="autos"${UI.open.has("autos") ? " open" : ""}><summary>${A.length} background task${A.length === 1 ? "" : "s"} ran automatically today${A.length && ok < A.length ? " (" + (A.length - ok) + " didn't finish)" : ""} ▾</summary>${A.length ? `<ul>${A.slice(0, 40).map(r => `<li>${esc(when(toMs(r[0])))} · ${esc(ROLE(r[1]))}${r[2] === false || r[2] === 0 ? " · didn't finish" : ""}</li>`).join("")}</ul>` : ""}</details>`;
  return h + `</div></section>`; }

function vMoney(){ const sp = M.sp, F = fin, hs = M.hs;
  let h = `<section class="card" id="money"><h2>Vesper's AI</h2><p class="sub">What Vesper's AI costs, against the limits you set.</p>`;
  h += `<div class="m"><div class="l"><span>Today's spend</span><b class="num">${sp.known ? esc(money(sp.today)) + " of " + esc(money(M.spCap)) : "–"}</b></div>${meter(M.spPct, M.spPct == null ? "off" : hOf(M.spPct))}
    <p class="xs mut" style="margin:6px 0 0">${M.ps.paused ? "Paused now: " + esc(M.ps.reason || "cap reached") + "." : "Turns amber at 80%. At 100% Vesper pauses anything that costs money until tomorrow."}</p></div>`;
  if (sp.month != null && sp.monthCap) h += `<div class="m"><div class="l"><span>This month</span><b class="num">${esc(money(sp.month))} of ${esc(money(sp.monthCap))}</b></div>${meter(100 * sp.month / sp.monthCap, hOf(100 * sp.month / sp.monthCap))}</div>`;
  const A = M.act; h += A && A.used != null ? `<div class="m"><div class="l"><span>GitHub Actions minutes</span><b class="num">${esc(A.used)} of ${esc(A.cap || ACTIONS_CAP)}</b></div>${meter(100 * A.used / (A.cap || ACTIONS_CAP), hOf(100 * A.used / (A.cap || ACTIONS_CAP)))}</div>`
    : `<div class="m"><div class="l"><span>GitHub Actions minutes</span><b class="num">– of ${ACTIONS_CAP.toLocaleString()}</b></div>${nc("Vesper doesn't send this number yet", "the app's own checks are free because its code is public")}</div>`;
  h += `<h3>AI spend per day, last 30 days</h3>` + (F && F.days && F.days.length > 1 ? bars(F.days, 1, "money", "AI spend per day") + `<p class="xs mut" style="margin:6px 0 0">${esc(money(F.burn))} in 30 days · about ${esc(money(F.run30))} a month at this rate</p>` : empty(finRec && /failed|rejected/.test(finRec.st) ? "Vesper couldn't read its spend ledger just now." : HQ.keyStr() ? "Asking Vesper for its spend ledger (a few seconds, $0)." : "Unlock HQ to see the burn."));
  const AD = M.h2.ads; if (AD && AD.ready){ const L = AD.live, st = (AD.staged || [])[0];
    h += `<div class="m" id="ads-money"><div class="l"><span>Engine ad today</span><b class="num">${esc(money(AD.today || 0))} of ${esc(money(AD.cap || 5))}</b></div>${meter(100 * (AD.today || 0) / (AD.cap || 5), hOf(100 * (AD.today || 0) / (AD.cap || 5)))}
      <p class="xs mut" style="margin:6px 0 0">${L ? "Running. " : st ? "An ad waits for your Approve in the Ship Gate. " : "No engine ad running. "}${outsideLine(AD)}${esc(money(AD.spend_total || 0))} spent in all · ${esc(AD.clicks_total || 0)} clicks · ${esc(AD.signups_total || 0)} sign-ups · pauses itself at ${esc(money(AD.pause_at || 10))} with no sign-ups.</p></div>`; }
  const runners = hs && hs.activation ? hs.activation.first_workout : null;
  h += `<div class="kv" style="margin-top:12px"><div><span>AI cost per member who trained</span><b class="num">${F && runners ? esc(money(F.burn / runners)) : "–"}</b><span>${F && runners ? "30 days of AI spend split across the " + runners + " members who did a first workout" : runners === 0 ? "no member has done a first workout yet" : "shows once the spend and member numbers arrive"}</span></div></div>`;
  return h + `</section>`; }

// ---------- Money in and out (Dec 27, Boss: what the app and its AI cost next to what comes in) ----------
// Every line says where its number comes from: Real (our own payment records), Estimate (worked out, not a bill) or Missing
// (no system HQ reads has it). A missing cost is named and never given a number, and the total says it leaves them out.
const FROM = {real: ["ok", "Real"], est: ["warn", "Estimate"], miss: ["off", "Missing"]};
const NO_AMOUNT = [["Claude plan", "Runs Duet and the workers"], ["Codex", "Runs coding tasks"], ["Vesper's server", "Always on, billed monthly"], ["Cloudflare", "Runs the app, website and database"], ["Resend", "Sends every email"],
  ["Apple developer membership", "Yearly, for the iPhone app"], ["Web address", "milesetapp.com, yearly"], ["GitHub", "Keeps the code and runs its checks"], ["TikTok ads", "Not connected to HQ"]];
function vPnl(){ const hs = M.hs, R = hs && hs.revenue, A = hs && hs.app_ai, sp = M.sp, AD = M.h2.ads;
  let h = `<section class="card" id="pnl"><h2>Money in and out</h2>`;
  if (!R) return h + empty(!HQ.keyStr() ? "Unlock HQ to see money in and out." : hs ? "The app's server hasn't reported revenue yet." : "Waiting for the live numbers from the app.") + `</section>`;
  const name = new Date(R.month + "-15T12:00:00Z").toLocaleDateString("en-US", {month: "long", timeZone: "UTC"}), mo = R.this_month || {}, from = Date.parse(R.charging_from || "") || 0;
  const day = from ? new Date(from).toLocaleDateString("en-US", {month: "long", day: "numeric", timeZone: "America/New_York"}) : "";
  const row = (l, c, src, note) => `<div class="mrow" data-src="${src}"><div class="tt"><b>${esc(l)}</b><span class="sm mut">${esc(note)}</span></div><span class="num pn">${c == null ? "" : `<b>${esc(cents(c))}</b>`}<span class="pill" data-h="${FROM[src][0]}">${FROM[src][1]}</span></span></div>`;
  const total = (l, c, note) => `<div class="mrow pnt"><div class="tt"><b>${esc(l)}</b>${note ? `<span class="sm mut">${esc(note)}</span>` : ""}</div><span class="num"><b>${c == null ? "–" : esc(cents(c))}</b></span></div>`;
  // costs in whole cents, so the lines on screen always add up to the total under them
  const appC = A && A.month === R.month ? Math.round(100 * A.month_usd) : null, vesC = sp.month != null ? Math.round(100 * sp.month) : null, net = R.any ? +mo.net_cents || 0 : 0;
  const known = appC != null && vesC != null, neg = c => c == null ? null : c ? -c : 0;
  h += `<p class="sub">${esc(name)} so far. Each line says if its number is real, an estimate or missing.</p><h3>Money in</h3><div class="mrows">`
    + row("Members paid", R.any ? +mo.gross_cents || 0 : 0, "real", R.any ? "From Mileset's payment records" : "Nobody has paid yet." + (!R.charging && day ? " Paid plans start " + day + "." : ""))
    + (+mo.refunds_cents ? row("Refunds", -mo.refunds_cents, "real", "From Mileset's payment records") : "")
    + (R.any ? row("Apple and Stripe fees", neg(+mo.fees_cents || 0), "est", "Apple " + R.apple_fee_pct + "%, Stripe 2.9% + 30¢") + total("Left after fees", net) : "") + `</div>`;
  if (+R.other_currency) h += `<p class="xs mut">${esc(plural(R.other_currency, "member pays", "members pay"))} in another currency, which isn't in these totals.</p>`;
  h += `<h3>Money out</h3><div class="mrows">`
    + row("Mileset app AI", neg(appC), appC == null ? "miss" : "est", appC == null ? "The app hasn't sent this month's number" : "The app's own count, not the bill" + (A.since && A.since.slice(0, 7) === R.month && A.since.slice(8) !== "01" ? ". Counted since " + dayLbl(A.since) + "." : ""))
    + row("Vesper's AI", neg(vesC), vesC == null ? "miss" : "est", vesC == null ? "Vesper hasn't sent this month's number" : "Vesper's spend log, not the bill")
    + total("Left after these two costs", known ? net - appC - vesC : null, known ? "Not profit. The costs below aren't in it." : "Shows once both numbers arrive") + `</div>`;
  const all = AD && AD.ready ? Math.round(100 * ((+AD.spend_total || 0) + (AD.outside || []).reduce((s, a) => s + (+((a.total || {}).spend) || 0), 0))) : 0;
  h += `<h3>Costs with no amount yet</h3><p class="sm mut">No system HQ reads has these. Some may be free.</p><div class="mrows">`
    + [["Meta ads", all ? "This month's part isn't sent. " + cents(all) + " so far in all." : "This month's amount isn't sent"], ...NO_AMOUNT].map(([l, n]) => row(l, null, "miss", n)).join("") + `</div>`;
  return h + `</section>`; }

// ---------- The app's own AI spend (Dec 22, Boss: show what Mileset itself spends through the AI API) ----------
// From /api/hq-state `app_ai` (api/ai_costs.mjs): the spend guard's ledger, priced by the app itself. Never added to Vesper's spend above.
const AI_USE = {food: "Food logging", morning: "Morning check-ins", review: "Workout reviews", ask: "Coach questions", meal: "Meal plans", race: "Race search", weekly: "Weekly email", photo: "Profile photo checks", s180: "Your Strong at 180 plan"};
const aiUsd = v => +v > 0 && +v < 0.005 ? "under $0.01" : money(v);
function vAppAi(){ const hs = M.hs, A = hs && hs.app_ai;
  let h = `<section class="card" id="app-ai"><h2>Mileset app AI</h2><p class="sub">What members' food logging, coach and check-ins cost. Estimated by the app from its price list, not the actual bill. Separate from Vesper's spend above.</p>`;
  if (!A) return h + empty(!HQ.keyStr() ? "Unlock HQ to see what the app's AI costs." : hs ? "The app's server hasn't reported its AI spend yet." : "Waiting for the live numbers from the app.") + `</section>`;
  if (!A.since) return h + empty("The app hasn't made an AI call yet.") + `</section>`;
  const p = A.cap_usd ? 100 * A.today_usd / A.cap_usd : 0, turn = new Date(A.days[A.days.length - 1][0] + "T00:00:00Z").toLocaleTimeString("en-US", {hour: "numeric", timeZone: "America/New_York"});
  const name = new Date(A.month + "-15T12:00:00Z").toLocaleDateString("en-US", {month: "long", timeZone: "UTC"}), all = A.features.reduce((s, f) => s + f[1], 0);
  h += `<div class="m"><div class="l"><span>Today's spend</span><b class="num">${esc(aiUsd(A.today_usd))} of ${esc(money(A.cap_usd))}</b></div>${meter(p, hOf(p))}
    <p class="xs mut" style="margin:6px 0 0">Each day starts at ${esc(turn)} Eastern. At the limit, the app pauses its AI until the next day.</p></div>`;
  h += `<div class="kv"><div><span>${esc(name)} so far</span><b class="num">${esc(aiUsd(A.month_usd))}</b><span>this calendar month</span></div><div><span>Since ${esc(dayLbl(A.since))}</span><b class="num">${esc(aiUsd(A.total_usd))}</b><span>all time, ${esc(nf(A.calls))} AI call${A.calls === 1 ? "" : "s"}</span></div></div>`;
  h += `<h3>App AI spend per day</h3>` + bars(A.days, 1, "money", "App AI spend per day");
  h += `<h3>What it went to, last 30 days</h3>` + A.features.map(([k, v, n]) => `<div class="hbar"><b>${esc(AI_USE[k] || words(k))}</b>${meter(all ? 100 * v / all : 0)}<span class="v num" style="min-width:92px">${esc(aiUsd(v))}<span class="xs mut" style="display:block;font-weight:400">${esc(nf(n))} call${n === 1 ? "" : "s"}</span></span></div>`).join("");
  return h + `</section>`; }

function outsideLine(AD){ const O = (AD.outside || []).filter(a => a.status === "active");
  if (!O.length) return ""; const td = O.reduce((s, a) => s + ((a.today || {}).spend || 0), 0);
  return (O.length === 1 ? "Your own ad from Ads Manager is running (" : O.length + " of your own ads from Ads Manager are running (") + esc(money(td)) + " today, outside the engine's $5 cap). "; }
const CH = [["ig", "Instagram", /^(said-)?(ig|insta)/i], ["fb", "Facebook / Meta", /^(said-)?(fb|facebook|meta|ad)/i], ["tt", "TikTok", /^(said-)?(tt|tiktok)/i]];
function social(){ const so = M.h2.social || {}, src = (M.hs && M.hs.sources) || {};
  return CH.map(([k, name, re]) => { const s = so[k] || {}; let su = 0; for (const [key, v] of Object.entries(src)) if (re.test(key)) su += v.signed_up || 0;
    const so2 = (M.P && M.P.soc) || {}, d7 = k === "ig" ? so2.ig && so2.ig.d7 : k === "fb" ? so2.fb && so2.fb.d7 : null;   // Dec 1: the Social section's 7-day numbers
    const reach = s.reach != null ? +s.reach : d7 && d7.reach != null ? +d7.reach : d7 && d7.views != null ? +d7.views : null, clicks = s.clicks != null ? +s.clicks : d7 && d7.taps != null ? +d7.taps : null;
    return {k, name, reach, clicks, signups: M.hs ? su : null}; }); }
// Meta Pixel (Dec 7, 2026, Matthew: "Should we add something to the hq so we can see the pixels?"). From /api/hq-state
// meta_pixel (api/meta_pixel.mjs metaBlock): counts only, never a member.
const PX_EV = {PageView: "Page views", CompleteRegistration: "Sign-ups"};
function vPixel(){ const P = M.hs && M.hs.meta_pixel;
  let h = `<section class="card" id="pixel"><h2>Meta Pixel</h2><p class="sub">Tells Meta when someone opens the site and when they sign up, so ads find more people like them. Never names or emails; off in Europe and the UK.</p>`;
  if (!P) return h + empty(M.hs ? "The server hasn't reported the pixel yet." : "Waiting for the live numbers.") + `</section>`;
  const sv = P.server || {}, d7 = P.meta_d7, link = /^https:\/\/business\.facebook\.com\//.test(P.events_manager || "") ? P.events_manager : "";
  h += `<div class="miss"><p class="sm">Website and sign-up screens <span class="pill" data-h="${P.website_on ? "ok" : "off"}">${P.website_on ? "On" : "Off"}</span></p>
    <p class="sm">Server copy of each sign-up <span class="pill" data-h="${P.server_on ? (sv.failed_24h ? "warn" : "ok") : "off"}">${P.server_on ? (sv.failed_24h ? "Some failed" : "On") : "Off: needs its key"}</span></p></div>`;
  h += `<div class="kv"><div><span>Sign-ups sent by the server</span><b class="num">${esc(sv.sent_24h || 0)}</b><span>last 24 hours</span></div><div><span>Last 7 days</span><b class="num">${esc(sv.sent_7d || 0)}</b><span>${sv.failed_7d ? esc(sv.failed_7d) + " failed" : "none failed"}</span></div></div>`;
  if (sv.last_fail) h += `<p class="xs mut" style="margin:6px 0 0">Last failure ${esc(ago(sv.last_fail.at))}: ${esc(sv.last_fail.code || "error")}.</p>`;
  h += d7 ? `<h3>What Meta counted, last 7 days</h3><div class="table-wrap"><table><thead><tr><th>Event</th><th class="num">Count</th></tr></thead><tbody>${Object.keys(d7).sort((a, b) => (PX_EV[b] ? 1 : 0) - (PX_EV[a] ? 1 : 0) || d7[b] - d7[a]).map(k => `<tr><td>${esc(PX_EV[k] || k)}</td><td class="num" data-lbl="Count">${esc(d7[k])}</td></tr>`).join("")}</tbody></table></div>`
    : `<p class="xs mut" style="margin:8px 0 0">${P.server_on ? "Meta's own totals aren't readable with this key (" + esc(P.meta_why || "no answer") + ")." : "Meta's own totals show here once the server copy's key is added."} Events Manager always has them.</p>`;
  if (link) h += `<a class="btn small gap" href="${esc(link)}" target="_blank" rel="noopener">Open in Events Manager</a>`;
  return h + `</section>`; }

// Creator gift pages (Dec 9): the list with each creator's visits, sign-ups and how many started a plan (counts only, from
// /api/hq-state creators), and a small form to add or edit one. Writes go to the owner-only /api/admin/creators with
// the owner's own sign-in on this device (the same one HQ's "You" card uses); nobody else can change a creator.
const CR = {msg: "", busy: false};
const crOwner = () => !!(S.me && S.me.owner);
function vCreators(){ const L = M.hs && M.hs.creators;
  let h = `<section class="card" id="creators"><h2>Creator pages</h2><p class="sub">Each creator's page is app.milesetapp.com/c/their-code. Sign-ups come from the code they signed up with; started means they built a plan.</p>`;
  if (!L) return h + empty(M.hs ? "The server hasn't reported creators yet." : "Waiting for the live numbers.") + `</section>`;
  h += L.length ? `<div class="table-wrap"><table><thead><tr><th>Creator</th><th class="num">Visits</th><th class="num">Sign-ups</th><th class="num">Started</th><th></th></tr></thead><tbody>${L.map(c => `<tr><td><b>${esc(c.name)}</b><br><span class="xs mut">/c/${esc(c.code)} · ${c.active ? "on" : "off"}</span></td><td class="num" data-lbl="Visits">${esc(c.visits)}</td><td class="num" data-lbl="Sign-ups">${esc(c.signed_up)}</td><td class="num" data-lbl="Started">${esc(c.started)}</td><td data-lbl="Action">${crOwner() ? `<button class="row-btn" type="button" data-cr-edit="${esc(c.code)}">Edit</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : empty("No creators yet.");
  if (!crOwner()) return h + `<p class="xs mut" style="margin:10px 0 0">To add or edit a creator, sign in to Mileset on this device as the owner (open the app here, then come back).</p></section>`;
  return h + `<h3>Add or edit a creator</h3><div class="stack">
    <input id="cr-code" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Code, like maya (2-24 letters, digits, dashes)" aria-label="Creator code">
    <input id="cr-name" type="text" autocomplete="off" placeholder="Name shown on the page, like Maya" aria-label="Creator name" style="margin-top:8px">
    <input id="cr-photo" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Photo link (https://…)" aria-label="Photo link" style="margin-top:8px">
    <input id="cr-clip" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Background clip link (short MP4, optional)" aria-label="Clip link" style="margin-top:8px">
    <label class="pick" style="margin-top:8px"><input id="cr-active" type="checkbox" checked><span class="t">Page is on</span></label>
    <div class="row2" style="margin-top:8px"><button class="btn small yes" type="button" data-cr-save${CR.busy ? " disabled" : ""}>Save creator</button></div>
    <p id="cr-msg" class="dim sm" style="margin:8px 0 0">${esc(CR.msg)}</p></div></section>`; }
async function crSave(){
  let t = null; try { t = localStorage.getItem("hp-token"); } catch(e){}
  const v = id => ($("#" + id) || {}).value || "", body = {code: v("cr-code").trim(), name: v("cr-name").trim(), photo_url: v("cr-photo").trim(), clip_url: v("cr-clip").trim(), active: !!($("#cr-active") || {}).checked};
  CR.busy = true; CR.msg = "Saving…"; draw();
  try { const r = await fetch(HQ.API + "/api/admin/creators", {method: "POST", headers: {"Content-Type": "application/json", Authorization: "Bearer " + t}, body: JSON.stringify(body)}), j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Couldn't save (" + r.status + ").");
    if (M.hs) M.hs.creators = j.creators; CR.msg = "Saved. " + body.name + "'s page: app.milesetapp.com/c/" + body.code.toLowerCase(); }
  catch(e){ CR.msg = e.message || "Couldn't save."; }
  CR.busy = false; draw(); }
function crEdit(code){ const c = ((M.hs && M.hs.creators) || []).find(x => x.code === code); if (!c) return; const set = (id, val) => { const e = $("#" + id); if (e) e.value = val; };
  set("cr-code", c.code); set("cr-name", c.name); set("cr-photo", c.photo || ""); set("cr-clip", c.clip || ""); const a = $("#cr-active"); if (a) a.checked = !!c.active; CR.msg = "Editing " + c.name + ". Change what you need, then Save."; const m = $("#cr-msg"); if (m) m.textContent = CR.msg; }

function blockers(){ const parts = [], f = M.fails;
  // Dec 7: with the Approvals tab on, only changes ON that list wait for him; a held change he already approved is status
  const W = apvLive() ? new Set(apWaiting().map(i => i.kind + ":" + i.n)) : null;
  const held = M.gate.filter(it => it.kind === "pr" && (!W || W.has("ship:" + it.n) || W.has("golive:" + it.n)));
  const needs = held.length, heldFail = held.filter(it => S.checks[it.pr.sha] && S.checks[it.pr.sha].bad).length;
  if (f.length) parts.push("the " + f.slice(0, 2).map(r => "“" + words(r.name) + "”").join(" and ") + " check" + (f.length > 1 ? "s" : "") + " failed on the live app");
  if (heldFail) parts.push(heldFail + " change" + (heldFail > 1 ? "s" : "") + " waiting for you " + (heldFail > 1 ? "have" : "has") + " failing checks");
  if (M.ps.paused) parts.push("paid work is paused by the spend cap");
  if (M.late.length) parts.push(M.late.length + " worker" + (M.late.length > 1 ? "s are" : " is") + " late");
  const inc = (M.m.incidents || []).filter(r => !/verifying|closed/.test(r[2] || "")).length; if (inc) parts.push(inc + " incident" + (inc > 1 ? "s are" : " is") + " open");
  if (!parts.length) return needs ? "Nothing is broken. " + needs + " app change" + (needs > 1 ? "s wait" : " waits") + " only for your OK." : "Nothing is blocked and the latest checks on the live app passed.";
  const s = parts.join(", "); return s.charAt(0).toUpperCase() + s.slice(1) + "."; }
function vMissing(){ const hs = M.hs, AR = M.h2.ads && M.h2.ads.ready,
    NC = ((hs && hs.not_connected) || []).filter(n => !(AR && n.key === "meta_ads"));   // Dec 1: once Vesper reports its Meta keys, that pipe is connected
  return `<section class="grid two" id="missing" aria-label="What's not connected">
    <div class="card"><h2>Numbers HQ can't see yet</h2><p class="sub">And why.</p><div class="miss">${NC.length ? NC.map(n => `<p class="sm"><b>${esc(n.what)}</b><br><span class="mut">${esc(n.why)}</span></p>`).join("") : empty("Arrives with the live numbers.")}</div></div>${vAdsSetup()}</section>`; }
const AD_KEYS = ["META_ADS_TOKEN", "META_AD_ACCOUNT_ID", "META_PAGE_ID"];
function vAdsSetup(){ const A = M.h2.ads || null; if (A && A.ready) return "";
  const miss = A ? A.missing || [] : AD_KEYS;
  return `<div class="card" id="ads-setup"><h2>Turn on the $5.00/day Meta ads engine</h2>
    <p class="sub">One step: add these 3 keys to Vesper's server keys. Vesper picks them up within a few minutes, no restart. Nothing spends until you tap Approve on the ad in the Ship Gate.</p>
    <div class="miss">${AD_KEYS.map(k => `<p class="sm"><code>${k}</code> <span class="pill" data-h="${A && !miss.includes(k) ? "ok" : "off"}">${A ? (miss.includes(k) ? "Missing" : "Set") : "Not reported yet"}</span></p>`).join("")}</div>
    ${A && A.blocked ? `<p class="xs mut" style="margin:8px 0 0">The ad account in <code>META_AD_ACCOUNT_ID</code> is the one you ruled out, so it counts as missing. Use your other ad account.</p>` : ""}
    <p class="xs mut" style="margin:8px 0 0">${A ? "Vesper reads these from its own server keys each time it updates HQ." : "Vesper hasn't reported its ad keys yet, so all three are shown."}</p></div>`; }

// ---------- How Mileset is doing (Dec 1, Matthew: "make the hq just a bit more interactive with bar graphs and things i can
// read to see how we (mileset) is doing"). Real counts only, all from /api/hq-state: tap or hover a bar for its exact numbers.
const PU = {range: HQ.ls.get("hq2-range", 14) === 28 ? 28 : 14, sel: {}};
// funnel_daily keeps running totals, one row a day; the day's new members / first workouts are the rise from the row before
function dailyNew(hist){ const out = [];
  for (let i = 1; i < (hist || []).length; i++){ const a = hist[i - 1], b = hist[i]; out.push([b[0], Math.max(0, (+b[1] || 0) - (+a[1] || 0)), Math.max(0, (+b[3] || 0) - (+a[3] || 0))]); }
  return out; }
const plural = (n, one, many) => n + " " + (n === 1 ? one : many || one + "s");
// vertical bars, one column per day; series side by side (or stacked). Each column is a button carrying its own readout.
function vchart(id, rows, series, o){ o = o || {};
  const tot = r => o.stack ? r.v.reduce((a, b) => a + b, 0) : Math.max(...r.v), mx = Math.max(1, ...rows.map(tot)), n = rows.length, mid = Math.floor((n - 1) / 2);
  const say = r => series.map((s, k) => plural(r.v[k], s.one, s.many)).join(" · ");
  const sum = series.map((s, k) => rows.reduce((a, r) => a + r.v[k], 0)), sel = PU.sel[id], pick = sel != null && rows[sel] ? rows[sel] : null;
  const ro = pick ? dayLbl(pick.d) + ": " + say(pick) : (o.span || "Last " + n + " days") + ": " + series.map((s, k) => plural(sum[k], s.one, s.many)).join(" · ");
  return `<figure class="vc" data-chart="${esc(id)}"><p class="ro num" aria-live="polite" data-total="${esc((o.span || "Last " + n + " days") + ": " + series.map((s, k) => plural(sum[k], s.one, s.many)).join(" · "))}">${esc(ro)}</p>
    <div class="vb${o.stack ? " stk" : ""}${n > 16 ? " tight" : ""}"><span class="ymax num">${esc(mx)}</span>${rows.map((r, i) => `<button type="button" class="vcol${sel === i ? " on" : ""}" data-tip="${esc(id)}:${i}" data-ro="${esc(dayLbl(r.d) + ": " + say(r))}" aria-label="${esc(dayLbl(r.d) + ": " + say(r))}">
      <span class="grp">${series.map((s, k) => `<i class="${s.cls}${r.v[k] ? "" : " z"}" style="height:${r.v[k] ? Math.max(4, Math.round(100 * r.v[k] / mx)) : 0}%"></i>`).join("")}</span></button>`).join("")}</div>
    <div class="axis"><span>${esc(rows[0] ? dayLbl(rows[0].d) : "")}</span>${n > 4 ? `<span>${esc(dayLbl(rows[mid].d))}</span>` : ""}<span>${esc(rows[n - 1] ? dayLbl(rows[n - 1].d) : "")}</span></div>
    <div class="lgd">${series.map(s => `<span><i class="${s.cls}"></i>${esc(s.label)}</span>`).join("")}</div></figure>`; }
function hrows(list, mxv){ const mx = Math.max(1, mxv || Math.max(...list.map(r => r.a)));
  return `<div class="hb">${list.map(r => `<div class="hr" title="${esc(r.name + ": " + r.say)}"><span class="hn">${esc(r.name)}</span><span class="ht"><u class="a" style="width:${Math.round(100 * r.a / mx)}%"></u>${r.b != null ? `<u class="b" style="width:${Math.round(100 * r.b / mx)}%"></u>` : ""}</span><span class="hv num">${esc(r.v)}</span></div>`).join("")}</div>`; }
function vPulse(){ const hs = M.hs;
  let h = `<section class="card" id="pulse"><div class="phd"><div><h2>How Mileset is doing</h2><p class="sub">Live from the app, real members only. Tap a bar for that day's numbers.</p></div>
    <div class="seg" role="group" aria-label="Days shown">${[14, 28].map(r => `<button type="button" data-range="${r}" aria-pressed="${PU.range === r}">${r === 14 ? "2 weeks" : "4 weeks"}</button>`).join("")}</div></div>`;
  if (!hs) return h + empty(HQ.keyStr() ? "Waiting for the live numbers." : "Unlock HQ to see how Mileset is doing.") + `</section>`;
  const D = dailyNew(hs.history).slice(-PU.range), f = hs.founding || {}, a = hs.activation || {}, V = hs.visits || {}, su = hs.signups || {};
  h += `<div class="pg"><div class="pc"><h3>New members and first workouts</h3>` + (D.length >= 2 ? vchart("mem", D.map(r => ({d: r[0], v: [r[1], r[2]]})),
      [{cls: "s-red", label: "Joined", one: "joined", many: "joined"}, {cls: "s-sky", label: "Did a first workout", one: "first workout"}], {span: "Last " + D.length + " days"})
    : empty("The day-by-day history starts filling in after a couple of nights.")) + `</div>`;
  const VD = (V.days || []).slice(-PU.range);
  h += `<div class="pc"><h3>Visits per day</h3>` + (VD.length ? vchart("vis", VD.map(r => ({d: r[0], v: [+r[1] || 0, +r[2] || 0]})),
      [{cls: "s-sky", label: "Website", one: "website visit"}, {cls: "s-ink", label: "App", one: "app visit"}], {stack: true, span: "Last " + VD.length + " days"})
      + `<p class="xs dim" style="margin:8px 0 0">Real people only: robots, scanners, cloud browsers, our own tests and your devices are left out.` + (V.raw_7d != null ? ` All page loads, raw, last 7 days: ${esc(V.raw_7d)}.` : "") + ` The server keeps 14 days of visits.</p>` : empty("No visits counted yet.")) + `</div>`;
  // Founding 100: one square per spot, and the pace at last week's rate
  if (f.max){ const cl = +f.claimed || 0, left = +f.left || 0, wk = +su.d7 || 0, end = f.ends ? Date.parse(f.ends) : NaN;
    let pace = wk ? "At last week's pace (" + plural(wk, "new member") + "), the last spot fills in about " + plural(Math.ceil(left / wk), "week") : "No new members in the last 7 days.";
    if (wk && end > 0){ const fillAt = Date.now() + Math.ceil(left / wk) * 7 * 864e5; pace += fillAt <= end ? ", before the " + dayLbl(new Date(end).toISOString()) + " deadline." : ", after the " + dayLbl(new Date(end).toISOString()) + " deadline."; }
    else if (wk) pace += ".";
    if (end <= Date.now()) pace = "The offer ended " + dayLbl(new Date(end).toISOString()) + ".";
    h += `<div class="pc"><h3>Founding 100</h3><p class="fbig num"><b>${esc(cl)}</b> claimed <span class="dim">·</span> <b class="mut">${esc(left)}</b> <span class="mut">left</span></p>
      <div class="fgrid" role="img" aria-label="${esc(cl + " of " + f.max + " Founding spots claimed")}">${Array.from({length: f.max}, (_, i) => `<i${i < cl ? ' class="on"' : ""}></i>`).join("")}</div>
      <p class="xs mut" style="margin:10px 0 0">${esc(pace)}</p></div>`; }
  // where people drop off, then where they come from
  if (a.signed_up){ const S0 = a.signed_up, row = (name, v) => ({name, a: v, v: v + " · " + Math.round(100 * v / S0) + "%", say: v + " of " + S0});
    const src = srcGroups(hs.sources).map(r => ({name: r.name, s: r.signed_up, t: r.trained}));
    const top = src.slice(0, 5), rest = src.slice(5).reduce((m, r) => ({name: "Everything else", s: m.s + r.s, t: m.t + r.t}), {name: "Everything else", s: 0, t: 0});
    if (rest.s) top.push(rest);
    h += `<div class="pc"><h3>Where members come from</h3>${top.length ? hrows(top.map(r => ({name: r.name, a: r.s, b: r.t, v: r.s + " · " + r.t + " trained", say: r.s + " joined, " + r.t + " trained"}))) +
      `<div class="lgd"><span><i class="s-red"></i>Joined</span><span><i class="s-sky"></i>Trained</span></div>` : empty("No sign-up sources yet.")}</div>`; }
  return h + `</div></section>`; }

// ---------- The office (Dec 1, same ask: "a little office with my agents working"). Every desk is a real agent: Claude Duet,
// Vesper, each scheduled worker in Vesper's roster, and the two computers. Paused and retired desks look paused, never broken
// (same states as the heartbeat: Vesper sends p/r for roles he turned off, Dec 1).
const JOB = {"ceo-shift": "Runs the business three times a day", worker: "Tests and ships app changes every hour", audit: "Deep check and fixes every night",
  "product-lead": "Builds what beats the competition", "growth-sprint": "Works on filling the Founding 100", instagram: "Instagram and Facebook posts",
  scorecard: "Weekly CEO scorecard", "monday-email": "Weekly member email (the app sends it now)", "friday-review": "Friday CEO review",
  graphics: "Sunday Instagram graphics", "dev-lead": "Vesper's own upgrades"};
const DSK = {w: ["work", "Working"], x: ["stuck", "Stuck"], f: ["warn", "Last run failed"], i: ["idle", "Idle"], s: ["idle", "Idle"], n: ["idle", "Hasn't run yet"],
  p: ["paused", "Paused"], o: ["paused", "Off"], r: ["retired", "Retired"]};
const DH = {work: "ok", stuck: "bad", warn: "warn", idle: "ok", paused: "off", retired: "off", asleep: "off"};
const RANK = {work: 0, stuck: 1, warn: 2, idle: 3, asleep: 4, paused: 5, retired: 6};
const initials = s => String(s || "").replace(/[^A-Za-z ]/g, " ").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
const agoT = v => { const ms = toMs(v); return ms > 0 ? ago(ms) : ""; };
function officeDesks(){ const t = now(), h2 = M.h2 || {}, x = M.m.x || {}, out = [];
  const du = h2.duet || null, duA = du && du.t ? (t - toMs(du.t)) / 1000 : NaN;
  out.push({id: "duet", room: "front", name: "Claude Duet", init: "CD", job: "Your chief of staff: plans, writes and decides",
    st: duA >= 0 && duA <= 900 ? "work" : duA >= 0 && duA <= 86400 ? "idle" : "asleep", label: duA >= 0 && duA <= 900 ? "Working" : duA >= 0 && duA <= 86400 ? "Idle" : "Quiet",
    line: duA >= 0 ? "Last activity " + agoS(duA) + (du.n24 != null ? " · " + plural(+du.n24, "update") + " today" : "") : "Hasn't reported to HQ yet"});
  const rb = M.beats.find(b => b.id === "relay"), gate = M.m.desks && M.m.desks.worker;
  out.push({id: "vesper", room: "front", name: "Vesper", init: "V", job: "Runs the workers, the ship gate and your approvals",
    st: rb && rb.h === "ok" ? "work" : rb && rb.h === "warn" ? "idle" : rb && rb.h === "bad" ? "stuck" : "asleep", label: rb && rb.h === "ok" ? "Online" : rb && rb.h === "warn" ? "Slow to check in" : rb && rb.h === "bad" ? "Not checking in" : "Locked",
    line: rb ? cap1(rb.note) : "", next: gate && toMs(gate.next) > t ? "Next ship gate " + when(toMs(gate.next)) : ""});
  for (const d of Object.values(M.m.desks || {})){ if (d.drill || d.id === "drill") continue;
    const [st, label] = DSK[d.s] || ["idle", cap1(dst(d))], nx = toMs(d.next), off = st === "paused" || st === "retired";
    const nm = ROLE(d.id), role = x.roles && x.roles[d.id], job = JOB[d.id] || (role && role.name ? cut(String(role.name).replace(/^Mileset\s+/i, "").replace(/\s*\(.*$/, ""), 60) : "");
    const lastT = agoT(d.last), sum = plain(d.sum || "");
    out.push({id: d.id, room: "team", name: nm, init: initials(nm), job, st, label: st === "paused" ? "Paused" : label,
      line: st === "stuck" ? "Started " + (lastT || "a while ago") + " and hasn't finished" : st === "work" ? "Now: " + (sum || "on a run") + (lastT ? " · started " + lastT : "") : sum ? "Last: " + cut(sum, 110) + (lastT ? " · " + lastT : "") : lastT ? "Last run " + lastT : off ? "" : "No run yet",
      next: !off && nx > t ? "Next run " + when(nx) : off ? (st === "paused" ? "Turned off, no runs scheduled" : "No longer runs") : "",
      hist: (d.hist || []).slice(0, 4).map(r => ({at: r[0], ok: r[1] !== "failed", what: plain(r[2] || "") || (r[1] === "failed" ? "Didn't finish" : "Finished")}))}); }
  const dev = h2.dev || {};
  for (const [id, name, job] of [["stark", "Stark", "Windows laptop: browser jobs in your signed-in Chrome"], ["mac", "Mac", "Your Mac: research jobs"]]){ const d = dev[id];
    const a = d ? (t - toMs(d.ts || d.at)) / 1000 : NaN, on = a >= 0 && a <= 900;
    out.push({id, room: "devices", name, init: name[0], job, st: !d ? "asleep" : d.ok === false ? "warn" : on ? (d.busy ? "work" : "idle") : "asleep",
      label: !d ? "Not reporting" : d.ok === false ? "Needs a look" : on ? (d.busy ? "Busy" : "Online") : "Asleep or off", line: a >= 0 ? "Checked in " + agoS(a) : "Hasn't checked in yet"}); }
  return out; }
function deskHTML(k){ const key = "desk:" + k.id, H = k.hist || [];
  return `<details class="desk" data-st="${k.st}" data-desk="${esc(k.id)}" data-open="${esc(key)}"${UI.open.has(key) ? " open" : ""}><summary>
    <div class="scene" aria-hidden="true"><span class="hd">${esc(k.init)}</span><span class="mon"><em></em><em></em><em></em></span><span class="tb"></span></div>
    <div class="dt"><b>${esc(k.name)}</b><span class="pill" data-h="${DH[k.st] || "off"}">${esc(k.label)}</span></div>
    ${k.job ? `<p class="dj">${esc(k.job)}</p>` : ""}${k.line ? `<p class="dl">${esc(k.line)}</p>` : ""}${k.next ? `<p class="dn">${esc(k.next)}</p>` : ""}</summary>
    ${H.length ? `<ol class="dh">${H.map(r => `<li${r.ok ? "" : ' class="bad"'}><time>${esc(agoT(r.at))}</time> ${esc(cut(r.what, 140))}</li>`).join("")}</ol>` : `<p class="dh0">No finished runs to show yet.</p>`}</details>`; }
function vOffice(){ const K = officeDesks().sort((a, b) => (RANK[a.st] - RANK[b.st]) || a.name.localeCompare(b.name)), team = K.filter(k => k.room === "team");
  const c = s => team.filter(k => k.st === s).length, bad = c("stuck") + c("warn");
  const head = [c("work") + " working", c("idle") + " idle", c("paused") ? c("paused") + " paused" : "", c("retired") ? c("retired") + " retired" : ""].filter(Boolean).join(" · ");
  const room = (r, title, sub) => { const L = K.filter(k => k.room === r); return L.length ? `<div class="room"><h3>${esc(title)}</h3>${sub ? `<p class="xs mut" style="margin:-4px 0 12px">${esc(sub)}</p>` : ""}<div class="floor">${L.map(deskHTML).join("")}</div></div>` : ""; };
  return `<section class="card" id="office"><h2>The office</h2><p class="sub">Who's at their desk right now. Tap a desk to see its last few jobs.</p>
    <p class="osum"><b class="num">${esc(team.length ? head : "No workers reporting yet")}</b>${bad ? ` <span class="pill" data-h="warn">${esc(plural(bad, "desk needs", "desks need"))} a look</span>` : team.length ? ` <span class="pill" data-h="ok">Nothing stuck</span>` : ""}</p>
    ${room("front", "Front office", "")}${room("team", "Workers", "Vesper's scheduled workers. Paused ones are turned off on purpose.")}${room("devices", "Computers", "")}</section>`; }

// Dec 1 redesign: the home page (hq/home.js) leads, and everything the overview showed before stays below it as "The details"
/** Dec 7: the Ship gate box on Home. App changes Matthew already approved (Approvals says approved, or the gate's queue holds a
    NEEDS MATTHEW change he approved) that aren't live yet, each with where it stands. Status only: none of these is an ask, so none
    is ever counted in Needs you. A merged change is live and drops off; a closed one was sent back and says so. */
function goingLive(){ const L = apList(), out = [], seen = new Set(), Q = M.m.queue || [], O = S.order || [], nextRun = M.m.nextRun;
  const add = (n, title, fail) => { n = +n; if (!n || seen.has(n)) return; seen.add(n);
    const p = O.find(x => x.n === n) || (S.prx && S.prx[n] && S.prx[n].v) || null;   // Dec 9: older than the recent 30, read it on its own
    if (!p && HQ.loadPr) HQ.loadPr(n);
    if (p && p.m) return;                                                            // merged: it's live
    if (!p && HQ.loadPr) return;                                                     // not read yet: say nothing rather than a false alarm
    if (L && L.items.some(i => i.st === "waiting" && (i.id === "ship:" + n || i.id === "golive:" + n))) return;   // still his to approve: Needs you has it
    const k = Q.findIndex(x => x.n === n), c = p && p.sha ? S.checks[p.sha] : null; if (p && p.open && !c) HQ.loadChecks(p);
    const st = fail ? ["Approved, but it didn't go through: " + plain(fail), "bad"] : p && !p.open ? ["Sent back, not live: the gate closed it", "bad"]
      : c && c.bad ? ["Sent back by a failing check; re-testing after the fix", "warn"] : c && c.ok === null && c.runs.length ? ["Re-testing", "warn"]
      : k === 0 ? ["Next to go live" + (nextRun ? ", " + HQ.when(nextRun) + " run" : ""), "ok"] : k > 0 ? ["Queued, " + (k + 1) + " in line", "ok"] : ["Approved, waiting for the ship gate", "ok"];
    out.push({n, title: plain((p && p.t) || title || "") || "App change #" + n, state: st[0], h: st[1], go: "approvals"}); };
  for (const i of (L && L.items) || []) if ((i.kind === "ship" || i.kind === "golive") && (i.st === "approved" || i.st === "failed")) add(i.n, i.title, i.st === "failed" ? i.note || "the change could not be merged" : "");
  for (const p of Q) if (isHeldPr(p)) add(p.n, p.t, "");
  return out; }
const isHeldPr = p => !/^claude\//.test(p.ref || "") || /^\s*NEEDS MATTHEW/i.test(p.b || "");
function homeCtx(){ const L = apList(), A = S.tel && S.tel.apv; return {inbox: vInbox(), M, desks: officeDesks(), waiting: L ? apWaiting() : null, apvLive: apvLive(), apCan: apCan(L), apvN: A ? +A.waiting || 0 : 0,
  apvW: A && Array.isArray(A.w) ? A.w.filter(i => i && i.st !== "approved") : null, going: goingLive(), gate: M.gate || [], incidents: M.m.incidents || [], runs: S.runs || [],
  social: social(), tasks: S.tel && Array.isArray(S.tel.tasks) ? S.tel.tasks : [], fails: M.fails, usage: usage(), duetToday: duetToday(M.P), blockers: blockers(), dailyNew, srcName, srcGroups, evKind, ago, isOpen: k => UI.open.has(k)}; }
function vIncidents(){ const X = homeCtx(), B = HQ.home ? HQ.home.broken(X) : [];
  return `<section class="card" id="incidents"><p class="sub">Open incidents, workers that stopped or failed, and failed checks on the live app and server. ${can("retry") ? "Retry runs one of them again, once an hour at most." : "Retry buttons turn on with Vesper's next upgrade."}</p>`
    + (B.length ? `<div class="table-wrap"><table><thead><tr><th>What</th><th>State</th><th>When</th><th>Action</th></tr></thead><tbody>${B.map(x =>
      `<tr><td><div class="tt"><b>${esc(x.title)}</b>${x.note ? `<span class="sm mut">${esc(cut(x.note, 200))}</span>` : ""}</div></td><td data-lbl="State"><span class="badge ${x.h === "bad" ? "red" : "amber"}">${esc(x.state)}</span></td><td class="mut" data-lbl="When">${esc(x.when || "–")}</td><td data-lbl="Action"><div class="row-acts">${openBtn(x)}${x.retry ? retryBtn(x.kind, x.id, x.title) : ""}</div></td></tr>`).join("")}</tbody></table></div>` : empty("Nothing is broken right now.")) + (HQ.home && HQ.home.watchLine ? HQ.home.watchLine(X) : "") + `</section>`; }
const openBtn = x => /^https:\/\//.test(x.url || "") ? `<a class="row-btn" href="${esc(x.url)}" target="_blank" rel="noopener">Open</a>` : x.go ? `<button type="button" class="row-btn" data-go="${esc(x.go)}">Open</button>` : "";
function vOverview(){ if (activeSub("overview") === "incidents") return vIncidents();
  if (activeSub("overview") === "launch") return HQ.launch ? HQ.launch.view() : "";   // hq/launch.js (Dec 31)
  return (HQ.home ? HQ.home.html(homeCtx()) : vBrief() + vInbox() + `<div class="gap">${vPulse()}</div>`) + (apvLive() ? "" : `<div class="gap">${vGate()}</div>`); }
// Dec 12 (Matthew: "one centralized App Store readiness checklist in HQ"): every requirement for Apple's first review,
// marked verified, pending or blocked. Vesper sends it as hq2.appstore {at, items: [{id, area, text, status, proof, his}]}
// from the relay's ceo/appstore-readiness.json. Nothing is marked verified there without the proof line that backs it.
function vAppStore(){ const A = (M.h2 && M.h2.appstore) || null, L = A && Array.isArray(A.items) ? A.items : [];
  if (!L.length) return "";
  const ST = {blocked: ["Blocked", "var(--bad)"], pending: ["Pending", "var(--warn)"], verified: ["Verified", "var(--ok)"]};
  const n = k => L.filter(x => x.status === k).length;
  const row = x => { const s = ST[x.status] || ST.pending;
    return `<div style="display:flex;gap:10px;padding:8px 0;border-top:1px solid var(--line)"><span aria-hidden="true" style="flex:none;width:9px;height:9px;margin-top:6px;border-radius:50%;background:${s[1]}"></span>` +
      `<div><b style="font-weight:600">${esc(x.text)}</b>${x.his ? ` <span class="badge">Your step</span>` : ""}` +
      `<div class="xs mut">${esc(s[0])} · ${esc(x.area || "")}${x.proof ? " · " + esc(x.proof) : ""}</div></div></div>`; };
  const open = L.filter(x => x.status !== "verified").sort((a, b) => (a.status === "blocked" ? 0 : 1) - (b.status === "blocked" ? 0 : 1)), done = L.filter(x => x.status === "verified");
  return `<section class="card" id="appstore"><h2>App Store readiness</h2><p class="sub">${esc(n("verified"))} verified, ${esc(n("pending"))} pending, ${esc(n("blocked"))} blocked. ${esc(A.goal || "Submit by Dec 16 (Dec 18 at the latest), release by hand on Jan 1.")}</p>` +
    open.map(row).join("") +
    (done.length ? `<details class="fold" data-open="appstore-done"${UI.open.has("appstore-done") ? " open" : ""}><summary class="xs mut" style="padding:8px 0">Show the ${esc(done.length)} verified items</summary>${done.map(row).join("")}</details>` : "") +
    (A.at ? `<p class="xs dim" style="margin:10px 0 0">Checked ${esc(when(A.at))}.</p>` : "") + `</section>`; }

// ---------- Tab 2: Growth & Money ----------
// Dec 1 (Matthew's master directive): the roadmap's Directive checklist, inside the Growth workers card (no new board).
// Vesper sends it as hq2.directive: [{id, text, done: "YYYY-MM-DD" or ""}], ticked in the relay's ceo/directive.json.
function vDirective(){ const D = Array.isArray(M.h2 && M.h2.directive) ? M.h2.directive : []; if (!D.length) return "";
  const n = D.filter(x => x.done).length;
  return `<h3 id="directive">Directive checklist</h3><p class="xs mut" style="margin:0 0 6px">${esc(n)} of ${esc(D.length)} done. Your Dec 1 directive, from the roadmap.</p>` +
    D.map(x => `<div class="drow" style="display:flex;gap:8px;padding:6px 0;border-top:1px solid var(--line)"><span aria-hidden="true">${x.done ? "✓" : "○"}</span><span${x.done ? ' class="mut"' : ""}>${esc(x.text)}${x.done ? ` <span class="xs dim">· done ${esc(dayLbl(x.done))}</span>` : ""}</span></div>`).join(""); }
function vScore(){ const sc = M.sc;
  let h = `<section class="card" id="score"><h2>Growth workers</h2><p class="sub">Each worker owns one number and works on it by itself every day. Ranked by how close it is to its target. Green is on track, yellow is behind, red is slipping, gray is retired.</p>`;
  if (!sc || !sc.cards) return h + empty("The scorecard reaches HQ once Vesper adds it to the private office (see HQ_CONTEXT.md).") + vDirective() + `</section>`;
  // the worker's own KPI when it has one (value, of, rate and target belong together), else its card number.
  // Growth workers (Vesper #399, Dec 1) carry their number as text in `num` ("5 sign-ups, 2 first workouts"): show it as is.
  const txt = x => typeof x === "string" && x.trim() ? x.trim() : null;
  const L = sc.cards.map(c => { const k = c.kpi && c.kpi.value != null ? c.kpi : {value: c.value, of: c.of}, v = k.value, of = k.of || null, num = txt(c.num) || txt(c.kpi && c.kpi.num);
    const r = k.rate_pct != null ? k.rate_pct : of && v != null ? Math.round(100 * v / of) : null, tgt = k.target_pct || null;
    const prog = r == null ? 0 : tgt ? Math.min(100, Math.round(100 * r / tgt)) : r; return {c, v, of, num, r, tgt, prog, ret: M.retired.has(c.key)}; }).sort((a, b) => (a.ret - b.ret) || (b.prog - a.prog));
  for (const x of (sc.retired || [])) if (!L.some(l => l.c.key === (x.key || x))) L.push({c: {name: x.name || x.key || x, kpi: {}}, v: 0, of: 0, r: 0, prog: 0, ret: true});
  h += L.map(x => `<div class="row" style="display:block;padding:10px 0;border-top:1px solid var(--line)"><div class="hbar" style="padding:0"><b>${esc(x.c.name)}</b>${meter(x.prog, x.ret ? "off" : x.c.verdict === "up" || (x.tgt && x.r >= x.tgt) ? "ok" : x.c.verdict === "down" ? "bad" : "warn")}<span class="v num">${x.num ? esc(x.num) : x.of ? esc(x.v) + " / " + esc(x.of) : esc(x.v)}</span></div>
    <p class="xs mut" style="margin:4px 0 0">${esc(plain((x.c.kpi && x.c.kpi.kpi) || x.c.number || ""))}${x.tgt && x.r != null ? " · " + esc(x.r) + "% vs a " + esc(x.tgt) + "% target" : ""}${x.ret ? " · retired" : x.c.verdict ? " · " + esc(VERD[x.c.verdict] || words(x.c.verdict).toLowerCase()) : ""}</p>${x.ret ? "" : workDay(x.c)}</div>`).join("");
  const mt = sc.models_today || {}, mtl = Object.entries(mt).filter(([, v]) => v && v.runs).map(([k, v]) => v.runs + " " + k + " run" + (v.runs > 1 ? "s" : ""));
  const P2 = (sc.proposals || [])[0];
  return h + (P2 ? `<p class="sm" style="margin:10px 0 0"><span class="pill" data-h="warn">New angle proposed</span> ${esc((L.find(l => l.c.key === P2.worker) || {c: {name: words(P2.worker)}}).c.name)}: ${esc(cut(P2.angle, 160))} <span class="mut">Not used until you say yes.</span></p>` : "")
    + `${sc.at || sc.day ? `<p class="xs dim" style="margin:10px 0 0">Scored ${esc(sc.at ? when(sc.at) : dayLbl(sc.day))}.${sc.slots ? " The workers run on their own at " + esc(sc.slots.join(", ")) + " every day." : ""}${sc.ai_limit != null ? " AI today: " + esc(money(sc.ai_today || 0)) + " of " + esc(money(sc.ai_limit)) + (mtl.length ? " (" + esc(mtl.join(", ")) + ")" : "") + "." : ""}</p>` : ""}${vDirective()}</section>`; }
// Dec 1 (Matthew: "Every day it should constantly be working on its own"): what each worker did today and does next,
// from Vesper's workday.py. Before Vesper sends it, the card's own "doing" line shows instead.
function workDay(c){ const did = (c.did || []).filter(Boolean);
  if (!did.length && !c.next) return c.doing ? `<p class="xs" style="margin:4px 0 0"><b>Now:</b> ${esc(cut(plain(c.doing), 160))}</p>` : "";
  return `<p class="xs" style="margin:4px 0 0"><b>Did today:</b> ${did.length ? esc(cut(did[did.length - 1], 160)) + (c.did_at ? ` <span class="dim">(${esc(c.did_at)}${c.model ? " · " + esc(c.model) : ""})</span>` : "") : "nothing yet today"}</p>`
    + (c.draft ? `<p class="xs mut" style="margin:2px 0 0">Draft for review: “${esc(cut(c.draft, 120))}”${c.draft_check === "OK" ? " · checked" : c.draft_check ? " · " + esc(cut(c.draft_check, 60)) : ""}</p>` : "")
    + (c.next ? `<p class="xs" style="margin:2px 0 0"><b>Next:</b> ${esc(cut(c.next, 140))}</p>` : ""); }
function vChannels(){ const so = M.h2.social || {}, sig = M.P && M.P.soc && M.P.soc.ig, fol = sig && sig.followers != null ? [sig.followers, String(sig.read || "").slice(0, 10)] : so.ig_followers, ads = so.ads;
  let h = `<section class="card" id="channels"><h2>Social accounts</h2><p class="sub">Mileset's post queue, Meta ads and TikTok. Followers and posts are in Social media above.</p><div class="kv">
    <div><span>Instagram followers</span><b class="num">${fol ? esc(fol[0]) : "–"}</b><span>${fol ? "counted " + esc(dayLbl(fol[1])) : "not counted yet"}</span></div>
    <div><span>Posts scheduled</span><b class="num">${so.queue ? so.queue.length : "–"}</b><span>${so.queue ? "in the post queue" : "queue not reported yet"}</span></div></div>`;
  h += `<h3>Meta Ads</h3>` + metaAds(M.h2.ads, ads);
  h += `<h3>TikTok</h3>` + (so.tt ? `<div class="kv"><div><span>Reach</span><b class="num">${esc(so.tt.reach)}</b></div><div><span>Link clicks</span><b class="num">${esc(so.tt.clicks)}</b></div></div>` : nc("TikTok", "no live numbers yet"));
  return h + `</section>`; }
// Dec 1 (Matthew: "for the meta ads, why is there nothing there either?"): this read a field nobody sent, so it always
// said Vesper couldn't reach Meta. It now reads Vesper's Meta block (hq2.ads): the last check, the engine's ad and the
// ads he made himself in Ads Manager, with spend, reach, clicks and sign-ups. Read-only: nothing here changes an ad.
const ADST = {active: ["Running", "ok"], pending_review: ["In Meta's review", "warn"], in_process: ["Being set up by Meta", "warn"], preapproved: ["Approved, starting", "warn"],
  paused: ["Paused", "off"], campaign_paused: ["Paused", "off"], adset_paused: ["Paused", "off"], with_issues: ["Has an issue in Meta", "bad"], disapproved: ["Rejected by Meta", "bad"], ended: ["Ended", "off"],
  live: ["Running", "ok"], paused_day_cap: ["Paused for today (hit $5)", "off"], paused_no_signups: ["Paused (no sign-ups)", "off"]};
function adRow(a, engine){ const T = a.total || {}, D = a.today || {}, st = ADST[a.status] || [words(a.status || "unknown"), "off"];
  const review = (a.status === "active" || a.status === "live") && !(T.impressions > 0);
  const su = a.signups != null ? esc(a.signups) : a.app_link === false ? "–" : "–";
  const suNote = a.signups != null ? "since it started" : a.app_link === false ? "it sends people to your Instagram profile, not the app" : "counted once its tagged link brings someone";
  return `<div class="ad" style="padding:8px 0;border-top:1px solid var(--line)"><p class="sm" style="margin:0"><b>${esc(cut(engine ? "Engine ad: " + (a.caption || "top post") : a.name || "Ad", 70))}</b> <span class="pill" data-h="${review ? "warn" : st[1]}">${esc(review ? "Approved, Meta is still getting it ready" : st[0])}</span></p>
    <div class="kv"><div><span>Spent</span><b class="num">${esc(money(T.spend || 0))}</b><span>${esc(money(D.spend || 0))} today</span></div><div><span>Reach</span><b class="num">${T.reach != null ? esc(T.reach) : "–"}</b><span>${T.impressions != null ? esc(T.impressions) + " views" : "people who saw it"}</span></div>
      <div><span>Clicks</span><b class="num">${esc(T.clicks || 0)}</b><span>${T.follows ? esc(T.follows) + " follows" : "link clicks"}</span></div><div><span>Sign-ups</span><b class="num">${su}</b><span>${esc(suNote)}</span></div></div>${a.error ? `<p class="xs mut" style="margin:4px 0 0">The last read of this ad failed, so these are the numbers from before.</p>` : ""}</div>`; }
function metaAds(A, old){
  if (old && !A) return `<div class="kv"><div><span>Spend</span><b class="num">${esc(money(old.spend))}</b></div><div><span>Clicks</span><b class="num">${esc(old.clicks)}</b></div><div><span>Sign-ups</span><b class="num">${esc(old.conv)}</b></div></div>`;
  if (!A) return nc("Meta Ads", "Vesper hasn't sent its Meta numbers yet");
  if (!A.ready) return nc("Meta Ads", A.blocked ? "the ad account in Vesper's keys is the one you ruled out" : "Vesper is missing " + (A.missing || []).length + " of its 3 Meta keys (see the setup card)");
  const ls = A.last_sync, at = (ls && ls.at) || A.synced_at;
  const head = `<p class="sm" style="margin:0 0 6px"><span class="pill" data-h="${ls && ls.ok === false ? "warn" : "ok"}">${ls && ls.ok === false ? "Connected, last read failed" : "Connected"}</span> <span class="mut">${at ? "Checked " + esc(when(at)) + "." : "Not checked yet."}${ls && ls.ok === false && ls.error ? " " + esc(cut(plain(ls.error), 90)) : ""} Vesper checks every 3 hours, read-only.</span></p>`;
  const rows = (A.live ? [adRow(A.live, true)] : []).concat((A.outside || []).filter(a => a.status !== "ended" || (a.total && a.total.spend > 0)).map(a => adRow(a, false)));
  return head + (rows.length ? rows.join("") : empty("No ad is running right now.")); }
// Dec 7 (Matthew: "Add a read-only 'Meta ads' card to HQ ... Ad account 2069637430407489 ONLY"): per campaign and per ad,
// status, daily cap, end date, spend today / last 7 days / lifetime, impressions, reach, frequency, link clicks, CPC, CTR,
// CPM, sign-ups from the ad's ?src= tag and cost per sign-up. From Vesper's read-only hourly read (hq2.ads.card, vesper-relay #469); with no
// Meta key on Vesper, the latest meta_ads lines from the shared feed, labelled "last reported" with their time.
// A number Meta can't divide (no clicks, no impressions, no sign-ups) shows "–", never a made-up zero. Nothing here changes an ad.
const adN = v => v == null || !isFinite(+v) ? "–" : (+v).toLocaleString("en-US");
const adM = v => v == null || !isFinite(+v) ? "–" : money(v);
const adP = v => v == null || !isFinite(+v) ? "–" : (Math.round(+v * 100) / 100) + "%";
const adF = v => v == null || !isFinite(+v) ? "–" : (Math.round(+v * 100) / 100).toFixed(2);
const adDay = v => { const ms = toMs(v); return ms > 0 ? new Date(ms).toLocaleString("en-US", {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}) : ""; };
// Dec 7 (Matthew: "make them red or green or yellow ... so I can know if they are good or bad or okay"): rules of thumb for
// Instagram traffic ads, [good up to, okay up to] (CTR: good from, okay from). Only the cost and rate stats get a color;
// spend, impressions, reach and clicks have no good or bad on their own. Cost per sign-up uses the engine's own $10 line,
// so $10 or more spent with no sign-up is red. A window with under 100 impressions stays uncolored (too few to judge).
const ADG = {cpc: [0.5, 1, "lo"], cpm: [12, 20, "lo"], freq: [2, 3, "lo"], ctr: [1.5, 0.9, "hi"], cps: [5, 10, "lo"]};
function adGrade(k, v, p){ const g = ADG[k];
  if (!g || !(p && p.impressions >= 100) && k !== "cps") return "";
  if (k === "cps" && v == null) return p && p.spend >= 10 && p.signups === 0 ? "bad" : "";
  if (v == null || !isFinite(+v)) return "";
  return g[2] === "lo" ? (+v <= g[0] ? "good" : +v <= g[1] ? "okay" : "bad") : (+v >= g[0] ? "good" : +v >= g[1] ? "okay" : "bad"); }
const ADW = {good: "good", okay: "okay", bad: "needs a look"};
function adTable(x){ const P = [x.today || {}, x.d7 || {}, x.life || {}];
  const row = (name, f, k) => `<tr><td>${name}</td>${P.map(p => { const g = adGrade(k, p[k], p);
    return `<td class="num"${g ? ` data-g="${g}" title="${esc(name + ": " + ADW[g])}"` : ""}>${esc(f(p[k]))}</td>`; }).join("")}</tr>`;
  return `<table class="adt"><thead><tr><th></th><th>Today</th><th>7 days</th><th>Lifetime</th></tr></thead><tbody>`
    + row("Spend", adM, "spend") + row("Impressions", adN, "impressions") + row("Reach", adN, "reach") + row("Frequency", adF, "freq")
    + row("Link clicks", adN, "link_clicks") + row("CPC", adM, "cpc") + row("CTR", adP, "ctr") + row("CPM", adM, "cpm")
    + `<tr><td>Sign-ups</td><td class="num dim" colspan="2">${x.src && x.src.length ? "?src=" + esc([].concat(x.src).join(", ")) : "no ?src= tag"}</td><td class="num">${esc(adN(x.signups))}</td></tr>`
    + (g => `<tr><td>Cost per sign-up</td><td colspan="2"></td><td class="num"${g ? ` data-g="${g}" title="${esc(g === "bad" && x.cps == null ? money((x.life || {}).spend) + " spent, no sign-ups yet" : "Cost per sign-up: " + ADW[g])}"` : ""}>${esc(g === "bad" && x.cps == null ? "none for " + money((x.life || {}).spend) : adM(x.cps))}</td></tr></tbody></table>`)(adGrade("cps", x.cps, {spend: (x.life || {}).spend, signups: x.signups})); }
const adPill = st => { const s = ADST[st] || [words(st || "unknown"), "off"]; return `<span class="pill" data-h="${s[1]}">${esc(s[0])}</span>`; };
function vAdsCard(){ const A = (M.h2 && M.h2.ads) || null, C = A && A.card;
  let h = `<section class="card" id="adscard"><h2>Meta ads</h2><p class="sub">Ad account ending 7489, read-only: nothing here changes a budget, a status or an ad. CPC is per link click. A "–" means there's nothing to divide yet.</p><p class="xs adkey" style="margin:-6px 0 10px"><span data-g="good">● good</span> <span data-g="okay">● okay</span> <span data-g="bad">● needs a look</span> <span class="dim">· rules of thumb for Instagram ads: CPC under $0.50 good, over $1 high; CTR over 1.5% good, under 0.9% low; CPM under $12 good, over $20 high; frequency over 3 means people are seeing it too often; cost per sign-up under $5 good, $10+ (or $10 spent with none) needs a look. Colors start at 100 impressions.</span></p>`;
  if (!C) return h + nc("Meta ads", "Vesper hasn't sent its ads card yet") + `</section>`;
  if (C.mode !== "live"){ const L = C.lines || [];
    h += `<p class="sm" style="margin:0 0 6px"><span class="pill" data-h="warn">Last reported</span> <span class="mut">Not a live read${C.error ? " (" + esc(cut(plain(C.error), 80)) + ")" : ""}. These are the latest ad notes on the shared timeline.</span></p>`;
    return h + (L.length ? L.map(l => `<p class="sm" style="margin:6px 0 0"><b>${esc(adDay(l.t) || "time unknown")}</b> <span class="dim">(${esc(agoT(l.t))})</span><br>${esc(cut(plain(l.summary), 240))}</p>`).join("") : empty("No ad notes on the timeline in the last 14 days.")) + `</section>`; }
  h += `<p class="sm" style="margin:0 0 6px"><span class="pill" data-h="${C.error ? "warn" : "ok"}">Live</span> <span class="mut">Last updated ${esc(adDay(C.at) || "never")}${C.at ? " (" + esc(agoT(C.at)) + ")" : ""}. Vesper reads it every hour.${C.error ? " The latest read failed, so these numbers are from before: " + esc(cut(plain(C.error), 80)) : ""}</span></p>`;
  const cs = C.campaigns || [];
  if (!cs.length) return h + empty("No campaigns in this ad account.") + `</section>`;
  for (const c of cs){
    h += `<div class="adc" data-k="${esc(c.id)}" style="padding:10px 0 4px;border-top:1px solid var(--line)"><p class="sm" style="margin:0"><b>${esc(cut(c.name || "Campaign", 70))}</b> ${adPill(c.status)}</p>
      <p class="xs mut" style="margin:2px 0 6px">Daily cap ${c.daily_cap != null ? esc(money(c.daily_cap)) + "/day" : "–"} · ${c.end ? "ends " + esc(adDay(c.end)) : "no end date"}</p>`;
    const ran = x => x && x.life && (x.life.spend > 0 || x.life.impressions > 0), ads = c.ads || [];
    if (!ran(c)){ h += `<p class="xs dim" style="margin:0 0 6px">Never delivered: no spend, no impressions${ads.length ? " (" + ads.length + (ads.length === 1 ? " ad)" : " ads)") : ""}.</p></div>`; continue; }
    h += adTable(c);
    // one ad: its numbers are the campaign's, so it starts folded; several ads: the running ones start open
    for (const a of ads)
      h += `<details class="adad" data-k="${esc(a.id)}"${ads.length > 1 && a.status === "active" ? " open" : ""}><summary class="sm">Ad: <b>${esc(cut(a.name || "Ad", 60))}</b> ${adPill(a.status)}${ads.length === 1 ? ' <span class="xs dim">same numbers as the campaign</span>' : ""}</summary>${ran(a) ? adTable(a) : `<p class="xs dim">Never delivered.</p>`}</details>`;
    h += `</div>`; }
  return h + `</section>`; }
function vSources(){ const L = srcGroups((M.hs && M.hs.sources) || {});
  const tr = (r, sub) => `<tr${sub ? ' class="srcsub"' : ""}><td title="${esc(r.k)}">${sub ? "&nbsp;&nbsp;└ " + esc(r.name) : esc(r.name)}</td><td class="num" data-lbl="Signed up">${esc(r.signed_up)}</td><td class="num" data-lbl="Trained">${esc(r.trained)}</td><td class="num" data-lbl="Week 1 (2+)">${esc(r.w2_7d)}</td></tr>`;
  return `<section class="card" id="sources"><h2>Where sign-ups come from</h2><p class="sub">All time, real members. "Trained" means they did at least one workout.</p>` + (L.length ? `<div class="table-wrap"><table><thead><tr><th>Came from</th><th>Signed up</th><th>Trained</th><th>2+ workouts in week 1</th></tr></thead><tbody>${L.slice(0, 20).map(r => tr(r) + (r.tags ? r.tags.map(x => tr(x, true)).join("") : "")).join("")}</tbody></table></div>` : empty("Waiting for the live numbers.")) + `</section>`; }
function vHistory(){ const hs = M.hs, F = fin;
  let h = `<section class="card" id="history"><h2>Day by day</h2><p class="sub">AI spend, visits and new members, one day at a time.</p><h3>AI spend per day</h3>`;
  h += F && F.days && F.days.length > 1 ? bars(F.days, 1, "money", "AI spend per day") : empty("Waiting for Vesper's spend numbers.");
  if (F && F.by_job && Object.keys(F.by_job).length){ const tot = Object.values(F.by_job).reduce((a, b) => a + b, 0) || 1;
    h += `<h3>What the last 30 days of spend went on</h3>` + Object.entries(F.by_job).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `<div class="hbar"><span>${esc(ROLE(k))}</span>${meter(100 * v / tot, "ok")}<span class="v num">${esc(money(v))}</span></div>`).join(""); }
  const V = hs && hs.visits; h += `<h3>Visits per day, last 14 days</h3>` + (V && V.days && V.days.length ? bars(V.days.map(d => [d[0], d[1] + d[2]]), 1, "", "Visits per day") + `<p class="xs mut" style="margin:6px 0 0">Website plus app sign-in page. Last 7 days: ${esc(V.site_7d)} website and ${esc(V.app_7d)} app visits.</p>` : empty("No visit counts yet."));
  const H = (hs && hs.history) || [], HL = ["Signed up", "Built a plan", "Trained", "Stuck"];
  h += `<h3>Members so far, by day</h3>` + (H.length ? `<div class="table-wrap"><table><thead><tr><th>Day</th><th>Signed up</th><th>Built a plan</th><th>Trained</th><th>Stuck</th></tr></thead><tbody>${H.slice(-14).reverse().map(r => `<tr><td>${esc(dayLbl(r[0]))}</td>${r.slice(1).map((x, idx) => `<td class="num" data-lbl="${esc(HL[idx] || "Count")}">${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : empty("No funnel history yet."));
  return h + `</section>`; }
// HQ's Social section (Dec 1, Matthew on a call: "a section for my social media where it shows me the followers, the analytics, the
// posts for TikTok, Instagram, and Facebook"). Vesper reads Instagram and the Facebook Page every 6 hours, read only, into the private office's "soc".
const nf = n => n == null || n === "" || isNaN(+n) ? "–" : Number(n).toLocaleString();
function socStats(L){ return `<div class="sst">${L.filter(x => x).map(([l, v]) => `<div><b class="num">${esc(nf(v))}</b><span>${esc(l)}</span></div>`).join("")}</div>`; }
function socPosts(L, kind){ if (!L || !L.length) return empty("No posts read yet.");
  return `<div class="rows sposts">${L.slice(0, 8).map(p => { const n = [];
      if (p.reach != null) n.push(nf(p.reach) + " reached"); if (p.views != null) n.push(nf(p.views) + " views");
      const pl = (v, one) => nf(v) + " " + one + (+v === 1 ? "" : "s");
      n.push(pl(p.likes, "like"), pl(p.comments, "comment")); if (p.saves) n.push(pl(p.saves, "save")); if (p.shares) n.push(pl(p.shares, "share"));
      const link = /^https:\/\/(www\.)?(instagram|facebook)\.com\//.test(p.url || "") ? `<a class="so" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open this post on ${kind}">Open</a>` : "";
      return `<div class="row"><div class="g"><b>${p.kind ? `<span class="pill">${esc(p.kind)}</span> ` : ""}${esc(cut(p.cap || "(no caption)", 90))}</b><span>${esc(dayLbl(String(p.t || "").slice(0, 10)))} · ${esc(n.join(" · "))}</span></div>${link}</div>`; }).join("")}</div>`; }
function socSide(x, name, sub, stats, posts, kind){ const off = !x || (!x.ok && x.followers == null);
  const warn = x && !x.ok && x.err ? `<p class="nc"><span class="pill" data-h="warn">Couldn't refresh</span> ${esc(cut(x.err, 120))}${x.followers != null ? ". Showing the last numbers read." : ""}</p>` : "";
  return `<div class="pc soc" data-soc="${kind.toLowerCase()}"><h3>${esc(name)}</h3><p class="xs mut">${esc(sub)}</p>${off && !warn ? empty(name + " numbers haven't been read yet.") :
    `<p class="big num">${esc(nf(x.followers))}</p><p class="xs mut" style="margin-top:-4px">followers</p>${warn}<h4>Last 7 days</h4>${socStats(stats)}<h4>Recent posts</h4>${socPosts(x.posts, kind)}`}</div>`; }
function vSocialSec(){ const soc = M.P && M.P.soc;
  const head = `<h2>Social media</h2><p class="sub">Mileset's Instagram, Facebook and TikTok: followers, the last 7 days and recent posts.`;
  if (!soc) return `<section class="card" id="socials">${head}</p>${empty("Vesper hasn't sent the social numbers yet. They arrive with its next update, within 6 hours.")}</section>`;
  const ig = soc.ig, fb = soc.fb, tt = soc.tt || {}, F = (soc.fol || []).filter(r => r[1] != null || r[2] != null), d7i = (ig && ig.d7) || {}, d7f = (fb && fb.d7) || {};
  let h = `<section class="card" id="socials">${head} Vesper reads them every ${esc(soc.every_h || 6)} hours${soc.at ? ", last " + esc(ago(soc.at)) : ""}. Read only: nothing is posted or changed from here.</p><div class="grid three">`;
  h += socSide(ig, "Instagram", ig && ig.user ? "@" + ig.user + (ig.count != null ? " · " + nf(ig.count) + " posts" : "") : "Mileset's account",
    [["Views", d7i.views], ["Accounts reached", d7i.reach], ["Interactions", d7i.interactions], d7i.taps != null ? ["Profile link taps", d7i.taps] : null], ig && ig.posts, "Instagram");
  h += socSide(fb, "Facebook", fb && fb.name ? fb.name + " Page" : "Mileset's Page",
    [["Views", d7f.views], ["Engagements", d7f.engaged], d7f.follows != null ? ["New follows", d7f.follows] : null, d7f.visits != null ? ["Page visits", d7f.visits] : null], fb && fb.posts, "Facebook");
  h += `<div class="pc soc" data-soc="tiktok"><h3>TikTok</h3><p class="xs mut">Mileset's account</p><p class="nc"><span class="pill" data-h="off">Not connected yet</span> ${esc(tt.why || "No Mileset TikTok account is connected yet.")}</p></div></div>`;
  h += `<div class="grid two gap"><div class="pc"><h3>Followers over time</h3>${F.length >= 2 ? bars(F.slice(-30), 1, "", "Instagram followers per day") + `<p class="xs mut">Instagram, one count a day.${F.some(r => r[2]) ? " Facebook today: " + esc(nf(F[F.length - 1][2])) + "." : ""}</p>`
      : empty(F.length ? "Counting started " + esc(dayLbl(F[0][0])) + ". A chart appears once there are a few days to compare." : "Counting starts with Vesper's first read.")}</div>`;
  const R = (ig && ig.reach_days) || [];
  h += `<div class="pc"><h3>Instagram reach per day</h3>${R.length ? bars(R.slice(-30), 1, "", "Instagram accounts reached per day") + `<p class="xs mut">Accounts that saw Mileset's posts or profile each day.</p>` : empty("No daily reach read yet.")}</div></div>`;
  return h + `</section>`; }
const kpis = L => HQ.home ? HQ.home.kpis(L) : "";
const share = (a, b) => b > 0 && a != null ? Math.round(100 * a / b) : null;
function vMembers(){
  const sub = activeSub("members"), hs = M.hs;
  if (sub === "people" || sub === "problems") return HQ.members ? (sub === "people" ? HQ.members.view() : HQ.members.problems()) : "";   // hq/members.js (Dec 22)
  if (!hs) return `<section class="card" id="members-empty">${empty(HQ.keyStr() ? "Waiting for the live numbers from the app." : "Unlock HQ to see member numbers.")}</section>`;
  const a = hs.activation || {}, su = hs.signups || {}, tr = hs.training || null, r = hs.retention || {}, st = hs.stalled_72h || null, w = a.within_72h || {}, mem = +a.signed_up || 0;
  if (sub === "training"){
    const ev = (hs.server && Array.isArray(hs.server.events_24h) ? hs.server.events_24h : []).filter(e => /garmin|strava|workout|oura|whoop|apple/i.test(e.kind || ""));
    return `<section class="card" id="syncs"><h2>Workouts and watch syncs</h2><div class="kv"><div><span>Workouts this week</span><b class="num">${tr ? esc(nf(tr.workouts_7d)) : "–"}</b><span>${tr ? "finished in the last 7 days" : "not reported yet"}</span></div><div><span>Plans tried before sign-up</span><b class="num">${hs.guest_steps_7d != null && typeof hs.guest_steps_7d !== "object" ? esc(nf(hs.guest_steps_7d)) : "–"}</b><span>last 7 days</span></div></div>
      ${ev.length ? `<h3>Syncs, last 24 hours</h3><div class="table-wrap"><table><thead><tr><th>Sync</th><th class="num">Worked</th><th class="num">Failed</th><th>State</th></tr></thead><tbody>${ev.map(e => `<tr><td>${esc(evKind(e.kind))}</td><td class="num" data-lbl="Worked">${esc(e.ok)}</td><td class="num" data-lbl="Failed">${esc(e.failed)}</td><td data-lbl="State"><span class="badge ${+e.failed ? "amber" : "green"}">${+e.failed ? "Some failed" : "Working"}</span></td></tr>`).join("")}</tbody></table></div>` : empty("No watch syncs in the last 24 hours.")}</section>`; }
  if (sub === "quiet") return `<section class="card" id="quiet"><h2>Joined but haven't trained</h2><p class="sub">Members who signed up 3 or more days ago and have no first workout yet. Counts only, no names.</p>
      <div class="kv"><div><span>Stalled members</span><b class="num">${st ? esc(nf(st.total)) : "–"}</b><span>${st ? (+st.total ? "no first workout yet" : "nobody is stalled") : "not reported yet"}</span></div>
      ${st && st.with_plan != null ? `<div><span>Built a plan, then stopped</span><b class="num">${esc(nf(st.with_plan))}</b><span>of ${esc(nf(st.total))} stalled</span></div>` : ""}${st && st.app_emailed != null ? `<div><span>Already emailed</span><b class="num">${esc(nf(st.app_emailed))}</b><span>by the app's reminder</span></div>` : ""}</div></section>`;
  const wk = share(tr && tr.trained_7d, mem), w2 = share(r.week2, r.eligible);
  const strip = kpis([
    {label: "Members", val: nf(a.signed_up), meta: "all time", series: (hs.history || []).map(x => +x[1] || 0)},
    {label: "New this week", val: su.d7 != null ? nf(su.d7) : "–", meta: "signed up in 7 days", series: dailyNew(hs.history).slice(-14).map(x => x[1])},
    {label: "Active this week", val: tr ? nf(tr.trained_7d) : "–", meta: tr ? (wk == null ? "did a workout" : wk + "% of members") : "not reported yet", pct: wk},
    {label: "Still training in week 2", val: w2 == null ? "–" : w2 + "%", meta: r.eligible ? nf(r.week2) + " of " + nf(r.eligible) + " with a plan" : "no one 14 days in yet", pct: w2}]);
  const step = (name, n, of, note) => `<tr><td><div class="tt"><b>${esc(name)}</b><span class="sm mut">Out of ${esc(note)}</span></div></td><td class="num" data-lbl="Members">${esc(n != null ? nf(n) : "–")}</td><td data-lbl="Share"><span class="shr">${share(n, of) == null ? "–" : `<b class="num">${share(n, of)}%</b>${meter(share(n, of))}`}</span></td></tr>`;
  return strip + `<section class="card" id="member-funnel"><h2>From sign-up to first workout</h2><div class="table-wrap"><table><thead><tr><th>Step</th><th class="num">Members</th><th>Share</th></tr></thead><tbody>${
    step("Built a plan", a.plan, mem, "all members") + step("Did a first workout", a.first_workout, mem, "all members") + step("First workout within 3 days", w.trained, w.eligible, w.eligible ? nf(w.eligible) + " who joined 3+ days ago" : "members 3 days in, none yet") + (a.first_meal != null ? step("Logged a first meal", a.first_meal, mem, "all members") : "")}</tbody></table></div></section>`; }

function vApp(){
  const sub = activeSub("app"), Q = (M.m && M.m.queue) || [], shipped = (M.m && M.m.shipped) || [];
  const prLink = p => /^https:\/\//.test(p.url || "") ? `<a class="row-btn" href="${esc(p.url)}" target="_blank" rel="noopener">Open</a>` : "";
  if (sub === "checks") return vServer();
  if (sub === "store") return vAppStore() || `<section class="card" id="appstore"><h2>App Store readiness</h2>${empty("Vesper hasn't sent the App Store checklist yet.")}</section>`;
  if (sub === "shipped") return `<section class="card" id="app-shipped">` + (shipped.length ? `<div class="table-wrap"><table><thead><tr><th>Change</th><th>Went live</th><th>Action</th></tr></thead><tbody>${shipped.slice(0, 15).map(p =>
      `<tr><td><div class="tt"><b>${esc(plain(p.t))}</b><span class="sm mut">#${esc(p.n)}</span></div></td><td class="mut" data-lbl="Went live">${esc(p.m ? ago(toMs(p.m)) : "–")}</td><td data-lbl="Action"><div class="row-acts">${prLink(p)}</div></td></tr>`).join("")}</tbody></table></div>` : empty(HQ.keyStr() ? "Nothing has gone live recently." : "Unlock HQ to see what went live.")) + `</section>`;
  const prs = (S.order || []).filter(p => p.open), L = apList(), ok = apCan(L), pos = n => Q.findIndex(x => x.n === n);
  const yours = p => L && Array.isArray(L.items) ? L.items.find(i => i.st === "waiting" && (i.id === "ship:" + p.n || i.id === "golive:" + p.n)) : null;
  const rows = prs.map(p => { const it = yours(p), k = pos(p.n); return {p, it, k, st: it ? ["Waiting for you", "amber"] : p.draft ? ["Draft", ""] : k === 0 ? ["Next to go live", "blue"] : k > 0 ? [(k + 1) + " in line", "blue"] : ["Not in line yet", ""], o: it ? -1 : k >= 0 ? k : 99}; }).sort((a, b) => a.o - b.o);
  return `<section class="card" id="app-builds"><p class="sub">${esc(plural(prs.length, "open change"))} to the app and site.${Q.length ? " " + esc(plural(Q.length, "is", "are")) + " in line to go live." : ""}${M.m && M.m.nextRun ? " Next release check " + esc(HQ.when(M.m.nextRun)) + "." : ""}</p>`
    + (rows.length ? `<div class="table-wrap"><table><thead><tr><th>Change</th><th>State</th><th>Action</th></tr></thead><tbody>${rows.slice(0, 30).map(({p, it, st}) =>
      `<tr><td><div class="tt"><b>${esc(plain(p.t))}</b><span class="sm mut">#${esc(p.n)}</span></div></td><td data-lbl="State"><span class="badge ${st[1]}">${esc(st[0])}</span></td><td data-lbl="Action"><div class="row-acts">${prLink(p)}${it ? (ok && !it.own_tap ? `<button type="button" class="row-btn primary" data-ap-row="yes" data-apid="${esc(it.id)}">Approve</button><button type="button" class="row-btn" data-ap-row="no" data-apid="${esc(it.id)}">Decline</button>` : `<button type="button" class="row-btn" data-go="approvals">Review</button>`) : ""}</div></td></tr>`).join("")}</tbody></table></div>`
      + (rows.length > 30 ? `<p class="sm mut">${esc(rows.length - 30)} more on GitHub.</p>` : "") : empty("No open changes right now.")) + `</section>`; }

function vEmails(){
  const I = HQ.inbox, ready = !!I && I.badge().ready, all = ready ? I.all() : [], real = all.filter(r => r.st === "replied" || r.st === "inbound"), turn = all.filter(r => r.turn);
  const ev = ((M.hs && M.hs.server && M.hs.server.events_24h) || []).find(e => e.kind === "emails" || e.kind === "email");
  const strip = kpis([
    {label: "Waiting on us", val: ready ? nf(turn.length) : "–", meta: !ready ? "loading" : turn.length ? "their message is the last one" : "every reply is answered", h: turn.length ? "warn" : ""},
    {label: "People who wrote back", val: ready ? nf(real.length) : "–", meta: ready ? "of " + nf(all.length) + " conversations" : "loading"},
    {label: "Emails sent today", val: ev ? nf(ev.ok) : "–", meta: ev ? (+ev.failed ? nf(ev.failed) + " failed" : "last 24 hours, none failed") : "not reported yet", h: ev && +ev.failed ? "warn" : ""}]);
  const L = real.concat(turn.filter(r => !real.includes(r))).sort((a, b) => (b.turn ? 1 : 0) - (a.turn ? 1 : 0) || b.ts - a.ts);
  return strip + `<section class="card" id="growth-emails"><div class="card-hd"><h2>Conversations</h2><button type="button" class="row-btn" data-mail-open="1">Open the mail desk</button></div>`
    + (!HQ.keyStr() ? empty("Unlock HQ to read the emails.") : !ready ? empty("Loading the emails from Vesper.")
    : L.length ? `<div class="table-wrap"><table><thead><tr><th>From</th><th>Subject</th><th>State</th><th>Action</th></tr></thead><tbody>${L.slice(0, 20).map(x =>
      `<tr><td><b>${esc(x.who || x.dom || "Unknown")}</b></td><td data-lbl="Subject">${esc(cut(x.s || "(no subject)", 80))}</td><td data-lbl="State"><span class="badge ${x.turn ? "amber" : "green"}">${x.turn ? "Your turn" : "Answered"}</span></td><td data-lbl="Action"><div class="row-acts"><button type="button" class="row-btn${x.turn && can("reply") ? " primary" : ""}" data-mail-open="${esc(x.id)}">${x.turn && can("reply") ? "Reply" : "Open"}</button></div></td></tr>`).join("")}</tbody></table></div>`
    : empty("Nobody has written back yet.")) + `</section>`; }

// ---------- Revenue (Dec 21, Boss: "can you add a section for revenue") ----------
// From /api/hq-state `revenue` (api/revenue.mjs): our own Apple and Stripe payment records, totals only. Before the first
// real payment it says so in words; it never fills a number in.
const cents = c => (c < 0 ? "−$" : "$") + (Math.abs(+c || 0) / 100).toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
function vRevenue(){ const hs = M.hs, R = hs && hs.revenue;
  if (!R) return `<section class="card" id="revenue"><h2>Revenue</h2>${empty(!HQ.keyStr() ? "Unlock HQ to see revenue." : hs ? "The app's server hasn't reported revenue yet." : "Waiting for the live numbers from the app.")}</section>`;
  const T = R.trials || {}, mo = R.this_month || {}, all = R.all_time || {}, name = new Date(R.month + "-15T12:00:00Z").toLocaleDateString("en-US", {month: "long", timeZone: "UTC"});
  const from = Date.parse(R.charging_from || "") || 0, day = from ? new Date(from).toLocaleDateString("en-US", {month: "long", day: "numeric", timeZone: "America/New_York"}) : "";
  const row = (l, v, note, b) => `<div class="mrow"><div class="tt"><b>${esc(l)}</b>${note ? `<span class="sm mut">${esc(note)}</span>` : ""}</div><span class="num">${b ? `<b>${esc(v)}</b>` : esc(v)}</span></div>`;
  const trialRow = `<div class="kv"><div><span>Free trials running</span><b class="num">${esc(nf(T.running))}</b><span>${+T.running ? "not counted as paying yet" : "none right now"}</span></div>
      <div><span>Trials that became paid</span><b class="num">${+T.finished ? esc(nf(T.became_paid)) + " of " + esc(nf(T.finished)) : "–"}</b><span>${+T.finished ? share(T.became_paid, T.finished) + "% of finished trials" : "no trial has finished yet"}</span></div></div>`;
  const notes = [
    +R.founding_charged ? plural(R.founding_charged, "Founding member was", "Founding members were") + " charged even though Mileset is free for them. Worth a refund; not counted here." : "",
    +R.other_currency ? plural(R.other_currency, "paying member pays", "paying members pay") + " in another currency. They count as paying, but their money isn't in the dollar totals." : "",
    +R.test_left_out ? plural(R.test_left_out, "test purchase") + " left out." : ""].filter(Boolean);
  const C = R.pro_check;   // Dec 24 (api/paid_check.mjs): the phone gets the first one, the second is only shown here
  if (C){
    if (+C.missing) notes.unshift(plural(C.missing, "person", "people") + " paid or started a trial and " + (+C.missing === 1 ? "doesn't" : "don't") + " have Pro. Ask Duet to look.");
    if (+C.extra) notes.push(plural(C.extra, "person", "people") + " still " + (+C.extra === 1 ? "has" : "have") + " Pro after a full refund or after their plan ended.");
    if (C.stripe_checked) notes.push("Payments last compared with Stripe " + ago(C.stripe_checked) + ".");
  }
  const say = notes.map(n => `<p class="sm mut">${esc(n)}</p>`).join("");
  if (!R.any) return `<section class="card" id="revenue"><h2>No revenue yet</h2><p class="sub">Nobody has paid for Mileset yet.${R.charging ? " Paid plans are on, and the first payment shows here within a few minutes." : day ? " Paid plans start " + esc(day) + "." : ""} Founding members stay free and never count as revenue.</p><button type="button" class="btn small gap" data-go="#pnl">See money in and out</button>${+T.running || +T.finished ? trialRow : ""}${say}</section>`;
  const strip = kpis([
    {label: "Monthly revenue (MRR)", val: cents(R.mrr_cents), meta: "before store fees, yearly plans as a twelfth"},
    {label: "Paying members", val: nf(R.paying), meta: +R.paying_yearly ? nf(R.paying - R.paying_yearly) + " monthly, " + nf(R.paying_yearly) + " yearly" : "all monthly"},
    {label: "New in " + name, val: nf(R.new_month), meta: "paid for the first time"},
    {label: "Cancelled in " + name, val: nf(R.cancelled_month), meta: +R.leaving ? nf(R.leaving) + " still paid up, won't renew" : "renewal off, refunded or ended", h: +R.cancelled_month > +R.new_month ? "warn" : ""}]);
  return strip + `<section class="card" id="revenue"><h2>Money in ${esc(name)}</h2><div class="mrows">${
      row("Members paid", cents(mo.gross_cents)) + (+mo.refunds_cents ? row("Refunds", cents(-mo.refunds_cents)) : "") + row("Apple and Stripe fees", cents(-mo.fees_cents), "Estimate: Apple " + R.apple_fee_pct + "%, Stripe 2.9% + 30¢") + row("Left for Mileset", cents(mo.net_cents), cents(all.net_cents) + " since the first payment", true)}</div><button type="button" class="btn small gap" data-go="#pnl">See it next to costs</button></section>
    <section class="card" id="rev-split"><h2>Apple and web</h2><div class="table-wrap"><table><thead><tr><th>Where they pay</th><th class="num">Members</th><th class="num">MRR</th><th class="num">After fees, ${esc(name)}</th></tr></thead><tbody>${
      [["iPhone app (Apple)", R.paying_apple, R.mrr_apple_cents, mo.apple_net_cents], ["Website (Stripe)", R.paying_web, R.mrr_web_cents, mo.web_net_cents]].map(([l, n, m, net]) => `<tr><td><b>${esc(l)}</b></td><td class="num" data-lbl="Members">${esc(nf(n))}</td><td class="num" data-lbl="MRR">${esc(cents(m))}</td><td class="num" data-lbl="After fees">${esc(cents(net))}</td></tr>`).join("")}</tbody></table></div></section>
    <section class="card" id="rev-trials"><h2>Free trials</h2>${trialRow}${say}</section>`; }

function vGrowth(){
  const sub = activeSub("growth");
  if (sub === "revenue") return vRevenue();
  if (sub === "social") return vSocialSec() + vChannels();
  if (sub === "outreach") return vPartners() + vCreators() + vSources();
  if (sub === "search") return HQ.search ? HQ.search.html() : empty("Waiting for the search worker's first run.");
  if (sub === "emails") return (HQ.emails ? HQ.emails.view() : "") + vEmails();   // hq/emails.js (Dec 25): going out and sent, then the conversations
  if (sub === "ads") return vAdsCard() + vPixel();
  return vPulse(); }
// ---------- Duet usage (Dec 1, Matthew: "make sure that we're tracking the duet usage on my headquarters") ----------
// How much of the Claude plan gets used: every scheduled Claude job's runs and minutes per day for the last 7 days,
// today highlighted, from Vesper's run log (P.use, Vesper #381: start to finish per run, the source the Monday scorecard's
// "Claude plan usage" line used). Until that arrives: today's desks and Vesper's 7-day totals, with no chart.
// Claude Duet's own chats, threads and routines log no start or finish anywhere, so that part says "Not tracked", never a guess.
const fmtN = n => (+n || 0).toLocaleString();
function usage(){ const U = (M.P || {}).use, m = M.m;
  if (U && Array.isArray(U.days) && U.days.length && U.roles && typeof U.roles === "object"){ const n = U.days.length, V = Object.values(U.roles);
    const at = (v, i, k) => +((v[i] || [])[k]) || 0;
    const rows = Object.entries(U.roles).map(([id, v]) => ({id, t: [at(v, n - 1, 0), at(v, n - 1, 1)], w: v.reduce((a, x, i) => [a[0] + at(v, i, 0), a[1] + at(v, i, 1)], [0, 0])}));
    const per = U.days.map((d, i) => ({d, v: [V.reduce((a, v) => a + at(v, i, 1), 0)], r: V.reduce((a, v) => a + at(v, i, 0), 0)}));
    return {rows, per, duet: U.duet || null}; }
  const W = (m.x || {}).work7 || null, D = m.desks || {}, ids = new Set([...Object.keys(W || {}), ...Object.values(D).filter(d => !d.pubOnly && (d.runs || d.min)).map(d => d.id)]);
  if (!ids.size) return null;
  const rows = [...ids].filter(id => id !== "drill").map(id => { const d = D[id] || {}, w = W && W[id];
    return {id, t: [+d.runs || 0, +d.min || 0], w: w ? [(+w.ok || 0) + (+w.failed || 0) + (+w.skipped || 0), +w.min || 0] : null}; });
  return {rows, per: null, duet: null}; }
function vUsage(){ const u = usage(), du = M.h2.duet || null;
  let h = `<section class="card" id="usage"><h2>Duet usage</h2><p class="sub">How much of your Claude plan gets used each day. No extra money: it counts against the plan's limits, and is kept separate from AI spend.</p>`;
  if (!u) h += empty(HQ.keyStr() ? "Waiting for Vesper's run log." : "Unlock HQ to see the plan usage.");
  else { const R = u.rows.slice().sort((a, b) => ((b.w ? b.w[1] : b.t[1]) - (a.w ? a.w[1] : a.t[1])) || (b.t[0] - a.t[0])), tot = k => R.reduce((a, r) => a + r.t[k], 0);
    const has7 = R.some(r => r.w), w = k => R.reduce((a, r) => a + (r.w ? r.w[k] : 0), 0), top = R.find(r => r.w ? r.w[1] : r.t[1]);
    h += `<div class="kv"><div><span>Today</span><b class="num">${esc(fmtN(tot(1)))} min</b><span>${esc(plural(tot(0), "run"))} by scheduled Claude jobs</span></div>`
      + `<div><span>Last 7 days</span><b class="num">${has7 ? esc(fmtN(w(1))) + " min" : "–"}</b><span>${has7 ? esc(plural(w(0), "run")) : "Vesper hasn't sent the week yet"}</span></div>`
      + `<div><span>Most used${has7 ? " this week" : " today"}</span><b>${top ? esc(ROLE(top.id)) : "–"}</b><span>${top ? esc(fmtN(top.w ? top.w[1] : top.t[1])) + " min" : "nothing ran yet"}</span></div></div>`;
    if (u.per){ if (!("use" in PU.sel)) PU.sel.use = u.per.length - 1;     // today starts highlighted; tap it again for the week
      h += `<h3>Minutes the scheduled jobs ran, per day</h3>` + vchart("use", u.per, [{cls: "s-sky", label: "Minutes of Claude work", one: "min", many: "min"}], {span: "Last " + u.per.length + " days"}); }
    else h += `<p class="xs mut" style="margin:10px 0 0">The day-by-day chart appears once Vesper's next update is installed.</p>`;
    h += `<h3>By job</h3><div class="table-wrap use-wrap"><table><thead><tr><th>Job</th><th>Today</th><th>Last 7 days</th></tr></thead><tbody>${R.filter(r => r.t[0] || r.t[1] || (r.w && (r.w[0] || r.w[1]))).map(r =>
      `<tr data-use="${esc(r.id)}"><td>${esc(ROLE(r.id))}</td><td class="num">${r.t[0] || r.t[1] ? esc(plural(r.t[0], "run")) + " · " + esc(fmtN(r.t[1])) + " min" : "–"}</td><td class="num">${r.w ? esc(plural(r.w[0], "run")) + " · " + esc(fmtN(r.w[1])) + " min" : "–"}</td></tr>`).join("")}</tbody></table></div>`
      + `<p class="xs dim" style="margin:8px 0 0">Minutes run from each job's start to its finish, from Vesper's run log. A job still running counts as a run, and its minutes land when it finishes.</p>`; }
  // Dec 1 (Matthew: "fix duet usage tracker"): Duet's own part used to read "Not tracked". Claude reports no minutes
  // for Duet, but every chat, thread and routine logs one line per piece of work it finishes, and Vesper now keeps a
  // lasting per-day tally of those lines (use.duet.days, `full` = first day counted in full). That is what shows here.
  const DU = u && u.duet, la = du && du.t ? toMs(du.t) : NaN, d0 = new Date(); d0.setHours(0, 0, 0, 0);
  h += `<h3>Claude Duet itself</h3>`;
  if (DU && Array.isArray(DU.days) && Array.isArray((M.P.use || {}).days) && DU.days.length === M.P.use.days.length){
    const D = M.P.use.days, full = DU.full == null ? D.length : +DU.full, first = DU.days.findIndex(v => v != null);
    const today = +DU.days[D.length - 1] || 0, wk = DU.days.reduce((a, v) => a + (+v || 0), 0), part = full > first || first > 0;
    h += `<div class="kv"><div><span>Today</span><b class="num">${esc(fmtN(today))}</b><span>${today === 1 ? "piece" : "pieces"} of work logged${full >= D.length ? " since counting began" : ""}</span></div>`
      + `<div><span>Last 7 days</span><b class="num">${esc(fmtN(wk))}</b><span>${part ? "at least, counting began " + esc(dayLbl(D[Math.max(0, first)])) : "pieces of work logged"}</span></div>`
      + `<div><span>Last activity</span><b>${la > 0 ? esc(ago(la)) : "–"}</b><span>${la > 0 && Date.now() - la <= 86400000 ? "active today" : "quiet"}</span></div></div>`;
    if (first >= 0 && first < D.length - 1){ const rows = D.slice(first).map((d, i) => ({d, v: [+DU.days[first + i] || 0]}));
      if (!("duet" in PU.sel)) PU.sel.duet = rows.length - 1;
      h += vchart("duet", rows, [{cls: "s-sky", label: "Work Duet logged", one: "piece of work", many: "pieces of work"}], {span: "Last " + rows.length + " days"}); }
    else h += `<p class="xs mut" style="margin:10px 0 0">The day-by-day chart fills in from tomorrow.</p>`;
    h += `<p class="xs dim" style="margin:8px 0 0">One for each thing your main chat, a thread or a routine (the 7:30 brief, 4:30 sweep, check-ins and reply watch) finished and logged. Claude doesn't report how many minutes Duet uses, so this counts work, not time.</p>`; }
  else { const dc = DU && DU.today != null ? (toMs(DU.from) <= d0.getTime() ? "" : "at least ") + plural(+DU.today || 0, "piece") + " of work" : "";
    h += `<p class="xs mut" style="margin:0">${dc ? "Today Duet logged " + esc(dc) + (la > 0 ? ", the last " + esc(ago(la)) : "") + ". The day-by-day count appears once Vesper's next update is installed."
      : la > 0 ? "Duet's last activity was " + esc(ago(la)) + ". The day-by-day count appears once Vesper's next update is installed." : "Waiting for Duet's first logged work."}</p>`; }
  return h + `</section>`; }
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
  h += `<div class="table-wrap"><table><thead><tr><th>Partner</th><th>Signed up</th><th>Trained</th><th>Trained rate</th></tr></thead><tbody>${L.map(r => `<tr><td title="${esc(r.tag)}">${esc(r.name)} <span class="xs mut">${esc(r.kind)}</span></td><td class="num" data-lbl="Signed up">${esc(r.s)}</td><td class="num" data-lbl="Trained">${esc(r.t)}</td><td class="num" data-lbl="Trained rate">${r.s ? esc(pct(r.t, r.s)) + "%" : "–"}</td></tr>`).join("")}</tbody></table></div>`;
  return h + `<p class="xs mut" style="margin:8px 0 0">${esc(L.length)} partner${L.length === 1 ? "" : "s"} · ${esc(tot[0])} signed up · ${esc(tot[1])} trained.</p></section>`; }

// ---------- Tab 3: System & Logs ----------
const TOOLS = [["read_ceo_state", "Read the whole business state"], ["read_worker_scorecard", "Read the worker scorecard"], ["refresh_scorecard", "Re-score the workers"], ["read_lessons", "Read lessons learned"],
  ["read_roadmap", "Read the roadmap"], ["save_idea", "Park an idea"], ["read_next_moves", "Read the next moves"], ["mark_move_done", "Tick off a move"], ["read_stalled_members", "Count members with no first workout"],
  ["log_experiment", "Log an experiment"], ["read_experiments", "Read experiments"], ["log_event", "Log an event"], ["read_recent_events", "Read recent events"], ["read_member_voice", "Read what members say"],
  ["read_device_results", "Read Mac and Stark results"], ["trigger_mac", "Run a job on the Mac"], ["trigger_stark", "Run a job on Stark"], ["control_govee", "Control the Govee lights"], ["alert", "Alert you"],
  ["meta_get_top_organic_posts", "Find the strongest organic post"], ["meta_stage_or_launch_ad", "Stage the $5.00/day Meta ad"], ["meta_sync_ad_insights", "Sync Meta ad numbers"]];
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
function vServer(){ const sv = M.hs && M.hs.server, R = S.runs || [];
  return `<section class="card" id="server"><h2>Server and app checks</h2><p class="sub">The app server's own jobs, and the latest automatic tests on the live app.</p>
    <div class="kv"><div><span>Server's hourly job</span><b>${sv && sv.cron_last_ok ? esc(ago(sv.cron_last_ok)) : "–"}</b><span>last finished</span></div></div>
    ${sv && sv.events_24h && sv.events_24h.length ? `<h3>Server jobs, last 24 hours</h3><div class="table-wrap"><table><thead><tr><th>Job</th><th>Worked</th><th>Failed</th></tr></thead><tbody>${sv.events_24h.map(e => `<tr><td>${esc(evKind(e.kind))}</td><td class="num" data-lbl="Worked">${esc(e.ok)}</td><td class="num" data-lbl="Failed"><span${+e.failed ? ' class="wn"' : ""}>${esc(e.failed)}</span></td></tr>`).join("")}</tbody></table></div>` : ""}
    <h3>Tests on the live app</h3>${R.length ? `<div class="table-wrap"><table><thead><tr><th>Test</th><th>Result</th><th>When</th><th>Action</th></tr></thead><tbody>${R.slice(0, 12).map(r => { const fail = /failure|timed_out|cancelled/.test(r.st || "");
      return `<tr><td>${esc(words(r.name))}</td><td data-lbl="Result"><span class="pill" data-h="${r.st === "success" ? "ok" : fail ? "bad" : "warn"}">${esc(runSt(r.st))}</span></td><td data-lbl="When">${esc(ago(r.at))}</td><td data-lbl="Action"><div class="row-acts">${r.url ? `<a class="row-btn" href="${esc(r.url)}" target="_blank" rel="noopener">Open</a>` : ""}</div></td></tr>`; }).join("")}</tbody></table></div>` : empty("No check results yet.")}</section>`; }
function feedRows(){ const L = [];
  for (const f of M.m.feed || []) L.push({at: toMs(f[0]), who: f[1], text: f[3] || f[2] || "", bad: /fail|error|alert/i.test(f[2] || "")});
  for (const r of (M.m.pub && M.m.pub.tl) || []) L.push({at: toMs(r[0]), who: r[1], text: r[2] === false || r[2] === 0 ? "run did not finish" : "run finished", bad: r[2] === false || r[2] === 0});
  for (const r of S.out) L.push({at: r.at, who: "hq", text: r.label + " → " + r.st, bad: /failed|rejected/.test(r.st)});
  for (const r of S.runs || []) L.push({at: toMs(r.at), who: "github", text: r.name + ": " + r.st + (r.title ? " (" + r.title + ")" : ""), bad: /failure|timed_out|cancelled/.test(r.st)});
  return L.filter(x => x.at > 0).sort((a, b) => b.at - a.at); }
function feedHTML(){ const q = UI.q.trim().toLowerCase(), L = feedRows().filter(x => !q || (x.who + " " + x.text).toLowerCase().includes(q)).slice(0, 300);
  return L.length ? L.map(x => `<div class="${x.bad ? "bad" : ""}"><time>${esc(new Date(x.at).toLocaleString([], {month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}))}</time> · ${esc(x.who)} · ${esc(x.text)}</div>`).join("") : `<div>Nothing matches.</div>`; }
function vFeed(){ return `<section class="card" id="rawfeed"><details class="fold" data-open="feed"${UI.open.has("feed") ? " open" : ""}><summary><h2>Technical log</h2><p class="sub">The raw, unfiltered activity, for when something needs digging into. Tap to open.</p></summary><input type="search" id="q" placeholder="Search the log" value="${esc(UI.q)}" aria-label="Search the activity feed"><div class="feed" id="feedlist">${feedHTML()}</div></details></section>`; }
function vTeamTable(){ const late = new Set(M.late.map(x => x.d.id)), D = M.m.desks || {};
  const K = officeDesks().filter(k => k.id && k.name).sort((a, b) => ((b.st === "stuck") - (a.st === "stuck")) || ((b.st === "warn") - (a.st === "warn")) || (RANK[a.st] - RANK[b.st]) || a.name.localeCompare(b.name));
  const next = k => { const d = D[k.id]; return d && d.next && !/paused|retired|off/.test(k.st + dst(d)) ? when(toMs(d.next)) : "–"; };
  return `<section class="card" id="team-ops">${K.length ? `<div class="table-wrap"><table><thead><tr><th>Agent</th><th>State</th><th>Doing</th><th>Next run</th><th>Action</th></tr></thead><tbody>${K.map(k => { const isLate = late.has(k.id);
      return `<tr><td><div class="tt"><b>${esc(k.name)}</b>${k.job ? `<span class="sm mut">${esc(k.job)}</span>` : ""}</div></td><td data-lbl="State"><span class="badge ${k.st === "stuck" ? "red" : k.st === "warn" || isLate ? "amber" : k.st === "work" ? "green" : ""}">${esc(isLate && k.st !== "stuck" ? "Late" : k.label)}</span></td><td class="mut" data-lbl="Doing">${esc(cut(k.line || "–", 120))}</td><td class="mut" data-lbl="Next run"${next(k) === "–" ? " data-nil" : ""}>${esc(next(k))}</td>
      <td data-lbl="Action"><div class="row-acts">${k.room === "team" && (k.st === "stuck" || k.st === "warn") ? retryBtn("run", k.id, k.name) : ""}<button type="button" class="row-btn" data-desk-day="${esc(k.id)}">Open</button></div></td></tr>`; }).join("")}</tbody></table></div>` : empty("No agent roster yet.")}</section>`; }
function vOfficePane(){ const sub = activeSub("office");
  return sub === "live" ? vOffice() : sub === "workers" ? vScore() : sub === "usage" ? vUsage() : vTeamTable(); }
function vSystem(){ const sub = activeSub("system");
  if (sub === "devices") return vDevices() + vMailbox();
  if (sub === "keys") return vMissing() + vTools();
  if (sub === "logs") return vHistory() + vFeed();
  return vPnl() + vMoney() + vAppAi(); }

// ---------- Tab 4: Approvals (Nov 29): everything waiting for his OK, answered here with his passcode ----------
// The list is Vesper's (vesper/approvals.py): installs, NEEDS MATTHEW app changes and every Approve card Vesper shows.
// Yes and no both need his owner passcode, typed for each tap (one prompt for Approve all); the HQ key alone can't approve or
// reject (Dec 4). Money, public posts and deletes keep their own tap. Nothing here is stored on this device. Everything else in
// HQ (lights, devices, refreshes, views) never asks for the passcode.
const AP = {rec: null, last: null, at: 0, loading: false, sel: new Set(), busy: {}, done: new Set(), enr: null, arm: "", armT: 0, fresh: new Set(), pv: {}};
const apvLive = () => !!(S.tel && S.tel.apv);
// Dec 2 (Matthew, 8:54pm: "It was buggy and not mobile friendly"): Vesper's answer stays on the tab instead of a toast that
// vanishes; a batch Vesper hasn't answered in AP_LATE says so but keeps its buttons held (no double send) until AP_GIVEUP; on a
// phone Approve all sits above the list, so it never covers an item (Dec 21).
const AP_LATE = 180e3, AP_GIVEUP = 600e3;
/** the passcode line from the full list (`read approvals`.passcode) or the heartbeat's short list: set? locked until when? */
const pcOf = L => { const p = L && L.passcode, set = !!(p && p.set), until = p && +p.locked_until ? +p.locked_until * 1000 : 0; return {set, locked: set && until > Date.now(), until}; };
const pcTime = ms => new Date(ms).toLocaleTimeString([], {hour: "2-digit", minute: "2-digit", hour12: false});
const apCan = L => { const c = pcOf(L); return c.set && !c.locked; };
AP.res = null;
const apList = () => { const r = AP.rec && AP.rec.result; if (r && Array.isArray(r.items) && r !== AP.last){ AP.last = r; AP.lastAt = AP.rec.at || 0;   // the last full list until a newer one lands, and when it was asked for
  for (const n of r.inbox || []) if (n.unread) AP.fresh.add(n.id); } const L = AP.last || apShort(); return L ? apMask(L.lite ? L : apPlusNew(L)) : L; };
// Dec 2, 6:35 AM (Matthew: "1 is not working", the Approvals tab still empty minutes after a new install was asked for): the
// full list is only read every 30 s and Vesper takes up to a minute to answer, so a new install or app change in the minute
// heartbeat that the last full list hasn't got shows straight away, by number, approvable like the short list, and the
// full list is asked for again once. Only ids the full list has never had: a settled item never comes back this way.
// Dec 2, 10:23 PM (Matthew approved #256 and #417 with Face ID; a minute later #417 showed as waiting again, he tapped
// again, then: "The hq is buggy on my phone"): when Vesper answers, the list on screen is still the one asked for before
// his tap, and the new one takes up to a minute, so what he just answered came back with its Approve button live. Now
// an item answered here shows as answered until a list asked for after Vesper's answer (on the short list, a heartbeat
// sent after it) says how it stands. At most AP_GIVEUP.
// Dec 25 (#641 refused twice): Vesper says a change got a newer version after he looked. Its card holds Approve until the
// list asked for after that answer lands, so he never taps the old version again; then the card says to look again.
AP.held = new Map();                    // id -> when Vesper's answer landed here
const APNEW = /just updated/i;
function apHeld(id){ const at = AP.held.get(id); if (!at) return false;
  if ((AP.lastAt || 0) >= at || Date.now() - at > AP_LATE) AP.held.delete(id);
  return AP.held.has(id); }
AP.gone = new Map();                    // id -> {at: when Vesper's answer landed here, st: "approved" or "declined"}
function apMask(L){ const telAt = S.tel && S.tel.at ? S.tel.at * 1000 - (S.telSkew || 0) : 0;
  for (const [id, g] of AP.gone) if ((L.lite ? telAt > g.at : (AP.lastAt || 0) >= g.at) || Date.now() - g.at > AP_GIVEUP) AP.gone.delete(id);
  if (!AP.gone.size) return L;
  return {...L, items: L.items.map(i => { const g = i.st === "waiting" && AP.gone.get(i.id);
    return g ? {...i, st: g.st, via: "here", upd: g.at, note: "The list is catching up."} : i; })}; }
// Dec 24 (8:18 AM, his phone: "App change #772", "Vesper upgrade #631" and no names): the heartbeat's short list comes by
// number only, so a card's name is filled in from what HQ already holds: the heartbeat's own list of changes, or GitHub's.
// Display only: what an approval is bound to is still the item's exact sign line.
const APREPO = {ship: "Hybrid", install: "vesper-relay"};
function apName(i){ if (i.title) return String(i.title); if (!APREPO[i.kind] || !+i.n) return "";
  const P = S.tel && Array.isArray(S.tel.pipe) ? S.tel.pipe : [], x = P.find(k => k && +k.n === +i.n && k.r === (i.kind === "install" ? "vesper" : "app")); if (x && x.t) return String(x.t);
  if (i.kind !== "ship") return "";
  const o = (S.order || []).find(k => k.n === +i.n) || (S.prx && S.prx[i.n] && S.prx[i.n].v); if (o && o.t) return String(o.t);
  if (HQ.loadPr) setTimeout(() => HQ.loadPr(i.n), 0);          // not among the recent ones: read it on its own, once
  return ""; }
const apUrl = i => i.url || (APREPO[i.kind] && +i.n ? "https://github.com/matthewbaconn/" + APREPO[i.kind] + "/pull/" + +i.n : "");
function apPlusNew(L){
  const A = S.tel && S.tel.apv, W = A && Array.isArray(A.w) ? A.w : [], have = new Set(L.items.map(i => i.id));
  const add = W.filter(i => i && typeof i.id === "string" && typeof i.sign === "string" && (i.kind === "install" || i.kind === "ship") && !have.has(i.id) && !AP.gone.has(i.id))
    .map(i => ({id: i.id, kind: i.kind, n: i.n, at: i.at, own_tap: !!i.own_tap, sign: i.sign, url: apUrl(i), st: "waiting", title: apName(i), what: "", details: "",
      note: "Just added. Its full description comes with the next list."}));
  if (!add.length) return L;
  const k = add.map(i => i.id + "|" + i.sign).join(","); if (AP.newKey !== k){ AP.newKey = k; setTimeout(() => loadApv(true), 0); }
  return {...L, items: [...L.items, ...add]}; }
// Dec 1 (Matthew, 12:14pm: "approvals arent popping up in hq"): when the full list doesn't come back (it had grown too big
// for the mailbox), the minute heartbeat's short list stands in: what waits, by number, by number.
// Installs and app changes can be approved from it; Vesper's own asks wait for the full list, where their words are.
const AP_SHORT_MS = 12e3;
function apShort(){ const A = S.tel && S.tel.apv, W = A && Array.isArray(A.w) ? A.w : null; if (!W) return null;
  if (!(AP.rec && /failed|rejected/.test(AP.rec.st)) && !(AP.since && Date.now() - AP.since > AP_SHORT_MS)) return null;
  return {lite: true, passcode: {set: !!A.passcode, locked_until: 0}, inbox: null,
    items: W.filter(i => i && typeof i.id === "string" && typeof i.sign === "string").map(i => ({id: i.id, kind: i.kind, n: i.n, at: i.at, own_tap: !!i.own_tap,
      sign: i.sign, url: apUrl(i), st: "waiting", title: apName(i), what: "", details: "", note: ""}))}; }
const apShortOk = (L, it) => !L.lite || it.kind === "install" || it.kind === "ship";
// Dec 1 (Matthew, 2:49pm: "there's no approve all button for my Face ID"): Approve all runs in this order, because Vesper
// carries items out in the order HQ sends them: app changes first (the HQ side of a pair, like #227 before Vesper #391),
// then Vesper upgrades oldest number first, then Vesper's own asks.
const AORD = {ship: 0, install: 1, card: 2, golive: 3};     // a public go-live last, after everything it may depend on
const apOrder = its => [...its].sort((a, b) => ((AORD[a.kind] ?? 3) - (AORD[b.kind] ?? 3)) || ((+a.n || 0) - (+b.n || 0)));
const apBulk = (L, W) => W.filter(i => !i.own_tap && !AP.busy[i.id] && !apHeld(i.id) && apShortOk(L, i));
// A card is Vesper's own words for what will run, so it is shown exactly as written; installs and app changes get plain().
const apT = it => it.kind === "card" ? String(it.title || it.what || "Vesper is asking") : (plain(String(it.title || "").replace(/^\s*NEEDS MATTHEW:?\s*/i, "")) || String(it.title || "") || (AKIND[it.kind] || "Item") + (it.n ? " #" + it.n : ""));
const AKIND = {install: "Vesper upgrade", ship: "App change", card: "Vesper is asking", golive: "Goes live when you approve"};
const ASTW = {approved: "Approved", declined: "Declined", expired: "Expired, nothing ran", done: "No longer waiting", failed: "Approved, but it failed"};
const KEYOK = /^[A-Z][A-Z0-9_]{2,63}$/, KEYEND = /_(KEY|TOKEN|SECRET|PASSWORD|ID|PAT)$/;
function loadApv(fresh){ if (!HQ.keyStr() || !apvLive() || S.box.on === false) return;
  if (AP.loading){ if (fresh) AP.again = true; return; }          // a refresh asked for mid-read runs right after it, never dropped
  // Dec 7: no list read while HQ is in the background, and a minute between reads on the tab (it was 30 s). The heartbeat
  // still brings what's waiting every 10 s, and a new item asks for the full list straight away (apList).
  if (!fresh && document.visibilityState !== "visible") return;
  if (!fresh && AP.at && Date.now() - AP.at < (UI.tab === "approvals" || UI.tab === "overview" ? 60e3 : 120e3)) return;
  AP.loading = true; AP.at = Date.now(); if (!AP.last && !AP.since){ AP.since = AP.at; setTimeout(draw, AP_SHORT_MS + 500); }
  const done = r => { AP.loading = false; if (r && r.st !== "failed") AP.rec = r; if (AP.again){ AP.again = false; loadApv(true); } draw(); };
  HQ.ask({t: "read", q: "approvals"}, true).then(done, () => done(null)); }
// Dec 1, 11:29 AM (Matthew: "I want a preview of what it looks like, or what it does, or how it works"): a public change
// shows the gate's phone and desktop pictures of the build it tested. Each is read through the sealed mailbox when the
// card is drawn and kept in memory only (never on the device); a new head (upd) reads the new pictures.
const PVW = {mobile: "On a phone", desktop: "On a computer"}, PVIMG = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
// Dec 7 (Matthew: "it's showing that vespers mailbox is full"): every picture is one read through Vesper's mailbox, which
// takes 200 an hour. Every waiting public change used to read both its pictures each time HQ opened, and a failed picture
// read again every minute, so a long list held the box at 200 all morning and his approvals came back "Mailbox full".
// Now only the top public change reads its pictures by itself; the others wait for "Show preview", and a failed picture
// reads again only when he taps "Try again".
function apShotKey(it, v){ return it.id + "|" + (it.upd || it.at || "") + "|" + v; }
function apShot(it, v){ const k = apShotKey(it, v); let r = AP.pv[k];
  if (!r){
    r = AP.pv[k] = {st: "sending", at: Date.now()};
    HQ.ask({t: "read", q: "preview", id: it.id, v}, true).then(x => { if (x) AP.pv[k] = x; else AP.pv[k] = {st: "failed", at: Date.now()}; draw(); },
      () => { AP.pv[k] = {st: "failed", at: Date.now()}; draw(); }); }
  const res = r.result || {}, img = r.st === "completed" && PVIMG.test(res.img || "") ? res.img : "";
  const msg = img ? "" : r.st === "completed" || r.st === "failed" || r.st === "rejected" ? (res.none || "The picture couldn't be loaded.") : "Loading the picture…";
  return `<figure class="shot ${v}">${img ? `<img src="${esc(img)}" alt="Preview: ${esc(PVW[v])}">` : `<div class="ph xs mut">${esc(msg)}</div>`}<figcaption class="xs mut">${esc(PVW[v])}</figcaption></figure>`; }
function apShots(it){ if (it.kind !== "golive" || it.st !== "waiting") return "";
  const vs = ["mobile", "desktop"].filter(v => (it.shots || []).includes(v));
  if (!vs.length) return it.noshots ? `<p class="xs mut">Nothing to see on screen: ${esc(cut(it.noshots, 200))}</p>` : "";
  const first = apWaiting().find(i => i.kind === "golive" && (i.shots || []).length), asked = vs.some(v => AP.pv[apShotKey(it, v)]);
  if (!asked && !(first && first.id === it.id)) return `<button class="btn" data-appv="${esc(it.id)}">Show preview</button>`;
  const failed = vs.some(v => { const r = AP.pv[apShotKey(it, v)]; return r && /failed|rejected/.test(r.st); });
  return `<div class="shots">${vs.map(v => apShot(it, v)).join("")}</div>${failed ? `<button class="btn" data-appv="${esc(it.id)}" data-again="1">Try again</button>` : ""}`; }
function apWaiting(){ const L = apList(); return L ? L.items.filter(i => i.st === "waiting") : []; }
function apItem(it, L){ const busy = AP.busy[it.id], held = !busy && apHeld(it.id), armed = AP.arm === "no|" + it.id && Date.now() - AP.armT < 5e3, ok = apShortOk(L, it), can = ok && !held && apCan(L);
  // Dec 1 (Matthew: "I want a description in plain language to me of what the change is"): a public change shows its
  // "For Matthew" description in full, never folded away; his passcode puts it live straight away.
  const live = it.kind === "golive" && it.details, det = live ? "" : [it.what && it.what !== it.title ? it.what : "", it.details].filter(Boolean).join("\n\n");
  return `<article class="item" data-apid="${esc(it.id)}"><div class="k">${esc(AKIND[it.kind] || "Decision")}${it.n ? " #" + esc(it.n) : ""} · waiting ${esc(ago(toMs(it.at)))}${it.own_tap ? ` <span class="pill" data-h="warn">Its own tap</span>` : ""}</div>
    ${it.own_tap || L.lite ? `<p class="t">${esc(apT(it))}</p>` : `<label class="pick"><input type="checkbox" data-apsel="${esc(it.id)}"${AP.sel.has(it.id) ? " checked" : ""}${busy ? " disabled" : ""}><span class="t">${esc(apT(it))}</span></label>`}
    ${it.own_tap ? `<p class="why">Money, a public post or a delete: approve it on its own, never in Approve all.</p>` : ""}
    ${live ? `<p class="why live">${esc(cut(it.details, 900))}</p>` : ""}
    ${apShots(it)}
    ${ok ? "" : `<p class="why">Its words are in the full list, which hasn't come through yet, so it waits until then.</p>`}
    ${det ? `<details class="pv" data-open="ap:${esc(it.id)}"${UI.open.has("ap:" + it.id) ? " open" : ""}><summary>What it does</summary><div>${esc(cut(det, 1500))}</div></details>` : ""}
    ${it.note ? `<p class="xs ${/didn't go through|Not tried|just updated/i.test(it.note) ? "apback" : "mut"}">${esc(it.note)}</p>` : ""}
    ${/^https:\/\/github\.com\//.test(it.url || "") ? `<p class="xs"><a href="${esc(it.url)}" target="_blank" rel="noopener">Details</a></p>` : ""}
    <div class="acts"><button class="btn yes" data-apyes="${esc(it.id)}"${busy || !can ? " disabled" : ""}>${busy === "yes" ? "Waiting for your passcode…" : busy === "sent" ? "Approving…" : held ? "Getting the new version…" : "Approve"}</button>
      <button class="btn no" data-apno="${esc(it.id)}"${busy || !can ? " disabled" : ""}>${busy === "no" ? "Waiting for your passcode…" : armed ? "Tap again to decline" : "Decline"}</button></div></article>`; }
/** The passcode status line: set over SSH only, so there is nothing to tap here. */
function apPass(L){ const c = pcOf(L);
  const say = c.locked ? `Locked until ${pcTime(c.until)}. Too many wrong tries; it opens by itself then.` : c.set ? "Passcode set. HQ asks for it when you approve or decline here, and nowhere else; nothing is remembered on this device."
    : "Not set: set it over SSH, see docs. Until then nothing can be approved or declined here.";
  return `<section class="card" id="passcode"><h2>Passcode</h2><p class="say ${c.set && !c.locked ? "ok" : "warn"}" role="status" id="pcstate">${esc(say)}</p></section>`; }
function apKeys(L){ const can = apCan(L);
  return `<section class="card" id="addkey"><h2>Add a key</h2><p class="sub">Give Vesper a new API key or token. It goes sealed to Vesper and waits on your Approvals list; approve it there with your passcode and it's saved. It is never kept on this device.</p>
    <input id="ap-kname" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Name, like META_ADS_TOKEN" aria-label="Key name">
    <input id="ap-kval" type="password" autocomplete="new-password" spellcheck="false" placeholder="Value" aria-label="Key value" style="margin-top:8px">
    <p class="xs mut">Names end in _KEY, _TOKEN, _SECRET, _PASSWORD or _ID. The ones that guard approvals can't be changed from here.</p>
    <button class="btn yes" data-ap="addkey"${can ? "" : " disabled"} style="width:100%">Save</button></section>`; }
function vApprovals(){
  if (!HQ.keyStr()) return empty("Unlock HQ to see what's waiting for you.");
  if (!apvLive()) return `<section class="card" id="apv"><h2>Approvals</h2><p class="sub">This tab turns on once the Vesper upgrade that adds passcode approvals is installed. Until then, approve in the Ship Gate or in Telegram as before.</p></section>`;
  loadApv(false);
  const L = apList();
  if (!L) return `<section class="card" id="apv"><h2>Approvals</h2>${empty(AP.rec && /failed|rejected/.test(AP.rec.st) ? "Vesper couldn't read the list just now." : "Asking Vesper for the list ($0, a few seconds).")}</section>`;
  const sub = activeSub("approvals");
  if (sub === "approved"){ const G = goingLive();
    return `<section class="card" id="ap-approved"><p class="sub">App changes you approved that aren't live yet, and where each one stands.</p>`
      + (G.length ? `<div class="table-wrap"><table><thead><tr><th>Change</th><th>State</th><th>Action</th></tr></thead><tbody>${G.map(x => `<tr><td><div class="tt"><b>${esc(x.title)}</b><span class="sm mut">#${esc(x.n)}</span></div></td><td data-lbl="State"><span class="badge ${x.h === "ok" ? "green" : x.h === "bad" ? "red" : "amber"}">${esc(x.state)}</span></td><td data-lbl="Action"><a class="row-btn" href="https://github.com/matthewbaconn/Hybrid/pull/${esc(x.n)}" target="_blank" rel="noopener">Open</a></td></tr>`).join("")}</tbody></table></div>` : empty("Nothing you approved is still on its way.")) + `</section>`; }
  const W = L.items.filter(i => i.st === "waiting"), bulk = apBulk(L, W), sel = bulk.filter(i => AP.sel.has(i.id));
  const can = apCan(L), past = L.items.filter(i => i.st !== "waiting").slice(0, 12);
  for (const id of [...AP.sel]) if (!bulk.some(i => i.id === id)) AP.sel.delete(id);
  const busyN = W.filter(i => AP.busy[i.id] === "sent").length;
  let h = `<div class="grid two"><div class="stack"><section class="card apv" id="apv"><h2>Approvals${W.length ? ` <span class="pill" data-h="warn">${W.length} waiting</span>` : ""}</h2><p class="sub">Everything waiting for your OK. Approve all takes installs, app changes and ordinary asks; money, public posts and deletes keep their own tap.</p>`;
  if (AP.res && Date.now() - AP.res.at < 30 * 60e3) h += AP.res.say.length > 220
    ? `<details class="say ${AP.res.ok ? "ok" : "warn"} apres" role="status" id="apres" data-open="ap-res"${UI.open.has("ap-res") ? " open" : ""}><summary>${esc(cut(AP.res.say, 120))} <span class="mut">· ${esc(ago(AP.res.at))}</span></summary><div>${esc(AP.res.say)}</div></details>`
    : `<p class="say ${AP.res.ok ? "ok" : "warn"} apres" role="status" id="apres">${esc(AP.res.say)} <span class="mut">· ${esc(ago(AP.res.at))}</span></p>`;
  if (busyN || AP.late) h += `<p class="say apres" role="status">${AP.late ? "Vesper hasn't answered yet. The list refreshes the moment it does; nothing is lost." : "Vesper is working through " + busyN + (busyN === 1 ? " approval" : " approvals") + ". This can take a minute for a big batch."}</p>`;
  if (L.lite) h += `<p class="say warn" role="status">The full list didn't come through yet, so this is the short list from Vesper's heartbeat. Installs and app changes show by name, with a link to their page. Approve all takes them all with one passcode.</p>`;
  if (W.length){
    h += `<div class="bulk"><button class="btn yes" data-ap="all"${bulk.length && can ? "" : " disabled"}>Approve all${bulk.length ? " " + bulk.length : ""} with passcode</button>
      ${L.lite ? "" : `<button class="btn" data-ap="sel"${sel.length && can ? "" : " disabled"}>Approve selected${sel.length ? " (" + sel.length + ")" : ""}</button>`}</div>`;
    if (!apCan(L)) h += `<p class="xs mut">${pcOf(L).locked ? "The passcode is locked right now." : "No passcode is set yet."} Approving and declining wait for it. Hold in the Ship Gate still works.</p>`; }
  if (W.length) h += `<div class="gate">${W.map(i => apItem(i, L)).join("")}</div>`;
  else h += empty("Nothing is waiting for you.");
  const prow = i => `<div class="row"><div class="g done"><b>${esc(apT(i))}</b><span>${esc((ASTW[i.st] || i.st) + (i.via ? " · " + i.via : "") + " · " + ago(toMs(i.upd || i.at)))}${i.note && i.st !== "approved" ? " · " + esc(i.note) : ""}</span></div></div>`;
  if (past.length) h += `<div class="apdone"><h3>Settled in the last two days</h3><div class="rows">${past.slice(0, 4).map(prow).join("")}</div>${past.length > 4 ? `<details class="pv" data-open="ap-past"${UI.open.has("ap-past") ? " open" : ""}><summary>${past.length - 4} more</summary><div class="rows">${past.slice(4).map(prow).join("")}</div></details>` : ""}</div>`;
  return h + `</section></div><div class="stack">${apPass(L)}${apKeys(L)}</div></div>`; }
async function apApprove(ids){ const L = apList(); if (!L) return;
  const its = apOrder(ids.filter(i => !apHeld(i)).map(i => L.items.find(x => x.id === i && x.st === "waiting")).filter(i => i && apShortOk(L, i))); if (!its.length) return;
  if (its.length > 1 && its.some(i => i.own_tap)) return HQ.toast("Money, public posts and deletes need their own tap.", "warn");
  // One passcode prompt for the whole batch, opened inside his tap (sendSigned opens it before it awaits anything).
  const p = HQ.sendSigned({t: "approve", ids: its.map(i => i.id), signs: its.map(i => i.sign)}, its.length === 1 ? "Approve: " + cut(apT(its[0]), 70) : "Approve " + its.length + " items");
  for (const i of its) AP.busy[i.id] = "yes"; draw();
  const rec = await p; if (rec && rec.st !== "failed") for (const i of its) AP.busy[i.id] = "sent";       // the command went out: now it's Vesper's turn
  apAfter(rec, its); return rec; }
async function apDecline(ids){ const L = apList(); if (!L) return; const its = ids.map(i => L.items.find(x => x.id === i && x.st === "waiting")).filter(i => i && apShortOk(L, i)); if (!its.length) return;
  for (const i of its) AP.busy[i.id] = "no"; draw();
  apAfter(await HQ.sendSigned({t: "decline", ids: its.map(i => i.id)}, "Declined: " + cut(apT(its[0]), 70)), its); }
function apAfter(rec, its){ if (!rec || rec.st === "failed"){ for (const i of its) delete AP.busy[i.id]; draw(); return; }
  for (const i of its) AP.sel.delete(i.id); AP.wait = AP.wait || []; AP.wait.push({rec, ids: its.map(i => i.id), at: Date.now()}); draw(); }
function apSettle(){ let again = false;                      // a command Vesper answered: refresh the list, free the buttons
  for (const w of AP.wait || []) if (HQ.FINAL.includes(w.rec.st)){ for (const id of w.ids){ delete AP.busy[id]; if (w.rec.st === "completed") AP.gone.set(id, {at: Date.now(), st: w.rec.op === "decline" ? "declined" : "approved"});
        else if (w.rec.op === "approve" && APNEW.test(w.rec.say || "")) AP.held.set(id, Date.now()); } w.gone = again = true;
      if (w.rec.op === "approve" || w.rec.op === "decline") AP.res = {at: Date.now(), ok: w.rec.st === "completed", say: w.rec.say || (w.rec.st === "completed" ? "Done." : "That didn't go through. Nothing ran.")}; }
    else if (Date.now() - w.at > AP_GIVEUP){ for (const id of w.ids) delete AP.busy[id]; w.gone = again = true; }   // still nothing after 10 minutes: free the buttons
    else if (Date.now() - w.at > AP_LATE && !w.late) w.late = again = true;   // slow answer: keep the buttons held (a second tap would send it twice), re-read the list
  AP.wait = (AP.wait || []).filter(w => !w.gone);
  AP.late = AP.wait.some(w => w.late);
  for (const r of S.sig) if (HQ.FINAL.includes(r.st) && !AP.done.has(r.id)){ AP.done.add(r.id); again = true;
    if (r.st !== "completed") for (const k of Object.keys(DEC)) if (DEC[k].id === r.id){ delete DEC[k]; HQ.ls.set("hq2-dec", DEC); } }   // not approved: the Ship Gate card comes back
  if (again) loadApv(true); }
async function apAddKey(){ const n = $("#ap-kname"), v = $("#ap-kval"), name = String((n && n.value) || "").trim().toUpperCase(), value = String((v && v.value) || "");
  if (!KEYOK.test(name) || !KEYEND.test(name)) return HQ.toast("Key names are capital letters and underscores, ending in _KEY, _TOKEN, _SECRET, _PASSWORD or _ID.", "warn");
  if (/APPROVAL|^ALLOWED_|^TELEGRAM_/.test(name)) return HQ.toast("That one guards who can approve things, so it can't be set from HQ.", "warn");
  if (!value || value !== value.trim() || /[\r\n'\\]/.test(value)) return HQ.toast("The value is empty or has a line break, quote or backslash.", "warn");
  if (v) v.value = "";                                        // gone from the screen before it's sent
  const rec = await HQ.sendSigned({t: "addkey", name, value}, "Save the key " + name);
  if (rec && n) n.value = ""; }
// "From Vesper" (Nov 29): what Vesper used to say in Telegram now lands here (vesper/hqinbox.py). Reading the list counts
// as delivered; an urgent message HQ doesn't pick up within 30 minutes also goes to Telegram. Kept in memory only.
function vInbox(){ const L = apList(), N = (L && Array.isArray(L.inbox)) ? L.inbox : null, hdr = `<header class="hph"><h2>From Vesper</h2>${N ? `<button type="button" class="hgo" data-inbox-refresh>${AP.loading ? "Checking…" : "Refresh"}</button>` : ""}</header>`;
  if (!N) return `<section class="hpan hinbox" id="inbox" aria-label="From Vesper">${hdr}<p class="h0">${apvLive() && HQ.keyStr() ? "Asking Vesper for the latest messages ($0, a few seconds)…" : HQ.keyStr() ? "Vesper's messages arrive once the approvals upgrade is installed." : "Unlock HQ to read Vesper's messages."}</p></section>`;
  const row = n => `<div class="msg${n.urgent ? " urgent" : ""}"><div class="k">${n.urgent ? `<span class="pill" data-h="bad">Urgent</span> ` : ""}${AP.fresh.has(n.id) ? `<span class="pill" data-h="warn">New</span> ` : ""}${esc(ago(toMs(n.at)))}${n.tg ? " · also sent to Telegram" : ""}</div><p>${esc(n.text)}</p></div>`;
  const top = N.slice(0, 4), rest = N.slice(4), asked = AP.lastAt ? `<p class="xs mut hstamp">Checked ${esc(ago(AP.lastAt))}. Updates and alerts land here instead of Telegram; an urgent one not seen here in 30 minutes goes to Telegram too.</p>` : "";
  return `<section class="hpan hinbox" id="inbox" aria-label="From Vesper">${hdr}
    ${N.length ? `<div class="msgs">${top.map(row).join("")}</div>${rest.length ? `<details class="pv" data-open="inbox-more"${UI.open.has("inbox-more") ? " open" : ""}><summary>${rest.length} older</summary><div class="msgs">${rest.map(row).join("")}</div></details>` : ""}` : `<p class="h0">Nothing from Vesper this week.</p>`}${asked}</section>`; }
/** The Ship Gate's Approve for an install or a NEEDS MATTHEW change: with a passcode set, it goes through the list. */
function apGateItem(it){ const L = apList(); if (!L || !apCan(L)) return null;
  const id = (it.kind === "pr" ? "ship:" : it.kind === "upgrade" ? "install:" : "") + it.n; return L.items.find(x => x.id === id && x.st === "waiting") || null; }

// ---------- lock ----------
function drawLock(){ const el = $("#lock"), need = !HQ.keyStr(); el.hidden = !need; if (!need || el.dataset.on) return; el.dataset.on = 1;
  el.innerHTML = `<h2>Unlock HQ on this device</h2><p class="mut" style="margin:0">Open HQ from Vesper's private link, or paste that link here. Once per device. The key stays on this device.</p>
    <div class="row2"><input id="ukey" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste your private HQ link" aria-label="Private HQ link"><button id="ugo" class="btn small yes" type="button">Unlock</button></div><p id="umsg" class="dim sm" style="margin:8px 0 0"></p>`; }
function tryUnlock(){ const inp = $("#ukey"), msg = $("#umsg"), m = String((inp && inp.value) || "").trim().match(/(?:k=)?([A-Za-z0-9_-]{40,})\s*$/);
  if (!m){ msg.textContent = "That doesn't look like the private link. Copy the whole link."; return; }
  try { localStorage.setItem("hq-k", m[1]); } catch(e){ msg.textContent = "This browser won't let HQ remember the key (private browsing?)."; return; }
  inp.value = ""; msg.textContent = "Unlocking…"; $("#lock").hidden = true; location.hash = "k=" + m[1]; }

// ---------- draw ----------
const PANES = {overview: vOverview, approvals: vApprovals, members: vMembers, app: vApp, growth: vGrowth, leads: () => HQ.leads ? HQ.leads.view() : "", office: vOfficePane, system: vSystem}, last = {};
let queued = false;
function renderChrome(){
  const sec = SECTIONS[UI.tab] || SECTIONS.overview, cur = activeSub(UI.tab), pt = $("#pageTitle"), sb = $("#subtabBar");
  if (pt.textContent !== sec.title) pt.textContent = sec.title;
  const h = sec.subs.length < 2 ? "" : sec.subs.map(([k, l]) => `<button type="button" role="tab" data-subtab="${esc(k)}" aria-selected="${k === cur}">${esc(l)}</button>`).join("");
  if (sb.dataset.h === h) return; sb.dataset.h = h; sb.innerHTML = h;
  const on = $("[aria-selected=true]", sb); if (on && sb.scrollWidth > sb.clientWidth) sb.scrollLeft = Math.max(0, on.offsetLeft - sb.offsetLeft - (sb.clientWidth - on.offsetWidth) / 2); }
function draw(){ if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; M = build(); drawBar(); drawLock(); renderChrome();
  for (const b of $$("#tabs button")) b.setAttribute("aria-selected", String(b.dataset.tab === UI.tab));
  { const L = apList(), n = L ? apWaiting().length : S.tel && S.tel.apv ? +S.tel.apv.waiting || 0 : 0, b = $("#tabs [data-tab=approvals]");
    const c = b && $(".tn", b); if (c){ c.hidden = !n; if (c.textContent !== String(n)) c.textContent = n; c.setAttribute("aria-label", n + " waiting"); } }
  if (apvLive()) loadApv(false);
  if (HQ.keyStr() && HQ.inbox && (UI.tab === "overview" || UI.tab === "office" || (UI.tab === "growth" && activeSub("growth") === "emails"))) HQ.inbox.warm();
  for (const k of Object.keys(PANES)){ const el = $("#t-" + k); if (el) el.hidden = k !== UI.tab; }
  const el = $("#t-" + UI.tab), act = document.activeElement, keep = act && act.id && el.contains(act) && /^(q|ask-|ap-)/.test(act.id) ? {id: act.id, v: act.value, s: act.selectionStart} : null;
  const typed = {}; for (const i of $$("input[id^=ask-], input[id^=ap-]", el)) typed[i.id] = i.value;
  const showBoard = UI.tab === "office" && activeSub("office") === "live";
  const box = UI.tab === "office" ? officeBox(el, showBoard) : el;
  const html = PANES[UI.tab](); if (last[UI.tab] !== html){ last[UI.tab] = html; morph(box, html);
    for (const id in typed){ const i = $("#" + id); if (i) i.value = typed[id]; }
    if (keep){ const i = $("#" + keep.id); if (i){ i.value = keep.v; i.focus(); try { i.setSelectionRange(keep.s, keep.s); } catch(e){} } } }
  if (showBoard && HQ.board) try { HQ.board.draw($("#lb"), boardCtx()); } catch(e){ console.error(e); }
  if (HQ.keyStr() && !finRec && S.box.on !== false) loadFin(); }); }
function officeBox(el, showBoard){ let lb = $("#lb", el), rest = $("#office-rest", el);
  if (!rest){ el.innerHTML = `<div id="lb"></div><div id="office-rest" class="stack"></div>`; lb = $("#lb", el); rest = $("#office-rest", el); last.office = null; }
  if (lb) lb.hidden = !showBoard; const ao = $("#ao", el); if (ao) ao.hidden = !showBoard;
  return rest; }
function boardCtx(){ const L = apList(); return {M, desks: officeDesks(), waiting: L ? apWaiting() : null, gate: M.gate || [], JOB, setTab, relayAge: HQ.relayAge()}; }
function loadFin(){ finRec = {st: "sending"}; HQ.ask({t: "read", q: "finance", range: "30d"}).then(r => { finRec = r || {st: "failed"}; if (!r) setTimeout(() => { finRec = null; draw(); }, 120e3); }); }
HQ.on(() => { if (finRec && finRec.result && finRec.result.fin) fin = finRec.result.fin; apSettle(); retrySettle(); draw(); });

function setTab(t, sub){ if (!PANES[t]) return; UI.tab = t; if (sub && SECTIONS[t] && SECTIONS[t].subs.some(([k]) => k === sub)){ UI.sub[t] = sub; } HQ.ls.set("hq2-tab", t); scrollTo(0, 0); draw(); }
/** open a card by "tab", "tab#card" or "#card": its tab, its sub-tab, then the card itself in view */
function goTo(to){ const [tab, card] = String(to || "").split("#"), w = WHERE[card] || (SECTIONS[tab] ? [tab, card] : null); if (!w) return;
  setTab(w[0], w[1]); if (WHERE[card]) requestAnimationFrame(() => requestAnimationFrame(() => { const el = document.getElementById(card), top = el ? el.getBoundingClientRect().top : 0; if (el && top > innerHeight * .5) el.scrollIntoView({block: "start"}); })); }
function setSub(sub){ if (!SECTIONS[UI.tab] || !SECTIONS[UI.tab].subs.some(([k]) => k === sub)) return; UI.sub[UI.tab] = sub; scrollTo(0, 0); draw(); }
$("#tabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) setTab(b.dataset.tab, b.dataset.tab === UI.tab ? SECTIONS[UI.tab].subs[0][0] : ""); });   // tapping the open section goes back to its first page
$("#tabs").addEventListener("keydown", e => { if (!/Arrow(Left|Right|Up|Down)/.test(e.key)) return; const T = Object.keys(PANES), i = T.indexOf(UI.tab), n = T[(i + (/Right|Down/.test(e.key) ? 1 : T.length - 1)) % T.length]; setTab(n); $(`#tabs [data-tab=${n}]`).focus(); });
$("#subtabBar").addEventListener("click", e => { const b = e.target.closest("button[data-subtab]"); if (b) setSub(b.dataset.subtab); });
// Which folds are open is what the person tapped, recorded on the tap itself (a click on the summary; Enter and Space on it
// click too). Dec 9, two HQ check failures: (1) "toggle" fires a task after the tap, so a redraw in between (draw() runs in the
// next frame and morphs <details open> back to UI.open) shut the section again; (2) "toggle" also fires when a render opens a
// fold by itself (Home's "Workers and system health" opens while something is red), which saved it as tapped open, so it
// stayed open after the red cleared. No "toggle" listener: only taps count.
document.addEventListener("click", e => { const s = e.target.closest && e.target.closest("summary"), d = s && s.parentElement;
  if (d && d.tagName === "DETAILS" && d.dataset.open && s === d.querySelector(":scope > summary")) d.open ? UI.open.delete(d.dataset.open) : UI.open.add(d.dataset.open); }, true);
document.addEventListener("change", e => { const c = e.target.closest && e.target.closest("[data-apsel]"); if (c){ c.checked ? AP.sel.add(c.dataset.apsel) : AP.sel.delete(c.dataset.apsel); draw(); } });
document.addEventListener("input", e => { if (e.target.id === "q"){ UI.q = e.target.value; const f = $("#feedlist"); if (f) f.innerHTML = feedHTML(); } });
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "ukey") tryUnlock(); if (e.key === "Enter" && e.target.id && e.target.id.startsWith("ask-")) devSend(e.target.id.slice(4)); });
async function decide(it, yes){ let cmd, label;
  const li = yes && (it.kind === "pr" || it.kind === "upgrade") ? apGateItem(it) : null;
  if (li){ const rec = await apApprove([li.id]); if (!rec) return draw();
    label = "Approved " + (it.kind === "pr" ? "app change #" : "Vesper upgrade #") + it.n + " with your passcode";
    DEC[it.key] = {v: "yes", at: Date.now(), label, id: rec.id}; HQ.ls.set("hq2-dec", DEC); return draw(); }
  if (it.kind === "pr"){ cmd = yes ? {t: "ship", n: it.n} : {t: "hold", n: it.n}; label = (yes ? "Approved" : "Rejected") + " app change #" + it.n; }
  else if (it.ak === "ad"){ cmd = {t: "ad", id: it.ref, v: yes ? "launch" : "reject", budget: 5}; label = (yes ? "Approved" : "Rejected") + " the $5.00/day Meta ad"; }
  else if (it.kind === "upgrade"){ cmd = yes ? {t: "install", n: it.n} : {t: "text", text: "Rejected in HQ: don't install Vesper upgrade #" + it.n + "."}; label = (yes ? "Approved" : "Rejected") + " Vesper upgrade #" + it.n; }
  else { const what = it.kind === "email" && it.who ? "the email to " + it.who + (it.title ? " (" + it.title + ")" : "") : it.title;
    cmd = {t: "text", text: (yes ? "Approved in HQ: " : "Rejected in HQ: ") + what + (it.ref ? " [" + it.ref + "]" : "")}; label = (yes ? "Approved: " : "Rejected: ") + cut(what, 70); }
  const rec = await HQ.send(cmd, label); if (!rec) return;
  DEC[it.key] = {v: yes ? "yes" : "no", at: Date.now(), label, id: rec.id}; HQ.ls.set("hq2-dec", DEC); draw(); }
function devSend(id){ const i = $("#ask-" + id), v = String((i && i.value) || "").trim(); if (!v) return HQ.toast("Type what you'd like it to do first.", "warn");
  const tool = {mac: "trigger_mac", stark: "trigger_stark", govee: "control_govee"}[id], name = {mac: "Mac", stark: "Stark", govee: "Govee lights"}[id];
  HQ.send({t: "text", text: "From HQ, for the " + name + " (" + tool + "): " + v}, name + ": " + cut(v, 60)).then(r => { if (r && i) i.value = ""; }); }
document.addEventListener("click", e => {
  if (e.target.closest("[data-ugo]") || e.target.closest("#ugo")) return tryUnlock();
  const sb = e.target.closest("[data-subtab]"); if (sb && !sb.closest("#subtabBar")) return setSub(sb.dataset.subtab);
  const go = e.target.closest("button[data-go]"); if (go && !go.closest("#live")) return goTo(go.dataset.go);
  const dd = e.target.closest("[data-desk-day]"); if (dd){ const id = dd.dataset.deskDay; if (HQ.board && HQ.board.open) return HQ.board.open(id, dd, boardCtx()); }
  const rt = e.target.closest("[data-retry-kind]"); if (rt && !rt.disabled) return sendRetry(rt.dataset.retryKind, rt.dataset.retryId, rt.dataset.retryTitle);
  const mo = e.target.closest("[data-mail-open]"); if (mo && HQ.inbox){ HQ.inbox.open(mo); if (mo.dataset.mailOpen !== "1" && HQ.inbox.thread) HQ.inbox.thread(mo.dataset.mailOpen); return; }
  const ar = e.target.closest("[data-ap-row]"); if (ar && !ar.disabled) return ar.dataset.apRow === "yes" ? apApprove([ar.dataset.apid]) : apDecline([ar.dataset.apid]);
  if (e.target.closest("[data-cr-save]")) return crSave();
  const ce = e.target.closest("[data-cr-edit]"); if (ce) return crEdit(ce.dataset.crEdit);
  if (e.target.closest("[data-inbox-refresh]")){ loadApv(true); draw(); return; }
  if (e.target.closest("[data-gosoc]")) return goTo("#socials");
  const a = e.target.closest("[data-ap]"); if (a && !a.disabled){ const k = a.dataset.ap, W = apWaiting();
    if (k === "all"){ const L = apList(); return L ? apApprove(apBulk(L, W).map(i => i.id)) : undefined; }
    if (k === "sel") return apApprove(W.filter(i => !i.own_tap && AP.sel.has(i.id)).map(i => i.id));
    if (k === "addkey") return apAddKey(); return; }
  const pv = e.target.closest("[data-appv]"); if (pv){ const it = apWaiting().find(i => i.id === pv.dataset.appv);
    if (it && pv.dataset.again) for (const v of ["mobile", "desktop"]){ const k = apShotKey(it, v); if (AP.pv[k] && /failed|rejected/.test(AP.pv[k].st)) delete AP.pv[k]; }
    if (it) for (const v of (it.shots || [])) if (!AP.pv[apShotKey(it, v)]) apShot(it, v); return draw(); }
  const ay = e.target.closest("[data-apyes]"); if (ay && !ay.disabled) return apApprove([ay.dataset.apyes]);
  const an = e.target.closest("[data-apno]"); if (an && !an.disabled){ const id = an.dataset.apno;
    if (AP.arm === "no|" + id && Date.now() - AP.armT < 5e3){ AP.arm = ""; return apDecline([id]); }
    AP.arm = "no|" + id; AP.armT = Date.now(); draw(); setTimeout(draw, 5100); return; }
  const d = e.target.closest("[data-dec]"); if (d){ const it = M.gate.find(x => x.key === d.dataset.k); if (!it) return; const want = d.dataset.dec + "";
    if (UI.arm === it.key + "|" + want && Date.now() - UI.armT < 5e3){ UI.arm = ""; d.disabled = true; decide(it, want === "yes"); return; }
    UI.arm = it.key + "|" + want; UI.armT = Date.now(); draw(); setTimeout(draw, 5100); return; }
  const ds = e.target.closest("[data-devsend]"); if (ds) return devSend(ds.dataset.devsend);
  const g = e.target.closest("[data-govee]"); if (g) HQ.send({t: "text", text: "From HQ, for the Govee lights (control_govee): turn the lights " + g.dataset.govee + "."}, "Govee lights " + g.dataset.govee);
  const b = e.target.closest("[data-beat]"); if (b) return goTo(b.dataset.beat === "workers" ? "#team-ops" : b.dataset.beat === "claude" ? "#usage" : b.dataset.beat === "relay" ? "#mailbox" : "#devices");
  const rg = e.target.closest("[data-range]"); if (rg){ PU.range = +rg.dataset.range === 28 ? 28 : 14; PU.sel = {}; HQ.ls.set("hq2-range", PU.range); draw(); return; }
  const tp = e.target.closest("[data-tip]"); if (tp){ pickBar(tp, true); return; } });
// a bar's numbers show in its chart's readout line; tap the same bar again to go back to the totals
// a tap picks a day (tap it again for the totals); a mouse hover only previews, so it never undoes a click
function pickBar(el, toggle){ const [id, i] = el.dataset.tip.split(":"), fig = el.closest(".vc"), ro = fig && fig.querySelector(".ro"); if (!ro) return;
  if (toggle) PU.sel[id] = PU.sel[id] === +i ? null : +i;
  const show = toggle ? PU.sel[id] === +i : true;
  for (const c of fig.querySelectorAll(".vcol")) c.classList.toggle("on", show && c === el);
  ro.textContent = show ? el.dataset.ro : ro.dataset.total; }
function unhover(fig){ const ro = fig.querySelector(".ro"), id = fig.dataset.chart, sel = PU.sel[id], cols = fig.querySelectorAll(".vcol");
  cols.forEach((c, k) => c.classList.toggle("on", sel === k)); ro.textContent = sel != null && cols[sel] ? cols[sel].dataset.ro : ro.dataset.total; }
document.addEventListener("pointerover", e => { if (e.pointerType !== "mouse") return; const tp = e.target.closest && e.target.closest(".vcol[data-tip]"); if (tp) pickBar(tp, false); });
document.addEventListener("pointerout", e => { if (e.pointerType !== "mouse" || !e.target.closest) return; const fig = e.target.closest(".vc[data-chart]");
  if (fig && !(e.relatedTarget && fig.contains(e.relatedTarget) && e.relatedTarget.closest(".vcol"))) unhover(fig); });

let tt = null; HQ.setToast((t, kind) => { const el = $("#toast"); el.textContent = plain(t) || t; el.className = kind || ""; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => { el.hidden = true; }, 6000); });
setInterval(draw, 15e3); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible"){ loadApv(false); if (HQ.inbox) HQ.inbox.warm(); } });
                                    // ages and countdowns move even when nothing new arrives
draw(); HQ.start();
HQ.v2 = {redraw: () => draw(), build: () => build(), boardCtx: () => { M = build(); return boardCtx(); }, blockers: () => { M = build(); return blockers(); }, missing: ads => { M = build(); if (ads) M.h2 = {...M.h2, ads}; return vMissing(); }, approvals: () => apList(), morph, inbox: () => { const L = apList(); return L && L.inbox; }, refreshApprovals: () => { AP.loading = false; loadApv(true); }, setTab, setSub, goTo, can, retryBtn, openBtn, WHERE, SECTIONS, actRow: (id, dir) => dir === "yes" ? apApprove([id]) : apDecline([id]), retry: sendRetry, retryInfo, homeCtx: () => { M = build(); return homeCtx(); }};     // tests/hq_v2.mjs
})();
