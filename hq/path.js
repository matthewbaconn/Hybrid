"use strict";
/* HQ > Members > Where people drop off (Boss, Jan 1, 2027: "Yes, build all four"). Draws what api/hq_path.mjs counts (hs.path) and what the
   server's morning check found out about a drop (M.P.chk.drops, vesper/jobs_hq.py). Counts only. A step nobody records says so in words
   and is never 0; a group under 10 people gets its count and no verdict. docs/metrics.md, tests/hq_path_page.mjs */
(() => {
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const nf = n => Number(n).toLocaleString(), pl = (n, one, many) => nf(n) + " " + (+n === 1 ? one : many || one + "s"), pct = (a, b) => b > 0 ? Math.round(100 * a / b) : null;
const dd = x => new Date(x + "T12:00:00Z").toLocaleDateString("en-US", {timeZone: "UTC", month: "short", day: "numeric"}), FEW = 10;
const card = (id, title, body) => `<section class="card pg-c" id="${id}"><header class="pg-h"><h2>${esc(title)}</h2></header>${body}</section>`, note = t => t ? `<p class="pg-n">${esc(t)}</p>` : "";
const line = (title, sub, right) => `<div class="mrow pg-r"><span class="tt"><b>${esc(title)}</b>${sub ? `<span class="sm mut">${esc(sub)}</span>` : ""}</span><span class="pg-v num">${right || ""}</span></div>`;
const lines = L => `<div class="mrows">${L.filter(Boolean).join("")}</div>`, pill = (h, t) => `<span class="pill" data-h="${h}">${esc(t)}</span>`, big = t => `<b>${esc(t)}</b>`, sub = t => `<h3 class="pth">${esc(t)}</h3>`;

// ---------- one path ----------
const NAME = {down: "Downloaded", open: "Opened the app", visit: "Visited the website", door: "Opened sign-up", join: "Signed up", plan: "Made a plan", train: "First workout", paid: "Paying"};
const DOING = {down: "downloading", open: "opening the app", visit: "visiting the website", door: "opening sign-up", join: "signing up", plan: "making a plan", train: "a first workout"};
const KINDS = [["iphone", "iPhone app"], ["web", "Website"], ["all", "Everyone"]]; let kind = "iphone";
const off = (s, P) => s.k === "down" ? P.source === "wait" ? "Waiting for Apple" : "Not connected yet" : s.k === "open" && s.soon ? "Starts tomorrow" : "Not counted yet";
function pathCard(V){ const P = V.path[kind], S = P.steps, top = Math.max(1, ...S.map(s => s.n || 0)), g = k => S.find(s => s.k === k), empty = P.from > P.to;
  const seg = `<div class="seg pts" role="group" aria-label="Which people">${KINDS.map(([k, l]) => `<button type="button" data-path="${k}" aria-pressed="${k === kind}">${l}</button>`).join("")}</div>`;
  if (empty) return card("path", "From first look to paying", seg + note("The first full day isn't over yet. Numbers start tomorrow."));
  const row = (s, i) => { if (s.n == null) return `<div class="pg-f ptf"><span>${NAME[s.k]}</span><em>${esc(off(s, P))}</em></div>`; const a = S[i - 1], p = a && a.n != null && s.n <= a.n ? pct(s.n, a.n) : null;
    return `<div class="pg-f ptf" title="${esc(NAME[s.k] + ": " + nf(s.n) + (p == null ? "" : ", " + p + "% of the step before"))}"><span>${NAME[s.k]}</span><span class="pg-t" aria-hidden="true"><u style="width:${s.n ? Math.max(1.5, 100 * s.n / top) : 0}%"></u></span><b class="num">${nf(s.n)}</b><i class="num">${p == null ? "" : p + "%"}</i></div>`; };
  const say = ([a, b, lost, of]) => `${nf(lost)} of ${nf(of)} stop between ${DOING[a]} and ${DOING[b]}`, W = (P.worst || []).map((x, i) => x && [["before", "after"][i], x]).filter(Boolean), tr = g("train"), pd = g("paid"), dn = g("down"), L = [];
  if (P.nolabel) L.push(pl(P.nolabel, "more person", "more people") + " signed up in these dates, and HQ doesn't know yet if " + (P.nolabel === 1 ? "that was" : "they were") + " on iPhone or the website. Everyone counts them.");
  if (tr.young) L.push(pl(tr.young, "person", "people") + " with a plan joined in the last 3 days and " + (tr.young === 1 ? "has" : "have") + " had little time for a first workout.");
  if (pd.trial) L.push(pl(pd.trial, "person is", "people are") + " on a free trial. A trial's first charge comes after 7 days.");
  if (pd.free) L.push(pl(pd.free, "person", "people") + " here joined before January 1 or got Mileset free, so " + (pd.free === 1 ? "that one" : "they") + " won't pay.");
  if (dn && dn.missing) L.push("Apple hasn't sent " + pl(dn.missing, "day") + " of downloads in these dates.");
  if (kind === "iphone" && g("open").n != null) L.push("Opens include app reviewers and people who installed it again.");
  if (kind === "web") L.push("Visits and opens are counted per day, so someone who comes back on another day counts again. People can also open sign-up without seeing the website.");
  return card("path", "From first look to paying", seg + `<p class="ptd">${esc(P.from === P.to ? dd(P.from) : dd(P.from) + " to " + dd(P.to))}. The % is how many went on from the step before.</p>` + S.map(row).join("") +
    (W.length ? `<div class="ptw">${W.map(([w, x]) => `<p><span>Biggest loss ${w} signing up</span>${esc(say(x))}.</p>`).join("")}</div>` : note("Too few people yet to say where most of them stop.")) + note(L.join(" "))); }

// ---------- who stays ----------
function staysCard(V){ const T = V.stays; if (!T.weeks.length) return card("stays", "Who stays", note("Nobody has made a plan yet."));
  const cell = (a, n, k) => { if (a == null) return `<td class="e"><span aria-label="Too early">·</span></td>`; const p = pct(a, n); return `<td style="--p:${p || 0}%" title="Week ${k}: ${nf(a)} of ${nf(n)}"><b>${n ? p + "%" : "·"}</b><i>${nf(a)}</i></td>`; };
  const t = `<table class="ptt num"><thead><tr><th scope="col">Joined</th>${[1, 2, 3, 4].map(k => `<th scope="col">Week ${k}</th>`).join("")}</tr></thead><tbody><tr class="a"><th scope="row">Everyone</th>${T.all.map(([a, n], i) => n ? cell(a, n, i + 1) : cell(null)).join("")}</tr>` +
    T.weeks.map(([w, n, ...K]) => `<tr><th scope="row">${esc(dd(w))}<i>${esc(pl(n, "person", "people"))}</i></th>${K.map((a, i) => cell(a, n, i + 1)).join("")}</tr>`).join("") + "</tbody></table>";
  const src = lines(T.src.map(([name, n, a, b]) => line(name, pl(n, "person", "people") + ", " + nf(b) + " trained in week 2", n < FEW ? `<span class="mut ptx">Too few to judge</span>` : big(pct(b, n) + "%"))));
  return card("stays", "Who stays", `<p class="ptd">People with a plan who trained in each week after joining. A dot means the week isn't over for all of them.</p>` + t + (T.older ? note(pl(T.older, "older week is", "older weeks are") + " in Everyone.") : "") +
    sub("Still training in week 2, by where they came from") + (T.src.length ? src : note("Nobody is 14 days in yet.")) + note("Workouts that came from Strava aren't counted, because Strava doesn't allow it. People who only use Strava look quieter here than they are.")); }

// ---------- why people stop ----------
const D7 = [["hard", "Too hard"], ["time", "No time"], ["unsure", "Not sure what to do"], ["sync", "Watch or app trouble"]];
function stopsCard(V, hs){ const S = V.stop, p = S.plan, st = hs.store, rv = st && st.live && st.reviews, L = [], T = p && p.now, B = p && p.before, sh = (x, i) => pct(x[i], x[1]);
  let h = T ? `<div class="pg-st" data-n="3">${[["Done", T[2] + T[3], B && B[2] + B[3]], ["Missed", T[4], B && B[4]], ["Skipped", T[5], B && B[5]]].map(([l, n, b]) => `<div class="pg-s"><span class="kpi-lbl">${l}</span><b class="kpi-val num">${T[1] ? pct(n, T[1]) + "%" : "–"}</b><span class="kpi-meta">${B && B[1] ? pct(b, B[1]) + "% the week before" : nf(n) + " workouts"}</span></div>`).join("")}</div>` +
      note(pl(T[1], "planned workout") + " in " + (p.days < 7 ? pl(p.days, "day") + " so far" : "the 7 days to " + dd(p.to)) + ", from people who used Mileset in the last 2 weeks. People with Strava connected are left out.") : note("Planned workouts are added up every night. The first night isn't in yet.");
  const q = D7.map(([k, t]) => [t, (+(S.day7["quit:" + k]) || 0) + (+(S.day7["start:" + k]) || 0)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  const c = S.cancelled, e = S.errors, low = rv ? rv.latest.filter(x => x.stars <= 3) : [], two = (x, w) => nf(x[1]) + " the 7 days before" + (w || "");
  h += lines([
    line("Free trials cancelled", "Last 30 days", c ? big(nf(c.trial)) : pill("off", "Unknown")), line("Paid plans cancelled", "Last 30 days", c ? big(nf(c.paid)) : pill("off", "Unknown")),
    line("Why they cancelled", "Mileset doesn't ask anyone why yet", pill("off", "Not asked")),
    line("Accounts deleted with a reason", "Last 30 days", S.left == null ? pill("off", "Unknown") : big(nf(S.left))),
    line("What people say in the app after a week", q.length ? q.map(([t, n]) => t + " " + nf(n)).join(", ") : "Nobody has named a problem yet", q.length ? big(nf(q.reduce((t, x) => t + x[1], 0))) : ""),
    line("iPhone crashes", "Apple keeps these in App Store Connect", pill("off", "Not connected")),
    line("Errors in the iPhone app", e && e.iphone ? two(e.iphone) : "Turned off until Apple's privacy answers say so", e && e.iphone ? big(nf(e.iphone[0])) : pill("off", "Not sent")), e ? line("Errors in the web app", two(e.web), big(nf(e.web[0]))) : "",
    line("App Store reviews", !st ? "Not read yet" : !st.live ? "Mileset isn't in the App Store yet" : st.ratings ? (Math.round(10 * st.rating) / 10).toFixed(1) + " stars from " + pl(st.ratings, "rating") + ", US" : "No ratings yet, US", rv ? big(pl(rv.week, "new", "new")) : ""),
    ...low.map(x => line(x.stars + " of 5: " + (x.title || "No title"), String(x.text || "").slice(0, 160), ""))]);
  return card("stops", "Why people stop", h); }

// ---------- what the server does with it ----------
function watchCard(V, chk){ const F = new Map(((chk && chk.drops) || []).map(x => [x[0], x])), val = (w, x) => w.k === "signups" ? nf(x[0]) : x[1] ? (x[0] && x[0] / x[1] < .1 ? (100 * x[0] / x[1]).toFixed(1) : pct(x[0], x[1])) + "%" : "–";
  const row = w => { const f = F.get(w.k), few = w.k === "signups" ? w.now[0] + w.before[0] < 45 : w.now[1] < 30 || w.before[1] < 30, was = w.k === "signups" ? nf(Math.round(w.before[0] / 2)) + " in a usual 14 days" : few ? "Too few people yet to tell" : val(w, w.before) + " in the 28 days before";
    const say = f ? `<div class="ptr"><p>${esc([f[2], f[3]].filter(Boolean).join(". ").replace(/\.\./g, "."))}</p>${/^https:\/\/github\.com\/matthewbaconn\//.test(f[4] || "") ? `<a href="${esc(f[4])}" target="_blank" rel="noopener">See the change</a>` : ""}</div>` : "";
    return line(w.name, was, big(val(w, w.now)) + (w.fell ? pill("warn", "Fell") : few ? "" : pill("ok", "Steady"))) + say; };
  const gone = [...F.values()].filter(f => !V.watch.some(w => w.k === f[0]));
  return card("watching", "What the server watches", `<p class="ptd">The last 14 days against the 28 before. Every morning at 7 the server checks these. When one falls by a quarter or more, two mornings in a row, and it isn't just chance, it looks for the reason and prepares a fix. Your usual approvals still apply.</p>` +
    lines(V.watch.map(row).concat(gone.map(f => line(f[1], f[2], "")))) + note("With about 30 sign-ups a week, small ups and downs are normal and are left alone.")); }

function page(X){ const hs = X.M.hs, V = hs && hs.path; if (!V || !V.path) return card("path", "Where people drop off", note(!HQ.keyStr() ? "Unlock HQ to see the live numbers." : hs ? "The app's server is still adding these up. They show here within the hour." : "Waiting for the live numbers from the app."));
  const age = Date.now() - Date.parse(V.at), chk = X.M.P && X.M.P.chk;
  return (age > 3 * 36e5 ? `<section class="card pg-c" id="path-old"><p class="td-l pg-l" data-h="warn"><i aria-hidden="true"></i><span>These numbers were last added up ${esc(HQ.ago(Date.parse(V.at)))}.</span></p></section>` : "") + pathCard(V) + staysCard(V) + stopsCard(V, hs) + watchCard(V, chk); }
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-path]"); if (b){ kind = b.dataset.path; HQ.v2.redraw(); } });
HQ.path = {page};
})();
