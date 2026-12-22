// Pro moments (Dec 21): the first-moment card, the Free/Pro upgrade sheet, "Keep Pro?" and the monthly recap, "What's next" after a
// plan, and Ease today. A made-up member, a fixed clock and a mocked API; charging is on in the mock only.
//   node tests/pro_moments.mjs
import fs from "node:fs";import http from "node:http";import path from "node:path";import {fileURLToPath} from "node:url";import {chromium} from "playwright";

const T={".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".png":"image/png",".json":"application/json",".woff2":"font/woff2",".webmanifest":"application/json"};
async function serve(root){const s=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split("?")[0]);if(p.endsWith("/"))p+="index.html";const f=path.join(root,p);if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{"Content-Type":T[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r)});await new Promise(r=>s.listen(0,"127.0.0.1",r));return {o:"http://127.0.0.1:"+s.address().port,s}}
const prof={name:"Alex Reed",goal:"half",raceDate:"2027-04-18",goalSec:6600,prDist:"10k",prSec:3240,weekly:20,longest:8,days:[1,3,4,5,6],longDay:6,lifts:2,liftExp:"Some",weight:172,height:70,age:27,sex:"m",daily:"some",built:"2027-01-04",start:"2027-01-04",pv:4};
async function open(b,root,{theme="dark",now="2027-01-28T09:41:00-05:00",hash="",free=true,native=false,mod,pmod,ls={}}={}){
 (0,eval)(fs.readFileSync(root+"/plan.js","utf8"));const HP=globalThis.HP,today=now.slice(0,10),P1=pmod?pmod(prof):prof,plan=HP.buildPlan(P1,"2027-01-04"),acts=[],done=[];let id=0;
 for(let d="2027-01-04";d<today;d=HP.addDays(d,1)){const day=HP.dayOf(plan,d);if(!day)continue;day.sessions.forEach((s,i)=>{if(!(s.mi>0)){done.push(d+"-"+i);return}const P=plan.P,w=s.type==="workout";acts.push({id:"a"+id++,date:d,type:"run",source:"garmin",name:s.title,mi:s.mi,minutes:Math.round(s.mi*(P.E[0]+P.E[1])/2*.95/60*(w?.93:1)*10)/10,avg_hr:w?165:Math.round(142-id*.4),work_pace:w&&P[s.k]>0?Math.round(P[s.k]*.965):null,rpe:w?6:3})})}
 const health=[];for(let k=14;k>=0;k--)health.push({date:HP.addDays(today,-k),sleep_h:7+(k%3)*.4,rhr:52+(k%2),hrv:60+(k%4)*2+(k?0:8),steps:7000+k*90,bb:70,source:"garmin"});
 const lim=free?{limited:true,paywall_enabled:true,auto_adjust:false,dynamic_fuel:false,watch_workouts:false,meal_prep:false,race_search:false,max_devices:1,primary_device:"garmin",paused_devices:[],history_days:30,coach_week:{used:1,limit:3,remaining:2,unlimited:false}}:undefined;
 const food=[{id:"f1",date:today,meal:"Breakfast",name:"Oatmeal with berries",cal:420,protein:14,carbs:70,fat:9},{id:"f2",date:today,meal:"Snack",name:"Greek yogurt",cal:200,protein:24,carbs:18,fat:4}];
 const me={user:{id:"u1",name:prof.name,email:"a@t.test",created:"2027-01-04T06:00:00Z",terms_at:"2027-01-04T10:00:00Z"},profile:P1,activities:acts,done,lifts:[],food,health,checkins:[],weights:[],features:{ask:true,rough:true},coach:true,ai:{on:true,asked:true,needs:false,available:true},strava:{available:true,connected:false},garmin:{available:true,connected:true,workouts:null},devices:[],push:{key:"",devices:0},
 entitlement:{tier:"free",active:!free,paid:false,source:null,expires_at:null,trial:false,founding_no:null,paywall:true},limits:lim,food_photos:{used:0,limit:1,remaining:1,limited:true},settings:{tz:"America/New_York",morning:"07:00",bedtime:"22:30",run_time:"17:00",lat:40.7,lon:-74,place:"New York"}};
 if(mod)mod(me);
 const {o,s}=await serve(root);const css=fs.readFileSync(root+"/ios/fonts/fonts.css","utf8").replace(/url\(fonts\//g,"url("+o+"/ios/fonts/");
 const ctx=await b.newContext({viewport:{width:393,height:852},colorScheme:theme,deviceScaleFactor:2,timezoneId:"America/New_York",isMobile:true,hasTouch:true}),p=await ctx.newPage();
 await p.clock.setFixedTime(new Date(now));
 p.on("pageerror",e=>console.log("pageerror",e.message));
 const fc=()=>{const time=[],t=[];for(let d=0;d<3;d++)for(let h=0;h<24;h++){time.push(HP.addDays(today,d)+"T"+String(h).padStart(2,"0")+":00");t.push(40+(h>12&&h<18?6:0))}return {current:{temperature_2m:42,apparent_temperature:42,dew_point_2m:30,weather_code:0},daily:{temperature_2m_min:[34],temperature_2m_max:[48]},hourly:{time,temperature_2m:t,apparent_temperature:t,dew_point_2m:t.map(()=>30),precipitation_probability:t.map(()=>0),weather_code:t.map(()=>0),wind_speed_10m:t.map(()=>4)}}};
 await ctx.addInitScript(([th,css,ls])=>{try{for(const [k,v] of [["hp-token","test"],["hy-nask",String(Date.now())],["hy-ftour","1"],["hy-nonew","1"],["hy-theme",th],...ls])localStorage.setItem(k,v)}catch(e){}document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent=css;document.head.appendChild(s)})},[theme,css,Object.entries(ls)]);
 await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|geocoding/,r=>r.abort());await p.route(/api\.open-meteo\.com/,r=>r.fulfill({json:fc()}));
 await p.route(/hybrid-api\.hybridapp\.workers\.dev/,r=>{const u=new URL(r.request().url()).pathname;return r.fulfill({json:u==="/api/me"?me:u==="/api/food"?{food}:u==="/api/founding"?{left:0,max:100,members:100}:{}})});
 if(native)await ctx.addInitScript(()=>{window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>"ios",Plugins:{MilesetStoreKit:{getProducts:async()=>({products:[{id:"mileset_monthly",displayPrice:"$12.99",price:12.99,introTrialDays:7,introEligible:true},{id:"mileset_yearly",displayPrice:"$79.99",price:79.99,introTrialDays:7,introEligible:true}]}),restorePurchases:async()=>({transactions:[]})}}}});await p.goto(o+"/index.html"+hash);await p.waitForSelector("#tabbar:not([hidden])",{timeout:15000});await p.waitForTimeout(1800);
 return {p,ctx,s,HP,plan,acts}}

