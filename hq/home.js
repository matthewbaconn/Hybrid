"use strict";
/* HQ home (Dec 1, Matthew: "I want a home page that shows all the important things on one screen"). The first thing HQ
   shows: one sentence on how things stand, the member course from visit to week 2, what needs him, how the growth
   workers are scoring, what happened today, the channels, and spend and plan usage. Every panel opens the tab with the
   full detail. Read-only: nothing here sends, spends or approves. Approving stays on the Approvals tab with Face ID.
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

// ---------- 1. the one sentence ----------
function needs(C){ const L = [], seen = new Set();
  // same rules as the live board (board.js waiting()): once the Approvals list is loaded it owns app changes and upgrades
  for (const it of C.waiting || []){ seen.add(it.kind + ":" + it.n); L.push({kind: it.kind === "install" ? "Vesper upgrade" : it.kind === "ship" ? "App change" : "Vesper is asking", title: plain(it.title) || String(it.title || it.what || ""), n: it.n, go: "approvals"}); }
  for (const it of C.gate || []){ if (it.n && (seen.has("ship:" + it.n) || seen.has("install:" + it.n))) continue; if (C.waiting && (it.kind === "pr" || it.kind === "upgrade")) continue;
    L.push({kind: {pr: "App change", upgrade: "Vesper upgrade", email: "Founder email", spend: "Spend", server: "Server change", ask: "Decision"}[it.kind] || "Decision", title: it.title, n: it.n, go: "overview#gate"}); }
  const n = C.waiting ? L.length : Math.max(L.length, C.apvN || 0);
  return {L, n}; }
function vHead(C, N){ const M = C.M, urgent = M.alerts.filter(a => a.h === "bad");
  const first = N.n ? plural(N.n, "thing needs", "things need") + " you." : "Nothing needs you right now.";
  // red and amber notes already show above the tabs on every tab (#alerts), so the sentence only points at them
  const al = urgent.length ? plural(urgent.length, "urgent note") + " above." : "";
  return `<div class="hhead"><p class="hsay">${esc(first)}</p><p class="hsub">${esc((al ? al + " " : "") + (/^Nothing is broken\./.test(C.blockers) ? "Nothing is broken, and the latest checks on the live app passed." : C.blockers))}</p></div>`; }

// ---------- 2. the course: from a visit to still training in week 2 ----------
function spark(rows){ if (!rows || rows.length < 2 || new Set(rows.map(r => r[1])).size < 2) return "";
  const v = rows.map(r => r[1]), mx = Math.max(1, ...v), w = 120, h = 26, step = w / (v.length - 1);
  const pts = v.map((x, i) => (i * step).toFixed(1) + "," + (h - 2 - (x / mx) * (h - 4)).toFixed(1)).join(" ");
  return `<svg class="hspark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg>`; }
function vCourse(C){ const hs = C.M.hs;
  if (!hs) return panel("hcourse", "From first visit to week 2", "", "", none(HQ.keyStr() ? "Waiting for the live numbers from the app." : "Unlock HQ to see the live numbers."), "hcourse");
  const a = hs.activation || {}, r = hs.retention || {}, V = hs.visits || {}, su = hs.signups || {}, f = hs.founding || {};
  const vis = V.site_7d != null || V.app_7d != null ? (+V.site_7d || 0) + (+V.app_7d || 0) : null, D = C.dailyNew(hs.history).slice(-14);
  const wk2 = r.eligible ? pc(r.week2, r.eligible) : null;
  const S0 = [
    {k: "vis", c: "sky", big: nf(vis), l: "Visits", s: "last 7 days", note: V.site_7d != null ? nf(V.site_7d) + " site · " + nf(V.app_7d) + " app" : ""},
    {k: "join", c: "red", big: nf(a.signed_up), l: "Joined", s: su.d7 != null ? "+" + nf(su.d7) + " this week" : "members", note: f.max ? nf(f.claimed) + " of " + nf(f.max) + " Founding spots" : "", spark: spark(D)},
    {k: "plan", c: "amber", big: nf(a.with_plan), l: "Made a plan", s: a.signed_up && a.with_plan != null ? pc(a.with_plan, a.signed_up) + "% of members" : ""},
    {k: "first", c: "cyan", big: nf(a.first_workout), l: "First workout", s: a.signed_up && a.first_workout != null ? pc(a.first_workout, a.signed_up) + "% of members" : "", note: hs.stalled_72h ? nf(hs.stalled_72h.total) + " joined 3+ days ago, not yet" : ""},
    {k: "wk2", c: "pink", big: wk2 == null ? "–" : wk2 + "%", l: "Still training, week 2", s: r.eligible ? nf(r.week2) + " of " + nf(r.eligible) + " with a plan" : "no one 14 days in yet"}];
  return `<section class="hpan hcourse" id="hcourse" aria-label="From first visit to week 2"><header class="hph"><h2>From first visit to week 2</h2><button type="button" class="hgo" data-go="overview#pulse">Charts</button></header>
    <ol class="hrun">${S0.map(s => `<li class="hst" data-c="${s.c}" data-k="${s.k}"><span class="hnode" aria-hidden="true"></span><b class="hbig">${esc(s.big)}</b><span class="hl">${esc(s.l)}</span><span class="hsm">${esc(s.s)}</span>${s.spark || ""}${s.note ? `<span class="hnote">${esc(s.note)}</span>` : ""}</li>`).join("")}</ol></section>`; }

// ---------- 3. what needs him ----------
function vNeeds(C, N){ const body = `<p class="hcount"><b class="hbig">${esc(N.n)}</b><span>${N.n ? "waiting for your OK" : "Nothing is waiting for you"}</span></p>`
    + (N.L.length ? `<ul class="hlist">${N.L.slice(0, 4).map(x => `<li><button type="button" class="hrow" data-go="${esc(x.go)}"><span class="hk">${esc(x.kind)}${x.n ? " #" + esc(x.n) : ""}</span><span class="htitle">${esc(cut(x.title, 90))}</span></button></li>`).join("")}</ul>` : "")
    + (N.L.length > 4 ? `<p class="hmore">and ${esc(N.L.length - 4)} more</p>` : "");
  return panel("hneeds", "Needs you", "approvals", "Approvals", body, "hneeds" + (N.n ? " on" : "")); }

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
function vWorkers(C){ const L = workers(C), team = (C.desks || []).filter(d => d.room === "team"), cnt = s => team.filter(d => d.st === s).length;
  const stuck = cnt("stuck") + cnt("warn"), office = team.length ? [plural(cnt("work"), "working", "working"), plural(cnt("idle"), "idle", "idle"), stuck ? plural(stuck, "needs a look", "need a look") : ""].filter(Boolean).join(", ") : "";
  const body = (office ? `<p class="hoff"${stuck ? ' data-h="warn"' : ""}>At their desks: ${esc(office)}</p>` : "") + (L && L.length ? `<ol class="hlb">${L.slice(0, 5).map((x, i) => `<li data-h="${x.h}"><span class="hrk">${i + 1}</span>
      <div class="hwm"><div class="hwt"><b>${esc(x.name)}</b><span class="hwn">${esc(x.num)}</span></div><div class="hmtr" role="img" aria-label="${esc(x.r != null && x.tgt ? x.r + "% against a " + x.tgt + "% target" : x.prog + "% of target")}"><u style="width:${Math.max(2, x.prog)}%"></u></div>
      ${x.doing ? `<p class="hwd">${esc(cut(x.doing, 96))}</p>` : ""}</div><span class="hverd">${esc(VER[x.v] || "")}</span></li>`).join("")}</ol>`
    : none(HQ.keyStr() ? "The worker scorecard reaches HQ with Vesper's next update." : "Unlock HQ to see the workers."));
  return panel("hworkers", "Growth workers", "office", "Office", body, "hworkers"); }

// ---------- 5. today, from the live board's feed ----------
function events(C){ const out = [], tel = S.tel || {}, t0 = Date.now() - 864e5;
  for (const e of Array.isArray(tel.ev) ? tel.ev : []){ const at = toMs(e[0]); if (!(at > t0)) continue; out.push({at, who: who(e[1]), text: tidy(e[3]), bad: BAD.test(e[2] + " " + e[3]) && !/\bnot (the app|a failure)\b/i.test(e[3])}); }
  for (const f of (C.M.m.feed || [])){ const at = toMs(f[0]); if (!(at > t0)) continue; out.push({at, who: who(f[1]), text: tidy(f[3] || f[2]), bad: f[2] === "failed"}); }
  return out.filter(e => e.text).sort((a, b) => b.at - a.at); }
function vToday(C){ const E = events(C), bad = E.filter(e => e.bad).length;
  const body = E.length ? `<p class="hoff">${esc(plural(E.length, "update"))} in the last 24 hours${bad ? `, <span class="hwarn">${esc(plural(bad, "problem"))}</span>` : ""}</p>
    <ol class="hfeed">${E.slice(0, 6).map(e => `<li${e.bad ? ' class="bad"' : ""}><time>${esc(clock(e.at))}</time><div><b>${esc(e.who)}</b><span>${esc(cut(e.text, 110))}</span></div></li>`).join("")}</ol>`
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

function html(C){ const N = needs(C);
  return `<div id="home">${vHead(C, N)}${vCourse(C)}<div class="hgrid">${vNeeds(C, N)}${vWorkers(C)}${vToday(C)}${vChannels(C)}${vMoney(C)}</div>
    <h2 class="hmore-h" id="details">The details</h2></div>`; }

// panel buttons: "tab" or "tab#section"
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("#home [data-go]"); if (!b || !HQ.v2 || !HQ.v2.setTab) return;
  const [tab, sec] = b.dataset.go.split("#"); HQ.v2.setTab(tab);
  if (sec) setTimeout(() => { const el = document.getElementById(sec); if (el) el.scrollIntoView({block: "start"}); }, 80); });

HQ.home = {html};
})();
