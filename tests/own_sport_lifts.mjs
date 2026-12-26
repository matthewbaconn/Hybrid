// Sports that need strength start on 2 lifting days (Matthew, Dec 8: "Keep strength for anything that requires strength like hyrox"),
// others on none, in today's sign-up: typed under "Something else", shown on "A bit about you", saved and planned. API mocked.
//   node tests/own_sport_lifts.mjs
import {chromium} from "playwright";
import {serve, visitor, walk, signUp} from "./guided_walk.mjs";
import "../plan.js";
const PORT = 8113, srv = serve(PORT), b = await chromium.launch();
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const row = async p => (await p.innerText('.ob-about [data-act="gopen"][data-v="lifts"]')).replace(/\s+/g, " ").trim();
const planned = sv => globalThis.HP.buildPlan(sv).weeks.reduce((n, w) => n + w.days.reduce((m, d) => m + d.sessions.filter(s => s.type === "lift").length, 0), 0);
try {
  for (const [other, want] of [["CrossFit", 2], ["Boxing", 2], ["Soccer", 2], ["Rowing", 0], ["Yoga", 0]]){
    const {ctx, p, st} = await visitor(b, PORT); await walk(p, {picks: ["other"], other}, "about"); const said = await row(p); await walk(p); const sv = await signUp(p, st);
    t(sv && sv.lifts === want && (want ? /2 a week/.test(said) && planned(sv) > 0 : /None/.test(said) && planned(sv) === 0), other + ": " + (want || "no") + " lifting days on the screen and in the plan (" + said + ")"); await ctx.close();
  }
  { // their own choice wins, and stays after Back
    const {ctx, p, st} = await visitor(b, PORT); await walk(p, {picks: ["other"], other: "CrossFit"}, "about");
    await p.click('[data-act="gopen"][data-v="lifts"]'); await p.click('.ob-about [data-act="gpick"][data-k="lifts"][data-v="0"]');
    await p.click('[data-act="gback"]'); await p.waitForTimeout(400); await walk(p); const sv = await signUp(p, st);
    t(sv && sv.lifts === 0 && planned(sv) === 0, "CrossFit with None picked by hand stays at none, also after Back"); await ctx.close();
  }
} catch(e){ t(false, "test crashed: " + (e && e.stack || e)); }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
