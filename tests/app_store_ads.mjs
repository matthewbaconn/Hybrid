// milesetapp.com/app-store?src=<tag>, the ads' link (Boss, Jan 1, 2027): an iPhone goes straight to our App Store page with the ad's tag, a page with one button
// is there when Instagram blocks that, everyone else gets /get-the-app, and each visit is counted under its tag (api/app_store_link.mjs).
// The real worker and a real browser, a throwaway database, no live data.   node tests/app_store_ads.mjs   (SHOTS=<dir> saves pictures)
import fs from "node:fs"; import path from "node:path"; import { DatabaseSync } from "node:sqlite"; import { fileURLToPath } from "node:url"; import { chromium } from "playwright";
const { default: worker } = await import("../api/worker.js"), root = fileURLToPath(new URL("..", import.meta.url)), raw = new DatabaseSync(":memory:");
globalThis.fetch = async u => { const f = path.join(root, new URL(u).pathname); return fs.existsSync(f) ? new Response(fs.readFileSync(f), {headers: {"Content-Type": f.endsWith(".js") ? "text/javascript" : "image/png"}}) : new Response("", {status: 404}); };
for (const f of fs.readdirSync(path.join(root, "api/migrations")).filter(x => x.endsWith(".sql")).sort()) raw.exec(fs.readFileSync(path.join(root, "api/migrations", f), "utf8"));
const st = (sql, p = []) => ({bind: (...a) => st(sql, a), first: async () => raw.prepare(sql).get(...p) || null, all: async () => ({results: raw.prepare(sql).all(...p)}), run: async () => { raw.prepare(sql).run(...p); return {success: true, meta: {}}; }});
const env = {DB: {prepare: s => st(s), batch: async l => { for (const s of l) await s.run(); }}, MILESET_DOMAIN: "on", APP_URL: "https://app.milesetapp.com/"}, AT = "https://milesetapp.com/app-store";
let bad = 0; const t = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ", INSTA = IOS + "Mobile/15E148 Instagram 400.0.0.0", SAFARI = IOS + "Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const PEOPLE = {"Accept": "text/html", "Accept-Language": "en-US", "Sec-Fetch-Mode": "navigate"};
const get = async (url, ua, h = {}) => { const w = [], r = await worker.fetch(new Request(url, {headers: {...PEOPLE, "User-Agent": ua, ...h}, redirect: "manual"}), env, {waitUntil: p => w.push(p)}); const buf = Buffer.from(await r.arrayBuffer()); await Promise.all(w); return {s: r.status, h: r.headers, buf, x: buf.toString()}; };
const store = tag => "https://apps.apple.com/app/apple-store/id6845660114?pt=129968825&ct=" + tag + "&mt=8", goes = r => (r.x.match(/location\.href="([^"]+)"/) || [])[1];
const count = d => raw.prepare("SELECT COUNT(*) AS n FROM events WHERE kind = 'beta_click' AND detail = ?").get("src-" + d).n;

for (const tag of ["reel_any_race_ad", "story_food_run_ad"]){
  const r = await get(AT + "?src=" + tag + "&fbclid=abc123", INSTA);
  t(r.s === 200 && goes(r) === store(tag), tag + ": an iPhone goes to the App Store with its tag");
  t(/noindex/.test(r.h.get("X-Robots-Tag")) && /no-store/.test(r.h.get("Cache-Control")), tag + ": kept out of Google, never cached");
  t(count(tag) === 1, tag + ": the visit is counted under its tag (" + count(tag) + ")");
  for (const [who, ua] of [["Android", ANDROID], ["a computer", MAC]]){ const a = await get(AT + "?src=" + tag, ua); t(a.s === 302 && a.h.get("Location") === "https://milesetapp.com/get-the-app?src=" + tag, tag + ": " + who + " goes to /get-the-app, tag kept"); }
}
t(raw.prepare("SELECT n FROM page_views WHERE path = '/app-store'").get()?.n === 2, "the page itself is counted too");
await get(AT + "?src=reel_any_race_ad", INSTA, {Cookie: "ms_own=1"}); await get(AT + "?src=reel_any_race_ad", "facebookexternalhit/1.1 (iPhone)");
t(count("reel_any_race_ad") === 1, "our own phones and link previews aren't counted");
for (const src of ['"><script>alert(1)</script>', "a-b", "a b", "a&ct=x", "x".repeat(31), ""]){ const r = await get(AT + "?src=" + encodeURIComponent(src), SAFARI); t(r.s === 200 && goes(r) === "https://apps.apple.com/app/apple-store/id6845660114" && !r.x.includes("alert(1)"), "a tag that isn't allowed is dropped, the App Store still opens: " + JSON.stringify(src.slice(0, 20))); }
t(count("none") === 6, "those visits are counted without a tag");
t((await get(AT + "/?src=REEL_any_race_ad", SAFARI)).x.includes("ct=reel_any_race_ad"), "a slash at the end and capitals work");
t(!fs.readFileSync(path.join(root, "home/sitemap.xml"), "utf8").includes("app-store"), "not in the sitemap");
t((await get("https://milesetapp.com/get-the-app", INSTA)).s === 404 && (await get("https://app.milesetapp.com/app-store", INSTA)).s === 404, "only this one address is answered here; every other page still comes from its file");

const b = await chromium.launch();
async function open(ua, blocked, w = 393, h = 852){
  const c = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: ua}), p = await c.newPage(); p.left = []; p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await c.route("**/*", async r => { const u = r.request().url();
    if (u.startsWith("https://apps.apple.com/")){ p.left.push(u); return blocked ? r.fulfill({status: 204}) : r.fulfill({contentType: "text/html", body: "<title>App Store</title>"}); }   // 204: the page stays, as when Instagram ignores the link
    if (!u.startsWith("https://milesetapp.com/")) return r.abort();
    const a = await get(u, ua); return r.fulfill({status: a.s, contentType: a.h.get("Content-Type") || "", body: a.buf}); });
  await p.goto(AT + "?src=reel_any_race_ad", {waitUntil: "commit"}).catch(() => {}); return p;
}
{ const p = await open(INSTA, false); await p.waitForURL(/apps\.apple\.com/); t(p.left[0] === store("reel_any_race_ad"), "in a browser: straight to the App Store, nothing to tap"); await p.context().close(); }
for (const [w, h] of [[393, 852], [320, 568]]){ const n = w + " wide, blocked: ", p = await open(INSTA, true, w, h), a = p.locator("main a");
  await p.locator("h1").waitFor(); t(await p.locator("h1").isVisible() && !await a.isVisible(), n + "the name shows at once, the button not yet");
  await p.waitForTimeout(1900); t(await a.isVisible() && await a.innerText() === "Open the App Store" && await p.locator("main a").count() === 1, n + "after a moment, one button");
  t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector("main").getBoundingClientRect().bottom <= innerHeight && document.querySelector("img").naturalWidth > 0), n + "it all fits, and the icon loads");
  if (process.env.SHOTS) await p.screenshot({path: path.join(process.env.SHOTS, "button-" + w + ".png")});
  await a.tap(); await p.waitForTimeout(2000); t(p.left.length === 2 && p.left[1] === p.left[0] && await p.locator("#sthelp").count() === 1, n + "the button opens the same link; if that's blocked too, the website's help box shows");
  if (process.env.SHOTS) await p.screenshot({path: path.join(process.env.SHOTS, "help-" + w + ".png")});
  t(!p.errs.length, n + "no page errors " + p.errs); await p.context().close(); }
await b.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
