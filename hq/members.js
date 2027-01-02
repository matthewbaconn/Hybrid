"use strict";
/* HQ > Members > Everyone (Boss, Dec 22: "a section where it shows me all the members ... where I can give them free or I
   can see where they join from"). The same owner-only reads the app's own Members screen uses: /api/admin/members and
   /api/admin/comp. The server lets only the owner's Mileset account read or change them, so HQ needs its key AND that
   sign-in. Names and emails stay in memory: never written to this device. Giving or removing free access always asks
   once more, naming the person, before anything is sent. */
(() => {
const {plain} = HQ;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const $ = (s, r = document) => r.querySelector(s);
const TOK = "hp-token", DAY = 864e5, PAGE = 40;
const D = {list: null, at: 0, busy: false, err: "", need: false, p: "", f: "all", s: "", src: "", q: "", n: PAGE, active: null};   // the list and what's picked on it
const L = {busy: false, err: "", cid: ""};                                                               // the sign-in card
const T = {id: "", step: "", mode: "lifetime", until: "", note: "", busy: false, err: "", mail: null, mailErr: ""};      // the open member, and the emails only they got
const R = {list: null, at: 0, busy: false, err: "", ask: "", saving: false, bad: ""};                    // problem reports, and the one being marked done
const W = {ids: [], name: ""};                                                                          // who the list shows now: "Email these"
const token = () => { try { return localStorage.getItem(TOK) || ""; } catch(e){ return ""; } };
const redraw = () => HQ.v2 && HQ.v2.redraw();
async function api(method, path, body, tok){
  const r = await fetch(HQ.API + path, {method, headers: {...(body ? {"Content-Type": "application/json"} : {}), ...(tok ? {Authorization: "Bearer " + tok} : {})}, ...(body ? {body: JSON.stringify(body)} : {})});
  const j = await r.json().catch(() => ({})); if (!r.ok){ const e = new Error(j.error || "Mileset didn't answer (" + r.status + ")."); e.status = r.status; throw e; } return j; }

// ---------- reading the list ----------
async function load(force){
  if (D.busy || !HQ.keyStr()) return; const t = token(); if (!t){ D.need = true; return; }
  if (!force && D.at && Date.now() - D.at < (D.f === "today" ? 2 : 5) * 60e3) return;
  D.busy = true;
  try { const j = await api("GET", "/api/admin/members", null, t); D.list = (j.members || []).filter(m => m && m.id); D.active = j.active_today || null; D.err = ""; D.need = false; }
  catch(e){ if (e.status === 401){ D.need = true; D.list = null; L.err = ""; } else if (e.status === 403){ D.need = true; D.list = null; L.err = "That Mileset account isn't the owner's. Sign in with yours."; } else D.err = e.status ? plain(e.message) : "Couldn't reach Mileset. Check the connection and try again."; }
  D.at = Date.now(); D.busy = false; redraw(); if (T.id && !D.list && D.err){ T.id = ""; HQ.toast(D.err, "warn"); } drawSheet(); }

/** problem reports (Settings, Report a problem): the same owner-only list the app shows him */
async function loadR(force){
  if (R.busy || !HQ.keyStr()) return; const t = token(); if (!t){ D.need = true; return; }
  if (!force && R.at && Date.now() - R.at < 60e3) return;
  R.busy = true;
  try { const j = await api("GET", "/api/admin/reports", null, t); R.list = (j.reports || []).filter(r => r && r.id); R.err = ""; }
  catch(e){ if (e.status === 401 || e.status === 403){ D.need = true; R.list = null; L.err = e.status === 403 ? "That Mileset account isn't the owner's. Sign in with yours." : ""; } else R.err = e.status ? plain(e.message) : "Couldn't reach Mileset. Check the connection and try again."; }
  R.at = Date.now(); R.busy = false; redraw(); }

// ---------- words ----------
const day = s => { const t = Date.parse(String(s).length === 10 ? s + "T12:00:00" : s); if (isNaN(t)) return ""; const d = new Date(t), y = d.getFullYear() !== new Date().getFullYear();
  return d.toLocaleDateString("en-US", {month: "short", day: "numeric", ...(y ? {year: "numeric"} : {})}); };
const seenMs = m => Math.max(Date.parse(m.last_seen || "") || 0, m.last_day ? Date.parse(m.last_day + "T12:00:00") || 0 : 0);
const seen = m => { const t = seenMs(m); if (!t) return "never"; const a = new Date(), b = new Date(t); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0);
  const n = Math.round((a - b) / DAY); return n <= 0 ? "today" : n === 1 ? "yesterday" : n < 30 ? n + " days ago" : day(t); };
const plural = (n, w) => n + " " + w + (+n === 1 ? "" : "s");
const name = m => m.name || String(m.email || "").split("@")[0] || "Member", first = m => name(m).trim().split(/\s+/)[0];
const from = m => m.from || {name: "Direct visit", detail: ""};
const lastDay = iso => day(String(iso).slice(0, 10));   // an end date is saved as 11:59 PM UTC of the day he picked: show that day
/** [badge words, badge color, one full sentence] for what this member has now. Four groups (Jan 1, api/hq_mail.mjs payOf): on a trial,
    paying, Pro for free, or Free. Someone who was given Pro, or joined before January 1, never shows as paying. */
const pay = m => m.pay || {group: ""}, PAY = [["trial", "Trial"], ["paying", "Paying"], ["pro", "Pro for free"], ["free", "Free"]];
function access(m){ const a = m.access || {tier: "free"}, p = pay(m), via = p.via === "web" ? "the website" : "Apple", to = p.ends ? " " + day(p.ends) : "";
  if (p.group === "trial") return [p.stops ? "Trial, stops" + to : "Trial to" + to, p.stops ? "amber" : "blue", "On a free trial through " + via + "." + (to ? p.stops ? " They turned off renewal, so it ends" + to + " and they won't pay." : " It ends" + to + ", then they start paying." : "")];
  if (p.group === "paying") return [p.failed ? "Card failed" : "Paying, " + (p.via === "web" ? "web" : "Apple"), p.failed || p.stops ? "amber" : "green", "Pays for Pro through " + via + "." + (p.failed ? " Their last charge didn't go through." : "") + (p.stops ? " They turned off renewal, so Pro ends" + to + "." : to && !p.failed ? " Renews" + to + "." : "")];
  if (p.test) return ["Pro for free", "dim", "Pro from a test purchase. No money was paid."];
  if (a.tier === "founding") return ["Pro for free", "dim", "Free for life as a Founding 100 member."];
  if (a.source === "early") return ["Pro for free", "dim", "Free for life because they joined before January 1, 2027."];
  if (a.tier === "comp") return [a.expires_at ? "Free to " + lastDay(a.expires_at) : "Pro for free", "dim", a.expires_at ? "Free access until " + lastDay(a.expires_at) + "." : "Free access for life."];
  if (a.tier === "referral") return ["Free to " + day(a.expires_at), "dim", "Free month from a creator's page, until " + day(a.expires_at) + "."];
  return ["Free", "dim", "On the free version." + (p.was === "paid" ? " They used to pay for Pro." : p.was === "trial" ? " Their free trial ended " + day(p.at) + "." : "")]; }
/** iPhone app or web app (Dec 31), from where they joined and what has opened since; unknown stays unknown */
const has = (m, k) => (m.apps || []).includes(k), appSay = m => has(m, "iphone") ? has(m, "web") ? "iPhone + web" : "iPhone app" : has(m, "web") ? "Web app" : "App unknown";
const F = [["all", "All", () => true], ["today", "Active today", m => !!m.today], ["new", "New this week", m => Date.parse(m.created) > Date.now() - 7 * DAY], ["active", "Trained this week", m => m.workouts_7d > 0], ["none", "No workout yet", m => !m.trained], ["free", "Free access given", m => (m.access || {}).tier === "comp" && m.access.source !== "early"],
  ["iphone", "iPhone app", m => has(m, "iphone")], ["web", "Web app only", m => has(m, "web") && !has(m, "iphone")], ["noapp", "App unknown", m => !(m.apps || []).length]];
// Dec 30 (Boss: "allow me to filter and organize the members from newest and whos active today, etc"). No pick: newest first, or the latest visit on Active today
const born = m => Date.parse(m.created) || 0, visit = m => D.f === "today" ? Date.parse((m.today || {}).at || "") || 0 : Math.max(Date.parse(m.last_seen || "") || 0, m.last_day ? Date.parse(m.last_day + "T00:00:00") || 0 : 0);   // a day with no time (a watch sync) goes below that day's visits
const ends = m => Date.parse(pay(m).ends || "") || Infinity;
const SORT = [["new", "Newest first", (a, b) => born(b) - born(a)], ["seen", "Recently active", (a, b) => visit(b) - visit(a)], ["most", "Most workouts", (a, b) => b.workouts_total - a.workouts_total], ["name", "Name, A to Z", (a, b) => name(a).localeCompare(name(b), "en", {sensitivity: "base"})], ["old", "Oldest first", (a, b) => born(a) - born(b)], ["ends", "Trial ends first", (a, b) => ends(a) - ends(b) || 0]];
const sortKey = () => D.s || (D.p === "trial" ? "ends" : D.f === "today" ? "seen" : "new");
function shown(){ const q = D.q.trim().toLowerCase(), f = (F.find(x => x[0] === D.f) || F[0])[2];
  return D.list.filter(m => f(m) && (!D.p || pay(m).group === D.p) && (!D.src || from(m).name === D.src) && (!q || (name(m) + " " + m.email + " " + from(m).name + " " + from(m).detail).toLowerCase().includes(q))).sort((a, b) => SORT.find(x => x[0] === sortKey())[2](a, b) || born(b) - born(a)); }

// ---------- the page ----------
function signIn(what){ return `<section class="card" id="people"><h2>Sign in to see ${what || "your members"}</h2><p class="sub">Use your own Mileset account, the one that owns the app. Names and emails only open for that account, and this device stays signed in.</p>
  <form id="mb-login" class="mb-login" data-step="${L.cid ? "code" : "pw"}">${L.cid
    ? `<input id="ap-mb-code" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="Code from your authenticator app" aria-label="Sign-in code">`
    : `<input id="ap-mb-email" type="text" inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Email" aria-label="Email"><input id="ap-mb-pw" type="password" autocomplete="current-password" placeholder="Password" aria-label="Password">`}
  <button type="submit" class="btn yes"${L.busy ? " disabled" : ""}>${L.busy ? "Signing in…" : "Sign in"}</button></form>${L.err ? `<p class="mb-err" role="alert">${esc(L.err)}</p>` : ""}</section>`; }
function view(A, chart, more){
  if (!HQ.keyStr()) return `<section class="card" id="people"><p class="sub">Unlock HQ to see your members.</p></section>`;
  if (!token()) D.need = true; else if (!D.busy) setTimeout(load, 0);
  const T0 = D.f === "today", top0 = T0 ? today(D.active || A, chart, more) : "";
  if (D.need) return top0 + signIn();
  if (!D.list) return top0 + `<section class="card" id="people"><p class="sub">${D.err ? esc(D.err) : "Loading your members…"}</p>${D.err ? `<button type="button" class="row-btn" data-mb-again>Try again</button>` : ""}</section>`;
  const all = D.list, S = new Map(); for (const m of all) S.set(from(m).name, (S.get(from(m).name) || 0) + 1);
  if (D.src && !S.has(D.src)) D.src = "";
  const inP = m => !D.p || pay(m).group === D.p, picked = [D.p && PAY.find(x => x[0] === D.p)[1], D.f !== "all" && F.find(x => x[0] === D.f)[1], D.src && "From " + D.src, D.q.trim() && "Search: " + D.q.trim()].filter(Boolean);
  W.ids = []; W.name = picked.join(", ") || "Every member";
  const srcs = [...S].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), R = shown(), top = R.slice(0, D.n); W.ids = R.map(m => m.id);
  return top0 + `<section class="card" id="people"><div class="card-hd"><h2>${T0 ? esc(plural(all.filter(m => m.today).length, "member")) + " active today" : esc(plural(all.length, "member"))}</h2><button type="button" class="row-btn" data-mb-again>Refresh</button></div>${D.err ? `<p class="mb-err" role="alert">${esc(D.err)}</p>` : ""}
    <div class="mb-tools"><input id="ap-mb-q" type="search" autocomplete="off" placeholder="Search a name or email" aria-label="Search members" value="${esc(D.q)}">
      <label class="mb-sel"><span>Came from</span><select id="mb-src"><option value="">Anywhere</option>${srcs.map(([k, n]) => `<option value="${esc(k)}"${D.src === k ? " selected" : ""}>${esc(k)} (${n})</option>`).join("")}</select></label>
      <label class="mb-sel"><span>Sort by</span><select id="mb-sort">${SORT.map(([k, l]) => `<option value="${k}"${sortKey() === k ? " selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <div class="mb-f mb-pay" role="group" aria-label="Trial, paying or free"><button type="button" data-mb-p="" aria-pressed="${!D.p}">Everyone</button>${PAY.map(([k, l]) => `<button type="button" data-mb-p="${k}" aria-pressed="${D.p === k}">${l} <span class="num">${all.filter(m => pay(m).group === k).length}</span></button>`).join("")}</div>
    <div class="mb-f" role="group" aria-label="Show">${F.map(([k, l, fn]) => `<button type="button" data-mb-f="${k}" aria-pressed="${D.f === k}">${l} <span class="num">${all.filter(m => inP(m) && fn(m)).length}</span></button>`).join("")}</div>
    ${HQ.write && picked.length && R.length > 1 ? `<button type="button" class="btn mb-gw" data-mb-group>Email these ${R.length}</button>` : ""}
    ${top.length ? `<div class="mb-h" aria-hidden="true"><span>Member</span><span>${T0 ? "Today" : "Came from"}</span><span>Joined</span><span>Last active</span><span>Workouts</span><span>Access</span></div><ul class="mb-l">${top.map(m => { const s = from(m), a = access(m);
      return `<li data-k="${esc(m.id)}"><button type="button" data-mb-open="${esc(m.id)}"><span class="mb-n"><b>${esc(name(m))}</b><i>${esc(m.email)}</i></span><span class="mb-s${T0 ? " mb-t" : ""}">${T0 ? `<b>${esc(didToday(m.today))}</b>` : `<b>${esc(s.name)}</b>${s.detail ? `<i>${esc(s.detail)}</i>` : ""}`}</span><span class="mb-j"><em>Joined </em>${esc(day(m.created))}<i>${esc(appSay(m))}</i></span><span class="mb-a">${T0 ? m.today.at ? `<em>Active </em>${esc(clock(m.today.at))}` : "Not opened" : `<em>Active </em>${esc(seen(m))}`}</span><span class="mb-w num">${esc(m.workouts_total)}<em> ${+m.workouts_total === 1 ? "workout" : "workouts"}</em></span><span class="mb-x"><span class="badge ${a[1]}">${esc(a[0])}</span></span></button></li>`; }).join("")}</ul>${R.length > top.length ? `<button type="button" class="btn mb-more" data-mb-more>Show ${Math.min(PAGE, R.length - top.length)} more</button>` : ""}${T0 ? `<p class="xs mut aw-n">The time is their last visit, Eastern Time. "Not opened" means a watch sent the workout and they haven't opened Mileset today.</p>` : ""}`
    : `<p class="h0">${T0 && !D.q && !D.src ? "Nobody yet today." : "No members match that."}</p>`}</section>`; }

// ---------- active today ----------
const KIND = {run: "Run", lift: "Strength", bike: "Ride", swim: "Swim"};
const clock = s => new Date(s).toLocaleTimeString("en-US", {timeZone: "America/New_York", hour: "numeric", minute: "2-digit"});
const didToday = m => { const k = [...new Set((m.kinds || []).map(x => KIND[x] || "Other workout"))];
  return [m.joined ? "Joined today" : "", m.trained ? (k.length ? k.join(", ") : "Checked off a workout") : "", m.foods ? plural(m.foods, "food") + " logged" : "", m.checkin ? "Morning check-in" : "", m.asked ? "Asked the coach" : ""].filter(Boolean).join(" · ") || "Opened the app"; };
/** A: /api/hq-state active_today (counts only). chart: v2.js's day-by-day bars. */
function today(A, chart, more){
  if (!A || !HQ.home) return `<section class="card" id="active-today"><p class="sub">Waiting for the live numbers from the app.</p></section>`;
  const y = A.yesterday, line = (k, v, x) => `<div><dt>${k}</dt><dd><b class="num">${esc(v)}</b>${x ? `<i>${x}</i>` : ""}</dd></div>`, of = v => A.members ? Math.round(100 * v / A.members) + "% of " + plural(A.members, "member") : "";
  return `<section class="card" id="active-today"><h2>${esc(new Date(A.day + "T12:00:00Z").toLocaleDateString("en-US", {timeZone: "UTC", weekday: "long", month: "long", day: "numeric"}))}, so far</h2>
    <div class="td-r">${HQ.home.today3(A)}</div><p class="td-n">${esc(HQ.home.sinceLine(A))}</p><p class="td-n">Active means they opened Mileset, trained or logged food since midnight Eastern Time.</p>
    <details class="aw-d" data-open="aw:more"${more ? " open" : ""}><summary>More numbers</summary><dl class="aw-s">${line("Opened the app", A.opened, y ? "Yesterday " + esc(y.opened) : "")}${line("Watch sent a workout, app not opened", A.synced_only)}${line("New members", A.joined)}${line("Foods logged", A.foods)}${line("Morning check-ins", A.checkin)}${line("Asked the coach", A.coach)}${line("Opened in the last 7 days", A.opened_7d, of(A.opened_7d))}${line("Opened in the last 30 days", A.opened_30d, of(A.opened_30d))}</dl>
    ${(A.days || []).length >= 2 ? `<h3>Past days</h3>` + chart("act", A.days.map(r => ({d: r[0], v: [r[1], r[2], r[3]]})), [{cls: "s-red", label: "Active", one: "active", many: "active"}, {cls: "s-sky", label: "Trained", one: "trained", many: "trained"}, {cls: "s-ink", label: "Logged food", one: "logged food", many: "logged food"}]) : ""}
    <h3>What counts</h3><p>Trained means a workout dated today: checked off, logged, or sent by a watch. Strava workouts aren't counted, because Strava doesn't allow it. Your account, Apple's reviewers and test accounts are left out. On an iPhone with Apple Health, a finished workout can wake the app by itself, and that counts as opening it.</p></details></section>`; }

// ---------- problem reports ----------
const SCREEN = {today: "Today", plan: "Plan", food: "Food", activities: "Activities", friends: "Friends", more: "More", recovery: "Recovery"};
const when = s => { const t = Date.parse(s); return isNaN(t) ? "" : new Date(t).toLocaleString("en-US", {month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}); };
function about(r){ let i = {}; try { i = JSON.parse(r.info || "{}") || {}; } catch(e){}
  const d = String(i.device || ""), dev = /iPhone|iPad/.test(d) ? "iPhone" : /Android/.test(d) ? "Android" : d ? "Computer" : "";
  return [SCREEN[i.screen] ? SCREEN[i.screen] + " screen" : "", dev, /^\d+$/.test(i.version || "") ? "App version " + i.version : ""].filter(Boolean); }
const byMail = e => e && (D.list || []).find(m => String(m.email).toLowerCase() === String(e).toLowerCase());
function problems(){
  if (!HQ.keyStr()) return `<section class="card" id="problems"><p class="sub">Unlock HQ to see problem reports.</p></section>`;
  if (!token()) D.need = true; else if (!R.busy) setTimeout(() => { loadR(); load(); }, 0);   // the members too: "Email them" needs to know who it is
  if (D.need) return signIn("problem reports");
  if (!R.list) return `<section class="card" id="problems"><p class="sub">${R.err ? esc(R.err) : "Loading problem reports…"}</p>${R.err ? `<button type="button" class="row-btn" data-pr-again>Try again</button>` : ""}</section>`;
  return `<section class="card" id="problems"><div class="card-hd"><h2>${R.list.length ? esc(plural(R.list.length, "problem")) + " reported" : "Problems"}</h2><button type="button" class="row-btn" data-pr-again>Refresh</button></div>${R.err ? `<p class="mb-err" role="alert">${esc(R.err)}</p>` : ""}
    ${R.list.length ? `<ul class="pr-l">${R.list.map(r => { const who = r.name || r.email || "Someone not signed in", ask = R.ask === r.id;
      return `<li data-k="${esc(r.id)}"><p class="pr-t">${esc(r.text)}</p><p class="pr-w"><b>${esc(who)}</b>${r.name && r.email ? ` <span>${esc(r.email)}</span>` : ""}</p><p class="pr-m">${esc([when(r.created), ...about(r)].join(" · "))}</p>${
        ask ? `<p class="pr-ask">Mark this done? It's deleted from here and from the app.</p>${R.bad ? `<p class="mb-err" role="alert">${esc(R.bad)}</p>` : ""}<div class="row-acts"><button type="button" class="row-btn primary" data-pr-yes="${esc(r.id)}"${R.saving ? " disabled" : ""}>${R.saving ? "Saving…" : "Yes, it's done"}</button><button type="button" class="row-btn" data-pr-no${R.saving ? " disabled" : ""}>Cancel</button></div>`
        : `<div class="row-acts">${HQ.write && byMail(r.email) ? `<button type="button" class="row-btn" data-mb-write="${esc(byMail(r.email).id)}" data-about="The problem you reported">Email them</button>` : ""}<button type="button" class="row-btn" data-pr-ask="${esc(r.id)}">Mark done</button></div>`}</li>`; }).join("")}</ul>`
    : `<p class="h0">No problems waiting. When a member uses Report a problem, it shows here.</p>`}</section>`; }
async function prDone(id){ if (R.saving || R.ask !== id) return; R.saving = true; R.bad = ""; redraw();
  try { await api("DELETE", "/api/report/" + encodeURIComponent(id), null, token()); R.list = (R.list || []).filter(r => r.id !== id); R.ask = ""; HQ.toast("Marked done.", "ok"); }
  catch(e){ R.bad = e.status ? plain(e.message) : "That didn't reach Mileset. Try again."; }
  R.saving = false; redraw(); }

// ---------- one member ----------
const kv = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
const HEALTH = {ok: "", stale: "quiet lately", failing: "needs reconnecting", waitlist: "on the waitlist"};
function accessBox(m){ const a = access(m), tier = (m.access || {}).tier || "free", who = esc(first(m)), err = T.err ? `<p class="mb-err" role="alert">${esc(T.err)}</p>` : "";
  const btns = (yes, no, cls) => `<div class="mb-acts"><button type="button" class="btn ${cls || "yes"}" data-mb-do="${yes[0]}"${T.busy ? " disabled" : ""}>${T.busy ? "Saving…" : yes[1]}</button><button type="button" class="btn no" data-mb-do="${no}"${T.busy ? " disabled" : ""}>Cancel</button></div>`;
  if (T.step === "pick") return `<div class="mb-seg" role="group" aria-label="How long"><button type="button" data-mb-mode="lifetime" aria-pressed="${T.mode === "lifetime"}">For life</button><button type="button" data-mb-mode="until" aria-pressed="${T.mode === "until"}">Until a date</button></div>
    ${T.mode === "until" ? `<label class="mb-fld"><span>Last free day</span><input id="mb-until" type="date" value="${esc(T.until)}" min="${esc(iso(1))}"></label>` : ""}
    <label class="mb-fld"><span>Note for yourself (optional)</span><input id="mb-note" type="text" maxlength="200" autocomplete="off" value="${esc(T.note)}"></label>${err}${btns(["check", "Continue"], "close")}`;
  if (T.step === "sure") return `<p class="mb-ask">Give <b>${esc(name(m))}</b> (${esc(m.email)}) free access ${T.mode === "until" ? "until <b>" + esc(lastDay(T.until)) + "</b>" : "<b>for life</b>"}?</p>${err}${btns(["give", "Yes, give free access"], "pick")}`;
  if (T.step === "unsure") return `<p class="mb-ask">Remove free access from <b>${esc(name(m))}</b> (${esc(m.email)})? It ends right away.</p>${err}${btns(["remove", "Yes, remove it"], "close")}`;
  const note = (m.access || {}).note;
  return `<p class="mb-now">${esc(a[2])}${note ? ` <span class="mut">Your note: ${esc(note)}</span>` : ""}</p>${
    tier === "founding" || m.access && m.access.source === "early" ? "" : tier === "paid" ? `<p class="mb-now mut">Free access wouldn't stop their payments, so it can't be given here. Their subscription has to be cancelled first.</p>`
    : tier === "comp" ? `<div class="mb-acts"><button type="button" class="btn" data-mb-do="pick">Change how long</button><button type="button" class="btn no" data-mb-do="unsure">Remove free access</button></div>`
    : `<div class="mb-acts"><button type="button" class="btn yes" data-mb-do="pick">Give ${who} free access</button></div>`}`; }
function sheetHtml(m){ const s = from(m), links = (m.links || []).filter(l => l && l.name);
  return `<div class="mb-bg" data-mb-close></div><div class="mb-p" role="dialog" aria-modal="true" aria-labelledby="mb-t"><header><div><h2 id="mb-t" tabindex="-1">${esc(name(m))}</h2><p>${esc(m.email)}</p></div><button type="button" class="lbs-x" data-mb-close aria-label="Close">×</button></header>
    ${HQ.write ? `<button type="button" class="btn mb-gw" data-mb-write="${esc(m.id)}">Email ${esc(first(m))}</button>` : ""}
    <h3>Access</h3>${accessBox(m)}
    <h3>Where they came from</h3><dl>${kv("Came from", esc(s.name) + (s.detail ? `<i>${esc(s.detail)}</i>` : ""))}${m.said ? kv("They told us", esc(m.said)) : ""}${kv("Joined", esc(day(m.created)) + (m.founding_no ? `<i>Founding member ${esc(m.founding_no)}</i>` : "") + (m.joined_on ? `<i>On the ${m.joined_on === "iphone" ? "iPhone app" : "web app"}</i>` : ""))}${kv("App", esc(appSay(m)))}${m.invited ? kv("Friends invited", esc(m.invited)) : ""}</dl>
    <h3>Training</h3><dl>${kv("Goal", m.plan ? esc([m.goal || m.sport || "Plan built", m.race_date ? day(m.race_date) : ""].filter(Boolean).join(", ")) : "No plan yet")}${kv("Workouts", esc(m.workouts_total) + `<i>${esc(m.workouts_7d)} this week</i>` + (links.some(l => l.app === "strava" && l.health !== "waitlist") ? `<i>Strava workouts not counted</i>` : ""))}${kv("Last workout", m.last_workout ? esc(day(m.last_workout)) : "None yet")}${kv("Food logged", m.food_days ? esc(plural(m.food_days, "day")) : "Not yet")}${kv("Last active", `<span class="mb-c">${esc(seen(m))}</span>`)}${kv("Linked apps", links.length ? links.map(l => esc(l.name) + (HEALTH[l.health] ? ` <span class="mut">(${HEALTH[l.health]})</span>` : "")).join("<br>") : "None")}${kv("Update emails", m.no_mail ? "Unsubscribed" : "Subscribed")}</dl>
    <h3>Emails</h3>${mailList()}</div>`; }
const STATE = {failed: "Didn't send", unsure: "May not have arrived"};
function mailList(){ if (!T.mail) return `<p class="mb-now mut">${esc(T.mailErr || "Loading…")}</p>`;
  return (T.mail.length ? `<ul class="mb-em">${T.mail.map(e => { const h = `<b>${esc(e.title)}</b><i>${esc([when(e.at), STATE[e.state]].filter(Boolean).join(" · "))}</i>`; return `<li>${e.text ? `<details data-at="${esc(e.at)}"><summary>${h}</summary><p>${esc(e.text)}</p></details>` : h}</li>`; }).join("")}</ul>` : "") + `<p class="mb-now mut">${T.mail.length ? "Emails to everyone aren't listed here." : "None sent just to them yet."}</p>`; }
async function loadMail(id){ try { const j = await api("GET", "/api/admin/write?id=" + encodeURIComponent(id), null, token()); if (T.id !== id) return; T.mail = j.emails || []; T.mailErr = ""; }
  catch(e){ if (T.id !== id) return; T.mailErr = "Their emails couldn't be read right now."; } drawSheet(); }
const iso = d => { const x = new Date(Date.now() + d * DAY); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
function drawSheet(){ keep(); let el = $("#mb-sheet"); const m = T.id && (D.list || []).find(x => x.id === T.id);
  if (!m){ if (el && !el.hidden) close(); return; }
  if (!el){ el = document.createElement("div"); el.id = "mb-sheet"; document.body.appendChild(el); }
  const h = sheetHtml(m); if (el.dataset.h !== h){ const p = $(".mb-p", el), y = p ? p.scrollTop : 0; el.innerHTML = h; el.dataset.h = h; $(".mb-p", el).scrollTop = y; }
  el.hidden = false; document.documentElement.classList.add("lb-lock"); }
function open(id){ if (!(D.list || []).some(m => m.id === id)) load(true); Object.assign(T, {id, step: "", mode: "lifetime", until: iso(30), note: "", busy: false, err: "", mail: null, mailErr: ""}); drawSheet(); loadMail(id); const t = $("#mb-t"); if (t) t.focus(); }
function close(){ const el = $("#mb-sheet"), id = T.id; T.id = ""; T.step = ""; if (el){ el.hidden = true; el.innerHTML = ""; delete el.dataset.h; } document.documentElement.classList.remove("lb-lock");
  const b = id && document.querySelector(`[data-mb-open="${CSS.escape(id)}"]`); if (b) b.focus({preventScroll: true}); }
const keep = () => { const u = $("#mb-until"), n = $("#mb-note"); if (u) T.until = u.value; if (n) T.note = n.value; };
async function act(what){ const m = (D.list || []).find(x => x.id === T.id); if (!m || T.busy) return; keep(); T.err = "";
  const go = s => { T.step = s; drawSheet(); const f = $("#mb-sheet .mb-acts button, #mb-sheet .mb-seg button"); if (f) f.focus({preventScroll: true}); };
  if (what === "close") return go("");
  if (what === "pick"){ if (!T.step){ const a = m.access || {}; T.note = a.note || ""; if (a.tier === "comp" && a.expires_at){ T.mode = "until"; T.until = String(a.expires_at).slice(0, 10); } } return go("pick"); }
  if (what === "unsure") return go("unsure");
  if (what === "check"){ if (T.mode === "until" && !(T.until >= iso(1))) T.err = "Pick a date after today."; return go(T.err ? "pick" : "sure"); }
  if (what !== "give" && what !== "remove") return;
  if ((what === "give" && T.step !== "sure") || (what === "remove" && T.step !== "unsure")) return;      // only ever after the question naming the person
  T.busy = true; drawSheet();
  try { if (what === "give") await api("POST", "/api/admin/comp", {email: m.email, mode: T.mode, until: T.mode === "until" ? T.until : "", note: T.note.trim()}, token());
    else await api("DELETE", "/api/admin/comp/" + encodeURIComponent(m.id), null, token());
    T.busy = false; T.step = ""; HQ.toast(what === "give" ? name(m) + " now has free access." : "Free access removed from " + name(m) + ".", "ok"); await load(true); }
  catch(e){ T.busy = false; T.err = e.status ? plain(e.message) : "That didn't reach Mileset. Check the list before trying again."; drawSheet(); } }
async function login(){ if (L.busy) return; const v = id => (($("#" + id) || {}).value || "").trim(), pw = ($("#ap-mb-pw") || {}).value || "", cid = L.cid;
  if (cid ? !v("ap-mb-code") : !v("ap-mb-email") || !pw){ L.err = cid ? "Enter the code." : "Enter your email and password."; return redraw(); }
  const body = cid ? {challenge_id: cid, code: v("ap-mb-code")} : {email: v("ap-mb-email"), password: pw}; L.busy = true; L.err = ""; redraw();
  try { const j = await api("POST", cid ? "/api/login/2fa" : "/api/login", body);
    if (j.two_factor_required) L.cid = j.challenge_id; else if (j.token){ await api("GET", "/api/admin/comp", null, j.token);   // only the owner's account is kept on this device
      try { localStorage.setItem(TOK, j.token); } catch(e){} L.cid = ""; D.need = false; D.err = ""; D.list = null; R.list = null; R.at = 0; D.at = 0; } }
  catch(e){ if (e.status === 403){ L.err = "That Mileset account isn't the owner's. Sign in with yours."; L.cid = ""; } else { L.err = e.status ? plain(e.message) : "Couldn't reach Mileset. Try again."; if (/expired/i.test(L.err)) L.cid = ""; } }
  L.busy = false; const p = $("#ap-mb-pw"); if (p) p.value = ""; redraw(); }

document.addEventListener("submit", e => { if (e.target.id === "mb-login"){ e.preventDefault(); login(); } });
document.addEventListener("input", e => { if (e.target.id === "ap-mb-q"){ D.q = e.target.value; D.n = PAGE; redraw(); } });
document.addEventListener("change", e => { if (e.target.id === "mb-sort"){ D.s = e.target.value; D.n = PAGE; redraw(); } if (e.target.id === "mb-src"){ D.src = e.target.value; D.n = PAGE; redraw(); } if (e.target.closest && e.target.closest("#mb-sheet")){ keep(); T.err = ""; const x = $("#mb-sheet .mb-err"); if (x) x.remove(); } });
document.addEventListener("keydown", e => { if (!T.id) return; if (e.key === "Escape"){ e.preventDefault(); return close(); }
  if (e.key === "Tab"){ const f = [...document.querySelectorAll("#mb-sheet button:not([disabled]), #mb-sheet input")], a = document.activeElement; if (!f.length) return;
    if (!a.closest("#mb-sheet") || (!e.shiftKey && a === f[f.length - 1])){ e.preventDefault(); f[0].focus(); } else if (e.shiftKey && (a === f[0] || a.id === "mb-t")){ e.preventDefault(); f[f.length - 1].focus(); } } });
document.addEventListener("click", e => { const c = s => e.target.closest && e.target.closest(s); let b;
  if ((b = c("[data-mb-open]"))) return open(b.dataset.mbOpen);
  if (c("[data-mb-close]")) return close();
  if ((b = c("[data-mb-f]"))){ D.f = b.dataset.mbF; D.n = PAGE; return redraw(); }
  if ((b = c("[data-mb-p]"))){ D.p = b.dataset.mbP; D.n = PAGE; return redraw(); }
  if (c("[data-mb-group]")) return HQ.write.open({ids: W.ids.slice(), name: W.name, group: true});
  if ((b = c("[data-mb-write]"))){ const m = (D.list || []).find(x => x.id === b.dataset.mbWrite); return m && HQ.write.open({ids: [m.id], name: name(m), subject: b.dataset.about || ""}); }
  if ((b = c("[data-mb-mail]"))){ const m = byMail(b.dataset.mbMail); return m ? open(m.id) : load(true).then(() => { const x = byMail(b.dataset.mbMail); if (x) open(x.id); else HQ.toast("They aren't on the members list.", "warn"); }); }
  if (c("[data-mb-more]")){ D.n += PAGE; return redraw(); }
  if (c("[data-mb-again]")){ D.err = ""; load(true); HQ.toast("Refreshing your members."); return; }
  if (c("[data-pr-again]")){ R.err = ""; loadR(true); HQ.toast("Refreshing problem reports."); return; }
  if ((b = c("[data-pr-ask]"))){ R.ask = b.dataset.prAsk; R.bad = ""; return redraw(); }
  if (c("[data-pr-no]")){ R.ask = ""; return redraw(); }
  if ((b = c("[data-pr-yes]"))) return prDone(b.dataset.prYes);
  if ((b = c("[data-mb-mode]"))){ keep(); T.mode = b.dataset.mbMode; T.err = ""; drawSheet(); const x = $(`[data-mb-mode="${T.mode}"]`); if (x) x.focus(); return; }
  if ((b = c("[data-mb-do]"))) return act(b.dataset.mbDo); });
HQ.members = {view, load, mailed: () => { if (T.id) loadMail(T.id); }, show: f => { Object.assign(D, {f, p: "", src: "", q: "", s: "", n: PAGE}); }, problems, signIn, token, api, refuse: e => { L.err = e.status === 403 ? "That Mileset account isn't the owner's. Sign in with yours." : ""; }};   // the last four: hq/emails.js (Dec 25)
})();
