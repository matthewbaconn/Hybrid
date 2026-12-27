// A low recovery day changes itself (Dec 22, 2026): what each kind of member sees on Today, in Settings and on the paywall.
// Made-up members, a fixed clock and a mocked API; charging is on in the mock only.
//   node tests/auto_ease_app.mjs            SHOTS=<folder> also saves the pictures, dark and light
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
 const me={user:{id:"u1",name:prof.name,email:"a@t.test",created:"2027-01-04T06:00:00Z",terms_at:"2027-01-04T10:00:00Z"},profile:P1,activities:acts,done,lifts:[],food,health,checkins:[],weights:[],features:{ask:true,rough:true},coach:true,ai:{on:true,asked:true,needs:false,available:true},strava:{available:true,connected:false},garmin:{available:true,connected:true,workouts:null},devices:[],push:{key:"",devices:0},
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
const USED = m => { m.pro_used = {from: "2026-12-01", photos: {"2027-01-20": 2, "2027-01-28": 4, "2027-01-29": 7}, coach: {"2027-01-28": 6}, watch: {}}; };
const low = m => { m.checkins = [{date: "2027-01-28", sleep_h: 5.5, sleep_q: 2, soreness: 4, energy: 2, stress: 3}]; m.health = []; };
const run = async (o, fn) => { const x = await open(b, root, o); try { await fn(x.p, x); } catch(e){ t(false, "threw: " + e.message.split("\n")[0]); } await x.ctx.close(); x.s.close(); };
const txt = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, " ") : ""; }, s);
const puts = p => { const l = []; p.on("request", r => { if (r.method() === "PUT" && /\/api\/profile/.test(r.url())) l.push(r.postDataJSON().profile); }); return l; };
const night = m => { m.health = m.health.map((x, i, a) => i === a.length - 1 ? {...x, sleep_h: 4.6, hrv: 38, rhr: 60, sleep_score: 48} : x); };
const PRO = {expires_at: "2028-01-04T14:00:00Z"}, OFF = {tier: "free", active: false, paid: false, source: null, paywall: false}, AM = "2027-01-28T07:41:00-05:00", HARD = "2027-02-02T07:41:00-05:00";
const shot = async (p, name) => { if (process.env.SHOTS){ fs.mkdirSync(process.env.SHOTS, {recursive: true}); await p.evaluate(() => document.fonts.ready); await p.screenshot({path: path.join(process.env.SHOTS, name + ".png")}); } };
const toHero = p => p.evaluate(() => { const e = document.querySelector(".t6hero"); if (e) window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 150); }), H = ".t6hero";
const hero = p => txt(p, H);
const themes = process.env.SHOTS ? ["dark", "light"] : ["dark"];
const goals = {half: {}, hyrox: {goal: "hyrox"}, tri: {goal: "tri_olympic", hours: 7, swimLevel: "ok", longRide: 25}, bike: {goal: "bike", bikeEvent: "62", hours: 7, longRide: 25}, swim: {goal: "swim", swimEvent: "1500", hours: 5, swimLevel: "ok"}, everyday: {goal: "everyday", raceDate: null, fitLevel: "some"}};
const jobs = [
 ...themes.map(theme => () => run({theme, now: HARD, mod: tier(PRO, night)}, async p => {
   const h = await hero(p); t(/Easier today because your recovery is \d+\. The plan had [^.]+/.test(h) && /Undo, keep the plan's workout/.test(h), "Pro, short night (" + theme + "): today is already easier and says what the plan had: " + h.slice(0, 150));
   t(!/Ease today|Recovery day: keep it easy/.test(h), "no second note asking them to do it"); await toHero(p); await p.waitForTimeout(300); await shot(p, "1-pro-today-changed-" + theme);
   const l = puts(p), eased = await txt(p, H + " .t6t"); await p.click('[data-act="easeback"]'); await p.waitForTimeout(600); const back = await txt(p, H + " .t6t");
   t(l.length === 1 && !l[0].custom && l[0].autoEz.at(-1)[2] === 1 && !/Easier today because/.test(await hero(p)), "Undo puts the plan's workout back in one save (" + eased + " to " + back + ")");
   await p.evaluate(() => dispatchEvent(new Event("focus"))); await p.waitForTimeout(500); t(!l.slice(1).some(x => x.custom), "and it isn't changed again"); })),
 ...themes.map(theme => () => run({theme, now: HARD, mod: night}, async p => {
   const h = await hero(p); t(/Your recovery is \d+\. Easier version: /.test(h) && /Adjust my plan automatically ?Pro/.test(h) && !/Easier today because/.test(h), "Free (" + theme + "): a suggestion, the workout itself unchanged: " + h.slice(0, 170));
   await toHero(p); await p.waitForTimeout(300); await shot(p, "2-free-suggestion-" + theme); const l = puts(p); await p.click(H + " .ez"); await p.waitForTimeout(700); const mv = await txt(p, ".sheet.pw-web .px-live"); await p.waitForTimeout(3600); const s = await txt(p, ".sheet.pw-web");
   t(/Let your plan adjust itself/.test(s) && !/^Your recovery (7|8|9)\d/.test(mv) && /Your recovery \d+/.test(s) && /Worn out: Pro makes it (easy|lighter), /.test(s) && !l.length, "Free: turning it on opens the paywall and changes nothing: " + s.slice(0, 260)); })),
 ...themes.map(theme => () => run({theme, native: true, now: HARD, mod: night}, async p => { await toHero(p); await p.click(H + " .ez"); await p.waitForTimeout(1500);
   t(/Let your plan adjust itself/.test(await txt(p, ".sheet.paywall")), "Free on iPhone (" + theme + "): the same words on the iPhone paywall"); await shot(p, "3-free-paywall-" + theme); })),
 () => run({now: AM, mod: tier(OFF, night)}, async p => t(/Easier today because your recovery is/.test(await hero(p)), "charging off: everyone gets it")),
 () => run({now: AM, mod: m => { night(m); m.owner = true; tier({tier: "comp", source: "comp"})(m); }}, async p => t(/Easier today because/.test(await hero(p)) && !await p.locator(H + " .ptag").count(), "the owner gets it, with no Pro label")),
 () => run({now: AM, mod: tier(PRO)}, async p => t(!/Easier today because|Easier version/.test(await hero(p)), "a good night: nothing changes")),
 () => run({now: AM, pmod: p => ({...p, autoAdj: false}), mod: tier(PRO, night)}, async p => { t(/Easier version: /.test(await hero(p)) && !/Easier today because/.test(await hero(p)), "Pro with the switch off: only a suggestion");
   const l = puts(p); await p.click('[data-act="easetoday"]'); await p.waitForTimeout(500); t(l[0] && l[0].custom && /Easier today because/.test(await hero(p)), "and one tap takes it"); }),
 () => run({now: AM, mod: tier(PRO, night), hash: "#go=today"}, async p => { await p.evaluate(() => { const e = document.createElement("button"); e.dataset.act = "go"; e.dataset.scr = "set-train"; document.body.append(e); e.click(); e.remove(); }); await p.waitForTimeout(700);
   const row = await txt(p, ".aadj"); t(/Automatic adjusting/.test(row) && !/Pro/.test(row) && await p.isChecked("[data-autoadj]"), "Settings, Pro: the switch is there and on"); await shot(p, "4-pro-settings-dark");
   const l = puts(p); await p.click(".aadj .np-sw"); await p.waitForTimeout(500); t(l[0] && l[0].autoAdj === false, "off is saved"); await p.click(".aadj .np-sw"); await p.waitForTimeout(500); t(l[1] && !("autoAdj" in l[1]), "on again is saved"); }),
 () => run({now: AM}, async p => { await p.evaluate(() => { const e = document.createElement("button"); e.dataset.act = "go"; e.dataset.scr = "set-train"; document.body.append(e); e.click(); e.remove(); }); await p.waitForTimeout(700);
   const b = p.locator('.srow[data-f="ease"]'); t(await b.count() === 1 && /Automatic adjusting ?Pro/.test(await b.innerText().then(x => x.replace(/\s+/g, " "))), "Settings, Free: the row has the Pro label"); await b.click(); await p.waitForTimeout(500); t(/Let your plan adjust itself/.test(await txt(p, ".sheet.pw-web")), "and opens the paywall"); }),
 () => run({now: AM, mod: tier(PRO, m => { night(m); const d = "2027-01-28"; for (let i = 0; i < 3; i++) m.done.push(d + "-" + i); })}, async p => t(!/Easier today because/.test(await hero(p)), "already checked off: nothing changes")),
 // the check-in: a low answer changes the day right away, a ready one gives the plan back
 () => run({now: AM, mod: tier(PRO, m => { m.health = []; m.garmin = {available: true, connected: false}; })}, async p => { const l = puts(p), before = await txt(p, H + " .t6t");
   const save = async v => { await p.evaluate(v => { const b = (act, d) => { const e = document.createElement("button"); e.dataset.act = act; Object.assign(e.dataset, d || {}); document.body.append(e); e.click(); e.remove(); }; for (const [k, x] of Object.entries(v)) b("ciset", {k, v: x}); b("cisave"); }, v); await p.waitForTimeout(900); };
   await save({sleep_h: 4.5, sleep_q: 1, soreness: 5, energy: 1, stress: 4}); t(l.length === 1 && l[0].autoEz.at(-1)[1] === 2 && /Easier today because/.test(await hero(p)), "a low check-in makes today easier by itself");
   await save({sleep_h: 8, sleep_q: 5, soreness: 1, energy: 5, stress: 1}); t(l.length === 2 && !l[1].custom && await txt(p, H + " .t6t") === before, "a corrected check-in puts the plan back"); }),
 // Dec 27: the check-in's score shows as soon as the answers are saved; the coach's note follows
 () => run({now: AM, mod: tier(PRO, m => { m.health = []; m.garmin = {available: true, connected: false}; })}, async p => {
   let sent = [], hold = [], down = false; const card = () => txt(p, ".card.ci-done"), note = h => ({ok: true, note: {headline: h, lines: ["Sleep was short."]}});
   await p.route(/\/api\/checkin$/, r => { const d = r.request().postDataJSON(); sent.push(d); if (down) return r.abort(); if (d.ask) hold.push(r); else return r.fulfill({json: {ok: true, note_next: true}}); });
   const save = async e => { await p.evaluate(e => { const b = (act, d) => { const x = document.createElement("button"); x.dataset.act = act; Object.assign(x.dataset, d || {}); document.body.append(x); x.click(); x.remove(); }; for (const [k, v] of Object.entries({sleep_h: 7, sleep_q: 3, soreness: 2, energy: e, stress: 2})) b("ciset", {k, v}); b("cisave"); }, e); await p.waitForTimeout(500); };
   await save(3); let c = await card();
   t(/OK energy/.test(c) && /Coach note on its way/.test(c) && sent.length === 2 && sent[0].later && sent[1].ask, "check-in: the score is there while the coach is still writing: " + c.slice(0, 120));
   await save(5); t(/great energy/.test(await card()) && hold.length === 2, "check-in: saving again doesn't wait either");
   await hold[0].fulfill({json: note("Old answers")}); await p.waitForTimeout(300); t(!/Old answers/.test(await card()), "check-in: a note about the first answers isn't shown under the new ones");
   await hold[1].fulfill({json: note("Good to go")}); await p.waitForTimeout(300); c = await card(); t(/Good to go/.test(c) && !/on its way/.test(c), "check-in: the note slides in by itself: " + c.slice(0, 160));
   await save(4); await hold[2].abort(); await p.waitForTimeout(300); c = await card(); t(/good energy/.test(c) && !/on its way|Good to go/.test(c) && !await p.locator("#obpill").count(), "check-in: no note in the end: the score stays and nothing is said to be waiting");
   down = true; await save(2); const q = await p.evaluate(() => JSON.parse(localStorage.getItem("hy-outbox") || "[]").filter(x => x.p === "/api/checkin")); t(/low energy/.test(await card()) && q.length === 1 && q[0].d.energy === 2 && !q[0].d.later, "check-in: no signal: kept on the phone once, and it gets its note when it's sent"); }),
 ...Object.entries(goals).map(([k, g]) => () => run({now: AM, pmod: p => ({...p, ...g}), mod: tier(PRO, night)}, async (p, x) => { const had = x.HP.dayOf(x.plan, "2027-01-28").sessions.map(s => s.title).join(" + "), can = x.HP.easeList(x.HP.applyAuto(x.HP.buildPlan(x.plan.profile, "2027-01-28"), x.acts, "2027-01-28"), "2027-01-28", 2).length, h = await hero(p);
   t(can ? /Easier today because your recovery is/.test(h) && !/undefined|NaN/.test(h) : !/Easier today because/.test(h), k + " plan: " + had + (can ? " became " + await txt(p, H + " .t6t") : " (nothing to ease)")); })),
];
let i = 0; await Promise.all(Array.from({length: 4}, async () => { while (i < jobs.length) await jobs[i++](); }));
await b.close(); console.log(bad ? bad + " of " + n + " failed" : "auto_ease_app: " + n + " checks pass"); process.exit(bad ? 1 : 0);
