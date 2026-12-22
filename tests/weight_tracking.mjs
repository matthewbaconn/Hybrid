import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import "../plan.js";
import "../units.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const part = (start, end = "\n") => {
  const i = html.indexOf(start), j = html.indexOf(end, i + start.length);
  assert(i >= 0 && j > i, start);
  return html.slice(i,j);
};
const weights = {}, TODAY = "2026-12-17";
let unit = "imperial";
const env = {weights, TODAY, units: () => unit, addDays: HP.addDays, mondayOf: HP.mondayOf,
  document: {querySelectorAll: () => [], querySelector: () => ({})}, $: () => ({}), qa: () => [],
  window: {scrollTo(){}}, render(){}, pickInfo: () => ({lose:false}), mode:"none"};
const app = new Function(...Object.keys(env), [
  part("function blankProfile()"), part("const goalParts ="), part("function d1Profile(", "\n}") + "\n}",
  part("const d1NeedsBody ="), part("const avgWeight ="), part("const uW ="),
  part("const tracksWeight =", "function progressHtml("),
  'function choose(setup,act,a){' + part('if (act === "wtpick"', 'if (act === "d1show"') + '}',
  'return {choose,d1Profile,weightProgress,weightPlot}'
].join("\n"))(...Object.values(env));
assert.match(part("function progressHtml(", "\n}"), /weightProgress\(p, pc\)/);
const card = p => app.weightProgress(p, (screen,icon,title,body) => {
  assert.equal(screen,"t-body");
  return title + body;
});
const setup = (goal,on) => {
  const st = {p:{},step:-5,d1:{goal,lifts:2,longDay:6}};
  app.choose(st,"wtpick",{dataset:{v:String(on)}});
  app.choose(st,"wtnext");
  assert.equal(st.step, on && goal === "fit-lose" ? -4 : -3);
  const p = app.d1Profile(st.d1);
  assert.equal(p.trackWeight,on);
  return p;
};
assert.equal(card({}),"");
const runner = setup("half",true), hybrid = setup("hyrox",true), off = setup("fit-lose",false);
setup("fit-lose",true);
assert.match(card(runner), /Log your weight on Today/);
weights[TODAY] = 180;
assert.match(card(hybrid), /Log your weight on Today/);
weights["2026-12-15"] = 182;
weights["2026-11-01"] = 185;
assert.equal(card(off),"");
assert.match(card({}), /Body weight/);
for (const p of [runner,hybrid]){
  p.goalWeight = 170;
  const body = card(p);
  assert.match(body,/181\.0<small>lb/);
  assert.match(body,/1M.*3M.*1Y.*stroke-dasharray.*polyline.*To goal.*Weekly pace.*Weigh-ins/);
  assert.equal(body.match(/<circle/g).length,2);
  assert.equal(app.weightPlot(p,90).match(/<circle/g).length,3);
}
unit = "metric";
assert.match(card(runner), /82\.1<small>kg/);
assert.doesNotMatch(card(runner), /\blb\b/);
console.log("Weight tracking tests passed");

// node tests/weight_tracking.mjs --phones   (local fixture only)
if (process.argv.includes("--phones")){
  const {chromium} = await import("playwright");
  const browser = await chromium.launch();
  try {
    const end = html.lastIndexOf("})();\n</script>");
    assert(end > 0);
    const fixture = html.slice(0,end) + `
      window.weightScreen = progress => {
        bar.hidden = !progress;
        if (!progress){
          setup = {step:-5, p:blankProfile(), d1:{goal:"half"}};
          app.innerHTML = renderSetup();
          return;
        }
        setup = null;
        plan = buildPlan({...SAMPLE,trackWeight:true});
        for(let i=0;i<40;i++) weights[addDays(TODAY,-i)] = 178+i/8+Math.sin(i);
        tab = "training";
        app.innerHTML = header()+progressHtml();
      };
    ` + html.slice(end);
    for (const [width,height] of [[390,844],[375,667]]){
      const page = await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:"block"});
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin !== "http://localhost") return route.abort();
        if (url.pathname === "/") return route.fulfill({contentType:"text/html",body:fixture});
        if (/^\/(plan|units)\.js$/.test(url.pathname)) return route.fulfill({path:fileURLToPath(new URL(".."+url.pathname,import.meta.url))});
        return route.abort();
      });
      await page.goto("http://localhost/");
      await page.waitForTimeout(2800);
      for (const progress of [false,true]){
        await page.evaluate(flag => window.weightScreen(flag),progress);
        if (!progress) await page.click('[data-act="wtpick"][data-v="true"]');
        const target = page.locator(progress ? '.pc[data-scr="t-body"]' : '[data-act="wtnext"]');
        if (progress) await target.evaluate(el => el.scrollIntoView({block:"center"}));
        await page.waitForTimeout(500);
        assert(await target.evaluate(el => {
          const box = el.getBoundingClientRect(), bar = document.querySelector("#tabbar");
          return document.documentElement.scrollWidth <= innerWidth && box.top >= 0 &&
            box.bottom <= (bar.hidden ? innerHeight : bar.getBoundingClientRect().top);
        }), "Screen overflow at "+width);
        await page.screenshot({path:"e2e-shots/weight-"+width+(progress?"-progress":"-setup")+".png"});
        if (progress){
          await page.click('[data-act="wtperiod"][data-n="90"]');
          assert.equal(await page.locator(".wt-plot circle").count(),40);
        }
      }
      await page.close();
    }
  } finally { await browser.close(); }
}
