// Shared walk for today's sign-up (Build 11, OB_ORDER in index.html): start page > goals > (weight, main focus, race, miles) > about you
// > the building ring > "Your plan is ready" (the real first week, since Jan 1, 2027) > (Founding 100 offer) > "Save your plan". Browser tests that need to get through it, or to look at each question, use this one
// file, so a change to the order is fixed in one place. The API is mocked; nothing reaches a real server.
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
export const serve = port => http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(port);

// a new visitor's phone: {ctx, p, st}. st: calls (METHOD path), steps (guest step counts), signup, saved (the plan sent), errs (page errors)
export async function visitor(b, port, query = "", {left = 80, referer, dark = false, token = false, profile = null, viewport = {width: 390, height: 844}} = {}){
  const ctx = await b.newContext({viewport, reducedMotion: "reduce", colorScheme: dark ? "dark" : "light"}), p = await ctx.newPage(), st = {calls: [], steps: [], signup: null, saved: profile, errs: []};
  p.on("pageerror", e => st.errs.push(e.message)); p.setDefaultTimeout(15000);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|accounts\.google|connect\.facebook/, r => r.abort());
  const user = {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x"};
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const q = r.request(), u = new URL(q.url()), m = q.method(); st.calls.push(m + " " + u.pathname);
    if (u.pathname === "/api/guest-step"){ st.steps.push(q.postDataJSON()); return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/founding") return r.fulfill({json: {left, members: 100 - left}});
    if (u.pathname === "/api/signup"){ st.signup = q.postDataJSON(); return r.fulfill({json: {token: "tok-test", user}}); }
    if (u.pathname === "/api/me") return r.fulfill({json: {user, profile: st.saved, done: [], food: [], checkins: [], weights: [], activities: [], features: {}}});
    if (u.pathname === "/api/profile" && m === "PUT"){ st.saved = q.postDataJSON().profile; return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {}}); });
  if (token) await p.addInitScript(() => { try { localStorage.setItem("hp-token", "x".repeat(64)); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  await p.goto("http://localhost:" + port + "/index.html" + query, referer ? {referer} : {});
  await p.waitForSelector(token ? "#tabbar:not([hidden])" : ".welcome h1, .obg #obg-h");
  return {ctx, p, st};
}
export const onStart = async p => await p.locator('.welcome [data-act="d1"]').count() === 1 && await p.locator('.welcome [data-act="authlogin"]').count() === 1;
// which question is showing ("train", "weight", "main", "race", "miles", "about", "ready", "offer", "account"), read off the page itself
export const screenOf = p => p.evaluate(() => { const q = s => document.querySelector(s);
  if (q(".ob-sheet")) return "account"; const h = (q(".obg #obg-h") || {}).textContent || "";
  return q(".obg-build") ? "build" : q(".obg-ready") ? "ready" : q(".obg-offer") ? "offer" : q("#wh-cur") ? "weight" : q("#g-miles") ? "miles" : q(".ob-about") ? "about" : /main focus/.test(h) ? "main" : /working toward/.test(h) ? "train" : /race|HYROX|focus/.test(h) ? "race" : h; });
export const ticked = (p, k) => p.evaluate(k => [...document.querySelectorAll('.obg [data-act="gpick"][data-k="' + k + '"][aria-pressed="true"], .obg [data-act="gpick"][data-k="' + k + '"][aria-checked="true"]')].map(e => e.dataset.v), k);
export const next = async p => { const was = await screenOf(p); await p.click('.obg .obg-foot [data-act="gnext"]:not([data-skip="1"])');
  for (let i = 0; i < 400 && [was, "build"].includes(await screenOf(p)); i++) await p.waitForTimeout(50); return screenOf(p); };   // the ring moves on by itself
export const tick = async (p, k, v) => { if (!(await ticked(p, k)).includes(String(v))) await p.click('.obg [data-act="gpick"][data-k="' + k + '"][data-v="' + v + '"]'); };
/* From the start page (or any question) to `until`. a: {picks, main, goal, other}. Answers left out keep what the app has ticked.
   look(screen) runs on every question before its button is tapped. Returns the questions seen, in order. */
export async function walk(p, a = {}, until = "account", look = null){
  if (await onStart(p)){ await p.click('.welcome [data-act="d1"]'); await p.waitForSelector(".obg #obg-h"); }
  const seen = [];
  for (let i = 0; i < 12; i++){
    const s = await screenOf(p); seen.push(s); if (s === until) return seen; if (s === "account") throw new Error("walk: never saw " + until + " (" + seen.join(" > ") + ")");
    if (s === "train"){ for (const v of a.picks || []) await tick(p, "pick", v); if (a.other) await p.fill("#g-other", a.other); }
    if (s === "main" && a.main) await tick(p, "sport", a.main);
    if (s === "race" && a.goal && a.goal !== "hyrox") await tick(p, "goal", a.goal);
    if (look) await look(s);
    if (await next(p) === s) throw new Error("walk: stuck on " + s + ": " + (await p.innerText(".obg")).slice(0, 200));
  }
  throw new Error("walk: too many questions (" + seen.join(" > ") + ")");
}
// "Continue with email" on the Save your plan sheet, and wait for the plan to be saved
export async function signUp(p, st){
  await p.click('.ob-sheet [data-act="authemail"]'); await p.waitForSelector("#a-pass");
  await p.fill("#a-name", "Vis"); await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.check("#a-agree");
  await p.click('#authform [type="submit"]');
  for (let i = 0; i < 100 && !st.calls.includes("PUT /api/profile"); i++) await p.waitForTimeout(100);
  return st.saved;
}
