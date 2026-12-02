#!/usr/bin/env node
// Site audit for the growth workers (Dec 1, 2026, Matthew: free, open-source growth tools "to build the business").
// Runs Unlighthouse (MIT, https://unlighthouse.dev), a free open-source CLI that runs Google Lighthouse on every page of
// a site, then boils it down to what a worker acts on: the slowest pages, pages with SEO problems and which checks fail.
// Read-only: it only loads public pages. No account, no key, no cost.
//
//   node tools/site-audit.mjs                          # milesetapp.com, up to 40 pages, phone view
//   node tools/site-audit.mjs --site https://milesetapp.com/ --pages 15 --desktop --out site-audit
//   node tools/site-audit.mjs --summarize site-audit   # re-read an earlier run without scanning again
//
// - Needs Node 18+ and Chrome. Unlighthouse downloads its own Chrome the first time; set CHROME_PATH to use one already
//   installed (the Mac, Stark and GitHub runners have one).
// - Every request carries the ms_own=1 cookie, so these scans never count as website visits and never show up in
//   Clarity recordings (the same mark Matthew's own browsers use, api/worker.js isOwn).
// - The Unlighthouse version is pinned (UH below). Bump it on purpose, never "latest".
// - Output: <out>/summary.md (plain text for a report or HQ) and <out>/summary.json (for workers), plus Unlighthouse's
//   own per-page Lighthouse reports under <out>/reports/.
// Tested by tests/site_audit.mjs (pure Node, no network, no Chrome).

import {spawnSync} from "node:child_process";
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

export const UH = "@unlighthouse/cli@0.20.0";
const CATS = ["performance", "accessibility", "best-practices", "seo"];
const pct = s => (typeof s === "number" && Number.isFinite(s)) ? Math.round(s * 100) : null;

/** Command-line options, with safe defaults. Pure. */
export function parseArgs(argv){
  const o = {site: "https://milesetapp.com/", pages: 40, desktop: false, out: "site-audit", summarize: ""};
  for (let i = 0; i < argv.length; i++){
    const a = argv[i], v = argv[i + 1];
    if (a === "--site" && v){ o.site = v; i++; }
    else if (a === "--pages" && v){ o.pages = Math.max(1, Math.min(200, parseInt(v, 10) || 40)); i++; }
    else if (a === "--out" && v){ o.out = v; i++; }
    else if (a === "--summarize" && v){ o.summarize = v; i++; }
    else if (a === "--desktop") o.desktop = true;
  }
  if (!/^https?:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(o.site)) throw new Error("--site must be a plain site address like https://milesetapp.com/");
  return o;
}

/** The checks that failed on one page, from its Lighthouse report: [{id, title, category, error?}]. Pure.
 *  A binary check passes only at 1 (as in Lighthouse); a scored check fails under 0.9. A check that errored is
 *  listed with error:true ("couldn't be checked"), so a page whose crawl check broke never looks clean. */
export function failedAudits(lh, categories){
  const out = [];
  if (!lh || !lh.categories || !lh.audits) return out;
  for (const cat of categories || ["seo"]){
    const c = lh.categories[cat];
    if (!c || !Array.isArray(c.auditRefs)) continue;
    for (const ref of c.auditRefs){
      const a = lh.audits[ref.id];
      if (!a) continue;
      const title = String(a.title || a.id);
      if (a.scoreDisplayMode === "error"){ out.push({id: a.id, title, category: cat, error: true}); continue; }
      if (typeof a.score !== "number") continue;
      if (a.scoreDisplayMode === "binary" ? a.score !== 1 : (["numeric", "metricSavings"].includes(a.scoreDisplayMode) && a.score < 0.9))
        out.push({id: a.id, title, category: cat});
    }
  }
  return out;
}

/** The path a report was for ("/5k-plan.html" -> "/5k-plan.html"), lower-cased and without a trailing slash. Pure. */
export function pathKey(u){
  let p = String(u || "/");
  try { if (/^https?:/i.test(p)) p = new URL(p).pathname; } catch(e){}
  p = p.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  try { p = decodeURIComponent(p); } catch(e){}
  return p.toLowerCase();
}

