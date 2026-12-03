// Retired approve links (Dec 3, 2026: one owner passcode replaces Face ID, so approve links are gone).
// Runs its own local API on a throwaway database. Nothing here touches live data.
//   cd api && node ../tests/hq_ok.mjs
// API checks: every /api/hq/ok* route (open a link, read one, answer, post a result, even with a body that used to work)
// answers HTTP 410 with the plain text "Approve in HQ with your passcode." and stores nothing.
// Page checks (phone size): hq/ok/ is a plain notice: it says where to approve, has no script, no WebAuthn, no button
// that approves, and makes no network call.
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, readFileSync, existsSync, statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import http from "node:http";
import {createRequire} from "node:module";

const PORT = 8803, API = "http://127.0.0.1:" + PORT, MSG = "Approve in HQ with your passcode.";
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const here = p => fileURLToPath(new URL(p, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "hqok-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}));
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {stdio: process.env.HQOK_DEBUG ? "inherit" : "ignore", detached: true});
let srv = null;
const stop = () => { try { process.kill(-dev.pid); } catch(e){} try { srv && srv.close(); } catch(e){} try { rmSync(dir, {recursive: true, force: true}); } catch(e){} };
const call = async (m, p, b) => { const r = await fetch(API + p, {method: m, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, ...(b ? {body: JSON.stringify(b)} : {})}); return {s: r.status, t: await r.text(), ct: r.headers.get("content-type") || ""}; };
const h64 = "a".repeat(64);

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }

  for (const [m, p, b] of [["POST", "/api/hq/ok", {h: h64, rec: "{}", exp: "1", ts: "1", nonce: "b".repeat(16), sig: "c".repeat(88)}],
      ["POST", "/api/hq/ok/result", {h: h64, res: "{}", ts: "1", nonce: "b".repeat(16), sig: "c".repeat(88)}],
      ["GET", "/api/hq/ok/" + h64], ["POST", "/api/hq/ok/answer", {t: h64, ans: {id: "AAAAAAAAAAAA", cdj: "AAAAAAAAAAAA", ad: "AAAAAAAAAAAA", sig: "AAAAAAAAAAAA"}}]]){
    const r = await call(m, p, b);
    ok(r.s === 410 && r.t === MSG && /^text\/plain/.test(r.ct), `${m} ${p.replace(h64, "<h>")} answers 410 "${MSG}" as plain text (got ${r.s} ${JSON.stringify(r.t.slice(0, 60))})`);
  }
  const rows = sql("SELECT COUNT(*) AS n FROM hq_ok").flatMap(x => x.results || [])[0];
  ok(rows && rows.n === 0, "the retired routes stored nothing (hq_ok is empty)");

  // the page: a plain notice
  const html = readFileSync(here("../hq/ok/index.html"), "utf8");
  ok(!/<script/i.test(html) && !/PublicKeyCredential|navigator\.credentials|webauthn/i.test(html) && !/Face ?ID|passkey/i.test(html), "the page has no script and no WebAuthn / Face ID / passkey code or copy");
  let pw; try { pw = createRequire(import.meta.url)("playwright"); } catch(e){ try { pw = createRequire(here("../api/package.json"))("playwright"); } catch(e2){} }
  if (!pw){ ok(false, "playwright is not installed"); }
  else {
    const browser = await pw.chromium.launch();
    srv = http.createServer((q, r) => { const f = here("../") + decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "").replace(/\/$/, "/index.html");
      if (f.includes("..") || !existsSync(f) || statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
      r.writeHead(200, {"Content-Type": "text/html"}); r.end(readFileSync(f)); });
    const base = await new Promise(k => srv.listen(0, "127.0.0.1", () => k(`http://127.0.0.1:${srv.address().port}`)));
    const ctx = await browser.newContext({viewport: {width: 390, height: 844}}), page = await ctx.newPage(), errs = [], reqs = [];
    page.on("pageerror", e => errs.push(String(e))); page.on("request", q => { if (!q.url().startsWith(base)) reqs.push(q.url()); });
    await page.goto(base + "/hq/ok/#t=" + h64);
    const body = await page.innerText("body");
    ok(body.includes(MSG) && /Approvals tab/.test(body) && /Nothing was approved/.test(body), "the page tells him to approve in HQ with his passcode");
    ok((await page.$$("button, input")).length === 0, "the page has no button or field that could approve");
    ok(!reqs.length && !errs.length, "no network call and no page errors" + (reqs.length || errs.length ? ": " + [...reqs, ...errs].join(" | ") : ""));
    await browser.close(); }
} catch(e){ console.log("::error::" + (e && e.stack || e)); failed++; }
finally { stop(); }
console.log(failed ? `${failed} failed` : "Approve links retired: every route answers 410, the page is a plain notice");
process.exit(failed ? 1 : 0);
