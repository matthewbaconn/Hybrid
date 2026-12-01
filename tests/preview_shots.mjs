// Preview pictures for Matthew's HQ card (Dec 1, 11:29 AM: "I want a preview of what it looks like, or what it does, or
// how it works ... and then I'll approve it"). The ship gate runs this on the build it just tested locally, never on the
// live site, and saves one phone and one desktop JPEG small enough for one sealed HQ mailbox row (25,000 bytes each).
//
//   node tests/preview_shots.mjs --url http://localhost:8000/#today --out <relay>/previews/pr-<n>/<head7> [--setup x.mjs]
//
// --setup: a small module whose default export is `async (page, {url, size}) => {}`; it runs after the page loads, for
// a screen behind sign-in (sign in a TEST member on the local API) or a tap away. Writes <out>-mobile.jpg and
// <out>-desktop.jpg and prints their sizes. `--selftest` checks this script against a local test page.
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";

export const MAX = 25000;                                   // vesper/golive.py MAX_SHOT
const SIZES = {mobile: {viewport: {width: 390, height: 844}, scales: [1, 0.75, 0.6, 0.5], isMobile: true, hasTouch: true},
               desktop: {viewport: {width: 1280, height: 800}, scales: [0.5, 0.4, 0.3], isMobile: false, hasTouch: false}};
const QUALITY = [70, 55, 42, 32, 24, 18];
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/;

const arg = (a, k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : ""; };

export async function shoot({url, out, setup}){
  if (!LOCAL.test(url || "")) throw new Error("previews come from the local test build only (http://localhost...), never the live site");
  if (!out) throw new Error("--out <dir>/<head7> is needed");
  fs.mkdirSync(path.dirname(path.resolve(out)), {recursive: true});
  const fn = setup ? (await import(pathToFileURL(path.resolve(setup)).href)).default : null;
  const browser = await chromium.launch(), done = {};
  try {
    for (const [size, S] of Object.entries(SIZES)){
      let best = null;
      for (const scale of S.scales){
        const ctx = await browser.newContext({viewport: S.viewport, deviceScaleFactor: scale, isMobile: S.isMobile, hasTouch: S.hasTouch});
        const page = await ctx.newPage();
        await page.goto(url, {waitUntil: "networkidle", timeout: 30000}).catch(() => page.goto(url, {waitUntil: "load", timeout: 30000}));
        if (fn) await fn(page, {url, size});
        await page.waitForTimeout(600);
        for (const quality of QUALITY){
          const buf = await page.screenshot({type: "jpeg", quality, animations: "disabled"});
          best = buf; if (buf.length <= MAX) break;
        }
        await ctx.close();
        if (best && best.length <= MAX) break;
      }
      if (!best || best.length > MAX) throw new Error(`the ${size} picture stays over ${MAX} bytes; pick a simpler screen or pass --no-shots to the gate`);
      const file = `${out}-${size}.jpg`; fs.writeFileSync(file, best); done[size] = {file, bytes: best.length};
    }
  } finally { await browser.close(); }
  return done;
}

async function selftest(){
  const html = `<!doctype html><meta name=viewport content="width=device-width"><body style="font:16px system-ui;margin:0">
    <h1 style="background:#ff5a1f;color:#fff;padding:20px">TEST preview</h1>${"<p>Line of text for the preview test.</p>".repeat(40)}`;
  const srv = http.createServer((q, r) => { r.writeHead(200, {"Content-Type": "text/html"}); r.end(html); }).listen(0);
  const port = srv.address().port, dir = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "pv-"));
  const errs = [], check = (c, what) => { console.log((c ? "ok   " : "FAIL ") + what); if (!c) errs.push(what); };
  try {
    let refused = false; try { await shoot({url: "https://milesetapp.com/", out: path.join(dir, "x")}); } catch(e){ refused = /local test build/.test(e.message); }
    check(refused, "refuses the live site");
    const r = await shoot({url: `http://localhost:${port}/`, out: path.join(dir, "abc1234")});
    for (const v of ["mobile", "desktop"]){
      const b = fs.readFileSync(r[v].file);
      check(b[0] === 0xff && b[1] === 0xd8 && b.length <= MAX && r[v].file.endsWith(`abc1234-${v}.jpg`), `${v}: a JPEG of ${b.length} bytes, within ${MAX}`);
    }
  } finally { srv.close(); }
  console.log(errs.length ? `${errs.length} failed` : "all passed"); process.exit(errs.length ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href){
  const a = process.argv.slice(2);
  if (a.includes("--selftest")) await selftest();
  else {
    try { const r = await shoot({url: arg(a, "--url"), out: arg(a, "--out"), setup: arg(a, "--setup")});
      for (const [v, x] of Object.entries(r)) console.log(`${v}: ${x.file} (${x.bytes} bytes)`); }
    catch(e){ console.error("STOP: " + e.message); process.exit(2); }
  }
}
