// Paid ad landing. Since Dec 15 (Matthew: "if you arent logged in, it should alwasy pull that page up") every signed-out visitor
// lands on the start page, whatever link brought them. So for a paid ad (?src=<channel>_ad, e.g. the Intro Reel's
// ?src=ig_intro_ad): the start page shows with Get started and log in, one tap opens the first question, Back returns, and the
// ad's tag is kept and goes with the sign-up. Mocks the API; no network, no member data.
//   node tests/ad_landing.mjs
import {chromium} from "playwright";
import {serve, visitor, onStart, screenOf, walk, signUp} from "./guided_walk.mjs";
const PORT = +(process.env.PORT || 8097), srv = serve(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch();
const tag = p => p.evaluate(() => localStorage.getItem("hp-src"));
try {
  {
    const {ctx, p, st} = await visitor(b, PORT, "?src=ig_intro_ad&fbclid=IwTEST");
    t(await onStart(p), "?src=ig_intro_ad opens the start page, with Get started and log in");
    t(await tag(p) === "ig_intro_ad", "the ad's tag is kept");
    await p.click('[data-act="d1"]'); await p.waitForSelector("#obg-h");
    t(await screenOf(p) === "train", "one tap opens the first question");
    await p.click('[data-act="gback"]'); await p.waitForSelector(".welcome h1");
    t(await onStart(p), "Back from the first question returns to the start page and its log in");
    await walk(p, {picks: ["run"], goal: "10k"}); const saved = await signUp(p, st);
    t(st.signup && st.signup.src === "ig_intro_ad" && saved && saved.goal === "10k", "the sign-up carries the ad's tag, and the plan is saved (" + (st.signup && st.signup.src) + ", " + (saved && saved.goal) + ")");
    t(!st.errs.length, "no page errors" + (st.errs.length ? ": " + st.errs[0] : "")); await ctx.close();
  }
  for (const [q, src] of [["?src=fb_leg_ad", "fb_leg_ad"], ["?src=ig_intro_ad&go=plan", "ig_intro_ad"], ["?src=ig", "ig"], ["?src=ig_bio", "ig_bio"], ["?src=ad", "ad"], ["?src=road", "road"], ["", null]]){
    const {ctx, p, st} = await visitor(b, PORT, q);
    t(await onStart(p) && await tag(p) === src && !st.errs.length, (q || "no tag") + " opens the start page and keeps " + (src ? "its tag" : "no tag") + " (" + await tag(p) + ")"); await ctx.close();
  }
} catch(e){ t(false, "test crashed: " + (e && e.stack || e)); }
await b.close(); srv.close();
console.log(bad ? bad + " ad landing check(s) failed" : "ad landing: all checks pass");
process.exit(bad ? 1 : 0);
