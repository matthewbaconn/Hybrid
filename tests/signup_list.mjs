// Sign-up, January 1, 2027 (Matthew said yes to the picture): "Mileset's founder" isn't an answer to "Where did you hear about Mileset?", and Strava is the last of the
// logos. The server still takes the old answer (tests/signup_source.mjs).   Run: node tests/signup_list.mjs   (serves the app as the Worker does; SHOTS=<dir>; no live data)
import { chromium } from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), types = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/") p = "/index.html"; const f = [path.join(root, "jan1", p), path.join(root, p)].find(x => fs.existsSync(x));
  if (!f) return r.writeHead(404).end(); r.writeHead(200, {"content-type": types[path.extname(f)] || "application/octet-stream"}); r.end(fs.readFileSync(f)); });
await new Promise(ok => srv.listen(0, ok)); const at = "http://localhost:" + srv.address().port;
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; }, b = await chromium.launch();
for (const [w, scheme] of [[393, "dark"], [393, "light"], [360, "dark"], [320, "light"], [1280, "dark"]]){
  const c = await b.newContext({viewport: {width: w, height: 852}, deviceScaleFactor: 2, colorScheme: scheme}), p = await c.newPage(), sent = [], errs = [], n = w + " " + scheme + ": "; p.on("pageerror", e => errs.push(e.message));
  await p.route(u => !u.href.startsWith(at), r => { const u = new URL(r.request().url()); if (/\/api\/signup/.test(u.pathname)){ sent.push(r.request().postDataJSON()); return r.fulfill({status: 400, json: {error: "test stop"}, headers: {"access-control-allow-origin": "*"}}); }
    return u.pathname.startsWith("/api/") ? r.fulfill({json: {ok: true}, headers: {"access-control-allow-origin": "*"}}) : r.abort(); });
  await p.goto(at + "/?src=meta_launch_ad"); await p.waitForSelector(".view"); await p.waitForTimeout(2500);
  await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "authsignup"; document.querySelector(".view").appendChild(x); x.click(); }); await p.waitForSelector("#a-heard");
  const list = await p.$$eval("#a-heard [data-act=heardpick]", x => x.map(e => e.textContent));
  t(list.join("|") === "An Instagram or Facebook ad|Instagram post or Reel|TikTok|A friend|Google search|A coach or gym|A run club|A creator or ambassador|Other", n + "the nine answers, no founder " + (/founder/i.test(list) ? list : ""));
  await p.waitForFunction(() => [...document.querySelectorAll("#authform .ww-row img")].every(i => i.complete)); await p.waitForTimeout(700);   // the form slides in
  const logos = await p.$$eval("#authform .ww-row > *", x => x.filter(e => e.getBoundingClientRect().width).map(e => ({n: e.alt || e.textContent, ok: e.tagName !== "IMG" || e.naturalWidth > 0, l: e.getBoundingClientRect().left, r: e.getBoundingClientRect().right})));
  t(logos.map(x => x.n).join("|") === "Garmin|WHOOP|Oura|Compatible with Strava" && logos.every(x => x.ok && x.l >= 0 && x.r <= w), n + "Garmin, WHOOP, Oura, then Strava, all on the page " + JSON.stringify(logos));
  if (process.env.SHOTS){ await p.locator("#authform .ww").scrollIntoViewIfNeeded(); await p.screenshot({path: path.join(process.env.SHOTS, "list-" + w + "-" + scheme + ".png")}); }
  if (w === 393){ await p.click('#a-heard [data-v="search"]'); t(await p.getAttribute('#a-heard [data-v="search"]', "aria-pressed") === "true", n + "an answer can still be picked");
    if (await p.locator("#a-name").count()) await p.fill("#a-name", "Test"); await p.fill("#a-email", "q@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.check("#a-agree"); await p.click('#authform button[type="submit"]'); await p.waitForTimeout(600);
    t(sent.length === 1 && sent[0].heard === "search", n + "and is sent with the sign-up " + JSON.stringify(sent.map(x => x.heard))); }
  t(!errs.length, n + "no page errors " + errs); await c.close();
}
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
