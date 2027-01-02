import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {createRequire} from "node:module";
const {chromium} = createRequire(import.meta.url)("playwright"); const root="/tmp/nu", OUT=process.env.OUT; fs.mkdirSync(OUT,{recursive:true});
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".png":"image/png",".json":"application/json",".woff2":"font/woff2"};
http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split("?")[0]);if(p.endsWith("/"))p+="index.html";fs.readFile(path.join(root,p),(e,b)=>{if(e){r.writeHead(404);r.end();return;}r.writeHead(200,{"content-type":types[path.extname(p)]||"application/octet-stream"});r.end(b);});}).listen(8455);
const MON="2027-01-04", D=n=>new Date(Date.parse(MON+"T12:00:00Z")+n*864e5).toISOString().slice(0,10);
const base={name:"Alex",weight:165,heightIn:70,age:29,sex:"m",pv:8,rwFit:1,built:MON,start:MON,prDist:"10k",prSec:3000,liftExp:"Some",fitLevel:"some",days:[0,1,2,3,5,6],longDay:5,hours:8,weekly:15,longest:6,swimLevel:"ok",longRide:25};
const P={tri:{...base,goal:"tri_half",raceDate:D(39*7-2)},hyrox:{...base,goal:"hyrox",raceDate:D(15*7-2)},oly:{...base,goal:"tri_olympic",raceDate:D(16*7-2)},bike:{...base,goal:"bike",bikeEvent:"62",raceDate:D(16*7-2)},swim:{...base,goal:"swim",swimEvent:"1500",hours:3.5,raceDate:D(12*7-2)}};
const NEW={classes:true,simple:true,raceplan:true,weekswap:true,dragday:true,longdays:true,weekmix:true,weekrow:true};
const br=await chromium.launch(), th=process.env.THEME||"light";
for(const g of (process.env.GOALS||"tri").split(",")) for(const v of [0,1]){
 const ctx=await br.newContext({viewport:{width:393,height:852},deviceScaleFactor:2,isMobile:true,hasTouch:true,timezoneId:"America/New_York",reducedMotion:"reduce",serviceWorkers:"block"}),p=await ctx.newPage(); p.on("pageerror",e=>console.log("ERR",e.message));
 await p.clock.setFixedTime(new Date(MON+"T09:41:00-05:00")); await p.route(/fonts\.g|tile\.|open-meteo|posthog|facebook|googletag/,r=>r.abort());
 await p.route(/workers\.dev|api\.milesetapp/,r=>{const u=new URL(r.request().url()); if(u.pathname==="/api/me")return r.fulfill({json:{user:{id:"g1",name:"Alex",email:"g@t.test",terms_at:"2026-11-18T10:00:00Z",created:D(-1)},profile:{...P[g],vary:v},activities:[],done:[],features:NEW,strava:{},garmin:{},push:{},settings:{},tier:"pro"}}); return r.fulfill({json:{ok:true}});});
 await ctx.addInitScript(t=>{localStorage.setItem("hp-token","x");localStorage.setItem("hy-new","9999");localStorage.setItem("hy-nask",String(Date.now()));localStorage.setItem("hy-theme",t);},th);
 await p.goto("http://localhost:8455/#plan"); await p.waitForSelector("#tabbar:not([hidden])",{timeout:20000}); await p.waitForTimeout(1800);
 await p.addStyleTag({content:"#tabbar,.toast{display:none!important}"});
 for(let w=1;w<=3;w++){ const el=await p.evaluateHandle(()=>{const r=[...document.querySelectorAll('[data-act="pdsopen"]')];let e=r[0];while(e&&!r.every(x=>e.contains(x)))e=e.parentElement;return e;});
  await el.asElement().screenshot({path:`${OUT}/${g}-${v}-w${w}.png`});
  if(w===2&&v===1&&(g==="tri"||g==="hyrox")){ await p.evaluate(()=>document.querySelectorAll('[data-act="pdsopen"]')[1].click()); await p.waitForTimeout(1200); await p.screenshot({path:`${OUT}/${g}-open.png`}); await p.goto("http://localhost:8455/?b=1#plan"); await p.waitForTimeout(1800); await p.addStyleTag({content:"#tabbar,.toast{display:none!important}"}); await p.evaluate(()=>[...document.querySelectorAll('[data-act="wk"]')].pop().click()); await p.waitForTimeout(700); }
  await p.evaluate(()=>[...document.querySelectorAll('[data-act="wk"]')].pop().click()); await p.waitForTimeout(900); }
 await ctx.close(); }
await br.close(); process.exit(0);
