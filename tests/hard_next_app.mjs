// After a hard workout, the next day's session follows (Dec 30, 2026, Build 13, held as `hardnext`): what a member sees on Today.
// Made-up members, a fixed clock and a mocked API; charging is on in the mock only.
//   node tests/hard_next_app.mjs            SHOTS=<folder> also saves the pictures, dark and light
import {mockWx} from "./wx_mock.mjs";
import fs from "node:fs";import http from "node:http";import path from "node:path";import {fileURLToPath} from "node:url";import {chromium} from "playwright";

const T={".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".png":"image/png",".json":"application/json",".woff2":"font/woff2",".webmanifest":"application/json"};
async function serve(root){const s=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split("?")[0]);if(p.endsWith("/"))p+="index.html";const f=path.join(root,p);if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{"Content-Type":T[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r)});await new Promise(r=>s.listen(0,"127.0.0.1",r));return {o:"http://127.0.0.1:"+s.address().port,s}}
const prof={name:"Alex Reed",goal:"half",raceDate:"2027-04-18",goalSec:6600,prDist:"10k",prSec:3240,weekly:20,longest:8,days:[1,3,4,5,6],longDay:6,lifts:2,liftExp:"Some",weight:172,height:70,age:27,sex:"m",daily:"some",built:"2027-01-04",start:"2027-01-04",pv:4};
async function open(b,root,{theme="dark",now="2027-01-28T09:41:00-05:00",hash="",free=true,native=false,mod,pmod,ls={}}={}){
 (0,eval)(fs.readFileSync(root+"/plan.js","utf8"));const HP=globalThis.HP,today=now.slice(0,10),P1=pmod?pmod(prof):prof,plan=HP.buildPlan(P1,"2027-01-04"),acts=[],done=[];let id=0;
 for(let d="2027-01-04";d<today;d=HP.addDays(d,1)){const day=HP.dayOf(plan,d);if(!day)continue;day.sessions.forEach((s,i)=>{if(!(s.mi>0)){done.push(d+"-"+i);return}const P=plan.P,w=s.type==="workout";acts.push({id:"a"+id++,date:d,type:"run",source:"garmin",name:s.title,mi:s.mi,minutes:Math.round(s.mi*(P.E[0]+P.E[1])/2*.95/60*(w?.93:1)*10)/10,avg_hr:w?165:Math.round(142-id*.4),work_pace:w&&P[s.k]>0?Math.round(P[s.k]*.965):null,rpe:w?6:3})})}
 const health=[];for(let k=14;k>=0;k--)health.push({date:HP.addDays(today,-k),sleep_h:7+(k%3)*.4,rhr:52+(k%2),hrv:60+(k%4)*2+(k?0:8),steps:7000+k*90,bb:70,source:"garmin"});
 const lim=free?{limited:true,paywall_enabled:true,auto_adjust:false,dynamic_fuel:true, fuel_extras:false,watch_workouts:false,meal_prep:false,race_search:false,max_devices:1,primary_device:"garmin",paused_devices:[],history_days:30,coach_week:{used:1,limit:3,remaining:2,unlimited:false}}:undefined;
 const food=[{id:"f1",date:today,meal:"Breakfast",name:"Oatmeal with berries",cal:420,protein:14,carbs:70,fat:9},{id:"f2",date:today,meal:"Snack",name:"Greek yogurt",cal:200,protein:24,carbs:18,fat:4}];
 const me={user:{id:"u1",name:prof.name,email:"a@t.test",created:"2027-01-04T06:00:00Z",terms_at:"2027-01-04T10:00:00Z"},profile:P1,activities:acts,done,lifts:[],food,health,checkins:[],weights:[],features:{ask:true,rough:true,hardnext:true},coach:true,ai:{on:true,asked:true,needs:false,available:true},strava:{available:true,connected:false},garmin:{available:true,connected:true,workouts:null},devices:[],push:{key:"",devices:0},
 entitlement:{tier:"free",active:!free,paid:false,source:null,expires_at:null,trial:false,founding_no:null,paywall:true},limits:lim,food_photos:{used:0,limit:1,remaining:1,limited:true},settings:{tz:"America/New_York",morning:"07:00",bedtime:"22:30",run_time:"17:00",lat:40.7,lon:-74,place:"New York"}};
 if(mod)mod(me);
 const {o,s}=await serve(root);const css=fs.readFileSync(root+"/ios/fonts/fonts.css","utf8").replace(/url\(fonts\//g,"url("+o+"/ios/fonts/");
 const ctx=await b.newContext({viewport:{width:393,height:852},colorScheme:theme,deviceScaleFactor:2,timezoneId:"America/New_York",isMobile:true,hasTouch:true}),p=await ctx.newPage();
 await p.clock.setFixedTime(new Date(now));
 p.on("pageerror",e=>console.log("pageerror",e.message));
 const fc=()=>{const time=[],t=[];for(let d=0;d<3;d++)for(let h=0;h<24;h++){time.push(HP.addDays(today,d)+"T"+String(h).padStart(2,"0")+":00");t.push(40+(h>12&&h<18?6:0))}return {current:{temperature_2m:42,apparent_temperature:42,dew_point_2m:30,weather_code:0},daily:{temperature_2m_min:[34],temperature_2m_max:[48]},hourly:{time,temperature_2m:t,apparent_temperature:t,dew_point_2m:t.map(()=>30),precipitation_probability:t.map(()=>0),weather_code:t.map(()=>0),wind_speed_10m:t.map(()=>4)}}};
 await ctx.addInitScript(([th,css,ls])=>{try{for(const [k,v] of [["hp-token","test"],["hy-nask",String(Date.now())],["hy-ftour","1"],["hy-nonew","1"],["hy-theme",th],...ls])localStorage.setItem(k,v)}catch(e){}document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent=css;document.head.appendChild(s)})},[theme,css,Object.entries(ls)]);
 await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|geocoding/,r=>r.abort());
 await p.route(/hybrid-api\.hybridapp\.workers\.dev/,r=>{const u=new URL(r.request().url()).pathname;return r.fulfill({json:u==="/api/me"?me:u==="/api/food"?{food}:u==="/api/founding"?{left:0,max:100,members:100}:{}})});
 await mockWx(p, fc());
 if(native)await ctx.addInitScript(()=>{window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>"ios",Plugins:{MilesetStoreKit:{getProducts:async()=>({products:[{id:"mileset_monthly",displayPrice:"$12.99",price:12.99,introTrialDays:7,introEligible:true},{id:"mileset_yearly",displayPrice:"$79.99",price:79.99,introTrialDays:7,introEligible:true}]}),restorePurchases:async()=>({transactions:[]})}}}});await p.goto(o+"/index.html"+hash);await p.waitForSelector("#tabbar:not([hidden])",{timeout:15000});await p.waitForTimeout(1800);
 return {p,ctx,s,HP,plan,acts}}

