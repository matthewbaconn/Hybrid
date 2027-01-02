"use strict";
/* Search on Google (rebuilt Dec 31, Boss: "change how it looks in the hq so its easier to understand": one sentence, one
   chart, one best chance and a short list, all about the last 7 days; the old addresses and the worker are folded away).
   Dec 1 (Matthew: "set up a spot on the hq that shows all my sites and where they are when searched up
   on google like how far back, for all my sites, and also all the visits ... we should have a workler that is trying to
   figure out how to maximize clicks and relevancy of sites so they are clicked on more").
   Data: Vesper's private office `srch` (vesper-relay vesper/search.py, from status/search-rank.json that the daily search
   worker writes from Google Search Console) and /api/hq-state visits. Read-only: nothing here changes a page. Any change to
   a public page still comes to Matthew as a preview with a plain description first. */
(() => {
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const num = n => n == null || !isFinite(n) ? "–" : Math.round(n).toLocaleString();
const pctS = r => r == null || !isFinite(r) ? "–" : (Math.round(r * 1000) / 10) + "%";
const plural = (n, one, many) => num(n) + " " + (n === 1 ? one : many || one + "s");
const dayLbl = d => { const t = Date.parse(String(d) + "T12:00:00"); return isNaN(t) ? String(d || "") : new Date(t).toLocaleDateString([], {month: "short", day: "numeric"}); };
const pageOf = p => p > 0 ? Math.ceil(p / 10) : null;
const where = p => p > 0 ? (pageOf(p) === 1 ? "Page 1" : "Page " + pageOf(p)) : null;
if (HQ.ROLE && !HQ.ROLE.search) HQ.ROLE.search = "Search worker";
// which folded parts are open survives the Growth tab redrawing (it redraws when any number changes)
const OPEN = new Set();
document.addEventListener("toggle", e => { const d = e.target; if (d && d.matches && d.matches("#search details[data-q]")) d.open ? OPEN.add(d.dataset.q) : OPEN.delete(d.dataset.q); }, true);

const STATE = {idea: ["Idea, not live", "off"], proposed: ["Waiting for your yes", "warn"], live: ["Live, being measured", "ok"],
  kept: ["Worked, kept", "ok"], reverted: ["Didn't help, undone", "off"], dropped: ["Dropped", "off"]};
const VERD = {better: ["Worked", "ok"], worse: ["Made it worse", "bad"], "no change": ["No change yet", "off"], "no data": ["Not enough data", "off"]};
const OPP = {no_clicks: "Shown, not clicked", near_top: "Close to page 1", brand_legal: "Name search lands on a legal page", deep: "Shown but too far back"};

const ord = n => { n = Math.round(n); const t = n % 100, u = n % 10; return n + (t > 10 && t < 14 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th"); };
const about = n => n > 20 ? "about " + ord(Math.round(n / 10) * 10) : ord(Math.max(1, n));   // far down, an exact place says more than Google knows
const span = (a, b) => dayLbl(a) + " to " + dayLbl(b);
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/** The weeks are the last 7 days Google has numbers for, and the 7 before them. */
function weekOf(s){ const D = s.days || [], w = s.wk || {}; if (!D.length || !w.impr) return null; const to = D[D.length - 1][0], from = addDays(to, -6);
  return {from, to, before: [addDays(from, -7), addDays(from, -1)], shown: w.impr[0] || 0, was: w.impr[1] || 0, clicks: (w.clicks || [])[0] || 0, clicksWas: (w.clicks || [])[1] || 0}; }
const move = (a, b, same) => a === b ? same : (a > b ? "up" : "down") + " from " + num(b);

/** One bar a day: how often Google showed Mileset. This week is bright, the days before it are pale; the note uses the same two colors. */
function chart(s, W){ const D = s.days || []; if (D.length < 2) return ""; const top = Math.max(1, ...D.map(d => d[2] || 0)), peak = D.findIndex(d => (d[2] || 0) === top), w = 100 / D.length;
  return `<figure class="srch-ch"><div class="srch-key"><span><i class="new"></i>This week</span>${D[0][0] < W.from ? `<span><i></i>Before</span>` : ""}</div>
    <div class="srch-plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Times Google showed Mileset each day, most on ${esc(dayLbl(D[peak][0]))}: ${num(top)}">${D.map((d, i) => { const h = Math.max((d[2] || 0) ? 3 : 1, 100 * (d[2] || 0) / top);
      return `<rect x="${(i * w + w * .14).toFixed(2)}" y="${(100 - h).toFixed(2)}" width="${(w * .72).toFixed(2)}" height="${h.toFixed(2)}"${d[0] >= W.from ? ' class="new"' : ""}><title>${esc(dayLbl(d[0]))}: shown ${num(d[2])} times, clicked ${num(d[1] || 0)}</title></rect>`; }).join("")}</svg></div>
    <figcaption class="xs mut"><span>${esc(dayLbl(D[0][0]))}</span><span>Most in a day: ${num(top)}, ${esc(dayLbl(D[peak][0]))}</span><span>${esc(dayLbl(D[D.length - 1][0]))}</span></figcaption></figure>`; }

/** [search, place, shown, clicks, place before, shown before] -> a word anyone understands. Same limits as recent() in vesper/search.py. */
function verdict(q){ const [, p, n, c, p0, n0] = q;
  if (n0 >= 20 && p0 > 0 && p0 <= 20 && (!n || p >= p0 + 15)) return ["warn", "Was " + ord(p0) + (n ? ", now " + about(p) : ", not shown this week")];
  if (c && p <= 3.5) return ["ok", "Doing well"]; if (c) return ["ok", "Getting clicks"];
  return p <= 10 ? ["warn", "Seen, but no clicks"] : p <= 20 ? ["off", "Almost on page 1"] : ["off", "Too far down"]; }
/** Vesper sends this week's searches on their own (recent). Until it does, the month's searches are listed, and say so. */
function searches(s){ const R = s.recent; if (R && (R.queries || []).length) return {week: true, list: R.queries};
  const by = new Map(); for (const [q, p, n, c] of s.queries || []){ const o = by.get(q) || {p: 0, n: 0, c: 0}; o.p += (p || 0) * n; o.n += n; o.c += c; by.set(q, o); }
  return {week: false, list: [...by].map(([q, o]) => [q, o.n ? o.p / o.n : null, o.n, o.c, null, 0]).sort((a, b) => b[3] - a[3] || b[2] - a[2]).slice(0, 6)}; }
function list(s, W){ const L = searches(s); if (!L.list.length) return "";
  return `<h3>What people searched</h3><p class="xs mut srch-lead">${esc(L.week ? span(W.from, W.to) : "The last 30 days, " + span(s.days[0][0], W.to))}. Google keeps rare searches to itself, so these don't add up to the total.</p>
    <ul class="srch-l">${L.list.map(q => { const v = verdict(q); return `<li><div class="g"><b>${esc(q[0])}</b><span>${q[2] ? `${q[1] > 20 ? "About " + esc(about(q[1]).slice(6)) : esc(ord(Math.max(1, q[1])))} place · seen ${plural(q[2], "time")} · ${plural(q[3], "click")}` : "Not seen this week"}</span></div><span class="pill" data-h="${v[0]}">${esc(v[1])}</span></li>`; }).join("")}</ul>`; }

/** What the daily check on Vesper's side found in these same numbers (advise() in vesper/search.py): at most two, in plain words. None is fine. */
const LOOK = {chance: "Best chance to grow", drop: "Dropped", missing: "Not on Google yet", nopage: "No page for this search"};
function look(s){ const L = (s.look || []).filter(x => x && LOOK[x.kind] && x.text).slice(0, 2); if (!L.length) return "";
  return `<div class="srch-look">${L.sort((a, b) => (b.kind === "chance") - (a.kind === "chance")).map(x => `<div data-k="${x.kind}"><h3>${LOOK[x.kind]}</h3><p>${esc(x.text)}</p></div>`).join("")}</div>`; }

/** Every other address, folded away: nothing is hidden for good, it just isn't the main thing. */
function others(d){ const L = (d.sites || []).slice(1); if (!L.length) return "";
  const say = s => !s.tracked ? "Google's numbers for this address aren't connected." : !s.impr ? "Not seen on Google in the last 30 days." : `Last 30 days: seen ${plural(s.impr, "time")}, ${plural(s.clicks, "click")}.`;
  return fold("others", "Other web addresses", `<div class="rows">${L.map(s => `<div class="row"><div class="g"><b>${esc(s.key)}</b><span>${esc([s.kind, say(s), s.tracked ? s.note : ""].filter(Boolean).join(/\.$/.test(s.kind) ? " " : ". ").replace(/\.\. /g, ". "))}</span></div></div>`).join("")}</div>`); }
const fold = (k, title, body) => `<details class="srch-q" data-q="${k}"${OPEN.has(k) ? " open" : ""}><summary>${title}</summary>${body}</details>`;

// What a Google result would look like before and after an idea: the worker's preview of its own proposal.
function gResult(host, path, title, desc, tag){
  return `<div class="srch-g"><span class="xs dim">${esc(tag)}</span><p class="srch-gu">${esc(host)}${esc(path === "/" ? "" : " › " + path.replace(/^\//, ""))}</p><p class="srch-gt">${esc(title || "–")}</p><p class="srch-gd">${esc(desc || "")}</p></div>`; }
function ideaRow(i){ const st = STATE[i.state] || STATE.idea;
  return `<div class="srch-idea"><div class="srch-ih"><span class="pill" data-h="${st[1]}">${esc(st[0])}</span><b>${esc(i.site)}${esc(i.path === "/" ? "" : i.path)}</b>${i.pr ? `<span class="xs mut">change ${esc(i.pr)}</span>` : ""}</div>
    ${i.why ? `<p class="sm srch-why">${esc(i.why)}</p>` : ""}
    ${i.new_title ? `<div class="srch-ba">${gResult(i.site, i.path, i.now_title, i.now_desc, "Now")}${gResult(i.site, i.path, i.new_title, i.new_desc, "Proposed")}</div>` : ""}</div>`; }

function worker(d){
  const ideas = d.ideas || [], tried = d.tried || [], opps = [];
  for (const s of d.sites || []) for (const o of s.opps || []) opps.push({...o, site: s.key});
  let h = `<p class="xs mut srch-lead">Runs every day on cheap models and spends nothing. It finds pages Google shows but people skip, drafts better titles and descriptions, and tracks whether each change worked. It never changes a page on its own: a change comes to you as a preview first.</p>`;
  h += ideas.length ? `<div class="srch-ideas">${ideas.slice(0, 4).map(ideaRow).join("")}</div>` : `<div class="empty">No ideas yet. They show up here after the worker's next run.</div>`;
  if (opps.length) h += `<h4>What it's watching</h4><div class="rows">${opps.slice(0, 6).map(o => `<div class="row"><div class="g"><b>${esc(OPP[o.kind] || o.kind)}: ${esc(o.site)}${esc(o.path === "/" ? "" : o.path)}</b><span>${esc(o.why)}${o.q ? ` Search: “${esc(o.q)}”.` : ""}</span></div><span class="pill" data-h="off">${esc(where(o.pos) || "–")}</span></div>`).join("")}</div>`;
  h += `<h4>What it tried</h4>` + (tried.length ? `<div class="rows">${tried.slice(0, 6).map(e => { const v = e.verdict ? VERD[e.verdict] || ["–", "off"] : ["Measuring", "warn"];
      return `<div class="row"><div class="g"><b>${esc(e.what)}</b><span>${esc(e.site)}${esc(e.path === "/" ? "" : e.path)} · since ${esc(dayLbl(e.since))}${e.after ? ` · click rate ${pctS(e.before.ctr)} → ${pctS(e.after.ctr)}, spot ${esc(Math.round(e.before.pos || 0))} → ${esc(Math.round(e.after.pos || 0))}` : ""}</span></div><span class="pill" data-h="${v[1]}">${esc(v[0])}</span></div>`; }).join("")}</div>`
    : `<div class="empty">Nothing tried yet. Each change gets 14 days, then it's kept or undone.</div>`);
  return h; }

function html(){
  const M = HQ.model(), d = M.P && M.P.srch, s = d && (d.sites || [])[0], W = s && weekOf(s); let h = `<section class="card" id="search"><h2>Search on Google</h2>`;
  if (!d) return h + `<div class="empty">${M.locked ? "Unlock HQ to see your Google searches." : "Waiting for the search worker's first run."}</div></section>`;
  if (!W || !W.shown && !W.was) h += `<p class="srch-top">Google hasn't shown Mileset in search yet.</p>`;
  else h += `<p class="srch-top">Google showed Mileset <b>${plural(W.shown, "time")}</b> this week, ${esc(move(W.shown, W.was, "the same as the week before"))}. It was clicked <b>${plural(W.clicks, "time")}</b>, ${esc(move(W.clicks, W.clicksWas, "the same as the week before"))}.</p>
    <p class="xs mut srch-lead">${esc(span(W.from, W.to))}, compared with ${esc(span(...W.before))}. The newest day can still go up a little.</p>` + chart(s, W) + look(s) + list(s, W);
  h += `<div class="srch-more">${others(d)}${fold("worker", "What the search worker is trying", worker(d))}</div>`;
  return h + `<p class="xs mut srch-foot">From Google Search Console, read ${esc(dayLbl(d.t))}.</p></section>`; }

const CSS = `#search .srch-top{margin:10px 0 0;font-size:18px;line-height:1.45;max-width:46ch;color:var(--ink)} #search .srch-top b{font-weight:750}
#search .srch-ch{margin:18px 0 0} #search .srch-plot{height:110px;border-bottom:1px solid var(--line2)} #search .srch-ch svg{width:100%;height:100%;display:block}
#search .srch-ch rect{fill:color-mix(in srgb,var(--sky,#38BDF8) 32%,transparent)} #search .srch-ch rect.new{fill:var(--sky,#38BDF8)}
#search .srch-key{display:flex;gap:16px;margin:0 0 8px;font-size:13px;color:var(--mut)} #search .srch-key span{display:flex;align-items:center;gap:6px} #search .srch-key i{width:10px;height:10px;border-radius:3px;background:color-mix(in srgb,var(--sky,#38BDF8) 32%,transparent)} #search .srch-key i.new{background:var(--sky,#38BDF8)}
#search .srch-ch figcaption{display:flex;justify-content:space-between;gap:8px;margin-top:6px} #search .srch-ch figcaption span:nth-child(2){text-align:center}
#search .srch-look{margin:18px 0 0;display:grid;gap:14px;padding:14px 16px;border-radius:12px;background:var(--card2);border:1px solid var(--line)} #search .srch-look h3{margin:0 0 3px;font-size:15px} #search .srch-look p{margin:0;line-height:1.5;max-width:62ch}
#search>h3{margin:20px 0 2px} #search .srch-l{list-style:none;margin:8px 0 0;padding:0} #search .srch-l li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
#search .srch-l .g{min-width:0;display:grid;gap:2px} #search .srch-l b{font-weight:650;overflow-wrap:anywhere} #search .srch-l .g span{font-size:13px;color:var(--mut)} #search .srch-l .pill{flex:none;max-width:46%;white-space:normal;text-align:center;border-radius:14px} #search .srch-l .pill[data-h=off]{color:var(--mut)}
#search .srch-more{margin-top:18px;display:grid;gap:4px} #search .srch-q summary{cursor:pointer;padding:12px 0;min-height:44px;font-weight:650;border-top:1px solid var(--line)}
#search .srch-q h4{margin:18px 0 8px;font-size:14px;color:var(--ink2)} #search .srch-lead{margin:0 0 12px;max-width:70ch}
#search .srch-ideas{display:grid;gap:12px} #search .srch-idea{border:1px solid var(--line);border-radius:14px;padding:14px;display:grid;gap:10px;min-width:0}
#search .srch-ih{display:flex;flex-wrap:wrap;gap:8px;align-items:center} #search .srch-why{margin:0;color:var(--ink2)}
#search .srch-ba{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))}
#search .srch-g{background:#fff;color:#202124;border-radius:12px;padding:12px 14px;font-family:Arial,Helvetica,sans-serif;min-width:0}
#search .srch-g .dim{color:#70757a;font-weight:700;text-transform:uppercase;letter-spacing:.04em;font-size:12px}
#search .srch-gu{margin:4px 0 2px;font-size:12.5px;color:#4d5156;word-break:break-all} #search .srch-gt{margin:0 0 4px;font-size:17px;line-height:1.3;color:#1a0dab}
#search .srch-gd{margin:0;font-size:13.5px;line-height:1.45;color:#4d5156} #search .srch-foot{margin:14px 0 0}`;
if (!document.getElementById("srch-css")){ const st = document.createElement("style"); st.id = "srch-css"; st.textContent = CSS; document.head.appendChild(st); }

HQ.search = {html};
})();
