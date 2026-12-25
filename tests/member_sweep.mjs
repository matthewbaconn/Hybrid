import {chromium} from "playwright";
import {cases,date,hours,profile,weatherIssue} from "./member_logic.mjs";
import fs from "node:fs";

const origin="http://127.0.0.1:8172";
const findings=new Map();
const failedScreens=new Set();
function record(screen,c,message){
  failedScreens.add(screen);
  const key=screen+": "+String(message).split("\n")[0];
  if(!findings.has(key)) findings.set(key,[]);
  findings.get(key).push(c.id);
}
function member(c){
  return {
    user:{id:"test",name:"Casey Runner",email:"casey@example.test",terms_at:"2026-11-01",created:profile.start},
    profile,done:c.done?[date+"-0"]:[],features:{ask:true},ai:{on:true,asked:true,available:true},coach:true,
    settings:{tz:c.zone,run_time:"07:00",lat:40,lon:-74,place:"Test City"},
    activities:[{id:"a1",type:"run",name:"Easy run",mi:4,minutes:37,date:"2026-12-09",source:"garmin",
      start_local:"2026-12-09T"+HP.pad({ "America/New_York":8,"America/Los_Angeles":5,"Asia/Tokyo":22 }[c.zone])+":15:00"}],
    food:[1,2].map(id=>({id,date,meal:"Breakfast",name:"Oats",cal:170,protein:10,carbs:19,fat:6})),
    strava:{connected:false},garmin:{connected:true},health:[],weights:[]
  };
}
async function visit(browser,c){
  const {width,height}=c;
  const ctx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,
    timezoneId:c.zone,locale:"en-US",serviceWorkers:"block",reducedMotion:"reduce"});
  const p=await ctx.newPage(), me=member(c);
  p.setDefaultTimeout(3500);
  let screen="Today";
  p.on("pageerror",e=>record(screen,c,e.message));
  await p.clock.setFixedTime(c.instant);
  await p.addInitScript(({hours})=>{
    for(const [k,v] of Object.entries({"hp-token":"test","hy-nonew":"1","hy-new":"9999","hy-nask":Date.now(),
      "hy-ftour":"1","hy-actpop":JSON.stringify(["a1"]),"hp-wx-40,-74":JSON.stringify({at:Date.now(),
        data:{hours,place:"Test City",now:{temp_f:78,cond:"Clear"},today:{lo_f:65,hi_f:78}}})})) localStorage.setItem(k,v);
  },{hours});
  await p.route("**/*",r=>{
    const u=new URL(r.request().url());
    if(u.pathname.startsWith("/api/")) return r.fulfill({json:u.pathname==="/api/me"?me:{ok:true,items:[],list:[]}});
    return u.origin===origin?r.continue():r.abort();
  });
  const click=s=>p.locator(s).first().click();
  const expect=(ok,msg)=>{if(!ok) record(screen,c,msg)};
  async function check(name,open,selector,verify){
    screen=name;
    try{
      await open();
      await p.locator(selector).first().waitFor({state:"visible"});
      await p.waitForTimeout(450);
      const root=p.locator(name==="Coach"?".askback":"#app");
      const text=(await root.innerText()).replace(/\s+/g," ");
      expect(text.trim().length>4,"empty screen");
      const stale=text.match(/\b(?:NaN|undefined|null|Infinity|invalid date|lorem ipsum|TODO|loading)\b|(?:\d|\/)\s*(?:km|kilometers?)\b|\[object Object\]|\{\{[^}]+\}\}/i);
      expect(!stale,"unfinished copy or wrong units: "+stale?.[0]);
      expect(await root.evaluate(el=>document.documentElement.scrollWidth<=innerWidth+1 &&
        [...el.querySelectorAll(".card,.fd-box,article")].filter(e=>e.getClientRects().length)
          .every(e=>e.innerText.trim() && e.getBoundingClientRect().width<=innerWidth+1) &&
        ![...el.querySelectorAll("img")].some(i=>i.getClientRects().length && i.complete && !i.naturalWidth)),
        "overflow, empty card or broken image");
      await verify?.(text);
    }catch(e){record(screen,c,e.message)}
  }
  try{
    await check("Today",()=>p.goto(origin),"#app .wxs .wxs-t",async text=>{
      expect(/Thursday, Dec 10/i.test(text),"wrong local date");
      const issue=weatherIssue(await p.locator(".wxs").first().getAttribute("aria-label"),c);
      if(issue) record(screen,c,issue);
    });
    for(const [tab,name] of [["plan","Plan"],["food","Food"],["training","Progress"]]){
      const button='#tabbar [data-tab="'+tab+'"]';
      await check(name,()=>click(button),button+'[aria-current="page"]',async text=>{
        if(tab==="plan"){
          expect(/\bmi(?:les?)?\b/i.test(text),"no miles on plan");
          const day=p.locator(".sd.now");
          expect(await day.getAttribute("data-date")===date,"wrong day highlighted");
          expect(await day.evaluate(el=>el.classList.contains("dn"))===c.done,"wrong workout status");
          const week=HP.buildPlan({...profile},date).weeks.find(w=>w.start==="2026-12-07");
          const miles=week.days.flatMap(d=>d.sessions).reduce((n,s)=>n+(s.mi||0),0);
          expect(Number(await p.locator(".wkstats b").first().innerText())===miles,"weekly miles do not add up");
        }
        if(tab==="training") expect(/progress|training/i.test(text),"missing progress heading");
        if(tab!=="food") return;
        const selected=p.locator('.fd-d[aria-pressed="true"]');
        expect(await selected.getAttribute("data-date")===date && /Today\s*10/i.test(await selected.innerText()),"wrong selected day");
        const [eaten,target,left]=await p.locator(".fd-st b,.fd-ring .mid b").evaluateAll(els=>{
          const number=e=>parseInt(e.textContent.replaceAll(",",""));
          return [...els.filter(e=>e.closest(".fd-st")),...els.filter(e=>e.closest(".fd-ring"))].map(number);
        });
        expect(eaten===340 && target-eaten===left,"calories eaten + left differ from target");
        const macros=await p.locator(".mac b").evaluateAll(els=>els.map(e=>parseInt(e.textContent)));
        expect(macros.join()==="20,38,12","wrong meal macro totals");
        await click('.fd-d[data-date="2026-12-09"]');
        await p.locator('.fd-d[data-date="2026-12-09"][aria-pressed="true"]').waitFor();
        expect(parseInt(await p.locator(".fd-st b").first().innerText())===0,"yesterday retained today's meals");
      });
    }
    await check("Activities",()=>click('#tabbar [data-tab="activities"]'),".actc",async()=>{
      const text=await p.locator(".actc").first().innerText();
      const time=new Intl.DateTimeFormat("en-US",{timeZone:c.zone,hour:"numeric",minute:"2-digit"})
        .format(new Date("2026-12-09T13:15Z"));
      expect(text.includes("Yesterday at "+time),"wrong local run time");
      expect(/9:15\s*\/mi/.test(text),"wrong pace for 37 minutes over four miles");
    });
    await check("Coach",()=>click("#askbar"),"#ask-q",async()=>{
      await click(".ask-x");
      await p.locator("#ask-q").waitFor({state:"hidden"});
    });
    await check("Settings",async()=>{
      await click(".hdr-more");
      await click('[data-scr="settings"]');
    },".scrbar h1",async text=>{
      expect(/settings/i.test(text),"settings missing");
      expect(await p.locator('.unt [aria-checked="true"]').getAttribute("data-v")==="imperial","wrong unit preference");
    });
    me.profile=null;
    await check("Onboarding",()=>p.reload(),".setup",async()=>{
      await click('label.opt:has(input[value="half"])');
      await p.locator("#s-date").waitFor();
    });
  }finally{await ctx.close()}
}
const browser=await chromium.launch();
try{
  for(const [width,height] of [[375,667],[390,844]]) for(const scenario of cases){
    const c={...scenario,width,height,id:scenario.id+" "+width+"x"+height};
    await visit(browser,c).catch(e=>record("Setup",c,e.message));
  }
}finally{await browser.close()}
const report=["Checked Today, Plan, Food, Progress, Activities, Coach, Settings and first-time setup across 24 member scenarios at two iPhone sizes.",
  "The checks cover local dates and weather, workout status, miles, meal totals, wording, phone layout and button responses.",
  ...Array.from(findings,([issue,ids])=>"- "+issue+" ("+ids.length+" cases, first "+ids[0]+")")];
if(!findings.size) report.push("No problems detected.");
console.log(report.join("\n"));
if(process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT,"screens="+([...failedScreens].join("-")||"Clean")+"\n");
if(process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,report.join("\n")+"\n");
if(findings.size) process.exitCode=1;