const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, ""), b = await chromium.launch(); let bad = 0, n = 0;
const t = (c, m) => { n++; console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const FULL = {limited: false, paywall_enabled: true, auto_adjust: true, dynamic_fuel: true, watch_workouts: true, meal_prep: true, race_search: true, max_devices: null, paused_devices: [], history_days: null, coach_week: {used: 0, limit: 3, remaining: null, unlimited: true}};
const tier = (e, more) => m => { m.entitlement = {tier: "paid", active: true, paid: true, source: "apple", expires_at: null, trial: false, founding_no: null, paywall: true, ...e}; m.limits = {...FULL, ...(e.paywall === false ? {paywall_enabled: false} : {})}; if (more) more(m); };
const run = async (o, fn) => { const x = await open(b, root, o); try { await fn(x.p, x); } catch(e){ t(false, "threw: " + e.message.split("\n")[0]); } await x.ctx.close(); x.s.close(); };
const txt = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, " ") : ""; }, s);
const puts = p => { const l = []; p.on("request", r => { if (r.method() === "PUT" && /\/api\/profile/.test(r.url())) l.push(r.postDataJSON().profile); }); return l; };
const PRO = {expires_at: "2028-01-04T14:00:00Z"};
const shot = async (p, name) => { if (process.env.SHOTS){ fs.mkdirSync(process.env.SHOTS, {recursive: true}); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); await p.screenshot({path: path.join(process.env.SHOTS, name + ".png")}); } };
const H = ".t6hero", hero = p => txt(p, H), toHero = p => p.evaluate(() => { const e = document.querySelector(".t6hero"); if (e) window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 150); });
const themes = process.env.SHOTS ? ["dark", "light"] : ["dark"];
/* yesterday and today as each case needs them: the plan's own sessions, put on these two days the way "Change workout" can't (a plan
   built around them), by picking a goal and a day where they fall. Every case is a real plan week, found once below. */
