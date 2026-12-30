// A sign-up must never be lost to a slow server (Dec 23, 2026, Matthew: "I just don't wanna lose sign ups"; the database now and
// then holds every answer for up to 20 seconds). Real browser, API mocked with a server that remembers its accounts. Checks: after
// 4 seconds the form says it's still working; a slow answer that comes is asked for once; when the account was made but the answer
// never came, the app finishes the sign-up by itself with one account and no "already has an account"; the same on the next tap;
// someone else's email still says it's taken; no answer at all says so and the button works again with everything still typed in.
//   node tests/slow_signup.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const root = process.env.ROOT || fileURLToPath(new URL("../", import.meta.url)), PORT = 8819, SHOTS = process.env.SHOTS;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const PW = "Testpass123-1!", EM = "new@t.test", TAKEN = "That email already has an account. Log in instead.";
// how: what each sign-up try does, in order. "lost" = the account is made, the answer never comes; "drop" = made, then the
// connection breaks; "silent" = nothing happens at all; a number = answered after that many ms. Old server: a repeat is a 409.
async function open(how, {taken = {}} = {}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), n = {}, accounts = {...taken}; let made = 0;
  await p.addInitScript(() => { try { localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); } catch(e){} });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|accounts\.google|connect\.facebook/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const q = r.request(), u = new URL(q.url()).pathname; n[u] = (n[u] || 0) + 1;
    const user = {id: "u1234567890abcdef", email: EM, name: "Newbie", terms_at: "x", created: new Date().toISOString()};
    const say = (status, json) => r.fulfill({status, json}).catch(() => {});
    if (u === "/api/signup"){ const d = q.postDataJSON(), act = how[n[u] - 1] ?? 0;
      if (act === "silent") return;
      if (typeof act === "number" && act) await new Promise(x => setTimeout(x, act));
      if (accounts[d.email]) return say(409, {error: TAKEN});
      accounts[d.email] = d.password; made++;
      if (act === "lost") return;
      if (act === "drop") return r.abort().catch(() => {});
      return say(200, {token: "a".repeat(64), user}); }
    if (u === "/api/login"){ const d = q.postDataJSON(); return accounts[d.email] === d.password ? say(200, {token: "b".repeat(64), user}) : say(401, {error: "Email or password is wrong."}); }
    return say(200, u === "/api/me" ? {user, profile: null, done: [], food: [], checkins: [], weights: [], activities: []} : u === "/api/auth/google/config" ? {} : {left: 80}); });
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForSelector(".welcome h1");
  await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "authsignup"; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); });
  await p.fill("#a-email", EM); await p.fill("#a-pass", PW); await p.fill("#a-name", "Newbie"); await p.check("#a-agree");
  const go = () => p.click('#authform [type="submit"]'); const t0 = Date.now(); await go();
  return {ctx, p, n, go, t0, made: () => made};
}
const inApp = (p, ms) => p.waitForFunction(() => !document.getElementById("authform") && !document.querySelector(".welcome h1") && !!document.querySelector(".setup"), null, {timeout: ms}).then(() => true, () => false);   // signed in, on the first setup question
const err = (p, ms) => p.waitForSelector("#authform .err:not(:empty)", {timeout: ms}).then(() => p.innerText("#authform .err"), () => "");
const line = (p, ms) => p.waitForSelector("#a-wait", {timeout: ms}).then(() => p.innerText("#a-wait"), () => "");
const secs = t0 => Math.round((Date.now() - t0) / 1000) + " s";
const run = async (name, f) => { try { await f(); } catch(e){ t(false, name + ": crashed: " + (e && e.message)); } };
try { await Promise.all([
  run("normal", async () => { const {ctx, p, n} = await open([]);
    t(await inApp(p, 7000) && n["/api/signup"] === 1 && !n["/api/login"], "a normal sign-up asks once"); await ctx.close(); }),
  run("slow", async () => { const {ctx, p, n, t0, made} = await open([20000]);
    const early = await p.waitForTimeout(2500).then(() => p.locator("#a-wait").count()), said = await line(p, 5000);
    if (SHOTS) await p.screenshot({path: SHOTS + "/still-working.png"});
    t(early === 0 && /Still making your account/.test(said) && await p.locator('#authform [type="submit"][disabled]').count() === 1, "after 4 seconds it says it's still working (\"" + said + "\")");
    t(await inApp(p, 26000) && n["/api/signup"] === 1 && made() === 1, "an answer that takes 20 seconds is waited for, asked once, and in (" + secs(t0) + ")"); await ctx.close(); }),
  run("lost", async () => { const {ctx, p, n, t0, made} = await open(["lost"]);
    t(await inApp(p, 40000) && made() === 1 && n["/api/signup"] === 2 && n["/api/login"] === 1, "the account was made but the answer never came: the sign-up finishes by itself, one account (" + secs(t0) + ")"); await ctx.close(); }),
  run("drop", async () => { const {ctx, p, n, go, made} = await open(["drop"]);
    const said = await err(p, 9000); await go();
    t(/Couldn't reach the server/.test(said) && await inApp(p, 9000) && made() === 1 && n["/api/login"] === 1, "the signal dropped right after the account was made: the next tap goes in, no \"already has an account\""); await ctx.close(); }),
  run("taken", async () => { const {ctx, p, n} = await open([], {taken: {[EM]: "Someone-else-1!"}});
    t(await err(p, 9000) === TAKEN && !n["/api/login"], "an email that really has an account still says so, with no log-in try"); await ctx.close(); }),
  run("taken after a lost try", async () => { const {ctx, p, n} = await open(["silent"], {taken: {[EM]: "Someone-else-1!"}});
    t(await err(p, 40000) === TAKEN && n["/api/login"] === 1, "the same after a try with no answer: another person's account is never opened"); await ctx.close(); }),
  run("silent", async () => { const {ctx, p, n, go, made} = await open(["silent", "silent"]);
    const said = await err(p, 70000);
    if (SHOTS) await p.screenshot({path: SHOTS + "/gave-up.png"});
    t(/taking too long/.test(said) && n["/api/signup"] === 2 && await p.inputValue("#a-pass") === PW && await p.inputValue("#a-email") === EM && await p.locator("#a-wait").count() === 0, "no answer twice: it says so, with everything still typed in (\"" + said + "\")");
    await go(); t(await inApp(p, 9000) && made() === 1, "and the next tap makes the one account"); await ctx.close(); }),
]); } finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "slow sign-ups: all checks pass"); process.exit(bad ? 1 : 0);
