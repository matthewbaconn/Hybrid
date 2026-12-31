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
// FEAT: Build 13 names to switch on. depth is needed to reach the Sleep, HRV and Resting heart rate pages; FEAT=depth,simple,clean checks the simpler screens too
const ME = {user: USER, profile: PROFILE, activities: ACTS, done: [], features: Object.fromEntries((process.env.FEAT || "depth").split(",").map(k => [k, true])), strava: {available: true, connected: false}, garmin: {available: true, connected: true},
  entitlement: {tier: "free", active: false, paid: false, paywall: true},
  push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00"}};


// with the new bar, the member has already closed the "Your buttons moved" card (tests/nav_bar.mjs checks the card itself)
if(/nav/.test(process.env.FEAT||"")) ME.settings.tips=["today","plan","food","training","activities","moved"];
const sizes = [[320,568],[375,667],[375,812],[390,844],[393,852],[402,874],[414,896],[428,926],[430,932],[440,956]];
// SIZES=320x568,440x956 runs just those (used for the before and after pictures)
const only = (process.env.SIZES||"").split(",").filter(Boolean); if (only.length) sizes.splice(0, sizes.length, ...sizes.filter(([w,h]) => only.includes(w+"x"+h)));
const html = fs.readFileSync(path.join(root,"index.html"),"utf8");
const block = html.match(/const SCR_T\s*=\s*\{([\s\S]*?)\};/);
if (!block) throw new Error("Cannot inventory SCR_T");
const screens = [...block[1].matchAll(/(?:^|[,\s])"?([a-z][a-z0-9-]*)"?\s*:\s*"[^"]*"/g)].map(x=>x[1]);
if (screens.length < 25) throw new Error("Incomplete screen inventory: "+screens.length);
function inspect(insets){
  const issues = new Set(), width = document.documentElement.clientWidth, height = window.innerHeight;
  const visible = e => {
    if (e.closest('[hidden],[aria-hidden="true"],#swipe-under,svg,.sr-only,.sr,.vh')) return false;
    // the folded part of a closed "More" section isn't on screen
    if (e.closest("details:not([open]) > :not(summary)")) return false;
    const r=e.getBoundingClientRect();
    if(r.width<1||r.height<1) return false;
    // tucked away inside a folded or scrolled panel: not on screen, so not judged
    for(let a=e.parentElement;a&&a!==document.body;a=a.parentElement){ if(getComputedStyle(a).overflow!=="visible"){ const q=a.getBoundingClientRect(); if(r.bottom<=q.top+1||r.top>=q.bottom-1||r.right<=q.left+1||r.left>=q.right-1) return false; } }
    for(let a=e;a;a=a.parentElement){const s=getComputedStyle(a);if(s.visibility==="hidden"||s.display==="none"||+s.opacity===0)return false;}
    return true;
  };
  const name = e => e.tagName+" "+(e.getAttribute("data-act")||e.getAttribute("data-tab")||e.getAttribute("aria-label")||e.textContent.trim().slice(0,60));
  // a row that scrolls sideways on purpose, or a pager that only shows one page, keeps its other items off screen by design
  const roots = new Set([document.documentElement, document.body, document.getElementById("app")]);
  const clippedOnPurpose = e => { for(let a=e.parentElement;a&&!roots.has(a);a=a.parentElement){ const ox=getComputedStyle(a).overflowX; if(ox!=="visible"){ const r=a.getBoundingClientRect(); if(r.left>=-1&&r.right<=width+1) return true; } } return false; };
  const ownText = e => [...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
  // a small button can carry a bigger invisible tap area (its ::after), which is what a finger hits
  const tapH = e => { const a=getComputedStyle(e,"::after"); const h=e.getBoundingClientRect().height; return a.content!=="none"&&a.position==="absolute"?Math.max(h,parseFloat(a.height)||0):h; };
  const pinned = e => { for(let a=e;a&&a!==document.body;a=a.parentElement){ const p=getComputedStyle(a).position; if(p==="fixed"||(p==="sticky"&&a.getBoundingClientRect().height<window.innerHeight*0.4)) return true; } return false; };
  if(document.documentElement.scrollWidth>width+1) issues.add("document horizontal overflow");
  for(const e of document.querySelectorAll("#app *,#tabbar *, .back:not(.out) *")){
    if(!visible(e))continue;
    const r=e.getBoundingClientRect(), s=getComputedStyle(e);
    // a title kept only for screen readers is a 1px box on purpose (the new bar shows the page name itself), so there is nothing to clip
    if(r.width<=1&&r.height<=1&&s.position==="absolute"&&(s.clipPath==="inset(50%)"||s.clip!=="auto"))continue;
    if((r.left < -4 || r.right > width+4) && !clippedOnPurpose(e)) issues.add("outside viewport: "+name(e)+" ("+Math.round(r.left)+" to "+Math.round(r.right)+")");
    // the innermost thing wider than the phone is usually the cause, so name it
    if(r.width>width+4&&![...e.children].some(c=>c.getBoundingClientRect().width>width+4)&&!clippedOnPurpose(e)) issues.add("wider than the phone: "+name(e)+" ("+Math.round(r.width)+"px, "+getComputedStyle(e).display+")");
    const tap=e.matches('button,[role="button"],[data-tab],a[href],input:not([type=hidden]),select');
    if(e.matches('button,[role="button"],[data-tab]')&&!e.matches(':disabled')&&tapH(e)<43.5) issues.add("touch height "+tapH(e).toFixed(1)+": "+name(e));
    if(ownText(e)&&s.textOverflow!=="ellipsis"&&/hidden|clip/.test(s.overflowX)&&e.clientWidth>0&&e.scrollWidth>e.clientWidth+1)issues.add("horizontal clipping: "+name(e));
    if(ownText(e)&&/hidden|clip/.test(s.overflowY)&&e.clientHeight>0&&e.scrollHeight>e.clientHeight+1&&!(+s.webkitLineClamp>0))issues.add("vertical clipping: "+name(e));
    // pinned bars (top bar, tab bar, sheet footers) must keep their buttons clear of the notch and the home bar
    // the floating tab bar sits a little lower on purpose (Dec 22, Matthew's smaller bars, --tbb in index.html), but its buttons must
    // still stay above the home bar's line itself (the bottom 13px) with room to spare: 21px, not the full 34px
    // inside a panel that scrolls, what counts is where the scrolling area ends, not rows waiting below the fold
    // the paywall scrolls as one sheet under its own bottom bar: rows behind that bar aren't judged, the bar's own buttons are,
    // where they stand. The bar sits lower on purpose (34px minus 14px in index.html), still clear of the home bar's line
    const dock=e.closest(".sheet.paywall")?.querySelector(".pw-dock");
    if(insets&&tap&&dock){ const q=e.getBoundingClientRect(); if(dock.contains(e)&&q.bottom>height-Math.min(insets.bottom,20)+1) issues.add("under the home bar: "+name(e)+" ("+Math.round(q.top)+" to "+Math.round(q.bottom)+" of "+height+")"); }
    else if(insets&&tap&&pinned(e)){ let box=e; for(let a=e.parentElement;a&&a!==document.body;a=a.parentElement){ if(/auto|scroll/.test(getComputedStyle(a).overflowY)&&a.scrollHeight>a.clientHeight+1){box=a;break;} }
      // a sheet that scrolls as a whole runs to the screen's edge on purpose: scrolled to its end, its own bottom padding keeps the last
      // button clear, so that padding is what's judged
      if(box!==e&&box.matches(".back .sheet,.back .sheet .fa-body")&&box.getBoundingClientRect().top>=insets.top-1&&parseFloat(getComputedStyle(box).paddingBottom)>=insets.bottom) continue;
      const q=box.getBoundingClientRect(); const low=e.closest("#tabbar")?Math.min(insets.bottom,21):insets.bottom; if(q.top<insets.top-1||q.bottom>height-low+1) issues.add("under notch or home bar: "+name(box===e?e:box)+" ("+Math.round(q.top)+" to "+Math.round(q.bottom)+" of "+height+") in "+(()=>{const c=[];for(let a=e.parentElement;a&&a!==document.body&&c.length<7;a=a.parentElement){const t=getComputedStyle(a),z=a.getBoundingClientRect();c.push(a.tagName.toLowerCase()+"."+[...a.classList].slice(0,2).join(".")+"["+t.position[0]+","+t.overflowY+","+a.scrollHeight+"/"+a.clientHeight+","+Math.round(z.top)+"-"+Math.round(z.bottom)+"]");}return c.join(" < ");})()); }
  }
  return [...issues];
}
// Dec 26: words can be on the page, take up room and still not be seen, when a card's own panel (its ::before) is painted over them.
// A finger at the middle of a word then lands on the card around it instead of on the word.
function covered(rootSel){
  const out=new Set(), y0=scrollY; let seen=0;
  for(const root of document.querySelectorAll(rootSel)){
    const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT); let n;
    while(n=w.nextNode()){
      const e=n.parentElement, shut=e.closest('details:not([open])'); if(shut&&!e.closest('summary'))continue;   /* words in a closed row show when it's opened */ if(!n.data.trim()||e.closest('[hidden],[aria-hidden="true"],.pane.off,.sr,.sr-only,.vh,svg')||getComputedStyle(e).pointerEvents==="none")continue;
      const g=document.createRange(); g.selectNodeContents(n); let r=g.getClientRects()[0]; if(!r||r.width<2||r.height<2)continue;
      scrollBy({top:r.top-innerHeight/2,behavior:"instant"}); r=g.getClientRects()[0];
      const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      if(hit===e){seen++;continue;} if(!hit||!hit.contains(e))continue;
      const panel=["::before","::after"].map(k=>getComputedStyle(hit,k)).some(c=>c.content!=="none"&&c.position==="absolute"&&!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c.backgroundColor));
      if(panel)out.add("hidden behind its card: "+n.data.trim().slice(0,40));
    }
  }
  scrollTo({top:y0,behavior:"instant"});
  return {seen,issues:[...out]};
}
const runConfig=async(b,width,height,large)=>{
  const config=width+"x"+height+(large?"-large-proxy":"-default");
  const insets=height<700?{top:20,bottom:0}:{top:height>=852?59:47,bottom:34};
  const ctx=await b.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,timezoneId:"America/New_York",locale:"en-US",serviceWorkers:"block"});
  let p, safe=false;
  const capture=async(screen)=>{
    await p.waitForTimeout(150);
    // let sheets finish sliding in, so a half-open sheet isn't mistaken for one under the home bar
    // (a sheet that pops up on its own a moment after the tab opens counts too, so settle twice)
    for(let i=0;i<3;i++){ await p.evaluate(()=>Promise.race([Promise.all(document.getAnimations().filter(a=>a.effect&&a.effect.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))),new Promise(r=>setTimeout(r,1500))])); await p.waitForTimeout(250); }
    // larger text: work out every size first, then apply, so nested text is scaled once, not again and again
    if(large) await p.evaluate(()=>{const xs=[...document.querySelectorAll("#app *,#tabbar *, .back:not(.out) *")].filter(e=>e instanceof HTMLElement&&!e.dataset.matrixScaled).map(e=>[e,parseFloat(getComputedStyle(e).fontSize)]);for(const [e,f] of xs){e.dataset.matrixScaled="1";e.style.fontSize=(f*1.35)+"px";}});
    const issues=await p.evaluate(inspect,safe?insets:null);
    if(/^(tab|screen)-/.test(screen)) issues.push(...(await p.evaluate(covered,"#app .card, #app .pc")).issues);
    report.push({config,screen,issues,printed:true});
    if(width===320||width===440||issues.length){const dir=path.join(SHOTS,config);fs.mkdirSync(dir,{recursive:true});await p.screenshot({path:path.join(dir,screen.replace(/[^a-z0-9-]/gi,"_")+".png")});}
    console.log((issues.length?"FAIL ":"ok ")+config+" "+screen+" "+issues.join("; "));
  };
  // the new bar folds to one tab on a scrolled page, and starts folded on the smallest iPhones: the first tap shows every tab
  const unfold=async()=>{const one=p.locator("#tabbar .one"); if(await one.count()){await one.evaluate(e=>e.click());await p.waitForTimeout(400);}};
  const visit=async(screen,buttons,target)=>{
    try{
      await unfold();
      for(const selector of buttons) await p.locator(selector).first().tap({timeout:5000});
      await p.locator(target).waitFor({state:"visible",timeout:5000});
      await capture(screen);
    }catch(e){report.push({config,screen,issues:[String(e)]});}
  };
  const open=async(me)=>{
    await ctx.route("**/*",r=>{const u=new URL(r.request().url());if(u.origin===ORIGIN)return r.continue();if(u.hostname==="fonts.googleapis.com")return r.fulfill({contentType:"text/css",body:FONT_CSS});if(u.pathname==="/api/activity/heart-summary")return r.fulfill({json:{summaries:{a1:{bpm:[[118,600],[150,1200],[165,900]]}}}});if(u.pathname==="/api/me")return me?r.fulfill({json:me}):r.fulfill({status:401,json:{error:"auth"}});if(u.hostname.endsWith("workers.dev")||u.hostname.startsWith("api."))return r.fulfill({json:{ok:true,items:[],list:[]}});return r.abort();});
    p=await ctx.newPage();
    try{const cdp=await ctx.newCDPSession(p);await cdp.send("Emulation.setSafeAreaInsetsOverride",{insets});safe=true;}catch{}
    p.on("pageerror",e=>report.push({config,screen:"pageerror",issues:[e.message]}));
    await p.goto(ORIGIN+"/");
  };
  try{
   await ctx.clock.setFixedTime(new Date(NOW));
   await ctx.addInitScript(()=>{localStorage.setItem("hp-token","test");localStorage.setItem("hy-new","9999");localStorage.setItem("hy-nask",String(Date.now()));localStorage.setItem("hy-nonew","1");localStorage.setItem("hy-ftour","1");window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>"ios",Plugins:{}};});
   const my=structuredClone(ME); await open(my); await p.waitForSelector("#tabbar:not([hidden])"); await p.evaluate(()=>document.fonts.ready);
   const closeSheets=async()=>{await p.evaluate(()=>{document.querySelectorAll(".back").forEach(b=>b.remove());try{closeMenu()}catch{}});};
   const home=async()=>{await closeSheets();await p.keyboard.press("Escape");for(let i=0;i<6;i++){const back=p.locator('#app .scrbar [data-act="back"]').first();if(!await back.count())break;await back.evaluate(e=>e.click());await p.waitForTimeout(80);}await closeSheets();};   // going back from settings can open the Profile sheet again
   const tabs=await p.locator("#tabbar [data-tab]").evaluateAll(xs=>xs.map(x=>x.dataset.tab));
   if(tabs.length<4)throw new Error("Missing tabs");
   for(const tab of tabs){await home();await unfold();await p.locator('#tabbar [data-tab="'+tab+'"]').first().evaluate(e=>e.click());await capture("tab-"+tab);}
   for(const screen of screens){await home();await p.evaluate(s=>{const e=document.createElement("button");e.dataset.act="go";e.dataset.scr=s;e.hidden=true;document.body.append(e);e.click();e.remove();},screen);await p.waitForTimeout(150);if(!await p.locator("#app .scrbar h1").count()){report.push({config,screen,issues:["screen not reached with fixture"]});continue;}await capture("screen-"+screen);}
   // Notifications settings and inbox are already measured above (set-notif and notifs).
   await home();
   await visit("sheet-food-add",['#tabbar [data-tab="food"]','#app [data-act="faddopen"]'],'.back:not(.out) .sheet.fadd');
   const settings=['#tabbar [data-tab="today"]','[data-act="profile"]:visible',...(/clean/.test(process.env.FEAT||"")?[]:['.pfs [data-act="menu"]'])];   // the simpler Profile is the settings page
   await home();
   await visit("sheet-paywall",[...settings,'#app [data-act="openpaywall"]'],'.back:not(.out) .sheet.paywall');
   await home();
   await visit("sheet-delete-account",[...settings,'#app [data-scr="set-acct"]','#app [data-scr="set-account"]','#app [data-act="delacct"]'],'.back:not(.out) .sheet.del-sheet');
   // heart rate zones with real numbers: on Progress and on their own screen, once the server's answer has been put in
   my.settings.hr_max=190; my.settings.hr_method="max"; await p.reload(); await p.waitForSelector("#tabbar:not([hidden])"); await p.waitForFunction(()=>!document.getElementById("splash")); await p.evaluate(()=>document.fonts.ready);
   const clean=/clean/.test(process.env.FEAT||"");   // the simpler Progress has the zones one tap in, on Easy and hard time
   if(clean){await unfold();await p.locator('#tabbar [data-tab="training"]').first().evaluate(e=>e.click());}
   for(const [nm,sel] of clean?[["card",'[data-act="go"][data-scr="t-easy"]:visible']]:[["card",'#tabbar [data-tab="training"]'],["detail",'[data-act="go"][data-scr="p-focus"]']]){
     if(nm==="card"&&!clean){await home();await p.locator('#tabbar [data-tab="today"]').first().evaluate(e=>e.click());}
     await p.locator(sel).first().evaluate(e=>e.click()); await p.waitForTimeout(400);
     if(clean) await closeSheets();   // the "Workout complete" sheet for a new workout opens by itself after the reload
     const box='#app .pane:not(.off) [data-heart-rows="'+nm+'"]';
     const z=await p.evaluate(covered,box), txt=await p.locator(box).innerText().catch(()=>"");
     if(z.seen<5||!/\d+m/.test(txt)) z.issues.push("no zone minutes shown: "+txt.slice(0,80));
     report.push({config,screen:"zones-"+nm,issues:z.issues,printed:true}); console.log((z.issues.length?"FAIL ":"ok ")+config+" zones-"+nm+" "+z.issues.join("; "));
   }
   await ctx.close();
   // signed out: log in, sign up, and the first setup steps of a brand-new member
   const ctx2=await b.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,timezoneId:"America/New_York",locale:"en-US",serviceWorkers:"block"});
   await ctx2.clock.setFixedTime(new Date(NOW));
   await ctx2.addInitScript(()=>{window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>"ios",Plugins:{}};});
   await ctx2.route("**/*",r=>{const u=new URL(r.request().url());if(u.origin===ORIGIN)return r.continue();if(u.hostname==="fonts.googleapis.com")return r.fulfill({contentType:"text/css",body:FONT_CSS});if(u.pathname==="/api/me")return r.fulfill({status:401,json:{error:"auth"}});return r.abort();});
   p=await ctx2.newPage(); safe=false;
   try{const cdp=await ctx2.newCDPSession(p);await cdp.send("Emulation.setSafeAreaInsetsOverride",{insets});safe=true;}catch{}
   p.on("pageerror",e=>report.push({config,screen:"pageerror",issues:[e.message]}));
   await p.goto(ORIGIN+"/"); await p.waitForTimeout(600); await p.evaluate(()=>document.fonts.ready);
   await capture("signed-out-start");
   await visit("auth-login",['#app [data-act="authlogin"]'],'#authform #a-remember');
   await visit("auth-signup",['#authform [data-act="authsignup"]'],'#authform #a-name');
   await ctx2.close();
  }catch(e){report.push({config,screen:"setup",issues:[String(e)]});await ctx.close().catch(()=>{});}
};
const b=await chromium.launch(), report=[];
try{
 const jobs=[]; for(const [w,h] of sizes) for(const large of [false,true]) jobs.push([w,h,large]);
 // four phones at a time, so the whole set fits in a few minutes
 const lanes=Array.from({length:4},async()=>{while(jobs.length){const [w,h,l]=jobs.shift();await runConfig(b,w,h,l);}});
 await Promise.all(lanes);
}finally{
 for(const r of report)if(r.issues.length&&!r.printed)console.log("FAIL "+r.config+" "+r.screen+" "+r.issues.join("; "));
 await b.close();await new Promise(r=>srv.close(r));fs.mkdirSync(SHOTS,{recursive:true});fs.writeFileSync(path.join(SHOTS,"report.json"),JSON.stringify(report,null,2));}
if(report.some(r=>r.issues.length))process.exitCode=1;
// Dec 18 (build 11 audit): the build audit check runs here too, so Design checks catch a repeated title, a button twice in a sheet,
// cut-off text and a bottom bar over a box being typed in (tests/build_audit_check.mjs; runs on its own as well)
{ const {browserCheck} = await import("./build_audit_check.mjs"); if (await browserCheck()) process.exitCode = 1; }