await import("../units.js"); await import("../plan.js"); const HP0 = globalThis.HP;
const GOAL = {half: {}, tri: {goal: "tri_olympic", hours: 9, swimLevel: "ok", longRide: 25, weekly: 18, days: [0, 1, 2, 3, 4, 5, 6]}, hyrox: {goal: "hyrox"}, bike: {goal: "bike", bikeEvent: "62", hours: 7, longRide: 25, lifts: 2}, everyday: {goal: "everyday", raceDate: null, fitLevel: "some"}};
const isT = s => s.type === "workout" && !s.base, isL = s => s.type === "lift" && HP0.swapCheck && /lower|full body/i.test(s.title) && !/light/i.test(s.title);
function when(a, b, tries){   // a day whose session is b, the day after a: {pmod, now, date}
  for (const move of [0, 1]) for (const g of tries) for (const lifts of [2, 3]) for (const longDay of [6, 5, 0]) for (const liftDays of [null, [0, 3], [1, 4], [2, 5], [0, 4], [1, 3]]){
    const P = {...prof, ...GOAL[g], lifts, longDay, ...(liftDays ? {liftDays: liftDays.slice(0, lifts)} : {})}; let plan; try { plan = HP0.buildPlan(P, "2027-01-04"); } catch(e){ continue; }
    const all = plan.weeks.slice(2, 9).flatMap(w => w.days); for (let i = 1; !move && i < all.length; i++) if (all[i - 1].sessions.length === 1 && all[i].sessions.length === 1 && a(all[i - 1].sessions[0]) && b(all[i].sessions[0])) return {pmod: () => P, date: all[i].date, now: all[i].date + "T09:41:00-05:00", y: all[i - 1], t: all[i], g};
    // plans keep heavy legs away from a tempo by themselves: then it's a member who moved their leg day (profile.swaps, Move on Plan)
    if (move) for (const w of plan.weeks.slice(2, 9)) for (let i = 1; i < 7; i++){ const d = w.days[i], e = w.days[i - 1], from = w.days.find(x => x !== d && x !== e && x.sessions.length === 1 && a(x.sessions[0])); if (!from || d.sessions.length !== 1 || !b(d.sessions[0])) continue;
      const Q = {...P, swaps: [[from.date, e.date]]}, q = HP0.buildPlan(Q, "2027-01-04"), y = HP0.dayOf(q, e.date), t = HP0.dayOf(q, d.date); if (y.sessions.length === 1 && a(y.sessions[0]) && t.sessions.length === 1 && b(t.sessions[0])) return {pmod: () => Q, date: d.date, now: d.date + "T09:41:00-05:00", y, t, g, moved: 1}; }
  }
  return null;
}
// the mock's workouts all come from a watch we may not look at yet (Garmin): here they were logged in Mileset, and yesterday is the case's own
const acted = (w, f, src = "manual") => m => { const y = HP0.addDays(w.date, -1), s = w.y.sessions[0], type = s.type === "lift" ? "lift" : s.type === "bike" ? "bike" : s.type === "swim" ? "swim" : "run", plan = HP0.buildPlan(w.pmod(), "2027-01-04");
  m.garmin = {available: true, connected: false}; m.health = m.health.map(x => ({...x, source: "apple"})); m.activities = m.activities.filter(a => a.date < y).map(a => ({...a, source: src, rpe: 5}));
  m.done = m.done.filter(k => k.slice(0, 10) < y);
  m.activities.push({id: "hard", date: y, type, source: src, name: s.title, mi: s.mi || 0, minutes: HP0.sessionMinutes(plan, s), ...f}); };
