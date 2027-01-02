// Turn site visits into sign-ups (Dec 2, 2026). Two parts:
// 1) The start page: since Dec 15 every signed-out visitor lands on it, whatever link brought them. A plan button on milesetapp.com
//    only ticks its goal, and names its distance on the race question; nothing skips ahead. Log in is one tap away.
// 2) Guest steps: signed-out visitors send one count per step (door, form, made), once per tab, with only the
//    step and their ?src= tag. With API=1 the local API is started on a throwaway database and checked too: the table
//    holds day/src/step/n only, unknown steps are dropped, tags are reduced to their group, owner-only read.
//   node tests/guest_steps.mjs                (browser part, API mocked)
//   cd api && API=1 node ../tests/guest_steps.mjs   (adds the local API part; needs wrangler)
import {chromium} from "playwright";
import fs from "node:fs"; import path from "node:path";
import {spawn, execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
import {d1exec} from "./d1_local.mjs";
import {serve, visitor, onStart, screenOf, ticked, walk, signUp} from "./guided_walk.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = 8099, srv = serve(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const start = async p => { await p.click('.welcome [data-act="d1"]'); await p.waitForSelector("#obg-h"); };
try {
  // 1) every link opens the start page
  for (const [qs, ref] of [["?src=home"], ["?src=home-goal&goal=marathon"], ["?go=plan"], ["?src=calc-pace&goal=half&gt=6900"], [""], ["?src=ig_bio"], ["?go=evil"], ["?src=instagram", "https://milesetapp.com/"], ["?src=ig_bio", "https://milesetapp.com.evil.test/"]]){
    const {ctx, p, st} = await visitor(b, PORT, qs, {referer: ref});
    t(await onStart(p) && !st.errs.length, (qs || "no tag") + (ref ? " from " + ref : "") + ": opens on the start page, with Get started and log in"); await ctx.close();
  }
  // a plan button's goal is already ticked on the first question, and its distance on the race question
    // (a link with no distance the sign-up offers starts on that sport's first choice, one tap to change)
  for (const [g, pick, dist] of [["5k", "run", "5k"], ["10k", "run", "10k"], ["half", "run", "half"], ["marathon", "run", "marathon"], ["fitness", "run", "fitness"], ["50k", "run", "fitness"], ["tri_sprint", "tri", "tri_sprint"], ["tri_half", "tri", "tri_half"], ["tri_full", "tri", "tri_full"],
    ["swim", "swim", "swim:1500"], ["bike", "bike", "bike:31"], ["hyrox", "hyrox", ""], ["fit-lose", "lose", null], ["fit-gain", "strength", null], ["evil", "", null]]){
    const {ctx, p} = await visitor(b, PORT, "?src=home-goal&goal=" + g); await start(p);
    const got = (await ticked(p, "pick")).join();
    t(await screenOf(p) === "train" && got === pick, "goal=" + g + ": " + (pick || "nothing") + " is ticked on the first question (" + (got || "none") + ")");
    if (dist != null){ await walk(p, {}, "race"); const d = (await ticked(p, "goal")).join(); t(d === dist, "goal=" + g + ": the race question has " + (dist || "no distance") + " ticked (" + (d || "none") + ")"); }
    await ctx.close();
  }
  { // log in from the start page, and back
    const {ctx, p} = await visitor(b, PORT, "?src=home-goal&goal=half");
    await p.click('.welcome [data-act="authlogin"]'); await p.waitForSelector("#authform");
    await p.waitForTimeout(300); t(await p.locator("#a-pass").count() === 1 && /Welcome back/.test(await p.innerText("#authform")), "I already have an account opens the log in form");
    await p.click('[data-act="authback"]'); await p.waitForSelector(".welcome h1");
    t(await onStart(p), "Back from log in returns to the start page");
    await start(p); t((await ticked(p, "pick")).join() === "run", "and the link's goal is still ticked"); await ctx.close();
  }
  { // a returning member (signed in) sends no counts
    const {ctx, p, st} = await visitor(b, PORT, "?src=home", {token: true, profile: {name: "Mem", goal: "half", raceDate: new Date(Date.now() + 84 * 864e5).toISOString().slice(0, 10), weekly: 20, longest: 8, lifts: 2, days: [0, 2, 4, 6], longDay: 6, start: "2026-11-30", built: "2026-12-01", pv: 2}});
    await sleep(800); t(!st.steps.length && !await onStart(p), "a signed-in member sees their plan and sends no guest counts"); await ctx.close();
  }

  // 2) guest step counts
  {
    const {ctx, p, st} = await visitor(b, PORT, "?src=home-goal&goal=half"), names = () => st.steps.map(s => s.step).join(); await sleep(400);
    t(names() === "door" && st.steps[0].src === "home-goal", "the start page sends one count: door, with the tag (" + JSON.stringify(st.steps) + ")");
    await start(p); await p.click('[data-act="gback"]'); await p.waitForSelector(".welcome h1"); await sleep(300);
    t(names() === "door,s_train", "going forward and back counts each screen once per tab (" + names() + ")");
    await walk(p); await sleep(300); t(names() === "door,s_train,s_race,s_miles,s_about,plan,form", "each question, the first week (plan) and the Save your plan sheet (form) send one count (" + names() + ")");
    await signUp(p, st); await sleep(300); t(names() === "door,s_train,s_race,s_miles,s_about,plan,form,made", "a finished sign-up sends made (" + names() + ")");
    t(st.steps.every(s => Object.keys(s).sort().join() === "src,step" && s.src === "home-goal"), "each count carries only step and src"); await ctx.close();
  }
  // the worker side, statically: only the listed steps, a fixed tag group, add-only migration, no IP stored
  const W = fs.readFileSync(path.join(root, "api", "worker.js"), "utf8"), M = fs.readFileSync(path.join(root, "api", "migrations", "0042_guest_steps.sql"), "utf8");
  const cols = [...M.matchAll(/^\s+(\w+)\s+(TEXT|INTEGER)/gm)].map(m => m[1]);
  t(cols.join() === "day,src,step,n" && !/ALTER|DROP|DELETE|UPDATE/i.test(M.replace(/--.*$/gm, "")), "migration 0042 is add-only: guest_steps(day, src, step, n)");
  const R = W.slice(W.indexOf('path === "/api/guest-step"'), W.indexOf('path === "/api/report"'));
  t(/GUEST_STEPS\.includes\(st\)/.test(R) && /guestSrc\(b\.src\)/.test(R) && /await limit(?:Burst)?\(env, "gstep:"/.test(R), "the endpoint keeps only listed steps, groups the tag and is rate limited");
  t(!/INSERT INTO guest_steps[^;]*CF-Connecting-IP/.test(R) && R.includes(".bind(new Date().toISOString().slice(0, 10), guestSrc(b.src), st).run()"), "only the day, tag group and step are stored");
  const gs = new Function(W.slice(W.indexOf("const GUEST_SRC"), W.indexOf("const OWN_COOKIE")) + "\nreturn guestSrc;")();
  t(gs("home-goal") === "home" && gs("calc-pace") === "calc" && gs("ig_bio") === "ig" && gs("") === "none" && gs("jane.doe@gmail.com") === "other" && gs("<script>") === "other" && gs("x".repeat(500)) === "other",
    "tags reduce to a fixed group (home-goal->home, ig_bio->ig, anything else -> other)");

  // optional: the live local API (API=1, run from api/)
  if (process.env.API === "1"){
    const APORT = 8795, BASE = "http://127.0.0.1:" + APORT, dir = fs.mkdtempSync(path.join(tmpdir(), "gs-"));
    const sql = q => JSON.parse(d1exec(dir, q))[0].results;
    execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
    const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(APORT), "--local-upstream", "127.0.0.1:" + APORT, "--persist-to", dir], {stdio: "ignore", detached: true});
    try {
      for (let i = 0; i < 40; i++){ try { if ((await fetch(BASE + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
      const post = async j => (await fetch(BASE + "/api/guest-step", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify(j)})).status;
      t(await post({step: "q1", src: "home-goal"}) === 200 && await post({step: "q1", src: "home-day1"}) === 200 && await post({step: "door", src: "ig_bio"}) === 200, "API: counts are accepted signed out");
      t(await post({step: "evil", src: "home"}) === 200 && await post({step: "q1", src: "jane@x.com"}) === 200 && await post({}) === 200, "API: junk is answered ok and never errors");
      const rows = sql("SELECT day, src, step, n FROM guest_steps ORDER BY src, step");
      t(rows.length === 3 && rows.find(r => r.src === "home" && r.step === "q1").n === 2 && rows.some(r => r.src === "ig" && r.step === "door") && rows.some(r => r.src === "other" && r.step === "q1") && !rows.some(r => r.step === "evil"),
        "API: one row per day/group/step, home-goal and home-day1 add up under home, unknown steps dropped (" + JSON.stringify(rows) + ")");
      const tok = (await (await fetch(BASE + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "owner-" + Date.now() + "@gs.test", password: "Guest-steps-123!", name: "Owner", agree: true})})).json()).token;
      const fun = await (await fetch(BASE + "/api/admin/funnel", {headers: {Authorization: "Bearer " + tok}})).json();
      t(fun.guest_steps_7d && fun.guest_steps_7d.total.q1 === 3 && fun.guest_steps_7d.by_src.home.q1 === 2, "API: the owner's funnel read shows guest steps for the last 7 days (" + JSON.stringify(fun.guest_steps_7d) + ")");
      t((await fetch(BASE + "/api/admin/funnel")).status === 401, "API: the funnel read needs the owner");
    } finally { try { process.kill(-dev.pid); } catch(e){} fs.rmSync(dir, {recursive: true, force: true}); }
  }
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
