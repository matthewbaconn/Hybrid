// Initial iPhone layout matrix: mock member, no live API. Larger text is a CSS stress proxy, not native Dynamic Type.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(process.env.ROOT || path.join(here, ".."));
const SHOTS = process.env.SHOTS || "e2e-shots/iphone-matrix";

const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
// the brand fonts from the app's own copies, so every machine measures the same type
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

// a fixed member and a fixed day (Thursday Dec 10, 2026, 9am ET), so the same screens are drawn every night
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)};
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const ACTS = [1, 2, 4, 6].map((n, i) => ({id: "a" + n, date: add(today, -n), type: i === 2 ? "WeightTraining" : "Run", name: i === 2 ? "Upper body strength" : "Morning run",
  distance_mi: i === 2 ? 0 : 4 + i, moving_sec: 2400 + i * 300, avg_hr: 148, source: "garmin"}));
const ME = {user: USER, profile: PROFILE, activities: ACTS, done: [], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: true},
  push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00"}};


const sizes = [[320,568],[375,667],[375,812],[390,844],[393,852],[402,874],[414,896],[428,926],[430,932],[440,956]];
const html = fs.readFileSync(path.join(root,"index.html"),"utf8");
const block = html.match(/const SCR_T\s*=\s*\{([\s\S]*?)\};/);
if (!block) throw new Error("Cannot inventory SCR_T");
const screens = [...block[1].matchAll(/(?:^|[,\s])"?([a-z][a-z0-9-]*)"?\s*:\s*"[^"]*"/g)].map(x=>x[1]);
if (screens.length < 25) throw new Error("Incomplete screen inventory: "+screens.length);
function inspect(){
  const issues = new Set(), width = document.documentElement.clientWidth;
  const visible = e => {
    if (e.closest('[hidden],[aria-hidden="true"],#swipe-under,svg,.sr-only,.vh')) return false;
    const r=e.getBoundingClientRect();
    if(r.width<1||r.height<1) return false;
    for(let a=e;a;a=a.parentElement){const s=getComputedStyle(a);if(s.visibility==="hidden"||s.display==="none"||+s.opacity===0)return false;}
    return true;
  };
  const name = e => e.tagName+" "+(e.getAttribute("data-act")||e.getAttribute("data-tab")||e.getAttribute("aria-label")||e.textContent.trim().slice(0,60));
  if(document.documentElement.scrollWidth>width+1) issues.add("document horizontal overflow");
  for(const e of document.querySelectorAll("#app *,#tabbar *, .back:not(.out) *")){
    if(!visible(e))continue;
    const r=e.getBoundingClientRect(), s=getComputedStyle(e);
    if(r.left < -1 || r.right > width+1) issues.add("outside viewport: "+name(e));
    if(e.matches('button,[role="button"],[data-tab]')&&!e.matches(':disabled')&&r.height<43.5) issues.add("touch height "+r.height.toFixed(1)+": "+name(e));
    if(/hidden|clip/.test(s.overflowX)&&e.clientWidth>0&&e.scrollWidth>e.clientWidth+1&&e.innerText?.trim())issues.add("horizontal clipping: "+name(e));
    if(/hidden|clip/.test(s.overflowY)&&e.clientHeight>0&&e.scrollHeight>e.clientHeight+1&&e.innerText?.trim())issues.add("vertical clipping: "+name(e));
  }
  return [...issues];
}
const b=await chromium.launch(), report=[];
try{
 for(const [width,height] of sizes) for(const large of [false,true]){
  const config=width+"x"+height+(large?"-large-proxy":"-default");
  const ctx=await b.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,timezoneId:"America/New_York",locale:"en-US",serviceWorkers:"block"});
  try{
   await ctx.clock.setFixedTime(new Date(NOW));
   await ctx.addInitScript(()=>{localStorage.setItem("hp-token","test");localStorage.setItem("hy-new","9999");localStorage.setItem("hy-nask",String(Date.now()));localStorage.setItem("hy-nonew","1");localStorage.setItem("hy-ftour","1");window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>"ios",Plugins:{}};});
   await ctx.route("**/*",r=>{const u=new URL(r.request().url());if(u.origin===ORIGIN)return r.continue();if(u.hostname==="fonts.googleapis.com")return r.fulfill({contentType:"text/css",body:FONT_CSS});if(u.pathname==="/api/me")return r.fulfill({json:ME});if(u.hostname.endsWith("workers.dev")||u.hostname.startsWith("api."))return r.fulfill({json:{ok:true,items:[],list:[]}});return r.abort();});
   const p=await ctx.newPage();
   p.on("pageerror",e=>report.push({config,screen:"pageerror",issues:[e.message]}));
   await p.goto(ORIGIN+"/"); await p.waitForSelector("#tabbar:not([hidden])"); await p.evaluate(()=>document.fonts.ready);
   const capture=async(screen)=>{
    await p.waitForTimeout(350);
    if(large) await p.evaluate(()=>{for(const e of document.querySelectorAll("#app *,#tabbar *, .back:not(.out) *")){if(e instanceof HTMLElement&&!e.dataset.matrixScaled){e.dataset.matrixScaled="1";e.style.fontSize=(parseFloat(getComputedStyle(e).fontSize)*1.35)+"px";}}});
    const issues=await p.evaluate(inspect);
    report.push({config,screen,issues});
    if(width===320||width===440||issues.length){const dir=path.join(SHOTS,config);fs.mkdirSync(dir,{recursive:true});await p.screenshot({path:path.join(dir,screen.replace(/[^a-z0-9-]/gi,"_")+".png")});}
    console.log((issues.length?"FAIL ":"ok ")+config+" "+screen+" "+issues.join("; "));
   };
   const home=async()=>{await p.keyboard.press("Escape");for(let i=0;i<6;i++){const back=p.locator('#app .scrbar [data-act="back"]').first();if(!await back.count())break;await back.evaluate(e=>e.click());await p.waitForTimeout(150);}};
   const tabs=await p.locator("#tabbar [data-tab]").evaluateAll(xs=>xs.map(x=>x.dataset.tab));
   if(tabs.length<4)throw new Error("Missing tabs");
   for(const tab of tabs){await home();await p.locator('#tabbar [data-tab="'+tab+'"]').first().evaluate(e=>e.click());await capture("tab-"+tab);}
   for(const screen of screens){await home();await p.evaluate(s=>{const e=document.createElement("button");e.dataset.act="go";e.dataset.scr=s;e.hidden=true;document.body.append(e);e.click();e.remove();},screen);await p.waitForTimeout(350);if(!await p.locator("#app .scrbar h1").count()){report.push({config,screen,issues:["screen not reached with fixture"]});continue;}await capture("screen-"+screen);}
  }catch(e){report.push({config,screen:"setup",issues:[String(e)]});}finally{await ctx.close();}
 }
}finally{await b.close();await new Promise(r=>srv.close(r));fs.mkdirSync(SHOTS,{recursive:true});fs.writeFileSync(path.join(SHOTS,"report.json"),JSON.stringify(report,null,2));}
if(report.some(r=>r.issues.length))process.exitCode=1;
