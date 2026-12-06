// Turn site visits into sign-ups (Dec 2, 2026). Two parts:
// 1) Straight into the plan: a visitor who tapped a plan button on milesetapp.com (?src=home..., ?src=calc-..., ?go=plan,
//    or a ?goal=) opens on question 1, not on the app's welcome page; Back on question 1
//    still reaches the welcome page and Log in is one tap away. Anyone else (Instagram bio link, a typed address) still
//    sees the welcome page.
// 2) Guest steps: signed-out visitors send one count per step (door, q1-q4, form, made), once per tab, with only the
//    step and their ?src= tag. With API=1 the local API is started on a throwaway database and checked too: the table
//    holds day/src/step/n only, unknown steps are dropped, tags are reduced to their group, owner-only read.
//   node tests/guest_steps.mjs                (browser part, API mocked)
//   cd api && API=1 node ../tests/guest_steps.mjs   (adds the local API part; needs wrangler)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {spawn, execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8099);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});

async function open(qs, referer){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), steps = [];
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/guest-step") steps.push(JSON.parse(r.request().postData() || "{}"));
    return r.fulfill({json: {left: 80, ok: true}}); });
  await p.goto("http://localhost:8099/index.html" + qs, referer ? {referer} : {}); await p.waitForSelector(".welcome h1, #s-name, .d1 [data-act=\"d1show\"]");
  return {ctx, p, steps};
}
const checked = p => p.evaluate(() => (document.querySelector('input[name="goal"]:checked') || {}).value || "");
const onQ1 = async p => await p.locator("#s-name").count() > 0 && await p.locator(".welcome").count() === 0;
// Dec 3: a site visitor whose goal fits the Day 1 screen opens there instead (goal already tapped); "Skip" goes to question 1
const onD1 = async p => await p.locator('.d1 [data-act="d1show"]').count() > 0 && await p.locator(".welcome").count() === 0;
const d1goal = p => p.evaluate(() => (document.querySelector('[data-act="d1pick"][data-k="goal"][aria-pressed="true"]') || {dataset: {}}).dataset.v || "");
try {
  // 1) straight into the plan
  for (const qs of ["?src=home", "?src=home-goal&goal=marathon", "?go=plan", "?src=site-hero", "?src=home_day1"]){
    const {ctx, p} = await open(qs); t(await onD1(p), "from the site (" + qs + "): opens on the Day 1 screen, no welcome page"); await ctx.close();
  }
  {
    const {ctx, p} = await open("?src=calc-pace&goal=half&gt=6900"); t(await onQ1(p), "a calculator result with a goal time still opens on question 1 (keeps the goal time)"); await ctx.close();
  }
  {
    const {ctx, p} = await open("?src=home-goal&goal=marathon"); t(await d1goal(p) === "marathon", "goal=marathon from the site: Marathon is already tapped on the Day 1 screen");
    await p.click('[data-act="d1full"]'); await p.waitForSelector("#s-name");
    t(await checked(p) === "marathon", "Skip on the Day 1 screen opens question 1 with Marathon kept (" + await checked(p) + ")");
    await p.click('.setup .nav [data-act="prev"]'); await p.waitForSelector('.d1 [data-act="d1show"], .welcome h1');
    await ctx.close();
  }
  for (const qs of ["", "?src=ig_bio", "?src=instagram", "?src=said-matthew-1201", "?src=homework", "?go=evil"]){
    const {ctx, p} = await open(qs); t(await p.locator(".welcome h1").count() === 1, "not from the site (" + (qs || "no tag") + "): the welcome page still shows"); await ctx.close();
  }
  // any milesetapp.com page as the referrer counts, even after the site's first-touch script swapped the tag (src=instagram)
  for (const [qs, ref] of [["?src=instagram", "https://milesetapp.com/"], ["?src=cmp-runna", "https://milesetapp.com/runna-alternative-with-food-tracking"], ["?src=links", "https://www.milesetapp.com/links"], ["?src=instagram&go=plan", ""]]){
    const {ctx, p} = await open(qs, ref || undefined); t(await onD1(p), "tapped on the site (" + qs + (ref ? " from " + ref : "") + "): opens on the Day 1 screen"); await ctx.close();
  }
  for (const ref of ["https://milesetapp.com.evil.test/", "https://notmilesetapp.com/"]){
    const {ctx, p} = await open("?src=ig_bio", ref); t(await p.locator(".welcome h1").count() === 1, "a look-alike referrer (" + ref + ") still gets the welcome page"); await ctx.close();
  }
  const goals = [["fit-lose", "fit-lose"], ["fit-gain", "fit-gain"], ["fit-maintain", "fit-maintain"], ["50k", "50k"]];
  for (const [g, want] of goals){
    const {ctx, p} = await open("?src=home-goal&goal=" + g); const got = await checked(p);
    t(got === want, "goal=" + g + " (no Day 1 chip) opens question 1 and preselects " + want + " (got " + got + ")"); await ctx.close();
  }
  // Dec 6 (sports at sign-up): HYROX, triathlon, cycling and swim links open the Day 1 screen with the sport (and any named distance) tapped
  for (const [g, sport, want] of [["tri_sprint", "tri", "tri_sprint"], ["tri_half", "tri", "tri_half"], ["tri_full", "tri", "tri_full"], ["hyrox", "hyrox", ""], ["swim", "swim", ""], ["bike", "bike", ""]]){
    const {ctx, p} = await open("?src=home-goal&goal=" + g), got = await d1goal(p);
    const sp = await p.evaluate(() => (document.querySelector('[data-act="d1pick"][data-k="sport"][aria-pressed="true"]') || {dataset: {}}).dataset.v || "");
    t(await onD1(p) && sp === sport && got === want, "goal=" + g + " opens the Day 1 screen with " + sport + (want ? " / " + want : "") + " tapped (got " + sp + " / " + (got || "none") + ")"); await ctx.close();
  }
  for (const [g, want] of [["5k", "5k"], ["10k", "10k"], ["half", "half"], ["fitness", "fitness"], ["evil", ""]]){
    const {ctx, p} = await open("?src=home-goal&goal=" + g); const got = await d1goal(p);
    t(await onD1(p) && got === want, "goal=" + g + " opens the Day 1 screen with " + (want || "no goal") + " tapped (got " + (got || "none") + ")"); await ctx.close();
  }
  {
    const {ctx, p} = await open("?src=home-goal&goal=fit-lose");
    t(await p.locator("#s-date").count() === 0, "an everyday goal asks for no race date");
    await p.click('.setup .nav [data-act="prev"]'); await p.waitForSelector(".welcome h1");
    t(await p.locator('.welcome [data-act="authlogin"]').count() === 1, "Back on question 1 shows the welcome page with Log in");
    await ctx.close();
  }
  {
    const {ctx, p} = await open("?src=home-goal&goal=50k");
    t(await p.locator('.setup [data-act="authlogin"]').count() === 1, "question 1 has 'Already have an account? Log in'");
    await p.click('.setup [data-act="authlogin"]'); await p.waitForSelector("#authform");
    t(await p.locator("#a-pass").count() === 1 && /Welcome back/.test(await p.locator("#authform h2").innerText()), "it opens the log in form");
    await p.click('[data-act="authback"]'); await p.waitForSelector("#s-name");
    t(await onQ1(p), "Back from log in returns to question 1"); await ctx.close();
  }
  {   // a returning member (signed in) never gets the skip or the counts
    const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), steps = [];
    await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const u = new URL(r.request().url()); if (u.pathname === "/api/guest-step") steps.push(1);
      if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x"}, profile: null, done: [], food: [], checkins: [], weights: [], activities: []}});
      return r.fulfill({json: {left: 80, ok: true}}); });
    await p.addInitScript(() => { try { localStorage.setItem("hp-token", "x".repeat(64)); } catch(e){} });
    await p.goto("http://localhost:8099/index.html?src=home"); await sleep(1500);
    t(steps.length === 0, "a signed-in account sends no guest counts"); await ctx.close();
  }

  // 2) guest step counts
  {
    const {ctx, p, steps} = await open("?src=home-goal&goal=50k"); await sleep(400);
    t(steps.length === 1 && steps[0].step === "q1" && steps[0].src === "home-goal", "question 1 sends one count: step q1, tag home-goal (" + JSON.stringify(steps) + ")");
    t(steps.every(s => Object.keys(s).sort().join() === "src,step"), "each count carries only step and src");
    await p.click('.setup .nav [data-act="next"]'); await p.waitForSelector(".steps-bar"); await sleep(300);
    t(steps.some(s => s.step === "q2"), "Next sends q2");
    await p.click('.setup .nav [data-act="prev"]'); await sleep(200); await p.click('.setup .nav [data-act="next"]'); await sleep(300);
    t(steps.filter(s => s.step === "q2").length === 1 && steps.filter(s => s.step === "q1").length === 1, "going back and forward counts each step once per tab");
    await ctx.close();
  }
  {
    const {ctx, p, steps} = await open("?src=ig_bio"); await sleep(400);
    t(steps.length === 1 && steps[0].step === "door" && steps[0].src === "ig_bio", "the welcome page sends 'door' with the tag (" + JSON.stringify(steps) + ")");
    await ctx.close();
  }
  // the worker side, statically: only the listed steps, a fixed tag group, add-only migration, no IP stored
  const W = fs.readFileSync(path.join(root, "api", "worker.js"), "utf8"), M = fs.readFileSync(path.join(root, "api", "migrations", "0042_guest_steps.sql"), "utf8");
  const cols = [...M.matchAll(/^\s+(\w+)\s+(TEXT|INTEGER)/gm)].map(m => m[1]);
  t(cols.join() === "day,src,step,n" && !/ALTER|DROP|DELETE|UPDATE/i.test(M.replace(/--.*$/gm, "")), "migration 0042 is add-only: guest_steps(day, src, step, n)");
  const R = W.slice(W.indexOf('path === "/api/guest-step"'), W.indexOf('path === "/api/report"'));
  t(/GUEST_STEPS\.includes\(st\)/.test(R) && /guestSrc\(b\.src\)/.test(R) && /await limit\(env, "gstep:"/.test(R), "the endpoint keeps only listed steps, groups the tag and is rate limited");
  t(!/INSERT INTO guest_steps[^;]*CF-Connecting-IP/.test(R) && R.includes(".bind(new Date().toISOString().slice(0, 10), guestSrc(b.src), st).run()"), "only the day, tag group and step are stored");
  const gs = new Function(W.slice(W.indexOf("const GUEST_SRC"), W.indexOf("const OWN_COOKIE")) + "\nreturn guestSrc;")();
  t(gs("home-goal") === "home" && gs("calc-pace") === "calc" && gs("ig_bio") === "ig" && gs("") === "none" && gs("jane.doe@gmail.com") === "other" && gs("<script>") === "other" && gs("x".repeat(500)) === "other",
    "tags reduce to a fixed group (home-goal->home, ig_bio->ig, anything else -> other)");

  // optional: the live local API (API=1, run from api/)
  if (process.env.API === "1"){
    const PORT = 8795, BASE = "http://127.0.0.1:" + PORT, dir = fs.mkdtempSync(path.join(tmpdir(), "gs-"));
    const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
    execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
    const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
    try {
      for (let i = 0; i < 40; i++){ try { if ((await fetch(BASE + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
      const post = async j => (await fetch(BASE + "/api/guest-step", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify(j)})).status;
      t(await post({step: "q1", src: "home-goal"}) === 200 && await post({step: "q1", src: "home-day1"}) === 200 && await post({step: "door", src: "ig_bio"}) === 200, "API: counts are accepted signed out");
      t(await post({step: "evil", src: "home"}) === 200 && await post({step: "q1", src: "jane@x.com"}) === 200 && await post({}) === 200, "API: junk is answered ok and never errors");
      const rows = sql("SELECT day, src, step, n FROM guest_steps ORDER BY src, step");
      t(rows.length === 3 && rows.find(r => r.src === "home" && r.step === "q1").n === 2 && rows.some(r => r.src === "ig" && r.step === "door") && rows.some(r => r.src === "other" && r.step === "q1") && !rows.some(r => r.step === "evil"),
        "API: one row per day/group/step, home-goal and home-day1 add up under home, unknown steps dropped (" + JSON.stringify(rows) + ")");
      const tok = (await (await fetch(BASE + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "owner-" + Date.now() + "@gs.test", password: "guest-steps-123", name: "Owner", agree: true})})).json()).token;
      const fun = await (await fetch(BASE + "/api/admin/funnel", {headers: {Authorization: "Bearer " + tok}})).json();
      t(fun.guest_steps_7d && fun.guest_steps_7d.total.q1 === 3 && fun.guest_steps_7d.by_src.home.q1 === 2, "API: the owner's funnel read shows guest steps for the last 7 days (" + JSON.stringify(fun.guest_steps_7d) + ")");
      t((await fetch(BASE + "/api/admin/funnel")).status === 401, "API: the funnel read needs the owner");
    } finally { try { process.kill(-dev.pid); } catch(e){} fs.rmSync(dir, {recursive: true, force: true}); }
  }
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
