"use strict";
/* Search on Google (Dec 1, Matthew: "set up a spot on the hq that shows all my sites and where they are when searched up
   on google like how far back, for all my sites, and also all the visits ... we should have a workler that is trying to
   figure out how to maximize clicks and relevancy of sites so they are clicked on more").
   One card at the top of the Growth tab:
   - every site he owns: where it sits on Google (page N, about result #N), how often Google showed it, clicks, this week
     against last week, a daily chart, the searches it shows up for, and real visits (the /api/hq-state counts)
   - the search worker: its ideas as before/after Google results, the fixes it's watching, and what it tried and whether
     it worked.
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
// which "What people searched" lists are open survives the Growth tab redrawing (it redraws when any number changes)
const OPEN = new Set(["milesetapp.com"]);
document.addEventListener("toggle", e => { const d = e.target; if (d && d.matches && d.matches("#search details[data-q]")) d.open ? OPEN.add(d.dataset.q) : OPEN.delete(d.dataset.q); }, true);

const STATE = {idea: ["Idea, not live", "off"], proposed: ["Waiting for your yes", "warn"], live: ["Live, being measured", "ok"],
  kept: ["Worked, kept", "ok"], reverted: ["Didn't help, undone", "off"], dropped: ["Dropped", "off"]};
const VERD = {better: ["Worked", "ok"], worse: ["Made it worse", "bad"], "no change": ["No change yet", "off"], "no data": ["Not enough data", "off"]};
const OPP = {no_clicks: "Shown, not clicked", near_top: "Close to page 1", brand_legal: "Name search lands on a legal page", deep: "Shown but too far back"};

// The visits HQ already counts (real people only once #212 is live): website and app, last 7 days.
function visits(key, hs){ const v = hs && hs.visits; if (!v) return null;
  if (key === "milesetapp.com" && v.site_7d != null) return {n: v.site_7d, what: "people on the website"};
  if (key === "app.milesetapp.com" && v.app_7d != null) return {n: v.app_7d, what: "people opening the app"};
  return null; }

function trend(wk){ if (!wk) return "";
  const [vi, vp] = wk.impr || [], [pi, pp] = wk.pos || [], [ci, cp] = wk.clicks || [], bits = [];
  if (!vi && !vp) return "";   // never shown on Google (or not tracked): the card already says so
  if (vi != null) bits.push(`Google showed it <b class="num">${num(vi)}</b> times this week (last week ${num(vp)})`);
  if (pi > 0 && pp > 0){ const d = Math.round(pp - pi); bits.push(Math.abs(d) < 2 ? "about the same spot" : d > 0 ? `<span class="srch-up">up ${d} spots</span>` : `<span class="srch-down">down ${-d} spots</span>`); }
  if (ci || cp) bits.push(`${plural(ci || 0, "click")} (last week ${num(cp || 0)})`);
  return bits.length ? `<p class="xs mut srch-tr">${bits.join(" · ")}</p>` : ""; }

function chart(days){ if (!days || days.length < 2) return "";
  const max = Math.max(1, ...days.map(d => d[2] || 0)), W = 100 / days.length;
  const bars = days.map((d, i) => { const h = Math.max((d[2] || 0) ? 6 : 1.5, 100 * (d[2] || 0) / max);
    return `<rect x="${(i * W + W * .15).toFixed(2)}" y="${(100 - h).toFixed(2)}" width="${(W * .7).toFixed(2)}" height="${h.toFixed(2)}" rx="1"${d[1] ? ' class="clk"' : ""}><title>${esc(dayLbl(d[0]))}: shown ${num(d[2])} times, ${plural(d[1] || 0, "click")}${d[3] ? ", average spot " + Math.round(d[3]) : ""}</title></rect>`; }).join("");
  return `<figure class="srch-ch"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Times Google showed it each day">${bars}</svg>
    <figcaption class="xs dim"><span>${esc(dayLbl(days[0][0]))}</span><span>Times Google showed it each day (red = got a click)</span><span>${esc(dayLbl(days[days.length - 1][0]))}</span></figcaption></figure>`; }

function siteCard(s, hs){
  const v = visits(s.key, hs), w = where(s.pos);
  const big = !s.tracked ? `<b class="srch-big srch-none dim">Not tracked</b>` : w ? `<b class="srch-big">${esc(w)}</b><span class="xs mut">about result #${esc(Math.round(s.pos))} on average</span>`
    : `<b class="srch-big srch-none dim">Not showing yet</b>`;
  const stats = s.tracked ? `<div class="srch-kv"><div><span>Shown on Google</span><b class="num">${num(s.impr)}</b></div><div><span>Clicks</span><b class="num">${num(s.clicks)}</b></div>
      <div><span>Click rate</span><b class="num">${pctS(s.ctr)}</b></div>${v ? `<div><span>Visits, 7 days</span><b class="num">${num(v.n)}</b></div>` : ""}</div>` :
    v ? `<div class="srch-kv"><div><span>Visits, 7 days</span><b class="num">${num(v.n)}</b></div></div>` : "";
  const Q = s.queries || [];
  const qs = Q.length ? `<details class="srch-q" data-q="${esc(s.key)}"${OPEN.has(s.key) ? " open" : ""}><summary>What people searched (${Q.length})</summary><table><thead><tr><th>Search</th><th>Where</th><th class="num">Shown</th><th class="num">Clicks</th></tr></thead><tbody>${
      Q.map(q => `<tr><td>${esc(q[0])}<span class="xs dim srch-path">${esc(q[4] || "")}</span></td><td class="num">${esc(where(q[1]) || "–")}<span class="xs dim"> #${esc(Math.round(q[1] || 0))}</span></td><td class="num">${num(q[2])}</td><td class="num">${num(q[3])}</td></tr>`).join("")}</tbody></table></details>` : "";
  return `<article class="srch-site" data-site="${esc(s.key)}"><header><div><h3>${esc(s.key)}</h3><p class="xs mut">${esc(s.kind)}</p></div><div class="srch-where">${big}</div></header>
    ${stats}${trend(s.wk)}${chart(s.days)}${qs}${s.note ? `<p class="xs mut srch-note">${esc(s.note)}</p>` : ""}
    ${s.first && s.tracked ? `<p class="xs dim">Google's numbers start ${esc(dayLbl(s.first))}.</p>` : ""}</article>`; }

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
  let h = `<h3>The search worker</h3><p class="xs mut srch-lead">Runs every day on cheap models and spends nothing. It finds pages Google shows but people skip, drafts better titles and descriptions, and tracks whether each change worked. It never changes a page on its own: a change comes to you as a preview first.</p>`;
  h += ideas.length ? `<div class="srch-ideas">${ideas.slice(0, 4).map(ideaRow).join("")}</div>` : `<div class="empty">No ideas yet. They show up here after the worker's next run.</div>`;
  if (opps.length) h += `<h4>What it's watching</h4><div class="rows">${opps.slice(0, 6).map(o => `<div class="row"><div class="g"><b>${esc(OPP[o.kind] || o.kind)}: ${esc(o.site)}${esc(o.path === "/" ? "" : o.path)}</b><span>${esc(o.why)}${o.q ? ` Search: “${esc(o.q)}”.` : ""}</span></div><span class="pill" data-h="off">${esc(where(o.pos) || "–")}</span></div>`).join("")}</div>`;
  h += `<h4>What it tried</h4>` + (tried.length ? `<div class="rows">${tried.slice(0, 6).map(e => { const v = e.verdict ? VERD[e.verdict] || ["–", "off"] : ["Measuring", "warn"];
      return `<div class="row"><div class="g"><b>${esc(e.what)}</b><span>${esc(e.site)}${esc(e.path === "/" ? "" : e.path)} · since ${esc(dayLbl(e.since))}${e.after ? ` · click rate ${pctS(e.before.ctr)} → ${pctS(e.after.ctr)}, spot ${esc(Math.round(e.before.pos || 0))} → ${esc(Math.round(e.after.pos || 0))}` : ""}</span></div><span class="pill" data-h="${v[1]}">${esc(v[0])}</span></div>`; }).join("")}</div>`
    : `<div class="empty">Nothing tried yet. Each change gets 14 days, then it's kept or undone.</div>`);
  return h; }

function html(){
  const M = HQ.model(), d = M.P && M.P.srch, hs = M.hs || null;
  let h = `<section class="card" id="search"><h2>Search on Google</h2><p class="sub">Where each of your sites shows up when people search Google. "Page 5" means people have to scroll to Google's fifth page to find it. Google reports about 3 days late.</p>`;
  if (!d) return h + `<div class="empty">${M.locked ? "Unlock HQ to see your Google rankings." : "Waiting for the search worker's first run."}</div></section>`;
  h += `<div class="srch-sites">${(d.sites || []).map(s => siteCard(s, hs)).join("")}</div>`;
  h += `<div class="srch-w">${worker(d)}</div>`;
  return h + `<p class="xs dim srch-foot">Updated ${esc(dayLbl(d.t))} · ${esc(d.src || "Google Search Console")}</p></section>`; }

const CSS = `#search .srch-sites{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr))}
#search .srch-site{background:var(--card2);border:1px solid var(--line);border-radius:14px;padding:16px;display:grid;gap:10px;align-content:start;min-width:0}
#search .srch-site header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;align-items:flex-start} #search .srch-site header>div:first-child{min-width:0;flex:1 1 150px}
#search .srch-site h3{margin:0;font-size:17px;word-break:break-word} #search .srch-site header p{margin:2px 0 0}
#search .srch-where{text-align:right;display:grid;justify-items:end;flex:none} #search .srch-big{font-size:26px;font-weight:800;line-height:1.1} #search .srch-none{font-size:16px;font-weight:700;padding-top:3px}
#search .srch-kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:8px}
#search .srch-kv>div{display:grid;gap:2px} #search .srch-kv span{color:var(--mut);font-size:12.5px} #search .srch-kv b{font-size:19px;font-weight:750}
#search .srch-tr{margin:0} #search .srch-up{color:var(--ok);font-weight:650} #search .srch-down{color:var(--warn);font-weight:650}
#search .srch-ch{margin:0} #search .srch-ch svg{width:100%;height:56px;display:block} #search .srch-ch rect{fill:var(--line2)} #search .srch-ch rect.clk{fill:var(--sky,#38BDF8)}
#search .srch-ch figcaption{display:flex;justify-content:space-between;gap:8px;margin-top:4px} #search .srch-ch figcaption span:nth-child(2){text-align:center}
#search details summary{cursor:pointer;color:var(--ink2);font-weight:650;font-size:14px} #search details table{margin-top:6px;font-size:13.5px}
#search .srch-path{display:block} #search .srch-note{margin:0;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,var(--warn) 9%,transparent)}
#search .srch-w{margin-top:20px} #search .srch-w h3{margin:0 0 4px} #search .srch-w h4{margin:18px 0 8px;font-size:14px;color:var(--ink2)} #search .srch-lead{margin:0 0 12px;max-width:70ch}
#search .srch-ideas{display:grid;gap:12px} #search .srch-idea{border:1px solid var(--line);border-radius:14px;padding:14px;display:grid;gap:10px;min-width:0}
#search .srch-ih{display:flex;flex-wrap:wrap;gap:8px;align-items:center} #search .srch-why{margin:0;color:var(--ink2)}
#search .srch-ba{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))}
#search .srch-g{background:#fff;color:#202124;border-radius:12px;padding:12px 14px;font-family:Arial,Helvetica,sans-serif;min-width:0}
#search .srch-g .dim{color:#70757a;font-weight:700;text-transform:uppercase;letter-spacing:.04em;font-size:12px}
#search .srch-gu{margin:4px 0 2px;font-size:12.5px;color:#4d5156;word-break:break-all} #search .srch-gt{margin:0 0 4px;font-size:17px;line-height:1.3;color:#1a0dab}
#search .srch-gd{margin:0;font-size:13.5px;line-height:1.45;color:#4d5156} #search .srch-foot{margin:14px 0 0}`;
if (!document.getElementById("srch-css")){ const st = document.createElement("style"); st.id = "srch-css"; st.textContent = CSS; document.head.appendChild(st); }

HQ.search = {html, siteCard, worker, visits};
})();
