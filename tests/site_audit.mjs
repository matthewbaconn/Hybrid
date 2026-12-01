// The site audit tool (Dec 1, 2026; tools/site-audit.mjs, Unlighthouse). Pure Node: no network, no Chrome.
// Checks: safe argument handling, the Unlighthouse version is pinned, our scans skip the visit counter and Clarity
// (ms_own=1 cookie), and the summary picks out failing SEO checks and the slowest pages correctly.   node tests/site_audit.mjs
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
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
// Unlighthouse renames report folders (drops .html, lower-cases), so reports are found by the URL inside them
const tmp = mkdtempSync(join(tmpdir(), "site-audit-test-"));
try {
  const put = (folder, url, rep) => { mkdirSync(join(tmp, "reports", folder), {recursive: true}); writeFileSync(join(tmp, "reports", folder, "lighthouse.json"), JSON.stringify({requestedUrl: url, ...rep})); };
  put("5k-plan-for-beginners", "https://milesetapp.com/5k-plan-for-beginners.html", lh([["document-title", 0]], []));
  put("guides/hyrox-pace", "https://milesetapp.com/Guides/Hyrox_Pace/", lh([["is-crawlable", null, "error"], ["canonical", 0.5]], []));
  const find = T.readReports(tmp);
  ok(find("/5k-plan-for-beginners.html") && find("/5k-plan-for-beginners.html").audits["document-title"], "a .html page's report is found though its folder name has no .html");
  ok(find("/guides/hyrox_pace") && !find("/nope"), "mixed-case and trailing-slash paths match; an unknown page gives no report");
  const s2 = T.summarize({routes: [{path: "/5k-plan-for-beginners.html", categories: {}}, {path: "/Guides/Hyrox_Pace/", categories: {}}, {path: "/lost", categories: {}}]}, find);
  ok(s2.seo_issues.some(i => i.id === "document-title"), "a failing check on a .html page is reported, not hidden");
  ok(s2.seo_issues.some(i => i.id === "canonical") , "a binary check passes only at a full score");
  ok(s2.not_checked.length === 1 && s2.not_checked[0].id === "is-crawlable" && !s2.seo_issues.some(i => i.id === "is-crawlable"), "a check that errored is listed as couldn't be checked, not as passing");
  ok(s2.no_report.length === 1 && s2.no_report[0] === "/lost", "a page with no report is named, not treated as clean");
  const md2 = T.toMarkdown({page_limit: 40, ...s2}, "https://milesetapp.com/", "now");
  ok(md2.includes("(limit 40)") && md2.includes("couldn't run") && md2.includes("No detailed report found for 1 page"), "the plain summary says what couldn't be checked");
} finally { rmSync(tmp, {recursive: true, force: true}); }
{ let threw = false; try { T.parseArgs(["--site", "https://a@b.com/"]); } catch(e){ threw = true; } ok(threw, "an address with a user name in it is refused"); }
ok(T.parseArgs(["--pages"]).pages === 40 && T.parseArgs(["--site"]).site === "https://milesetapp.com/", "a flag with no value keeps the default");
process.exit(failed ? 1 : 0);
