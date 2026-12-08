"use strict";
/* HQ home (Dec 1, Matthew: "I want a home page that shows all the important things on one screen"). The first thing HQ
   shows: one sentence on how things stand, the member course from visit to week 2, what needs him, how the growth
   workers are scoring, what happened today, the channels, and spend and plan usage. Every panel opens the tab with the
   full detail. Read-only: nothing here sends, spends or approves. Approving stays on the Approvals tab with his passcode.
   Data comes from v2.js (HQ.v2.homeCtx), so the numbers match the rest of HQ exactly. */
(() => {
const {S, plain, money} = HQ;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const cut = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const toMs = t => t == null || t === "" ? NaN : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
const nf = n => n == null || n === "" || !isFinite(+n) ? "–" : Math.round(+n).toLocaleString();
const pc = (a, b) => b > 0 && a != null ? Math.round(100 * a / b) : null;
const plural = (n, one, many) => nf(n) + " " + (+n === 1 ? one : many || one + "s");
const clock = ms => new Date(ms).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
const tidy = s => plain(String(s || "").replace(/^[^A-Za-z0-9#$"(]+/u, "").replace(/^Claude Code:\s*/i, "").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "a member").replace(/_/g, " "));
const WHO = {duet: "Duet", vesper: "Vesper", stark: "Stark", mac: "Mac", hq: "HQ", gate: "Ship gate", app: "The app"};
const who = id => WHO[id] || (HQ.ROLE && HQ.ROLE[id]) || String(id || "").replace(/[-_]/g, " ").replace(/^\w/, c => c.toUpperCase());
const BAD = /\b(fail(ed|ure)?|error|crash(ed)?|stuck|didn'?t (finish|run)|timed out)\b/i;

// a panel: its title opens the tab that has the full detail
const panel = (id, title, go, goLabel, body, cls) => `<section class="hpan${cls ? " " + cls : ""}" id="${id}" aria-label="${esc(title)}"><header class="hph"><h2>${esc(title)}</h2>${go ? `<button type="button" class="hgo" data-go="${esc(go)}">${esc(goLabel)}</button>` : ""}</header>${body}</section>`;
const none = t => `<p class="h0">${esc(t)}</p>`;

// ---------- 1. the core: what needs him, ringed by spend, workers on target and Founding spots ----------
// Dec 2, Matthew: "a bit more interactive and cooler looking like Jarvis". The core is the one loud thing on the page.
// Dec 7 (Matthew: "Needs you" said something needed him while his Approvals list was empty): Needs you is exactly the
// Approvals list, the same list read_waiting returns, and nothing else. Changes he already approved that are queued or
// re-testing, the ship gate's own list and job alarms are status, not asks: they show in the Ship gate box below as
// "Approved, going live". Only before the Approvals tab exists (an older Vesper) does the old Ship Gate list stand in.
const WKIND = {install: "Vesper upgrade", ship: "App change", golive: "Goes live when you approve", card: "Vesper is asking"};
function needs(C){ const L = [];
  if (C.waiting){ for (const it of C.waiting) L.push({kind: WKIND[it.kind] || "Vesper is asking", title: plain(it.title) || String(it.title || it.what || ""), n: it.n, go: "approvals"});
    return {L, n: L.length}; }
  if (C.apvLive){ for (const it of C.apvW || []) L.push({kind: WKIND[it.kind] || "Vesper is asking", title: "", n: it.n, go: "approvals"});   // the heartbeat's short list until the full one loads
    return {L, n: Math.max(L.length, C.apvN || 0)}; }
  for (const it of C.gate || []) L.push({kind: {pr: "App change", upgrade: "Vesper upgrade", email: "Founder email", spend: "Spend", server: "Server change", ask: "Decision"}[it.kind] || "Decision", title: it.title, n: it.n, go: "overview#gate"});
  return {L, n: L.length}; }
const RING = [{k: "spend", r: 100, c: "amber"}, {k: "team", r: 84, c: "sky"}, {k: "found", r: 68, c: "pink"}];
function rings(C, W){ const M = C.M, f = M.hs && M.hs.founding || {}, on = W ? W.filter(w => w.tgt && w.r != null && w.r >= w.tgt).length : null;
  return {
    spend: {p: M.spPct, l: "Spend today", v: M.sp.known ? money(M.sp.today) + " of " + money(M.spCap) : "Not reported yet", go: "growth#usage"},
    team: {p: W && W.some(w => w.tgt) ? pc(on, W.filter(w => w.tgt).length) : null, l: "Workers on target", v: W && W.some(w => w.tgt) ? nf(on) + " of " + nf(W.filter(w => w.tgt).length) : "No targets yet", go: "office"},
    found: {p: f.max ? pc(f.claimed, f.max) : null, l: "Founding spots", v: f.max ? nf(f.claimed) + " of " + nf(f.max) + " claimed" : "Not reported yet", go: "overview#founding"}}; }
function vCore(C, N, W){ const M = C.M, R = rings(C, W), urgent = M.alerts.filter(a => a.h === "bad").length;
  const arc = (x, d) => { const len = 2 * Math.PI * x.r, p = R[x.k].p == null ? 0 : Math.max(0, Math.min(100, R[x.k].p));
    return `<g class="hring" data-r="${x.k}" data-c="${x.c}"><circle class="htrk" r="${x.r}"/><circle class="harc" r="${x.r}" stroke-dasharray="${(len * p / 100).toFixed(1)} ${len.toFixed(1)}" style="--len:${len.toFixed(1)};--d:${d}ms"/></g>`; };
  const svg = `<svg class="hrx" viewBox="-120 -120 240 240" aria-hidden="true">
      <circle class="hspin hs1" r="114"/><circle class="hspin hs2" r="60"/>${RING.map((x, i) => arc(x, 200 + i * 140)).join("")}
      <circle class="hcore" r="51"/><circle class="hcore2" r="51"/></svg>`;
  const first = N.n ? plural(N.n, "thing needs", "things need") + " you." : "Nothing needs you.";
  const al = urgent ? plural(urgent, "urgent note") + " above. " : "";
  const sub = al + (/^Nothing is broken\./.test(C.blockers) ? "Nothing is broken, and the latest checks on the live app passed." : C.blockers);
  return `<section class="hcorew" id="hcore" aria-label="How things stand"${hiKey ? ` data-hi="${hiKey}"` : ""}>
    <button type="button" class="hreact${N.n ? " on" : ""}" data-go="approvals" aria-label="${esc(first + " Open Approvals")}">${svg}<span class="hcn"><b class="hbig" data-n="${esc(N.n)}">${esc(N.n)}</b><span>${N.n ? "need you" : "all clear"}</span></span></button>
    <div class="hcorer"><p class="hclk"><i class="hlive" aria-hidden="true"></i>Live <time id="hclock" data-live></time></p>
      <p class="hsay">${esc(first)}</p><p class="hsub">${esc(sub)}</p>
      <ul class="hlegend">${RING.map(x => `<li><button type="button" class="hleg" data-c="${x.c}" data-r="${x.k}" data-go="${R[x.k].go}"><i aria-hidden="true"></i><span class="hl">${esc(R[x.k].l)}</span><b>${esc(R[x.k].v)}</b></button></li>`).join("")}</ul></div></section>`; }

// ---------- 2. the course: from a visit to still training in week 2, tap a stage for its read-out ----------
function spark(rows){ if (!rows || rows.length < 2 || new Set(rows.map(r => r[1])).size < 2) return "";
  const v = rows.map(r => r[1]), mx = Math.max(1, ...v), w = 120, h = 26, step = w / (v.length - 1);
  const pts = v.map((x, i) => (i * step).toFixed(1) + "," + (h - 2 - (x / mx) * (h - 4)).toFixed(1)).join(" ");
  return `<svg class="hspark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg>`; }
let sel = "first", lastStages = [], hiKey = "";
function stages(C){ const hs = C.M.hs, a = hs.activation || {}, r = hs.retention || {}, V = hs.visits || {}, su = hs.signups || {}, f = hs.founding || {};
  const vis = V.site_7d != null || V.app_7d != null ? (+V.site_7d || 0) + (+V.app_7d || 0) : null, D = C.dailyNew(hs.history).slice(-14);
  const wk2 = r.eligible ? pc(r.week2, r.eligible) : null, mem = +a.signed_up || 0, st = hs.stalled_72h ? +hs.stalled_72h.total || 0 : null;
  const ofM = (x, what) => mem && x != null ? `${nf(x)} of ${plural(mem, "member")} ${what} (${pc(x, mem)}%). ${nf(mem - x)} still haven't.` : "Waiting for the live numbers.";
  const wkJoin = su.d7 != null && vis ? ` About ${(100 * su.d7 / vis).toFixed(1)}% of this week's visits turned into a sign-up.` : "";
  return [
    {k: "vis", c: "sky", big: nf(vis), l: "Visits", s: "last 7 days", note: V.site_7d != null ? nf(V.site_7d) + " site · " + nf(V.app_7d) + " app" : "",
      say: vis == null ? "Visits arrive with the next update." : `${plural(vis, "visit")} in the last 7 days: ${nf(V.site_7d)} to the website and ${nf(V.app_7d)} in the app.`},
    {k: "join", c: "red", big: nf(a.signed_up), l: "Joined", s: su.d7 != null ? "+" + nf(su.d7) + " this week" : "members", note: f.max ? nf(f.claimed) + " of " + nf(f.max) + " Founding spots" : "", spark: spark(D),
      say: `${plural(a.signed_up, "member")} so far${su.d7 != null ? ", " + nf(su.d7) + " of them this week" : ""}.${wkJoin}`},
    {k: "plan", c: "amber", big: nf(a.with_plan), l: "Made a plan", s: mem && a.with_plan != null ? pc(a.with_plan, mem) + "% of members" : "", say: ofM(a.with_plan, "made a plan")},
    {k: "first", c: "cyan", big: nf(a.first_workout), l: "First workout", s: mem && a.first_workout != null ? pc(a.first_workout, mem) + "% of members" : "", note: st != null ? nf(st) + " joined 3+ days ago, not yet" : "",
      say: ofM(a.first_workout, "did a first workout") + (st ? ` ${plural(st, "member")} joined 3+ days ago and ${st === 1 ? "hasn't" : "haven't"} trained yet.` : "") +
        // Dec 7: one true workout count (docs/metrics.md): any check-off, lift log or synced workout, the same numbers Vesper reads
        (hs.training ? ` Trained ever: ${nf(hs.training.trained_ever)}. Trained in the last 7 days: ${nf(hs.training.trained_7d)}. Workouts completed in the last 7 days: ${nf(hs.training.workouts_7d)}.` : "")},
    {k: "wk2", c: "pink", big: wk2 == null ? "–" : wk2 + "%", l: "Still training, week 2", s: r.eligible ? nf(r.week2) + " of " + nf(r.eligible) + " with a plan" : "no one 14 days in yet",
      say: r.eligible ? `${nf(r.week2)} of the ${plural(r.eligible, "member")} who are 14+ days in with a plan still trained in week 2.` : "No one with a plan is 14 days in yet, so week 2 has nothing to count."}]; }
function readout(s){ return `<i aria-hidden="true"></i><b>${esc(s.l)}</b><span>${esc(s.say)}</span>`; }
function vCourse(C){ const hs = C.M.hs;
  if (!hs) return panel("hcourse", "From first visit to week 2", "", "", none(HQ.keyStr() ? "Waiting for the live numbers from the app." : "Unlock HQ to see the live numbers."), "hcourse");
  const S0 = lastStages = stages(C), cur = S0.find(s => s.k === sel) || S0[3];
  return `<section class="hpan hcourse" id="hcourse" aria-label="From first visit to week 2"><header class="hph"><h2>From first visit to week 2</h2><button type="button" class="hgo" data-go="overview#pulse">Charts</button></header>
    <ol class="hrun">${S0.map(s => `<li class="hst" data-c="${s.c}" data-k="${s.k}"><button type="button" class="hstb" data-k="${s.k}" aria-pressed="${s.k === cur.k}"><span class="hnode" aria-hidden="true"></span><b class="hbig">${esc(s.big)}</b><span class="hl">${esc(s.l)}</span><span class="hsm">${esc(s.s)}</span>${s.note ? `<span class="hnote">${esc(s.note)}</span>` : ""}</button>${s.spark || ""}</li>`).join("")}</ol>
    <p class="hread" data-c="${cur.c}" aria-live="polite">${readout(cur)}</p></section>`; }

// ---------- 3. what needs him (the Approvals list, nothing else) ----------
function vNeeds(C, N){ const body = `<p class="hoff">${N.n ? esc(plural(N.n, "item")) + " waiting for your OK. Tap one to open it." : "Nothing needs you."}</p>`
    + (N.L.length ? `<ul class="hlist">${N.L.slice(0, 4).map(x => `<li><button type="button" class="hrow" data-go="${esc(x.go)}"><span class="hk">${esc(x.kind)}${x.n ? " #" + esc(x.n) : ""}</span><span class="htitle">${esc(cut(x.title, 90))}</span></button></li>`).join("")}</ul>` : "")
    + (N.L.length > 4 ? `<p class="hmore">and ${esc(N.L.length - 4)} more</p>` : "");
  return panel("hneeds", "Needs you", "approvals", "Approvals", body, "hneeds" + (N.n ? " on" : "")); }

// ---------- 3b. the ship gate: what he already approved, on its way live (status, never an ask) ----------
function vGoing(C){ const G = C.going || []; if (!G.length) return "";
  const body = `<p class="hoff">${esc(plural(G.length, "change"))} you approved, on the way live. Nothing to do.</p><ul class="hlist">${G.slice(0, 4).map(x =>
      `<li><button type="button" class="hrow" data-go="${esc(x.go || "approvals")}"><span class="hk">Approved, going live${x.n ? " #" + esc(x.n) : ""}</span><span class="htitle">${esc(cut(x.title, 70))}</span><span class="hst" data-h="${esc(x.h || "ok")}">${esc(x.state)}</span></button></li>`).join("")}</ul>`
    + (G.length > 4 ? `<p class="hmore">and ${esc(G.length - 4)} more</p>` : "");
  return panel("hgoing", "Ship gate", "approvals", "Approvals", body, "hgoing"); }

// ---------- 4. growth workers, ranked like a leaderboard ----------
function workers(C){ const sc = C.M.sc; if (!sc || !sc.cards) return null;
  const txt = x => typeof x === "string" && x.trim() ? x.trim() : null;
  return sc.cards.filter(c => !C.M.retired.has(c.key)).map(c => { const k = c.kpi && c.kpi.value != null ? c.kpi : {value: c.value, of: c.of}, of = k.of || null;
    const r = k.rate_pct != null ? k.rate_pct : of && k.value != null ? Math.round(100 * k.value / of) : null, tgt = k.target_pct || null;
    const prog = r == null ? 0 : tgt ? Math.min(100, Math.round(100 * r / tgt)) : Math.min(100, r);
    const num = txt(c.num) || txt(c.kpi && c.kpi.num) || (of ? nf(k.value) + " / " + nf(of) : nf(k.value));
    const h = c.verdict === "up" || (tgt && r >= tgt) ? "ok" : c.verdict === "down" ? "bad" : "warn";
    return {name: plain(c.name), doing: plain(c.doing || (c.kpi && c.kpi.kpi) || c.number || ""), num, prog, h, r, tgt, v: c.verdict}; }).sort((a, b) => b.prog - a.prog); }
const VER = {up: "Up", down: "Down", flat: "Steady"};
const open = new Set();
function vWorkers(C, L){ const team = (C.desks || []).filter(d => d.room === "team"), cnt = s => team.filter(d => d.st === s).length;
  const stuck = cnt("stuck") + cnt("warn"), office = team.length ? [plural(cnt("work"), "working", "working"), plural(cnt("idle"), "idle", "idle"), stuck ? plural(stuck, "needs a look", "need a look") : ""].filter(Boolean).join(", ") : "";
  const tgt = x => x.r != null && x.tgt ? `${x.r}% against a ${x.tgt}% target.` : x.r != null ? `${x.r}% so far.` : "";
  const body = (office ? `<p class="hoff"${stuck ? ' data-h="warn"' : ""}>At their desks: ${esc(office)}</p>` : "") + (L && L.length ? `<ol class="hlb">${L.slice(0, 5).map((x, i) => { const o = open.has(x.name);
      return `<li data-h="${x.h}"${o ? ' class="open"' : ""}><button type="button" class="hwb" data-w="${esc(x.name)}" aria-expanded="${o}"><span class="hrk">${i + 1}</span>
      <span class="hwm"><span class="hwt"><b>${esc(x.name)}</b><span class="hwn">${esc(x.num)}</span></span><span class="hmtr" role="img" aria-label="${esc(x.r != null && x.tgt ? x.r + "% against a " + x.tgt + "% target" : x.prog + "% of target")}"><u style="width:${Math.max(2, x.prog)}%"></u></span>
      ${x.doing ? `<span class="hwd">${esc(x.doing)}</span>` : ""}${tgt(x) || VER[x.v] ? `<span class="hwx">${esc([tgt(x), VER[x.v] ? "Trend: " + VER[x.v].toLowerCase() + "." : ""].filter(Boolean).join(" "))}</span>` : ""}</span><span class="hverd">${esc(VER[x.v] || "")}</span></button></li>`; }).join("")}</ol>`
    : none(HQ.keyStr() ? "The worker scorecard reaches HQ with Vesper's next update." : "Unlock HQ to see the workers."));
  return panel("hworkers", "Growth workers", "office", "Office", body, "hworkers"); }

// ---------- 5. today, from the live board's feed ----------
function events(C){ const out = [], tel = S.tel || {}, t0 = Date.now() - 864e5;
  for (const e of Array.isArray(tel.ev) ? tel.ev : []){ const at = toMs(e[0]); if (!(at > t0)) continue; out.push({at, who: who(e[1]), text: tidy(e[3]), bad: BAD.test(e[2] + " " + e[3]) && !/\bnot (the app|a failure)\b/i.test(e[3])}); }
  for (const f of (C.M.m.feed || [])){ const at = toMs(f[0]); if (!(at > t0)) continue; out.push({at, who: who(f[1]), text: tidy(f[3] || f[2]), bad: f[2] === "failed"}); }
  return out.filter(e => e.text).sort((a, b) => b.at - a.at); }
function vToday(C){ const E = events(C), bad = E.filter(e => e.bad).length;
  const body = E.length ? `<p class="hoff">${esc(plural(E.length, "update"))} in the last 24 hours${bad ? `, <span class="hwarn">${esc(plural(bad, "problem"))}</span>` : ""}</p>
    <ol class="hfeed">${E.slice(0, 5).map((e, i) => `<li${e.bad ? ' class="bad"' : i === 0 ? ' class="new"' : ""}><time>${esc(clock(e.at))}</time><div><b>${esc(e.who)}</b><span>${esc(cut(e.text, 110))}</span></div></li>`).join("")}</ol>`
    : none(HQ.keyStr() ? "Nothing reported in the last 24 hours." : "Unlock HQ to see today's work.");
  return panel("htoday", "Today", "office", "Live board", body, "htoday"); }

// ---------- 6. channels: social, Google, Meta ads ----------
function vChannels(C){ const M = C.M, L = C.social || [], d = M.P && M.P.srch, site = d && (d.sites || []).find(s => s.key === "milesetapp.com") || (d && (d.sites || [])[0]);
  const page = site && site.tracked && site.pos > 0 ? "Page " + Math.ceil(site.pos / 10) : site && site.tracked ? "Not showing" : null;
  const tile = (name, big, sub, h, go) => `<button type="button" class="htile" data-go="${go}"${h ? ` data-h="${h}"` : ""}><span class="hl">${esc(name)}</span><b class="hmid">${esc(big)}</b><span class="hsm">${esc(sub)}</span></button>`;
  const soc = L.map(c => c.reach == null && c.clicks == null && !c.signups ? tile(c.name, "Off", "not connected yet", "off", "growth#socials")
    : tile(c.name, c.reach != null ? nf(c.reach) : nf(c.signups), (c.reach != null ? "reach, 7 days" : "sign-ups") + (c.reach != null && c.signups != null ? " · " + plural(c.signups, "sign-up") : ""), "", "growth#socials"));
  soc.push(page ? tile("Google", page, site.clicks != null ? plural(site.clicks, "click") + " · " + site.key : site.key, "", "growth#search") : tile("Google", "–", "waiting for the search worker", "off", "growth#search"));
  const A = M.h2.ads || null, ads = A && A.ready ? ["ok", "Meta ads are set up. Nothing spends until you approve an ad."] : ["off", "Meta ads are off" + (A && A.missing && A.missing.length ? ": " + plural(A.missing.length, "key") + " still missing." : ".")];
  return panel("hchannels", "Channels", "growth", "Growth", `<div class="htiles">${soc.join("")}</div><p class="hads" data-h="${ads[0]}"><i></i>${esc(ads[1])}</p>`, "hchannels"); }

// ---------- 7. spend and plan usage ----------
function vMoney(C){ const M = C.M, sp = M.sp, p = M.spPct;
  const u = C.usage, today = u && u.rows ? u.rows.reduce((a, r) => [a[0] + r.t[0], a[1] + r.t[1]], [0, 0]) : null, du = M.h2.duet || null, dd = C.duetToday;
  const body = `<div class="hspend"><div class="hwt"><span class="hl">Spend today</span><b class="hmid">${sp.known ? esc(money(sp.today)) : "–"}</b></div>
      <div class="hmtr" data-h="${p == null ? "off" : p >= 100 ? "bad" : p >= 80 ? "warn" : "ok"}" role="img" aria-label="${esc(p == null ? "Spend not reported yet" : p + "% of the daily cap")}"><u style="width:${Math.max(2, Math.min(100, p || 0))}%"></u></div>
      <p class="hsm">${sp.known ? esc("of the " + money(M.spCap) + " daily cap. Vesper pauses paid work at the cap.") : "Arrives with Vesper's heartbeat."}</p></div>
    <dl class="hkv"><div><dt>Claude jobs today</dt><dd>${today ? esc(plural(today[0], "run")) + ` <span>${esc(nf(today[1]))} min</span>` : "–"}</dd></div>
      <div><dt>Duet today</dt><dd>${dd != null ? esc(plural(dd, "piece of work", "pieces of work")) : du && du.n24 != null ? esc(plural(du.n24, "update")) : "–"}</dd></div></dl>
`;
  return panel("hmoney", "Spend and usage", "growth#usage", "Usage", body, "hmoney"); }

function html(C){ const N = needs(C), W = workers(C);
  return `<div id="home">${vCore(C, N, W)}${vCourse(C)}<div class="hgrid">${vNeeds(C, N)}${vWorkers(C, W)}${vToday(C)}${vChannels(C)}${vMoney(C)}${vGoing(C)}</div>
    <h2 class="hmore-h" id="details">The details</h2></div>`; }

// ---------- motion and taps. Nothing here sends, spends or approves. ----------
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let booted = false;
// after each redraw: keep the spinning rings where they were (a redraw would snap them back), and count the core up once
// Dec 2: HQ now patches the page in place (v2.js morph), so #home usually lives on; the start-up moment waits for live numbers.
function settle(){ const h = document.getElementById("home"); if (!h) return;
  if (!h.dataset.on){ h.dataset.on = 1;
    // looping motion keeps its place across redraws: every loop is offset by the same clock
    h.style.setProperty("--t", -(performance.now() / 1000) + "s");
    tick();
    // keyboard focus comes back to the same button after a redraw
    if (focusKey && (document.activeElement === document.body || !document.activeElement)){ const b = h.querySelector(focusKey); if (b) b.focus({preventScroll: true}); } }
  if (booted || !h.querySelector(".hrun")) return;                         // wait for live numbers before the start-up moment
  if (booted || calm()) { booted = true; return; } booted = true;
  h.classList.add("boot"); setTimeout(() => h.classList.remove("boot"), 2600);   // the one start-up moment: rings draw in, panels light up
  const b = h.querySelector(".hcn .hbig"), n = b ? +b.dataset.n : 0; if (b && n > 0){ const t0 = performance.now(), run = now => { const k = Math.min(1, (now - t0) / 700); b.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(run); }; b.textContent = "0"; requestAnimationFrame(run); } }
let focusKey = "";
document.addEventListener("focusin", e => { const b = e.target.closest && e.target.closest("#home button"); if (!b) return;
  const q = v => CSS.escape(v); focusKey = b.dataset.k ? `.hstb[data-k="${q(b.dataset.k)}"]` : b.dataset.w ? `.hwb[data-w="${q(b.dataset.w)}"]` : b.dataset.r ? `.hleg[data-r="${q(b.dataset.r)}"]` : b.dataset.go ? `[data-go="${q(b.dataset.go)}"]` : ""; });
document.addEventListener("focusout", e => { if (e.relatedTarget && !(e.relatedTarget.closest && e.relatedTarget.closest("#home"))) focusKey = ""; });
{ const box = document.getElementById("t-overview"); if (box) new MutationObserver(settle).observe(box, {childList: true, subtree: true}); }
function tick(){ const c = document.getElementById("hclock"); if (c) c.textContent = new Date().toLocaleTimeString([], {hour: "numeric", minute: "2-digit", second: "2-digit"}); }
setInterval(tick, 1000);

document.addEventListener("click", e => { const t = e.target.closest && e.target.closest("#home button"); if (!t) return;
  // a stage: show its read-out under the course
  if (t.classList.contains("hstb")){ sel = t.dataset.k; const h = document.getElementById("home"), s = lastStages.find(x => x.k === sel);
    for (const b of h.querySelectorAll(".hstb")) b.setAttribute("aria-pressed", String(b === t));
    const r = h.querySelector(".hread"); if (r && s){ r.dataset.c = s.c; r.innerHTML = readout(s); } return; }
  // a worker: open or close its detail
  if (t.classList.contains("hwb")){ const k = t.dataset.w, o = !open.has(k); o ? open.add(k) : open.delete(k); t.setAttribute("aria-expanded", String(o)); t.parentElement.classList.toggle("open", o); return; }
  // everything else with data-go opens the tab ("tab" or "tab#section") with the full detail
  if (!t.dataset.go || !HQ.v2 || !HQ.v2.setTab) return;
  const [tab, sec] = t.dataset.go.split("#"); HQ.v2.setTab(tab);
  if (sec) requestAnimationFrame(() => requestAnimationFrame(() => { const el = document.getElementById(sec); if (el) el.scrollIntoView({block: "start"}); })); });
// the legend lights up its ring
const hi = e => { const b = e.target.closest && e.target.closest("#home .hleg"), c = document.getElementById("hcore"); hiKey = b && e.type !== "mouseout" && e.type !== "focusout" ? b.dataset.r : ""; if (c) c.dataset.hi = hiKey; };
for (const ev of ["mouseover", "mouseout", "focusin", "focusout"]) document.addEventListener(ev, hi);

HQ.home = {html, needs};     // needs: tests/hq_v2.mjs (Needs you count == the Approvals list)
})();