const legsTempo = when(isL, isT, ["half", "tri", "hyrox", "everyday"]), longLegs = when(s => s.type === "long", isL, ["half", "hyrox", "tri", "everyday"]), rideSwim = when(s => s.type === "bike" && HP0.isHard(s) && !s.long, s => s.type === "swim", ["tri"]), legsEasy = when(isL, s => s.type === "easy", ["half", "hyrox", "tri"]);
for (const [k, w] of Object.entries({legsTempo, longLegs, rideSwim, legsEasy})) t(!!w, k + ": a real plan week has it" + (w ? " (" + w.g + ": " + w.y.sessions[0].title + ", then " + w.t.sessions[0].title + (w.moved ? ", leg day moved" : "") + ")" : ""));
const pro = more => tier(PRO, more), o = (w, f, more, src) => ({pmod: w.pmod, now: w.now, mod: pro(m => { acted(w, f, src)(m); if (more) more(m); })});
const foods = {}, food = async p => +((await txt(p, ".t6fh")).match(/([\d,]+) cal/) || [0, "0"])[1].replace(",", "");   // Fuel ahead: the food for the whole workout
const jobs = [
 ...themes.flatMap(theme => [
 () => run({theme, ...o(legsTempo, {rpe: 9})}, async (p, x) => { const l = puts(p), h = await hero(p), was = legsTempo.t.sessions[0]; t(!/Garmin/.test(h), "no Garmin credit when no Garmin workout was used"); await toHero(p); await shot(p, "a-legs-then-tempo-" + theme);
   t(/Heavy legs yesterday\. We eased your run/.test(h) && /Why ?Undo/.test(h), "heavy legs, then a tempo (" + theme + "): " + h.slice(0, 190)); const eat = await food(p); t(!/hit your paces/.test(h) && /slow down/.test(h), "an eased tempo never says to hit your paces"); foods.tempo = eat; t(/^Fuel ahead [\d,]+ cal for the run, [\d,]+ already in your target$/.test((await txt(p, ".t6fh")).trim()), "Fuel ahead: the whole run's food, and what the target already has: " + await txt(p, ".t6fh"));
   await p.click('[data-act="hdwhy"]'); await p.waitForTimeout(300); const w = await hero(p); t(/You rated it 9 out of 10\./.test(w) && /The plan had /.test(w) && /Sources/.test(w), "Why says what they did and what the plan had"); await toHero(p); await shot(p, "a-legs-then-tempo-why-" + theme);
   const big = await p.$$eval(".hd-b button", b => b.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })); t(big.every(b => b[0] >= 43 && b[1] >= 43), "every button is big enough to tap " + JSON.stringify(big));
   await p.click('[data-act="easeback"]'); await p.waitForTimeout(600); const b = await hero(p); t(!/We eased/.test(b) && l.at(-1).autoHd.at(-1)[2] === 1 && !l.at(-1).custom, "Undo puts the plan back"); const eat2 = await food(p);
   t(/the food planned for it/.test(h) === (eat2 - eat >= 10), "the food line is there only when the number changed (+" + eat2 + " to +" + eat + " cal for the run)"); const k = l.length; await p.evaluate(() => dispatchEvent(new Event("focus"))); await p.waitForTimeout(500); t(l.length === k, "and it isn't eased again"); }),
 () => run({theme, ...o(longLegs, {rpe: 9})}, async p => { const h = await hero(p); await toHero(p); await shot(p, "b-long-run-then-legs-" + theme); t(/(Big|Hard) run yesterday\. We eased your lift/.test(h), "a long run that felt 9, then heavy legs (" + theme + "): " + h.slice(0, 190)); }),
 () => run({theme, ...o(rideSwim, {rpe: 9}, m => { m.checkins = [{date: rideSwim.date, sleep_h: 8.2, sleep_q: 5, soreness: 2, energy: 5, stress: 1}]; })}, async p => { const h = await hero(p); await toHero(p); await shot(p, "c-hard-ride-then-swim-" + theme); t(!/yesterday\.|We eased|Undo/.test(h), "a hard ride, then a swim (" + theme + "): nothing changes: " + h.slice(0, 120)); }),
 () => run({theme, ...o(legsEasy, {rpe: 9})}, async p => { const h = await hero(p); await toHero(p); await shot(p, "d-legs-then-easy-run-" + theme); t(!/yesterday\.|We eased|Undo/.test(h), "heavy legs, then an easy run (" + theme + "): nothing changes: " + h.slice(0, 120)); foods.easy = await food(p); }),
 () => run({theme, pmod: legsTempo.pmod, now: legsTempo.now, mod: acted(legsTempo, {rpe: 9})}, async p => { const l = puts(p), h = await hero(p); await toHero(p); await shot(p, "e-free-suggestion-" + theme); t(/Heavy legs yesterday\. Easier version: /.test(h) && /Adjust my plan automatically ?Pro/.test(h) && !/We eased/.test(h) && !l.length, "Free (" + theme + "): only a suggestion: " + h.slice(0, 190)); }),
 ]),
 () => run({...o(legsTempo, {rpe: 9}), mod: pro(m => { acted(legsTempo, {rpe: 9})(m); m.features.hardnext = false; })}, async p => { const l = puts(p); t(!/yesterday\./.test(await hero(p)) && !l.length, "held: a member without it sees and saves nothing"); }),
 () => run(o(legsTempo, {rpe: 9, source: "garmin"}), async p => { const l = puts(p); t(!/yesterday\./.test(await hero(p)) && !l.length, "a Garmin workout isn't looked at while Garmin's part is held"); }),
 ...themes.map(theme => () => run({theme, ...o(legsTempo, {rpe: 9, source: "garmin"}, m => { m.features.hardgarmin = true; m.garmin = {available: true, connected: true, workouts: null}; m.health = m.health.map(x => ({...x, source: "garmin"})); })}, async p => { const x = await p.$('[aria-label="Close"]:visible'); if (x) await x.click(); await p.waitForTimeout(500); const h = await hero(p); await toHero(p); await shot(p, "garmin-credit-" + theme); t(/We eased your run/.test(h) && /food planned for it\. .*Garmin.* Why ?Undo/.test(h), "and is once it's open, with Garmin's credit"); })),
 () => run(o(legsTempo, {rpe: 10, source: "strava"}, m => { m.features.hardgarmin = true; }), async p => t(!/yesterday\./.test(await hero(p)), "a Strava workout never counts")),
 () => run({...o(legsTempo, {rpe: 9}), pmod: () => ({...legsTempo.pmod(), autoAdj: false})}, async p => { t(/Heavy legs yesterday\. Easier version: /.test(await hero(p)), "automatic adjusting off: a suggestion"); const l = puts(p); await p.click('[data-act="easetoday"]'); await p.waitForTimeout(500); t(l[0] && l[0].autoHd && /We eased your run/.test(await hero(p)), "and one tap takes it"); }),
 () => run(o(legsTempo, {rpe: 9}, m => { m.health = m.health.map((x, i, a) => i === a.length - 1 ? {...x, sleep_h: 4.6, hrv: 38, rhr: 60} : x); }), async p => { const h = await hero(p); t(/Easier today because your recovery is/.test(h) && !/Heavy legs/.test(h) && await p.locator('[data-act="easeback"]').count() === 1, "a bad night too: one change, one line, the deeper one"); }),
 () => run(o(legsTempo, {rpe: 9}, m => { m.done.push(legsTempo.date + "-0"); }), async p => { const l = puts(p); t(!l.length && !/We eased/.test(await hero(p)), "already checked off: nothing changes"); }),
];
let i = 0; await Promise.all(Array.from({length: 4}, async () => { while (i < jobs.length) await jobs[i++](); }));
t(foods.tempo > foods.easy, "4 miles of eased tempo shows more food than an easy 2.5 (" + foods.tempo + ", " + foods.easy + ")");
await b.close(); console.log(bad ? bad + " of " + n + " failed" : "hard_next_app: " + n + " checks pass"); process.exit(bad ? 1 : 0);
