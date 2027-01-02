// Sign-up with email in the iPhone app (Jan 2, 2027): one row with Apple's list for where you heard of us, a switch for 18 or older, the password
// rules as one quiet line, and the same things sent. The web app keeps its own. Run: node tests/signup_ios.mjs   (OUT=<folder> saves pictures)
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright";
const {openApp, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : " " + JSON.stringify(x).slice(0, 700))); if (!ok) bad++; };
const b = await chromium.launch(), OUT = process.env.OUT;
try { for (const theme of OUT ? ["dark", "light"] : ["dark"]){
  const {p, ctx, errs} = await openApp(b, {native: true, out: true, theme, dsf: OUT ? 2 : 1}); await p.waitForTimeout(500); let sent = null; p.on("request", r => { if (/signup|register/.test(r.url()) && r.method() === "POST") sent = JSON.parse(r.postData()); });
  await p.evaluate(() => __t.ev("authv = {view: 'signup', err: '', busy: false}, render()")); await p.waitForTimeout(400);
  if (OUT) await p.screenshot({path: OUT + "/signup-" + theme + ".png", fullPage: true});
  t(await p.evaluate(() => !document.querySelector("#a-heard .chips") && document.querySelectorAll("#a-heard-s option").length === 10 && document.querySelector("#a-heard-note").closest("label").hidden), "where you heard of us is one row with every answer");
  await p.fill("#a-email", "made.up@example.com"); await p.fill("#a-pass", "Made-Up-pass99"); await p.fill("#a-name", "Alex"); t(await p.evaluate(() => document.querySelectorAll(".pw-chk li.met").length) === 3, "the password rules tick off");
  await p.selectOption("#a-heard-s", "other"); t(await p.isVisible("#a-heard-note"), "Other opens its own line"); await p.fill("#a-heard-note", "a poster"); await p.click("#a-agree"); await p.click("#authform button[type=submit]"); await p.waitForTimeout(500);
  t(sent && sent.email === "made.up@example.com" && JSON.stringify(sent).includes("other") && JSON.stringify(sent).includes("a poster"), "it all goes along", sent && Object.keys(sent)); t(!errs.length, "no errors", errs); await ctx.close(); }
  const w = await openApp(b, {native: false, out: true, dsf: 1}); await w.p.waitForTimeout(400); await w.p.evaluate(() => __t.ev("authv = {view: 'signup', err: '', busy: false}, render()")); await w.p.waitForTimeout(300); t(await w.p.evaluate(() => document.querySelectorAll("#a-heard .chips button").length === 9 && !document.querySelector("#a-heard-s, .agree.lgA-card") && /At least 10 characters/.test(document.querySelector(".pw-chk").textContent)), "the web app keeps its own"); await w.ctx.close();
} catch (e){ t(false, "ran to the end", String(e.stack)); }
await b.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
