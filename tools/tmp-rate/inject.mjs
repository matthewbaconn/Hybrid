// temporary: the built iPhone app with a made-up member and a faked server, clock moved to a Sunday
import fs from "node:fs";
const f = "ios/App/App/public/index.html", mode = process.argv[2]; let h = fs.readFileSync(f + ".orig", "utf8");
const js = `<script>(function(){
const R = Date, sun = R.parse("2027-01-17T18:00:00Z"), off = sun - R.now();
window.Date = class extends R { constructor(...a){ if (a.length) super(...a); else super(R.now() + off); } static now(){ return R.now() + off; } };
const L = localStorage; if (L.getItem("t-mode") !== "${mode}"){ L.clear(); L.setItem("t-mode", "${mode}"); }
L.setItem("hp-token","test"); L.setItem("hy-nonew","1"); L.setItem("hy-nask", String(Date.now())); L.setItem("hy-ftour","1"); L.setItem("hy-actpop","[]");
const done = []; for (let d = sun - 13*864e5; d <= sun; d += 864e5) for (let i = 0; i < 4; i++){ const k = new R(d).toISOString().slice(0,10); if ("${mode}" === "unfinished" && k === "2027-01-17") continue; done.push(k + "-" + i); }
const me = {user:{id:"u1",name:"Tess",email:"t@t.test",terms_at:"2026-11-01T00:00:00Z",created:"2027-01-04T15:00:00Z"},profile:{name:"T",goal:"half",start:"2027-01-04",raceDate:"2027-04-18",goalSec:6240,weekly:20,longest:8,prDist:"10k",prSec:2910,weight:178,goalWeight:172,lifts:2,liftExp:"Some",days:[1,3,5,6],longDay:6},done,activities:[],lifts:[],food:[],checkins:[],settings:{tz:"America/New_York"},gear:[],features:{},strava:{},entitlement:{tier:"free",paywall:true}};
window.fetch = async u => new Response(JSON.stringify(/\\/api\\/me$/.test(String(u)) ? me : {}), {status:200, headers:{"Content-Type":"application/json"}});
setInterval(() => console.log("RATE saved " + L.getItem("hy-rate")), 5000);
})();</script>`;
h = h.replace('<script src="units.js">', () => js + '<script src="units.js">'); if (!h.includes("RATE saved")) throw new Error("not injected"); fs.writeFileSync(f, h);