const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, ""), b = await chromium.launch(); let bad = 0, n = 0;
const t = (c, m) => { n++; console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const FULL = {limited: false, paywall_enabled: true, auto_adjust: true, dynamic_fuel: true, watch_workouts: true, meal_prep: true, race_search: true, max_devices: null, paused_devices: [], history_days: null, coach_week: {used: 0, limit: 3, remaining: null, unlimited: true}};
const tier = (e, more) => m => { m.entitlement = {tier: "paid", active: true, paid: true, source: "apple", expires_at: null, trial: false, founding_no: null, paywall: true, ...e}; m.limits = {...FULL, ...(e.paywall === false ? {paywall_enabled: false} : {})}; if (more) more(m); };
const USED = m => { m.pro_used = {from: "2026-12-01", photos: {"2027-01-20": 2, "2027-01-28": 4, "2027-01-29": 7}, coach: {"2027-01-28": 6}, watch: {}}; };
const low = m => { m.checkins = [{date: "2027-01-28", sleep_h: 5.5, sleep_q: 2, soreness: 4, energy: 2, stress: 3}]; m.health = []; };
// SHOTS=<dir> [THEME=light] saves each case's first screen and its end screen (for the fit-and-feel picture set)
let shotN = 0; const shot = async (p, tag) => { if (!process.env.SHOTS) return; fs.mkdirSync(process.env.SHOTS, {recursive: true}); await p.waitForTimeout(500); await p.screenshot({path: path.join(process.env.SHOTS, String(shotN).padStart(2, "0") + "-" + tag + "-" + (process.env.THEME || "dark") + ".png")}); };
const run = async (o, fn) => { if (process.env.THEME && !o.theme) o = {...o, theme: process.env.THEME}; shotN++; const x = await open(b, root, o); try { await shot(x.p, "a"); await fn(x.p, x); await shot(x.p, "b"); } catch(e){ t(false, "threw: " + e.message.split("\n")[0]); } await x.ctx.close(); x.s.close(); };
const txt = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, " ") : ""; }, s);
const FD = {now: "2027-01-31T09:41:00-05:00", hash: "#food"}, FEB2 = "2027-02-02T18:30:00-05:00";
const jobs = [
 () => run({}, async (p, x) => {
   const c = await txt(p, ".tdy .pm"), pl = x.HP.applyAuto(x.HP.buildPlan(prof, "2027-01-28"), x.acts, "2027-01-28");
   t(c.includes("You're faster than your plan") && c.includes(x.HP.fmtTime(pl.pred.half)) && c.includes(x.HP.fmtTime(pl.pred0.half)), "Today, Free: the card shows the race time the runs point to (" + c.slice(0, 60) + ")");
   t(await p.locator(".tdy .pm").count() === 1 && /Update my paces 7 days free, then \$79\.99 a year/.test(c), "one card, one button, the price under it");
   const all = await p.evaluate(() => document.body.innerText), f = x.HP.fmtPace;
   t(!all.includes(f(pl.P.T)) && !all.includes(f(pl.P.E[0])) && !all.includes(f(pl.P.L[0])), "none of the updated paces are on the page");
   await p.click(".pm-go"); await p.waitForTimeout(500); const top = await txt(p, ".sheet.pw-web .pwx"); await p.click(".sheet.pw-web .pw-see"); await p.waitForTimeout(200); const s = await txt(p, ".sheet.pw-web");
   t(top.includes(x.HP.fmtTime(pl.pred.half)) && top.includes(x.HP.fmtTime(pl.pred0.half)) && !top.includes(f(pl.P.T)) && /Free Pro/.test(s) && /3 a week 40 a day/.test(s) && /Keep Free/.test(s) && !/unlimited|full history/i.test(s), "the button opens the paywall on the same two race times, with Free and Pro side by side one tap away and honest limits");
   await p.click(".pw-keep"); await p.waitForTimeout(600); await p.click(".pm-x"); await p.waitForTimeout(300);
   t(await p.locator(".pm").count() === 0 && await p.evaluate(() => JSON.parse(localStorage.getItem("hy-pm-pro-u1")).x === "2027-01-28"), "X hides it and remembers the day"); }),
 () => run({...FD}, async (p, x) => {
   const c = await txt(p, ".fz .pm"), pro = x.HP.fuel(x.plan, {}, x.acts, "2027-01-31"), all = await p.evaluate(() => document.body.innerText);
   t(/Long run today 8 mi/.test(c) && /Fuel my long run/.test(c), "Food, Free, long run day: " + c.slice(0, 50));
   t(!all.includes(x.HP.comma(pro.cal)) && !/\+\d{3}/.test(c), "the Pro calorie target isn't on the page"); }),
 () => run({...FD, ls: {"hy-pm-pro-u1": JSON.stringify({x: "2027-01-20"})}}, async p => t(await p.locator(".pm").count() === 0, "hidden for 14 days after an X")),
 () => run({...FD, ls: {"hy-pm-pro-u1": JSON.stringify({at: "2027-01-27", k: "pace"})}}, async p => t(await p.locator(".pm").count() === 0, "at most one a week across Today and Food")),
 () => run({...FD, ls: {"hy-pm-pro-u1": JSON.stringify({at: "2027-01-24", k: "pace"})}}, async p => t(await p.locator(".pm").count() === 1, "and back after 7 days")),
 () => run({mod: low}, async p => { t(await p.locator(".pm").count() === 0, "never on a low recovery day"); t(/Adjust my plan automatically ?Pro/.test(await txt(p, ".t6hero .ez")), "Free, low recovery: a suggestion, and the automatic part has the Pro label");
   await p.click(".t6hero .ez"); await p.waitForTimeout(400); t(/Let your plan adjust itself/.test(await txt(p, ".sheet.pw-web")), "and opens the upgrade sheet, changing nothing"); }),
 ...[["Founding", {tier: "founding", source: "founding"}], ["comp", {tier: "comp", source: "comp"}], ["gift", {tier: "referral", source: "referral", referral_free_until: "2027-03-01T00:00:00Z"}], ["paying", {expires_at: "2028-01-04T14:00:00Z"}], ["charging off", {tier: "free", active: false, paid: false, source: null, paywall: false}]]
   .flatMap(([nm, e]) => [{}, FD].map(o => () => run({...o, mod: tier(e)}, async p => t(await p.locator(".pm, .prr").count() === 0, nm + ": no Pro card on " + (o.hash ? "Food" : "Today"))))),
 () => run({mod: m => { m.owner = true; }}, async p => t(await p.locator(".pm").count() === 0, "the owner never sees it")),
 () => run({now: "2027-04-16T09:41:00-04:00", pmod: p => ({...p, goal: "marathon", goalSec: null}), ls: {"hy-pm-pro-u1": JSON.stringify({at: "2027-04-14", k: "food"})}}, async p => {
   const c = await txt(p, ".pm"); t(/Time to load carbs 2 days until your race/.test(c) && !/\d+ ?g\b/.test(c), "2 days before a marathon: the carb-load card, no grams"); }),
 () => run({now: FEB2, mod: tier({trial: true, expires_at: "2027-02-04T14:00:00Z"}, USED), ls: {"hy-proprice": "$79.99/year"}}, async p => {
   t(/Your trial ends Thursday/.test(await txt(p, ".prr")), "2 days before the trial ends: the card says when");
   await p.click('.prr [data-scr="prorecap"]'); await p.waitForTimeout(700); const c = await txt(p, "#app");
   t(/Keep Pro\?/.test(c) && /Tempo pace \d:\d\d\/mi \d:\d\d\/mi/.test(c) && /Meals from photos 1 a day 11/.test(c) && /Coach answers 3 a week 6/.test(c), "Keep Pro? lists what really happened this week");
   t(!/Sent to Garmin/.test(c) && !/Workouts? moved/.test(c), "rows with nothing behind them are left out");
   t(/\$79\.99 a year from Thursday, Feb 4/.test(c) && /Change or cancel/.test(c), "the price, the day and a way to cancel");
   await p.click('[data-act="prrkeep"]'); await p.waitForTimeout(700); t(await p.locator(".prr").count() === 0 && await p.locator(".tdy").count() === 1, "Keep Pro goes back to Today and the card is gone"); }),
 () => run({now: "2027-01-31T18:30:00-05:00", mod: tier({trial: true, expires_at: "2027-02-04T14:00:00Z"}, USED)}, async p => t(await p.locator(".prr").count() === 0, "4 days before: no card yet")),
 () => run({now: FEB2, hash: "#go=prorecap", mod: tier({trial: true, expires_at: "2027-02-04T14:00:00Z"}, USED)}, async p => t(/Keep Pro\?/.test(await txt(p, "#app")), "the trial reminder's link opens it")),
 () => run({now: FEB2, hash: "#go=prorecap"}, async p => t(await p.locator(".tdy").count() === 1, "after the trial the same link opens Today")),
 () => run({now: FEB2, mod: tier({expires_at: "2028-01-04T14:00:00Z"}, USED)}, async p => {
   t(/Your January with Pro/.test(await txt(p, ".prr")), "first week of the month: last month's recap"); await p.click('.prr [data-scr="prorecap"]'); await p.waitForTimeout(700); const c = await txt(p, "#app");
   t(/Meals from photos 1 a day 13/.test(c) && /Renews Jan 4, 2028/.test(c) && !/Keep Pro\b/.test(c), "the month's own counts, and no Keep Pro button"); }),
 () => run({now: "2027-02-09T18:30:00-05:00", mod: tier({expires_at: "2028-01-04T14:00:00Z"}, USED)}, async p => t(await p.locator(".prr").count() === 0, "gone after the 7th")),
 () => run({now: "2027-04-21T09:41:00-04:00"}, async p => {
   const c = await txt(p, ".nx"); t(/Your half marathon plan is done \d:\d\d:\d\d on race day/.test(c) && /From the last 30 days/.test(c), "plan over: the race time and what it added up to, with the window named on Free");
   await p.click('[data-act="nxrace"]'); await p.waitForTimeout(500); t(await p.locator(".setup").count() === 1, "Pick your next race opens the setup"); }),
 () => run({now: "2027-04-21T09:41:00-04:00", mod: m => { m.activities = []; m.done = []; }}, async p => { t(/No workouts were logged/.test(await txt(p, ".nx")), "nothing logged: it says so, no made-up numbers");
   await p.click('[data-act="nxfit"]'); await p.waitForTimeout(500); t(await p.locator(".setup").count() === 1, "Stay fit opens the setup"); }),
 () => run({pmod: p => ({...p, autoAdj: false}), mod: tier({expires_at: "2028-01-04T14:00:00Z"}, low)}, async p => {
   const puts = []; p.on("request", r => { if (r.method() === "PUT" && /\/api\/profile/.test(r.url())) puts.push(r.postDataJSON().profile); });
   const was = await txt(p, ".t6hero .t6t"); await p.click('[data-act="easetoday"]'); await p.waitForTimeout(500);
   t(/^Short easy run/.test((await txt(p, ".t6hero .t6lab")).replace(/^.*· /, "")) || await txt(p, ".t6hero .t6t") !== was, "Pro, automatic adjusting off, low recovery: one tap makes today easier (" + was + " to " + await txt(p, ".t6hero .t6t") + ")");
   t(puts[0] && Object.values(puts[0].custom || {}).some(c => /^Eased for a low recovery day/.test(c.why)), "saved with the plan, as a changed workout");
   await p.click('[data-act="easeback"]'); await p.waitForTimeout(500); t(await txt(p, ".t6hero .t6t") === was && puts[1] && !puts[1].custom, "Undo returns the planned session"); }),
 // Free: lifts keep the same sets; buying Pro brings the Pro plan and unlocks everything right away, without closing the app
 () => { let me; const P4 = p => ({...p, pv: 4}); (0, eval)(fs.readFileSync(root + "/plan.js", "utf8"));
   const H = globalThis.HP, lift = free => { try { H.setFree(free); return H.buildPlan(P4(prof), "2027-03-15").weeks.filter(w => w.start >= "2027-03-08" && !/lighter/.test(w.phase)).flatMap(w => w.days.flatMap(d => d.sessions.length === 1 && d.sessions[0].type === "lift" ? [[d.date, d.sessions[0].steps[0][0]]] : []))[0]; } finally { H.setFree(null); } };
   const [day, freeStep] = lift("0000-01-01"), [, proStep] = lift(null), nums = x => / \d+ × \d+/.exec(x)[0].trim();
   return run({native: true, now: day + "T09:41:00-04:00", pmod: P4, mod: m => { me = m; }}, async p => {
   const hero = () => txt(p, ".t6hero"), h1 = await hero();
   t(nums(freeStep) !== nums(proStep) && h1.includes(nums(freeStep)) && !h1.includes(nums(proStep)), "Free, lift day: Today shows " + freeStep + ", not the Pro sets");
   await p.evaluate(() => { window.Capacitor.Plugins.MilesetStoreKit.purchase = async () => ({signedTransaction: "x"}); const e = document.createElement("button"); e.dataset.act = "openpaywall"; e.dataset.f = "upgrade"; document.body.append(e); e.click(); e.remove(); });
   await p.waitForSelector('.sheet.paywall [data-act="skbuy"]:not([disabled])'); await p.waitForTimeout(900);
   tier({expires_at: "2028-03-19T14:00:00Z"})(me); await p.click('.sheet.paywall [data-act="skbuy"]'); await p.waitForTimeout(1500);
   t((await hero()).includes(nums(proStep)), "bought Pro: the same lift is now " + proStep + ", without a restart");
   await p.evaluate(() => document.querySelector('#tabbar [data-tab="food"]').click()); await p.waitForTimeout(700);
   t(await p.locator(".pro-lock, .pm").count() === 0, "and Food has no locks left"); }); },
];
let i = 0; await Promise.all(Array.from({length: 4}, async () => { while (i < jobs.length) await jobs[i++](); }));
await b.close(); console.log(bad ? bad + " of " + n + " failed" : "pro_moments: " + n + " checks pass"); process.exit(bad ? 1 : 0);