/** Turn Unlighthouse's ci-result.json plus per-page Lighthouse reports into a short worker summary. Pure. */
export function summarize(ci, reportFor){
  const routes = (ci && Array.isArray(ci.routes)) ? ci.routes : [];
  const avg = {};
  for (const c of CATS){
    const xs = routes.map(r => r.categories && r.categories[c] && r.categories[c].score).filter(x => typeof x === "number");
    avg[c] = xs.length ? pct(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  }
  const missing = [];
  const pages = routes.map(r => {
    const lh = reportFor ? reportFor(r.path) : null;
    if (reportFor && !lh) missing.push(r.path);
    const lcp = r.metrics && r.metrics["largest-contentful-paint"];
    return {path: r.path, score: pct(r.score),
      performance: pct(r.categories?.performance?.score), seo: pct(r.categories?.seo?.score),
      accessibility: pct(r.categories?.accessibility?.score), lcp_s: lcp && typeof lcp.numericValue === "number" ? Math.round(lcp.numericValue / 100) / 10 : null,
      failed: failedAudits(lh, ["seo", "performance"])};
  });
  const counts = {};
  for (const p of pages) for (const f of p.failed){
    const k = (f.error ? "error:" : "") + f.id;
    (counts[k] = counts[k] || {id: f.id, title: f.title, category: f.category, error: !!f.error, pages: []}).pages.push(p.path);
  }
  const issues = Object.values(counts).sort((a, b) => b.pages.length - a.pages.length || a.id.localeCompare(b.id));
  const by = k => pages.filter(p => typeof p[k] === "number").sort((a, b) => a[k] - b[k]).slice(0, 5);
  return {pages_scanned: pages.length, average: avg, slowest: by("performance"), weakest_seo: by("seo"),
    seo_issues: issues.filter(i => i.category === "seo" && !i.error), speed_issues: issues.filter(i => i.category === "performance" && !i.error),
    not_checked: issues.filter(i => i.error), no_report: missing, pages};
}

/** Plain-language summary for a report. Pure. */
export function toMarkdown(s, site, when){
  const L = [];
  L.push(`Site audit of ${site} (${when}), ${s.pages_scanned} page${s.pages_scanned === 1 ? "" : "s"}${s.page_limit ? ` (limit ${s.page_limit})` : ""}.`, "");
  L.push(`Averages: speed ${s.average.performance ?? "?"}, SEO ${s.average.seo ?? "?"}, accessibility ${s.average.accessibility ?? "?"}, best practices ${s.average["best-practices"] ?? "?"} (out of 100).`, "");
  if (s.seo_issues.length){
    L.push("SEO checks that fail:");
    for (const i of s.seo_issues.slice(0, 8)) L.push(`- ${i.title}: ${i.pages.length} page${i.pages.length === 1 ? "" : "s"} (${i.pages.slice(0, 4).join(", ")}${i.pages.length > 4 ? ", ..." : ""})`);
    L.push("");
  } else L.push("No SEO check fails on any page.", "");
  if (s.slowest.length){
    L.push("Slowest pages (speed score, largest paint):");
    for (const p of s.slowest) L.push(`- ${p.path}: ${p.performance}${p.lcp_s != null ? `, ${p.lcp_s}s` : ""}`);
    L.push("");
  }
  if (s.speed_issues.length){
    L.push("Most common speed problems:");
    for (const i of s.speed_issues.slice(0, 5)) L.push(`- ${i.title}: ${i.pages.length} page${i.pages.length === 1 ? "" : "s"}`);
    L.push("");
  }
  if ((s.not_checked || []).length){
    L.push("Checks that couldn't run (treat as unknown, not passing):");
    for (const i of s.not_checked.slice(0, 5)) L.push(`- ${i.title}: ${i.pages.length} page${i.pages.length === 1 ? "" : "s"}`);
    L.push("");
  }
  if ((s.no_report || []).length) L.push(`No detailed report found for ${s.no_report.length} page${s.no_report.length === 1 ? "" : "s"}, so their checks are unknown: ${s.no_report.slice(0, 4).join(", ")}${s.no_report.length > 4 ? ", ..." : ""}`);
  return L.join("\n").trim() + "\n";
}

/** Every reports/**\/lighthouse.json under dir, keyed by the page it was for (Unlighthouse renames folders, e.g. drops
 *  ".html" and lower-cases, so the folder name can't be rebuilt from the path). */
export function readReports(dir){
  const byPath = new Map(), root = join(dir, "reports");
  const walk = (d, depth) => {
    if (depth > 12) return;
    let names = [];
    try { names = readdirSync(d, {withFileTypes: true}); } catch(e){ return; }
    for (const n of names){
      const f = join(d, n.name);
      if (n.isDirectory()) walk(f, depth + 1);
      else if (n.name === "lighthouse.json"){
        try {
          const lh = JSON.parse(readFileSync(f, "utf8"));
          for (const u of [lh.requestedUrl, lh.finalUrl, lh.finalDisplayedUrl, lh.mainDocumentUrl]) if (u && !byPath.has(pathKey(u))) byPath.set(pathKey(u), lh);
        } catch(e){}
      }
    }
  };
  walk(root, 0);
  return path => byPath.get(pathKey(path)) || null;
}

function writeSummary(dir, site, pageLimit){
  const ci = JSON.parse(readFileSync(join(dir, "ci-result.json"), "utf8"));
  const s = {page_limit: pageLimit || null, ...summarize(ci, readReports(dir))};
  if (s.no_report.length) console.error(`site audit: no detailed report for ${s.no_report.length} page(s)`);
  const when = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  writeFileSync(join(dir, "summary.json"), JSON.stringify({site, when, ...s}, null, 2));
  const md = toMarkdown(s, site, when);
  writeFileSync(join(dir, "summary.md"), md);
  process.stdout.write(md);
}

async function main(){
  const o = parseArgs(process.argv.slice(2));
  if (o.summarize){ writeSummary(resolve(o.summarize), o.site); return; }
  const out = resolve(o.out);
  // Unlighthouse refuses to write into a folder holding files it didn't make, so the config lives in a temp folder
  mkdirSync(join(out, ".."), {recursive: true});
  const tmp = mkdtempSync(join(tmpdir(), "site-audit-")), cfg = join(tmp, "unlighthouse.config.mjs");
  const clean = () => { try { rmSync(tmp, {recursive: true, force: true}); } catch(e){} };
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { clean(); process.exit(130); });
  let r;
  try {
    const chrome = process.env.CHROME_PATH || "";
    writeFileSync(cfg, "export default " + JSON.stringify({
      scanner: {maxRoutes: o.pages, device: o.desktop ? "desktop" : "mobile"},
      ...(chrome ? {chrome: {useSystem: false, useDownloadFallback: false}, puppeteerOptions: {executablePath: chrome}} : {}),
    }, null, 2) + "\n");
    // --budget 1: a page fails Unlighthouse's own CI check only under 1/100, so a slow page never stops the run;
    // this tool reports scores instead of failing on them.
    const args = ["-y", "-p", UH, "unlighthouse-ci", "--site", o.site, "--config-file", cfg, "--reporter", "jsonExpanded",
      "--output-path", out, "--budget", "1", "--cookies", "ms_own=1", "--no-cache"];
    r = spawnSync("npx", args, {stdio: "inherit"});
  } finally { clean(); }
  if (r.error){ console.error("site audit: couldn't start the scan: " + r.error.message); process.exit(1); }
  if (r.status !== 0 || !existsSync(join(out, "ci-result.json"))){ console.error("site audit: the scan didn't finish (exit " + r.status + ")"); process.exit(1); }
  writeSummary(out, o.site, o.pages);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error("site audit:", e.message); process.exit(1); });
