// Free printable plan PDFs (no email gate). Pure Node, no network.
// Checks: both PDFs exist and look like PDFs; each ends with a clickable plan-builder link tagged for its own source;
// each page offers its PDF as a download with no email form around it; the PDF sources use miles and no green.
// Rebuild the PDFs with:  node tools/plan-pdfs.mjs      Run this test:  node tests/plan_pdfs.mjs
import {readFileSync, existsSync, statSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {inflateSync} from "node:zlib";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "plan pdfs: " + m); if (!c) failed++; };

const PLANS = [
  {name: "HYROX", pdf: "mileset-hyrox-8-week-plan.pdf", page: "hyrox-training-plan.html", src: "tools/plan-pdf/hyrox-8-week.html", tag: "pdf_hyrox", other: "pdf_half", goal: "hyrox"},
  {name: "half marathon", pdf: "mileset-half-marathon-10-week-plan-for-lifters.pdf", page: "half-marathon-plan-for-lifters.html", src: "tools/plan-pdf/half-10-week-lifters.html", tag: "pdf_half", other: "pdf_hyrox", goal: "half"},
];

// all text of a PDF as latin1: the raw file plus every inflated FlateDecode stream
function pdfText(buf) {
  let out = buf.toString("latin1");
  let i = 0;
  while ((i = buf.indexOf("stream", i)) >= 0) {
    let s = i + 6; if (buf[s] === 13) s++; if (buf[s] === 10) s++;
    const e = buf.indexOf("endstream", s); if (e < 0) break;
    try { out += "\n" + inflateSync(buf.subarray(s, e)).toString("latin1"); } catch (_) {}
    i = e + 9;
  }
  return out;
}

const pdfs = {};
for (const p of PLANS) {
  const f = join(ROOT, "home", "plans", p.pdf);
  const has = existsSync(f);
  ok(has, p.name + " PDF exists at home/plans/" + p.pdf);
  if (!has) continue;
  const buf = readFileSync(f), n = statSync(f).size;
  ok(buf.subarray(0, 5).toString() === "%PDF-", p.name + " file starts with %PDF-");
  ok(n > 5 * 1024 && n < 1.5 * 1024 * 1024, p.name + " PDF is a sensible size (" + Math.round(n / 1024) + " KB)");
  const pages = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
  ok(pages >= 2 && pages <= 6, p.name + " PDF is a few pages (" + pages + ")");
  pdfs[p.name] = pdfText(buf);
}
for (const p of PLANS) {
  const t = pdfs[p.name]; if (!t) continue;
  const link = "https://app.milesetapp.com/?src=" + p.tag + "&goal=" + p.goal;
  const uris = [...t.matchAll(/\/URI\s*\(([^)]*)\)/g)].map(m => m[1]);
  ok(uris.includes(link), p.name + " PDF has a clickable link to " + link);
  ok(uris.every(u => u.startsWith("https://app.milesetapp.com/?src=" + p.tag)), p.name + " PDF links only to its own tagged builder URL");
  ok(!t.includes(p.other), p.name + " PDF never mentions " + p.other);
  ok(t.includes("app.milesetapp.com") && t.includes("src=" + p.tag), p.name + " PDF prints the URL as visible text too");
  ok(new RegExp("plan builder", "i").test(t) || /plan\s*builder/i.test(readFileSync(join(ROOT, p.src), "utf8")), p.name + " PDF mentions the plan builder");
}

for (const p of PLANS) {
  const html = readFileSync(join(ROOT, "home", p.page), "utf8");
  const a = html.match(/<a\b[^>]*href="\/plans\/([^"]+\.pdf)"[^>]*>/);
  ok(a && a[1] === p.pdf, p.name + " page links /plans/" + p.pdf);
  ok(a && /\bdownload\b/.test(a[0]) && /class="btn"/.test(a[0]), p.name + " download link has the download attribute and the .btn style");
  ok(/Download the free PDF/.test(html), p.name + " page button says Download the free PDF");
  ok(!/<form\b/i.test(html) && !/<input[^>]*type="email"/i.test(html) && !/type=["']?email/i.test(html), p.name + " page has no form or email input (no gate)");
  ok(existsSync(join(ROOT, "home", "plans", p.pdf)), p.name + " linked PDF is in home/plans so the page link works");
  const s = readFileSync(join(ROOT, p.src), "utf8");
  ok(/\b\d+(\.\d+)?\s*mi\b/.test(s), p.name + " PDF source gives distances in miles");
  const noKm = s.replace(/<style[\s\S]*?<\/style>/g, "").replace(/\b(8|1) km\b/g, "").replace(/8 &times; 1 km/g, "").replace(/\d+(\.\d+)? g of carbs per kg/g, "");
  ok(!/\bkm\b/i.test(noKm.replace(/\bkg\b/g, "")), p.name + " PDF source has no km except the 1 km race-run format");
  ok(!/#34D399|#22c55e|green/i.test(s), p.name + " PDF source has no green");
  ok(/#800000/i.test(s) && /#BE383E/i.test(s), p.name + " PDF source uses the app maroon and red");
}

if (failed) { console.log("::error::" + failed + " plan pdf check(s) failed"); process.exit(1); }
console.log("ok plan pdfs: all checks passed");
