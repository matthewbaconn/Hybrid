// The site audit tool (Dec 1, 2026; tools/site-audit.mjs, Unlighthouse). Pure Node: no network, no Chrome.
// Checks: safe argument handling, the Unlighthouse version is pinned, our scans skip the visit counter and Clarity
// (ms_own=1 cookie), and the summary picks out failing SEO checks and the slowest pages correctly.   node tests/site_audit.mjs
import {readFileSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T = await import(join(ROOT, "tools", "site-audit.mjs"));
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "site audit: " + m); if (!c) failed++; };

const d = T.parseArgs([]);
ok(d.site === "https://milesetapp.com/" && d.pages === 40 && d.desktop === false, "defaults: milesetapp.com, 40 pages, phone view");
ok(T.parseArgs(["--pages", "9999"]).pages === 200 && T.parseArgs(["--pages", "x"]).pages === 40, "page count is capped and junk falls back");
for (const bad of ["milesetapp.com", "https://milesetapp.com/x?y=1", "file:///etc/passwd", "https://a.com/;rm -rf"])
  { let threw = false; try { T.parseArgs(["--site", bad]); } catch(e){ threw = true; } ok(threw, "a non-site address is refused: " + bad); }
ok(/^@unlighthouse\/cli@\d+\.\d+\.\d+$/.test(T.UH), "the Unlighthouse version is pinned, never latest");
const SRC = readFileSync(join(ROOT, "tools", "site-audit.mjs"), "utf8");
ok(SRC.includes('"--cookies", "ms_own=1"'), "scans carry ms_own=1 so they never count as visits or reach Clarity");
ok(!/shell:\s*true/.test(SRC) && /spawnSync\("npx", args/.test(SRC), "runs npx with an argument list, no shell");

const lh = (seo, perf) => ({categories: {seo: {auditRefs: seo.map(([id]) => ({id, weight: 1}))}, performance: {auditRefs: perf.map(([id]) => ({id, weight: 0}))}},
  audits: Object.fromEntries([...seo, ...perf].map(([id, score, mode]) => [id, {id, title: id + " title", score, scoreDisplayMode: mode || "binary"}]))});
const reports = {
  "/": lh([["meta-description", 1], ["canonical", 0]], [["render-blocking-resources", 0.5, "metricSavings"]]),
  "/hyrox-training-plan": lh([["meta-description", 0], ["canonical", 0], ["structured-data", null, "manual"]], [["uses-long-cache-ttl", 1]]),
};
const ci = {routes: [
  {path: "/", score: 0.9, categories: {performance: {score: 0.60}, seo: {score: 0.90}, accessibility: {score: 1}, "best-practices": {score: 1}}, metrics: {"largest-contentful-paint": {numericValue: 3420}}},
  {path: "/hyrox-training-plan", score: 0.8, categories: {performance: {score: 0.96}, seo: {score: 0.70}, accessibility: {score: 0.9}, "best-practices": {score: 0.96}}, metrics: {}},
]};
const s = T.summarize(ci, p => reports[p] || null);
ok(s.pages_scanned === 2 && s.average.performance === 78 && s.average.seo === 80, "averages are out of 100");
ok(s.seo_issues[0].id === "canonical" && s.seo_issues[0].pages.length === 2 && s.seo_issues[1].id === "meta-description" && s.seo_issues[1].pages[0] === "/hyrox-training-plan", "failing SEO checks are counted per page, most common first");
ok(!s.seo_issues.some(i => i.id === "structured-data"), "manual checks (no score) aren't reported as failures");
ok(s.slowest[0].path === "/" && s.slowest[0].lcp_s === 3.4, "slowest page first, with its largest paint in seconds");
ok(s.speed_issues.length === 1 && s.speed_issues[0].id === "render-blocking-resources", "speed problems come from the page's performance checks");
const md = T.toMarkdown(s, "https://milesetapp.com/", "2026-12-01 20:00 UTC");
ok(md.startsWith("Site audit of https://milesetapp.com/") && md.includes("canonical title: 2 pages") && md.includes("- /: 60, 3.4s"), "the plain summary reads right");
ok(T.summarize({}, null).pages_scanned === 0 && T.toMarkdown(T.summarize({}, null), "x", "y").includes("No SEO check fails"), "an empty scan doesn't crash");
process.exit(failed ? 1 : 0);
