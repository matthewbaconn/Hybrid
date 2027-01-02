"use strict";
/* HQ's pages (Dec 31, 2026, Boss: "debloat my hq from unneccesary things and make it a legit one ... show everything a developer/founder
   would want to see, like costs, activity, revenue", then "yes build this in hq and add whatever else you think").
   Six tabs (Home, Approvals, Money, Members, App, Growth) and one Behind the scenes page. This file draws them from what HQ already
   reads: X = {M: v2.js's model, C: homeCtx(), fin}. The longer lists they link to stay in v2.js, members.js, emails.js, leads.js and
   search.js. A number nobody sends is called missing, never shown as 0. The bills he types and who to follow up with open only with his
   own Mileset sign-in (/api/admin/hq-money). tests/hq_pages.mjs */
(() => {
const {plain, money} = HQ;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const nf = n => n == null || n === "" || isNaN(+n) ? "–" : Number(n).toLocaleString(), plural = (n, one, many) => nf(n) + " " + (+n === 1 ? one : many || one + "s");
const cents = c => (c < 0 ? "−$" : "$") + (Math.abs(+c || 0) / 100).toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const share = (a, b) => b > 0 && a != null ? Math.round(100 * a / b) : null, cut = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const toMs = t => typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t || ""), monthName = m => new Date(m + "-15T12:00:00Z").toLocaleDateString("en-US", {month: "long", timeZone: "UTC"});
const locked = () => !HQ.keyStr(), waitSay = () => locked() ? "Unlock HQ to see the live numbers." : "Waiting for the live numbers from the app.";

// ---------- the few shapes every page is made of ----------
const CHEV = `<i class="hchev" aria-hidden="true"></i>`;
const go = (to, label) => `<button type="button" class="pgo" data-go="${esc(to)}">${esc(label)}${CHEV}</button>`;
const card = (id, title, body, more) => `<section class="card pg-c" id="${id}"><header class="pg-h"><h2>${esc(title)}</h2>${more || ""}</header>${body}</section>`;
const stat = (label, val, meta, h) => `<div class="pg-s"${h ? ` data-h="${h}"` : ""}><span class="kpi-lbl">${esc(label)}</span><b class="kpi-val num">${esc(val)}</b><span class="kpi-meta">${esc(meta || "")}</span></div>`;
const stats = (L, n) => `<div class="pg-st" data-n="${n || 2}">${L.join("")}</div>`;
const pill = (h, t) => `<span class="pill" data-h="${h}">${esc(t)}</span>`;
const dot = (h, t) => `<p class="td-l pg-l" data-h="${h}"><i aria-hidden="true"></i><span>${esc(t)}</span></p>`;
/** one line of a list: name, small note, what's on the right. With `to` or `attr` the whole line is a button. */
const line = (title, note, right, to, attr) => { const b = to || attr;
  return `<${b ? `button type="button"${to ? ` data-go="${esc(to)}"` : ""}${attr || ""}` : "div"} class="mrow pg-r"><span class="tt"><b>${esc(title)}</b>${note ? `<span class="sm mut">${esc(note)}</span>` : ""}</span><span class="pg-v num">${right || ""}${b ? CHEV : ""}</span></${b ? "button" : "div"}>`; };
const lines = L => `<div class="mrows">${L.filter(Boolean).join("")}</div>`;
const none = t => `<p class="pg-n">${esc(t)}</p>`, note = t => t ? `<p class="pg-n">${esc(t)}</p>` : "";

// ---------- Money ----------
// The bills no system HQ reads has. He types them in; "other" is never called missing.
const BILLS = [["claude", "Claude plan", "Runs Duet and the workers"], ["codex", "Codex", "Runs coding tasks"], ["server", "Vesper's server", "Always on"], ["cloudflare", "Cloudflare", "Runs the app, website and database"], ["resend", "Resend", "Sends every email"],
  ["apple", "Apple membership", "For the iPhone app"], ["domain", "Web address", "milesetapp.com"], ["github", "GitHub", "Keeps the code"], ["meta_ads", "Meta ads", "What you pay a month"], ["other", "Anything else", "Optional"]];
const FROM = {real: ["ok", "Real"], est: ["warn", "Estimate"], typed: ["brand", "You typed it"], miss: ["off", "Missing"]};
const perMonth = b => b.every === "year" ? Math.round(b.cents / 12) : +b.cents;
/** this month in one place, in whole cents, so the lines always add up to the total under them */
function month(X){ const hs = X.M.hs, R = hs && hs.revenue; if (!R) return null;
  const A = hs.app_ai, sp = X.M.sp || {}, typed = Array.isArray(hs.bills) ? hs.bills : null, mo = R.this_month || {};
  const app = A && A.month === R.month ? Math.round(100 * A.month_usd) : null, ves = sp.month != null ? Math.round(100 * sp.month) : null;
  const bills = BILLS.map(([key, name, what]) => ({key, name, what, b: (typed || []).find(b => b.key === key) || null})), have = bills.filter(x => x.b), miss = bills.filter(x => !x.b && x.key !== "other");
  const cost = (app || 0) + (ves || 0) + have.reduce((t, x) => t + perMonth(x.b), 0), net = R.any ? +mo.net_cents || 0 : 0;
  return {R, mo, A, app, ves, typed, bills, have, miss, cost, net, left: net - cost, gaps: miss.length + (app == null) + (ves == null), name: monthName(R.month)}; }
const startDay = R => { const t = Date.parse(R.charging_from || ""); return t ? new Date(t).toLocaleDateString("en-US", {month: "long", day: "numeric", timeZone: "America/New_York"}) : ""; };
const payRow = (l, c, src, n) => line(l, n, (c == null ? "" : `<b>${esc(cents(c))}</b>`) + pill(...FROM[src]));
const total = (l, c, n) => `<div class="mrow pg-r pnt"><span class="tt"><b>${esc(l)}</b>${n ? `<span class="sm mut">${esc(n)}</span>` : ""}</span><span class="pg-v num"><b>${esc(cents(c))}</b></span></div>`;
function moneyPage(X, sub){
  if (sub === "follow") return follow(); if (sub === "bills") return billsPage(X);
  const m = month(X); if (!m) return card("revenue", "Money", none(X.M.hs ? "The app's server hasn't reported revenue yet." : waitSay()));
  const {R, mo, A} = m, T = R.trials || {}, day = startDay(R), C = R.pro_check, neg = c => c ? -c : 0;
  let h = `<section class="card pg-c" id="revenue">${stats([
    stat("Monthly revenue", cents(R.mrr_cents), R.any ? "Before fees, yearly plans as a twelfth" : "Nobody has paid yet"),
    stat("Paying members", nf(R.paying), !R.any ? (R.charging || !day ? "Paid plans are on" : "Paid plans start " + day) : +R.paying_yearly ? nf(R.paying - R.paying_yearly) + " monthly, " + nf(R.paying_yearly) + " yearly" : +R.paying ? "All monthly" : "None right now"),
    stat("Free trials running", nf(T.running), "Not counted as paying yet"),
    stat("Trials that became paid", +T.finished ? nf(T.became_paid) + " of " + nf(T.finished) : "–", +T.finished ? share(T.became_paid, T.finished) + "% of finished trials" : "No trial has finished yet")])}</section>`;
  const wk = Array.isArray(R.week) && R.any ? "After fees: " + cents(R.week[0]) + " in the last 7 days, " + cents(R.week[1]) + " in the 7 before." : "";
  h += card("pnl", "Money in, " + m.name, lines([
    payRow("Members paid", R.any ? +mo.gross_cents || 0 : 0, "real", R.any ? "iPhone " + nf(R.paying_apple) + ", website " + nf(R.paying_web) + " paying now" : "From our own payment records"),
    R.any ? payRow("Refunds", neg(+mo.refunds_cents), "real", "") : "",
    R.any ? payRow("Apple and Stripe fees", neg(+mo.fees_cents), "est", "Apple " + R.apple_fee_pct + "%, Stripe 2.9% + 30¢") : "",
    total("Left after fees", m.net, R.any && R.all_time ? cents(R.all_time.net_cents) + " since the first payment" : "")]) + note(wk) + (+R.other_currency ? note(plural(R.other_currency, "member pays", "members pay") + " in another currency, which isn't in these totals.") : ""));
  h += card("costs", "Costs, " + m.name, lines([
    line("App AI", m.app == null ? "The app hasn't sent this month's number" : "Food logging, coach, check-ins", (m.app == null ? "" : `<b>${esc(cents(neg(m.app)))}</b>`) + pill(...FROM[m.app == null ? "miss" : "est"]), "app#app-ai"),
    line("Vesper's AI", m.ves == null ? "Vesper hasn't sent this month's number" : "The workers", (m.ves == null ? "" : `<b>${esc(cents(neg(m.ves)))}</b>`) + pill(...FROM[m.ves == null ? "miss" : "est"]), "#money"),
    ...m.have.map(x => payRow(x.name, neg(perMonth(x.b)), "typed", x.b.every === "year" ? cents(x.b.cents) + " a year, a twelfth each month" : x.what)),
    m.miss.length ? payRow("Bills with no amount yet", null, "miss", m.miss.map(x => x.name).join(", ")) : "",
    total("Left after known costs", m.left, m.gaps ? "Not profit until the missing bills are in" : "After every bill on the list")]) + (m.typed ? `<button type="button" class="btn small gap" data-go="#bills">${m.have.length ? "Change your bills" : "Type in your bills"}</button>` : ""));
  const L = [];
  if (C && +C.missing) L.push(dot("bad", plural(C.missing, "person", "people") + " paid or started a trial and " + (+C.missing === 1 ? "doesn't" : "don't") + " have Pro."));
  else if (C) L.push(dot("ok", "Everyone who paid has Pro."));
  if (+R.failed_charges) L.push(dot("warn", plural(R.failed_charges, "charge") + " failed in the last 30 days and " + (+R.failed_charges === 1 ? "hasn't" : "haven't") + " gone through since."));
  if (+R.founding_charged) L.push(dot("warn", plural(R.founding_charged, "Founding member was", "Founding members were") + " charged, though Mileset is free for them."));
  if (C && +C.extra) L.push(dot("warn", plural(C.extra, "person", "people") + " still " + (+C.extra === 1 ? "has" : "have") + " Pro after a full refund or after their plan ended."));
  h += card("money-look", "Needs a look", L.join("") + lines([
    line("Cancelled in " + m.name, +R.leaving ? plural(R.leaving, "member is", "members are") + " still paid up and won't renew" : "Renewal off, refunded or ended", `<b>${esc(nf(R.cancelled_month))}</b>`),
    line("Failed charges", R.failed_charges == null ? "Not sent to HQ yet" : "Not paid since, last 30 days", `<b>${esc(nf(R.failed_charges))}</b>`),
    line("Who to follow up with", "Names open only with your own sign-in", "", "#follow")]) + (C && C.stripe_checked ? note("Payments last compared with Stripe " + HQ.ago(C.stripe_checked) + ".") : ""));
  return h; }

// the owner's own sign-in opens these two pages
const F = {list: null, at: 0, busy: false, err: "", bad: ""}, B = {draft: {}, busy: "", err: "", saved: null};
const redraw = () => HQ.v2 && HQ.v2.redraw();
async function own(method, body){ const t = HQ.members.token();
  try { return await HQ.members.api(method, "/api/admin/hq-money", body || null, t); } catch(e){ if (e.status === 401 || e.status === 403){ F.bad = t; F.list = null; HQ.members.refuse(e); } throw e; } }
const signedIn = () => { const t = HQ.members && HQ.members.token(); return !!t && t !== F.bad; };
async function loadFollow(){ if (F.busy || F.at && Date.now() - F.at < 60e3) return; F.busy = true;
  try { F.list = (await own("GET")).follow || []; F.err = ""; } catch(e){ F.err = e.status ? plain(e.message) : "Couldn't reach Mileset. It tries again in a minute."; }
  F.at = Date.now(); F.busy = false; redraw(); }
const WHY = {failed: ["warn", "Charge failed"], cancelled: ["off", "Cancelled"], trial: ["off", "Ended the free trial"]};
function follow(){
  if (locked()) return card("follow", "Who to follow up with", none(waitSay())); if (!signedIn()) return HQ.members ? HQ.members.signIn("who to follow up with") : "";
  setTimeout(loadFollow, 0);
  return card("follow", "Who to follow up with", F.list ? (F.list.length ? lines(F.list.map(x => line(x.name || x.email, [x.name ? x.email : "", x.source === "apple" ? "iPhone app" : "Website", HQ.when(toMs(x.at))].filter(Boolean).join(" · "), pill(...(WHY[x.why] || WHY.cancelled))))) : none("Nobody right now. A failed charge or a cancellation in the last 30 days shows here."))
    : none(F.err || "Loading…")); }

const draftOf = x => B.draft[x.key] || {amt: x.b ? String(x.b.cents / 100) : "", every: x.b ? x.b.every : /apple|domain/.test(x.key) ? "year" : "month"};
function billsPage(X){ const m = month(X); if (!m || !m.typed) return card("bills", "Your bills", none(waitSay()));
  if (!signedIn()) return HQ.members ? HQ.members.signIn("your bills") : "";
  return card("bills", "Your bills", note("Type what each one costs. Type 0 if it's free, or empty the box to take it off again. They stay in HQ, and in the AI report when you copy it.") + `<div class="mrows">${m.bills.map(x => { const d = draftOf(x), was = x.b ? x.b.cents / 100 : null, dirty = B.draft[x.key] && (d.amt.trim() === "" ? was !== null : +d.amt !== was || d.every !== x.b.every);
    return `<div class="mrow pg-b" data-k="${x.key}"><span class="tt"><b>${esc(x.name)}</b><span class="sm mut">${esc(x.what)}</span></span><span class="pg-bi"><label>$<input id="ap-bill-${x.key}" data-bill="${x.key}" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${esc(d.amt)}" aria-label="${esc(x.name)}, dollars"></label>
      <button type="button" class="row-btn" data-bill-every="${x.key}" aria-label="${esc(x.name)} is billed ${d.every === "year" ? "yearly" : "monthly"}. Tap to change.">${d.every === "year" ? "a year" : "a month"}</button><button type="button" class="row-btn primary" data-bill-save="${x.key}"${dirty && !B.busy ? "" : " disabled"}>${B.busy === x.key ? "Saving…" : "Save"}</button></span></div>`; }).join("")}</div>${B.err ? `<p class="mb-err" role="alert">${esc(B.err)}</p>` : ""}`); }
const billRow = (X, key) => month(X).bills.find(x => x.key === key);
async function saveBill(key){ const X = HQ.v2.pageCtx(), x = billRow(X, key), d = draftOf(x), t = d.amt.trim().replace(/[$,\s]/g, ""); if (B.busy) return;
  if (t && !/^\d{1,5}(\.\d{1,2})?$/.test(t)){ B.err = "Type an amount like 20 or 12.99."; return redraw(); }
  B.busy = key; B.err = ""; redraw();
  try { const j = await own("POST", {key, cents: t ? Math.round(100 * t) : null, every: d.every}); HQ.S.hs.bills = j.bills; delete B.draft[key]; HQ.toast(x.name + (t ? " saved." : " taken off."), "ok"); }
  catch(e){ B.err = e.status ? plain(e.message) : "That didn't reach Mileset. Try again."; }
  B.busy = ""; redraw(); }
document.addEventListener("input", e => { const k = e.target.dataset && e.target.dataset.bill; if (!k) return; const d = draftOf(billRow(HQ.v2.pageCtx(), k)); B.draft[k] = {...d, amt: e.target.value}; B.err = ""; redraw(); });
document.addEventListener("click", e => { const q = s => e.target.closest && e.target.closest(s), ev = q("[data-bill-every]"), sv = q("[data-bill-save]"), rp = q("[data-report]"), qm = q("[data-quiet]");
  if (ev){ const k = ev.dataset.billEvery, d = draftOf(billRow(HQ.v2.pageCtx(), k)); B.draft[k] = {...d, every: d.every === "year" ? "month" : "year"}; redraw(); }
  if (sv && !sv.disabled) saveBill(sv.dataset.billSave);
  if (rp){ const b = document.getElementById("rp-btn"); if (b) b.click(); }
  if (qm && HQ.members){ HQ.members.show(qm.dataset.quiet); HQ.v2.goTo("#people"); } });

// ---------- Members ----------
/** the first-workout rate as it stood a week ago, from the app's own daily count */
function rateBefore(hs){ const H = hs.history || [], want = new Date(Date.parse(hs.now || new Date().toISOString()) - 7 * 864e5).toISOString().slice(0, 10), r = H.find(x => x[0] === want); return r && +r[1] ? share(+r[3], +r[1]) : null; }
const beforeSay = (v, tail) => v == null ? "" : nf(v) + " " + tail;
function membersPage(X){ const hs = X.M.hs; if (!hs) return card("members-empty", "Members", none(waitSay()));
  const a = hs.activation || {}, r = hs.retention || {}, w = a.within_72h || {}, st = hs.stalled_72h, tr = hs.training, wb = hs.week_before, pr = hs.problems, mem = +a.signed_up || 0;
  const step = (n, v) => { const p = share(v, mem); return `<div class="pg-f"><span>${esc(n)}</span><span class="pg-t" aria-hidden="true"><u style="width:${v ? Math.max(2, p || 0) : 0}%"></u></span><b class="num">${esc(nf(v))}</b><i class="num">${p == null ? "–" : p + "%"}</i></div>`; };
  const w72 = share(w.trained, w.eligible), w2 = share(r.week2, r.eligible), D = X.C.dailyNew(hs.history).slice(-14);
  return card("member-funnel", "From sign-up to training", step("Signed up", a.signed_up) + step("Built a plan", a.with_plan) + step("Did a first workout", a.first_workout) + stats([
      stat("First workout in 3 days", w72 == null ? "–" : w72 + "%", w.eligible ? nf(w.trained) + " of " + nf(w.eligible) + " who joined 3+ days ago" : "No one is 3 days in yet"),
      stat("Still training in week 2", w2 == null ? "–" : w2 + "%", r.eligible ? nf(r.week2) + " of " + nf(r.eligible) + " with a plan" : "No one is 14 days in yet"),
      stat("Trained this week", tr ? nf(tr.trained_7d) : "–", tr ? [beforeSay(wb && wb.trained, "the week before"), mem ? share(tr.trained_7d, mem) + "% of members" : ""].filter(Boolean).join(", ") : "Not reported yet"),
      stat("Workouts this week", tr ? nf(tr.workouts_7d) : "–", tr ? "One per member per day" : "Not reported yet")]), hs.path ? go("#path", "Where they stop") : "")
    + card("pulse", "New members by day", D.length >= 2 ? X.vchart("mem", D.map(d => ({d: d[0], v: [d[1], d[2]]})), [{cls: "s-red", label: "Joined", one: "joined", many: "joined"}, {cls: "s-sky", label: "First workout", one: "first workout"}], {span: "Last " + D.length + " days"}) : none("The day-by-day history starts filling in after a couple of nights."))
    + card("to-follow", "To follow up", lines([
      line("Quiet members", "Joined 3+ days ago, no workout yet", `<b${st && +st.total ? ' class="wn"' : ""}>${esc(st ? nf(st.total) : "–")}</b>`, "", ` data-quiet="none"`),
      line("Problem reports", "Sent from the app, still open", `<b${pr && +pr.waiting ? ' class="wn"' : ""}>${esc(pr ? nf(pr.waiting) : "–")}</b>`, "#problems")]))
    + card("everyone", "Everyone", lines([line("See every member", "Names open only with your own sign-in", "", "", ` data-quiet="all"`), line("Active today", "Who opened the app, trained or logged food", "", "", ` data-quiet="today"`)])); }

// ---------- App ----------
const WATCH = /garmin|strava|oura|whoop|wahoo|polar|suunto|apple_health|sync/i;
const JOBS = [["Emails and notifications", k => /mail|push|weekly/i.test(k) && !WATCH.test(k), "none failed today"], ["Watch and app links", k => WATCH.test(k), "none failed today"], ["Website app errors", k => /^app_error/i.test(k), "none today"]];
const BADRUN = /^(failure|timed_out|startup_failure)$/;
// App Store downloads (Boss, Dec 31): Apple's own daily count, first downloads only. A day Apple hasn't sent is left out, never shown as zero.
const DLERR = {key: "Apple refused HQ's key. Check the key and its role in App Store Connect.", vendor: "Apple refused the vendor number. Check it in App Store Connect.", layout: "Apple changed its report, so HQ can't read it. This needs a fix.", apple: "Apple didn't answer the last time HQ asked. HQ asks again every hour."};
// The public launch. 1.0 was in the App Store from Dec 30, so the days before this are counted apart (Boss, Jan 1).
const LAUNCHED = "2027-01-01";
function downloadsCard(dl){ if (!dl || !dl.on) return "";
  const D = dl.days || [], last = D[D.length - 1], err = dl.err ? note(DLERR[dl.err] || DLERR.apple) : "";
  if (!last) return card("downloads", "App Store downloads", err || none("Connected. Apple hasn't sent the first day yet."));
  const dd = x => new Date(x + "T12:00:00Z").toLocaleDateString("en-US", {timeZone: "UTC", month: "short", day: "numeric"}), back = n => new Date(Date.parse(last[0] + "T12:00:00Z") - n * 864e5).toISOString().slice(0, 10);
  const wk = (a, b) => D.filter(d => d[0] > back(a) && d[0] <= back(b)), sum = L => L.reduce((t, d) => t + d[1], 0), now7 = wk(7, 0), was = wk(14, 7), by = new Map(D), pre = D.filter(d => d[0] < LAUNCHED), aft = D.filter(d => d[0] >= LAUNCHED);
  // One column a day: its count, its bar, its date under it. The last 10 days, so a count and a date fit on a phone. A day Apple hasn't sent is a dashed box, never a zero.
  const on = (x, k) => new Date(Date.parse(x + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10), yest = on(new Date().toLocaleDateString("en-CA", {timeZone: "America/Los_Angeles"}), -1), end = yest > last[0] ? yest : last[0];
  const from = D[0][0] > on(end, -9) ? D[0][0] : on(end, -9), show = []; for (let d = from; d <= end; d = on(d, 1)) show.push(d);
  const top = Math.max(1, ...show.map(d => by.get(d) || 0)), gaps = show.filter(d => !by.has(d)).length;
  const bars = show.map((day, i) => { const has = by.has(day), v = by.get(day), m = dd(day).split(" ");
    return `<li class="${has ? "" : "no"}" aria-label="${esc(dd(day))}: ${has ? esc(nf(v)) : "not sent by Apple yet"}"><b class="num">${has ? esc(v < 1000 ? nf(v) : v < 9950 ? (v / 1000).toFixed(1) + "K" : Math.round(v / 1000) + "K") : "?"}</b><i style="height:${has ? (v ? Math.max(4, Math.round(98 * v / top)) : 0) : 30}px"></i><span>${show.length < 7 ? esc(dd(day)) : (i === 0 || m[1] === "1" ? esc(m[0]) : "&nbsp;") + "<br>" + esc(m[1])}</span></li>`; }).join("");
  return card("downloads", "App Store downloads", stats([stat(dd(last[0]), nf(last[1]), "Newest day from Apple"), stat("Last 7 days", nf(sum(now7)), now7.length < 7 ? plural(now7.length, "day") + " so far" : was.length === 7 ? nf(sum(was)) + " the 7 days before" : ""), stat("Since launch", aft.length ? nf(sum(aft)) : "Not yet", nf(sum(pre)) + " before Jan 1" + (dl.missing ? ", " + plural(dl.missing, "day") + " missing" : ""))], 3) +
    `<ol class="pg-dl${show.length < 7 ? "" : " many"}" aria-label="First downloads each day">${bars}</ol>` + (gaps ? note("? means Apple hasn't sent that day yet.") : "") +
    note("First downloads only. Updates and people getting it again aren't counted. Apple sends each day's count the next morning, counted on California days, so App Store Connect's Analytics page can differ a little.") + err); }
function appPage(X){ const hs = X.M.hs, sv = hs && hs.server, ev = (sv && sv.events_24h) || [], A = hs && hs.app_ai, st = hs && hs.store, S = HQ.S;
  const at = sv && Date.parse(sv.cron_last_ok || ""), age = at ? Date.now() - at : null, err = ev.filter(e => e.kind === "server_error").reduce((t, e) => t + (+e.failed || 0), 0);
  // the sign-up test runs once a day, so it is asked for by name: it is rarely among the 30 newest runs
  const run = (window.HQ_SIGNUP_TEST && HQ_SIGNUP_TEST.last && HQ_SIGNUP_TEST.last()) || (S.runs || []).filter(r => /sign-?up/i.test(r.name || "")).sort((a, b) => toMs(b.at) - toMs(a.at))[0], broke = HQ.home.broken(X.C);
  const row = (n, t, h, say, to) => line(n, t, pill(h, say), to || "#server"), ok = "Fine";
  const jobs = JOBS.map(([n, is, clean]) => { const L = ev.filter(e => is(e.kind || "") && +e.failed > 0), f = L.reduce((t, e) => t + +e.failed, 0), now = L.some(e => e.working !== true);
    return row(n, !sv ? "Not reported yet" : f ? nf(f) + " failed in 24 hours" + (now ? "" : ", working again since") : clean.charAt(0).toUpperCase() + clean.slice(1), !sv ? "off" : f && now ? "warn" : "ok", !sv ? "Unknown" : f && now ? "Look" : ok); });
  const dlCard = downloadsCard(hs && hs.downloads), dlOn = hs && hs.downloads && hs.downloads.on;
  let h = dlCard + card("app-now", "Working right now", !hs ? none(waitSay()) : lines([
    row("Server", age == null ? "Not reported yet" : (err ? plural(err, "error") + " in 24 hours, " : "No errors, ") + "last job " + HQ.ago(at), age == null ? "off" : age > 45 * 60e3 ? "bad" : err ? "warn" : "ok", age == null ? "Unknown" : age > 45 * 60e3 ? "Late" : err ? "Look" : ok),
    row("Sign-up test", run ? (run.st === "success" ? "Passed " : BADRUN.test(run.st) ? "Failed " : "Ran ") + HQ.ago(run.at) : "No recent run", run ? run.st === "success" ? "ok" : BADRUN.test(run.st) ? "bad" : "warn" : "off", run ? run.st === "success" ? ok : BADRUN.test(run.st) ? "Broken" : "Look" : "Unknown"),
    ...jobs, broke.length ? row("Anything broken", cut(broke[0].title, 60) + (broke.length > 1 ? " and " + (broke.length - 1) + " more" : ""), broke[0].h, nf(broke.length), "overview#incidents") : row("Anything broken", "Workers, tests and server jobs", "ok", "Nothing", "overview#incidents")]));
  if (A && A.since){ const p = A.cap_usd ? 100 * A.today_usd / A.cap_usd : 0, sm = v => +v > 0 && +v < .005 ? "under $0.01" : money(v);
    h += card("ai-today", "App AI today", stats([stat("Spent today", sm(A.today_usd), "Of the " + money(A.cap_usd) + " daily limit", p >= 100 ? "bad" : p >= 80 ? "warn" : ""), stat("This month", sm(A.month_usd), "Our own estimate")]) + `<div class="meter" data-h="${p >= 100 ? "bad" : p >= 80 ? "warn" : "ok"}"><u style="width:${Math.max(p ? 1 : 0, Math.min(100, p))}%"></u></div>`, go("app#app-ai", "What it went to")); }
  const rv = st && st.reviews;
  if (st && st.live) h += card("app-store", "App Store", stats([
      stat("Rating", st.ratings ? (Math.round(10 * st.rating) / 10).toFixed(1) : "–", st.ratings ? plural(st.ratings, "rating") + ", US" : "No ratings yet, US"), stat("New reviews", rv ? nf(rv.week) : "–", rv ? "Last 7 days, US" : "Apple's list couldn't be read")]) +
      (rv && rv.latest.length ? lines(rv.latest.map(x => line(x.stars + " of 5: " + (x.title || "No title"), cut(x.text, 160)))) : "") + note("Version " + st.version + " is in the store. Read " + HQ.ago(st.at) + "."));
  const L = (X.M.m && X.M.m.shipped) || [];
  h += card("went-live", "Went live lately", L.length ? lines(L.slice(0, 4).map(p => line(plain(p.t), p.m ? HQ.when(toMs(p.m)) : "", "", "#app-shipped"))) : none(locked() ? "Unlock HQ to see what went live." : "Nothing has gone live recently."), L.length > 4 ? go("#app-shipped", "All") : "");
  return h + card("not-sent", "Not sent to HQ yet", none((dlOn ? "iPhone crashes are" : "App Store downloads aren't connected to HQ yet, and iPhone crashes are") + " only in App Store Connect." + (st && st.live ? "" : st ? " Ratings and reviews show here once Mileset is in the App Store." : " Ratings and reviews haven't been read yet.") + " HQ says so instead of showing a zero.")); }

// ---------- Growth ----------
function growthPage(X){ const hs = X.M.hs, V = hs && hs.visits, soc = X.M.P && X.M.P.soc, L = hs ? X.C.srcGroups(hs.sources).filter(r => r.signed_up) : [];
  const top = L.slice(0, 6), rest = L.slice(6).reduce((m, r) => ({name: "Everything else", signed_up: m.signed_up + r.signed_up, trained: m.trained + r.trained}), {signed_up: 0, trained: 0}); if (rest.signed_up) top.push(rest);
  const mx = Math.max(1, ...top.map(r => r.signed_up));
  let h = card("from", "Where members come from", !hs ? none(waitSay()) : top.length ? `<div class="pg-lg" aria-hidden="true"><span><i class="s-red"></i>Signed up</span><span><i class="s-sky"></i>First workout</span></div>` + top.map(r => `<div class="pg-g"><span>${esc(r.name)}</span><b class="num">${esc(nf(r.signed_up))}<i>${esc(nf(r.trained))} trained</i></b><span class="pg-t" aria-hidden="true"><u style="width:${Math.max(2, 100 * r.signed_up / mx)}%"></u><u class="g" style="width:${r.trained ? Math.max(2, 100 * r.trained / mx) : 0}%"></u></span></div>`).join("") : none("No sign-ups yet."), L.length ? go("#sources", "Every link") : "");
  const days = (V && V.visitor_days) || [], prev = days.length > 7 ? days.slice(0, -7).slice(-7).reduce((t, d) => t + (+d[1] || 0), 0) : null, FL = ((soc && soc.fol) || []).filter(r => r[1] != null), last = FL[FL.length - 1];
  const wkAgo = last && FL.filter(r => Date.parse(r[0]) <= Date.parse(last[0]) - 7 * 864e5).pop(), dF = wkAgo ? last[1] - wkAgo[1] : null, ig = soc && soc.ig && soc.ig.followers != null ? soc.ig.followers : last && last[1];
  const g = HQ.home.seoLine(X.C), ad = HQ.home.adsLine(X.C), K = X.M.h2.ads && X.M.h2.ads.card, on = K && Array.isArray(K.campaigns) ? K.campaigns.filter(c => c.status === "active").length : null;
  h += card("growth-week", "This week", stats([
    stat("Website visitors", V && V.real_visitors_7d != null ? nf(V.real_visitors_7d) : "–", V ? (prev == null ? "Real people, once a day" : nf(prev) + " the 7 days before") : "Not reported yet"),
    stat("Google clicks", g.big, g.sub.replace(/^this week · /, "")),
    stat("Instagram followers", nf(ig), ig == null ? "Not reported yet" : dF == null ? "Read a few times a day" : (dF >= 0 ? "+" : "−") + nf(Math.abs(dF)) + " in 7 days"),
    stat("Meta ads", on == null ? ad.big : on ? "On" : "Off", on == null ? ad.sub : on ? plural(on, "campaign") + " running, " + ad.big + " in all" : ad.big + " spent in all")]));
  h += postsCard(X);
  return h + card("lists", "Lists", lines([line("Emails", "What went out and what goes out next", "", "#growth-emails"), line("Creators and clubs", "Who to reach, and sign-ups from each one", "", "#leads"), line("Social posts", "Every post and story, and the followers", "", "#posts"),
    line("Google search", "Which searches find Mileset", "", "growth#search"), line("Ads", "Spend, clicks and sign-ups", "", "#adscard")])); }

// ---------- Posts, with the ad's numbers under them (Boss, Jan 1: "update the hq to show the posts and the ad stats with it") ----------
// Posts and stories: Vesper's Instagram read (soc). Ads: its read of ad account ...7489 (hq2.ads). Read-only, and a number nobody sent is said, never 0.
// Our ads are copies, so Meta doesn't say which post one came from. Boosted posts are matched by their caption; a cut of a post's video is listed here.
const AD_OF = {launch_video_ad: ["DhpALXmh2Xh", "A 35-second cut of this video"]};
const PIC = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, IGL = /^https:\/\/(www\.)?instagram\.com\//, flat = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const etAt = t => new Date(toMs(t)).toLocaleString("en-US", {timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}) + " ET";
function postList(X){ const soc = (X.M.P && X.M.P.soc) || {}, ig = soc.ig || {}, A = X.M.h2.ads || {}, C = A.card && A.card.mode === "live" ? A.card : null, src = X.M.hs && X.M.hs.sources, out = new Map((A.outside || []).map(a => [String(a.id), a])), pics = ig.ad_pics || {};
  const rows = [...(ig.posts || []).map(p => ({...p, ads: []})), ...(ig.stories || []).map(p => ({...p, kind: "Story", ads: []}))], free = [];
  for (const c of (C && C.campaigns) || []) for (const a of c.ads || []){ const on = a.status === "active", L = a.life || {}; if (!on && !(L.spend > 0)) continue;
    const o = out.get(String(a.id)), tag = a.src || "", fixed = AD_OF[tag], boost = /^instagram post: (.{12,}?)(\.\.\.|…)?$/i.exec(a.name || "");
    const ad = {id: String(a.id), name: a.name || "Ad", on, end: c.end, ran: L.impressions > 0, spend: L.spend, reach: L.reach, clicks: L.link_clicks, follows: o && o.total && o.total.follows != null ? o.total.follows : null,
      signups: !tag ? null : src ? +((src[tag] || {}).signed_up) || 0 : a.signups, tag, pic: pics[a.id] || ""};
    const p = rows.find(r => fixed ? String(r.url || "").includes("/" + fixed[0] + "/") : boost && flat(r.cap).startsWith(flat(boost[1])));
    if (p) p.ads.push({...ad, how: fixed ? fixed[1] : "This post, boosted"}); else free.push({kind: "Ad", t: "", cap: ad.name.replace(/[,(\s]*\b(tagged )?[a-z0-9]+(_[a-z0-9]+)+\)?\s*$/i, ""), pic: ad.pic, ads: [ad], alone: 1}); }
  const on = r => r.ads.some(a => a.on) ? 1 : 0, L = rows.concat(free.filter(on)).sort((a, b) => on(b) - on(a) || (toMs(b.t) || 0) - (toMs(a.t) || 0));
  return {L, old: free.filter(r => !on(r)), at: ig.read || soc.at, every: soc.every_h || 6, adsAt: C && C.at, adsErr: !A.card ? "Vesper hasn't sent the ad numbers yet." : !C ? "The ads aren't connected, so their numbers can't be shown." : C.error ? "The last read of the ads failed, so these are the numbers from before." : "", err: ig.err, stories: Array.isArray(ig.stories), read: !!ig.posts}; }
const cell = (v, l) => `<span><b class="num">${esc(v)}</b> ${esc(l)}</span>`;
function adBox(a){ const n = (v, no) => v == null ? no || "Not sent" : nf(v), over = a.end && toMs(a.end) < Date.now();
  return `<div class="po-ad"><p><span class="pill" data-h="${a.on ? "ok" : "off"}">${a.on ? "Ad running" : "Ad off"}</span> <span>${esc([a.how, a.end ? (over ? "ended " : "ends ") + etAt(a.end) : "no end date"].filter(Boolean).join(", ").replace(/^./, c => c.toUpperCase()))}</span></p>`
    + (a.ran ? `<div class="po-n">${cell(a.spend == null ? "Not sent" : cents(Math.round(a.spend * 100)), "spent")}${cell(n(a.reach), "people reached")}${cell(n(a.clicks), +a.clicks === 1 ? "link click" : "link clicks")}${cell(n(a.follows), +a.follows === 1 ? "follow" : "follows")}${cell(n(a.signups, a.tag ? "Not sent" : "No link tag"), +a.signups === 1 ? "web sign-up" : "web sign-ups")}</div>` : none("Just started. Meta has no numbers for it yet.")) + `</div>`; }
function postRow(r){ const N = [], put = (v, one, many) => v != null && N.push(cell(nf(v), +v === 1 ? one : many || one + "s")); if (!r.alone){ put(r.reach, "person reached", "people reached"); put(r.views, "view"); if (r.kind === "Story") put(r.replies, "reply", "replies"); else { put(r.likes, "like"); put(r.comments, "comment"); } put(r.saves, "save"); put(r.shares, "share"); }
  const pic = PIC.test(r.pic || "") ? `<img src="${r.pic}" alt="" width="60" height="75">` : `<span class="po-x">No picture yet</span>`, url = IGL.test(r.url || "") && !(r.kind === "Story" && Date.now() - toMs(r.t) > 864e5) ? r.url : "";
  return `<article class="po"><div class="po-p">${pic}</div><div class="po-b"><p class="po-k">${esc(r.alone ? "Ad only, not a post" : r.kind + ", " + etAt(r.t))}${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open</a>` : ""}</p>${r.cap || r.kind !== "Story" ? `<b class="po-c">${esc(cut(r.cap || "No caption", 80))}</b>` : ""}`
    + (r.alone ? "" : N.length ? `<div class="po-n">${N.join("")}</div>` : none(r.kind === "Story" ? "No numbers for this story yet." : "No numbers yet.")) + r.ads.map(adBox).join("") + `</div></article>`; }
/** Growth shows the first few; the Social posts page shows all of them */
function postsCard(X, all){ const P = postList(X), L = all ? P.L : P.L.slice(0, 3);
  const fresh = [P.at ? "Posts read " + etAt(P.at) + ", " + (P.every > 1 ? "every " + P.every + " hours" : "every hour") + "." : "", P.adsAt ? "Ads read " + etAt(P.adsAt) + ", every hour (follows every 3 hours)." : ""].filter(Boolean).join(" ");
  return card("posts", "Posts and ads", (L.length ? L.map(postRow).join("") : none(locked() ? waitSay() : "Vesper hasn't sent the posts yet.")) + note(fresh) + note(P.adsErr) + note(P.err ? "The last read of Instagram failed, so these are the numbers from before." : "")
    + (all && P.read && !P.stories ? note("Stories aren't sent to HQ yet.") : "") + (L.some(r => r.ads.length) ? note("Web sign-ups come from the ad's own link. Someone who gets the iPhone app from the App Store can't be traced back to an ad.") : "")
    + (all && P.old.length ? `<details class="fold" data-open="posts-old"${X.C.isOpen("posts-old") ? " open" : ""}><summary><h3>${esc(plural(P.old.length, "older ad"))}</h3></summary>${P.old.map(postRow).join("")}</details>` : ""), all ? "" : P.L.length > L.length ? go("#posts", "All " + P.L.length) : ""); }

// ---------- Behind the scenes ----------
const DSTH = {stuck: "bad", warn: "warn", work: "ok"};
/** the server's daily look over HQ (vesper/jobs_hq.py, every morning at 7): what's broken and who has it, and what is old */
const daily = X => { const d = X.M.P && X.M.P.chk; return d && Array.isArray(d.problems) ? d : null; };
const dailyOld = d => Date.now() - toMs(d.at) > 26 * 36e5;
function dailyCard(X){ const d = daily(X); if (!d) return card("daily", "Daily check", none(locked() ? "Unlock HQ to see the daily check." : "The daily check hasn't run yet. It looks over HQ every morning at 7."));
  const W = d.waiting || [], clear = !d.problems.length && !W.length && !+d.gaps && !dailyOld(d);
  return card("daily", "Daily check", note("Looked over HQ " + X.C.ago(toMs(d.at)) + ".") + (dailyOld(d) ? dot("warn", "It missed this morning's look.") : "") + (clear ? dot("ok", "Nothing broken, nothing old.") : "")
    + lines([...d.problems.map(r => line(r[0], r[1] && toMs(r[1]) ? "Started " + X.C.ago(toMs(r[1])) : "", pill(r[2] && r[2] !== "No fix yet" ? "brand" : "warn", r[2] || "Nobody on it yet"))),
      W.length ? line("Waiting for your OK for days", W.join(", "), nf(W.length), "approvals") : "", +d.google ? line("Google", "What could be better", plural(d.google, "suggestion"), "growth#search") : ""])
    + (+d.gaps ? note(plural(d.gaps, "list") + " couldn't be read, so this may not be everything.") : "")); }
function behindPage(X){ const team = X.C.desks.filter(d => d.room === "team" && d.name && !/paused|retired/.test(d.st)), rank = d => ({stuck: 0, warn: 1, work: 2})[d.st] ?? 3, exps = (X.M.m.x && X.M.m.x.exps) || [], n = exps.filter(e => e[1] === "running").length;
  return dailyCard(X) + `<section class="card pg-c" id="beats-card"><header class="pg-h"><h2>Vesper and computers</h2></header><div id="beats" role="list" aria-label="Live heartbeat">${X.M.beats.map(b => X.beat(b)).join("")}</div></section>`
    + card("workers", "Workers", (team.length ? "" : none(locked() ? "Unlock HQ to see the workers." : "No worker has reported yet.")) + lines([...team.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, 4).map(d => line(d.name, cut(plain(d.line || d.job || ""), 90), pill(DSTH[d.st] || "off", d.label), "#team-ops")),
      line("All workers", "What each one is doing and its next run", team.length ? nf(team.length) : "", "#team-ops"), line("Scores and experiments", n ? plural(n, "experiment") + " running" : "How each worker is doing", "", "#score"), line("How much the workers run", "Runs and minutes, last 7 days", "", "#usage")]))
    + card("settings", "Settings", lines([line("Passcode and keys", "Used when you approve", "", "#passcode"), line("Vesper's AI budget", "Today and this month against your limits", "", "#money"), line("Computers and lights", "Send a job, and what you sent lately", "", "#devices"),
      line("AI report", "Copy every number for another AI", "", "", " data-report"), line("What HQ can't see", "Numbers nobody sends yet", "", "#missing"), line("Activity log", "Messages from Vesper and everything that happened", "", "#history")])); }

// ---------- Home ----------
/** Everything that needs a look, worst first: today's numbers (launch.js), HQ's alerts (v2.js) and what's broken (home.js) */
function lookAll(X){ const T = HQ.launch ? HQ.launch.looks() : null, L = (T || []).map(([h, t]) => ({h, t, to: "overview#launch"}));
  for (const a of X.M.alerts || []) if (!a.inc && (a.h === "bad" || a.h === "warn")) L.push({h: a.h, t: a.text, to: "overview#incidents", alert: 1});
  for (const n of HQ.v2.urgent()) L.push({h: "bad", t: "Vesper: " + cut(n.text, 120), to: "#inbox"});     // counts as delivered once HQ reads it, so Home has to say it
  for (const b of HQ.home.broken(X.C)) L.push({h: b.h, t: b.title + (/^Check failed$/.test(b.state) ? " didn't pass." : ": " + b.state.charAt(0).toLowerCase() + b.state.slice(1) + "."), to: "overview#incidents"});
  const dc = daily(X); if (dc && dailyOld(dc)) L.push({h: "warn", t: "The daily check missed this morning's look.", to: "#daily"});
  for (const r of dc ? dc.problems : []) if (r[2] !== "No fix yet") L.push({h: "warn", t: r[0] + (r[2] ? ": " + r[2].charAt(0).toLowerCase() + r[2].slice(1) + "." : "."), to: "#daily"});      // "No fix yet" is an incident, already on the list
  return {ready: !!T, L: L.sort((a, b) => (a.h === "bad" ? 0 : 1) - (b.h === "bad" ? 0 : 1))}; }
/** the same list in full, on the page Home's line opens; what's broken has its own table under it */
function lookList(X){ const L = lookAll(X).L.filter(x => x.to !== "overview#incidents" || x.alert); return L.length ? `<div class="hall">${L.map(x => { const at = x.to !== "overview#incidents" ? x.to : ""; return at ? `<button type="button" class="td-l pg-l" data-h="${x.h}" data-go="${at}"><i aria-hidden="true"></i><span>${esc(x.t)}</span></button>` : dot(x.h, x.t); }).join("")}</div>` : ""; }
function homePage(X){ const hs = X.M.hs, A = hs && hs.active_today, m = month(X), a = (hs && hs.activation) || {}, su = (hs && hs.signups) || {}, tr = hs && hs.training, wb = hs && hs.week_before, mem = +a.signed_up || 0;
  const K = lookAll(X), P = HQ.launch ? HQ.launch.today() : null, y = P && P.yesterday, w = K.L[0], more = K.L.length - 1;
  const say = w ? `<button type="button" class="td-l pg-l" data-h="${w.h}" data-go="${more > 0 ? "overview#incidents" : w.to}"><i aria-hidden="true"></i><span>${esc(w.t)}${more ? " And " + more + " more." : ""}</span></button>` : locked() ? none(waitSay()) : K.ready ? dot("ok", "All is well. Nothing needs a look.") : dot("off", "Checking…");
  let h = `<section class="card pg-c" id="hlook" aria-label="Needs a look"><header class="pg-h"><h2>Needs a look</h2>${go("overview#launch", "See today")}</header>${say}${P ? stats([stat("Sign-ups today", nf(P.signups), y ? nf(y.by_now) + " by this time yesterday" : ""), stat("First workouts", nf(P.workout), "From today's sign-ups")]) : ""}</section>`;
  h += HQ.home.vNeeds(X.C);
  if (m) h += card("hmoney", "Money, " + m.name, stats([
    stat("Left after fees", cents(m.net), m.R.any || +m.R.trials.running ? nf(m.R.paying) + " paying, " + nf(m.R.trials.running) + " on a free trial" : startDay(m.R) && !m.R.charging ? "Paid plans start " + startDay(m.R) : "Nobody has paid yet"),
    stat("Known costs", cents(m.cost), m.gaps ? plural(m.gaps, "bill has", "bills have") + " no amount yet" : "Every bill is in")]) + note(m.R.any && Array.isArray(m.R.week) ? "After fees: " + cents(m.R.week[0]) + " in the last 7 days, " + cents(m.R.week[1]) + " in the 7 before." : ""), go("money", "Money"));
  const fw = share(a.first_workout, mem), fb = hs ? rateBefore(hs) : null;
  h += card("hkpi", "Members", !hs ? none(waitSay()) : stats([
    stat("Members", nf(a.signed_up), su.d7 != null ? "+" + nf(su.d7) + " this week" + (wb ? ", +" + nf(wb.joined) + " the week before" : "") : ""),
    stat("Trained this week", tr ? nf(tr.trained_7d) : "–", !tr ? "Not reported yet" : wb ? nf(wb.trained) + " the week before" : share(tr.trained_7d, mem) + "% of members"),
    stat("First workout rate", fw == null ? "–" : fw + "%", fb == null ? nf(a.first_workout) + " of " + nf(mem) : fb + "% a week ago")], 3), go("members", "Members"));
  if (A) h += `<section class="card pg-c" id="htoday" aria-label="Today so far"><header class="pg-h"><h2>Today so far</h2>${`<button type="button" class="pgo" data-quiet="today">See who${CHEV}</button>`}</header><div class="td-r">${HQ.home.today3(A)}</div>${note(HQ.home.sinceLine(A))}</section>`;
  return `<div id="home">${h}</div>`; }

HQ.pages = {lookList, home: homePage, money: moneyPage, members: membersPage, app: appPage, growth: growthPage, posts: X => postsCard(X, true), behind: behindPage, month};
})();
