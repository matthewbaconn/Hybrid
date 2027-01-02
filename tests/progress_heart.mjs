// node tests/progress_heart.mjs (Node 22.13+). Synthetic data, no network.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import "../plan.js";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const html = read("index.html"), worker = read("api/worker.js");
const TODAY = "2026-12-21", track = {t:[0,1624,2700], h:[116,116,156], p:"private"};
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE activities(id, user_id, date, source, track, stats)");
const insert = db.prepare("INSERT INTO activities VALUES(?,?,?,?,?,?)");
for (const [id, owner, date] of [["run","a",TODAY],["other","b",TODAY],["old","a",HP.addDays(TODAY,-30)]])
  insert.run(id, owner, date, "garmin", JSON.stringify(track), null);
insert.run("lift","a",TODAY,"apple",null,JSON.stringify({h:[122,155],hs:30}));
insert.run("class","a",TODAY,"whoop",null,JSON.stringify({z:[0,0,60,120,0,0]}));
const path = "/api/activity/heart-summary";
const route = worker.slice(worker.indexOf('  if (M === "GET" && path === "' + path + '"'), worker.indexOf("\n  }", worker.indexOf('path === "' + path + '"')) + 4);
assert.match(route,/source != 'strava'/);
const serve = new Function("env","user","limit","settingsOf","localNow","M","path",
  "return (async()=>{" + route + "})();");
const request = id => serve({DB:{prepare:sql=>({bind:(...args)=>({all:()=>({results:db.prepare(sql).all(...args)})})})}},
  {id}, (_,key)=>assert.equal(key,"track:"+id), ()=>({}), ()=>({date:TODAY}), "GET",path);
const data = await request("a");
assert.deepEqual(Object.keys(data.summaries).sort(),["class","lift","run"]);
assert.deepEqual(data.summaries.run,{bpm:[[116,1624],[156,1076]]});
assert.deepEqual(Object.keys((await request("b")).summaries),["other"]);
db.close();

const run = {id:"run",date:TODAY,type:"run",minutes:45,avg_hr:132};
const rcT = new Map(), zones = [[0,109],[110,129],[130,149],[150,169],[170,null]];
const elements = ["card","detail"].map(heartRows=>({dataset:{heartRows},closest:()=>null}));
let calls = 0, resolve;
const env = {TODAY,rcT,addDays:HP.addDays,hrZones:()=>zones,mode:"account",token:"a",scr:null,
  feedActs:()=>[run],app:{querySelectorAll:()=>elements},HR_NAMES:["a","b","c","d","e"],ZC:[],mrow:String,
  api:(method,url)=>{assert.equal(method,"GET");assert.equal(url,path);calls++;
    return calls===1 ? new Promise(r=>{resolve=r;}) : Promise.reject(Error("offline"));}};
const line = start => html.split("\n").find(l=>l.startsWith(start));
const section = (a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const ui = new Function(...Object.keys(env),[
  line("const adxS ="),line("function adxRaw("),line("const hmin ="),line("function a6hms("),
  section("function workoutZoneRows(", "function adxMore("),
  section("function svbZones(", "function svbLoad("),line("const svbCard ="),
  section("function rcLoad(", "\n}")+"\n}",
  "const esc = String, actSel = null, slot = {}, $ = () => slot; let apl;",
  section("function aplOpen(", "// the title follows"),
  "const canEdit = () => false, aplDraw = a => {slot.outerHTML = svbZones(a)};",
  "const pad = HP.pad, zonesNow = () => null;",
  "function workoutRows(a){ const t = adxT(a), s = adxS(a);",
  section("  const H = t && t.h ? t.h : s.h", '  put("Heart rate"'), "return zs;}",
  section("let heartVisit =", "function loadDetail("),section("function heartRows(", "\n}")+"\n}",
  'let tab; return {open(t="training"){tab=t;progressHeartRead()},workoutRows,workoutZones,zoneState,heartRows,svbZones,slot,',
  'edit(a,fetch){tab="today";api=fetch;aplOpen(a,false)}};'
].join("\n"))(...Object.values(env));
ui.open(); ui.open();
assert.equal(calls,1);
assert.equal(ui.zoneState([run]).zt[2],45);
resolve(data);
await new Promise(setImmediate);
assert.match(elements[0].innerHTML,/18m/);
assert.doesNotMatch(elements[1].innerHTML,/only sent/);
const progress = a=>ui.zoneState([{date:TODAY,...a}]).zt.map(v=>Math.round(v*60));
assert.deepEqual(progress(run),[0,1624,0,1076,0]);
rcT.set("run",{s:"ok",t:track});
assert.match(ui.workoutRows(run),/Z4 [^<]+<\/span><span>17:56/);
assert.deepEqual(ui.workoutZones(run,zones).seconds,progress(run));
assert.deepEqual(progress({id:"ride",type:"bike",laps:[[500,60,115],[800,90,175]]}),[0,60,0,0,90]);
assert.deepEqual(progress({id:"class"}),[0,60,120,0,0]);
assert.deepEqual(progress({id:"lift"}),[0,30,0,30,0]);
const live = {...run,source:"strava"};
assert.equal(progress(live)[3],1076);
rcT.clear();
assert.equal(progress(live)[2],2700);
assert.deepEqual(progress({...live,laps:[[800,300,110],[900,360,153]]}),[0,300,0,360,0]);
rcT.set("run",{s:"ok",t:track});
assert.deepEqual(progress({id:"class",laps:[[200,60,155],[200,60,175]]}),[0,0,0,60,60]);
const avg = {...run,id:"avg",type:"hyrox"};
assert.deepEqual(progress(avg),[0,0,2700,0,0]);
assert.equal(ui.workoutRows(avg),"");   // its own page has never listed zones from an average alone
assert.deepEqual(progress({...avg,laps:[[8000,2700,160]]}),[0,0,2700,0,0]);   // one lap is the whole workout: still an average
assert.equal(ui.zoneState([{...avg,laps:[[8000,2700,160]]}]).averages,1);
assert.match(ui.heartRows(ui.zoneState([avg]),true),/1 workout only sent an average heart rate/);
assert.doesNotMatch(ui.heartRows(ui.zoneState([avg]),false),/only sent/);
zones[3][0]=160;
assert.match(ui.workoutRows(run),/Z3 [^<]+<\/span><span>17:56/);
assert.equal(ui.workoutZones(run,zones).seconds[2],1076);
rcT.clear();
assert.equal(progress(run)[2],1076);
ui.open("today"); ui.open();
await new Promise(setImmediate);
assert.equal(calls,2);
assert.match(ui.heartRows(ui.zoneState([run]),false),/45m/);
// Home opens the editor without visiting details first. Both splits hide the sprint.
const hills = {id:"hills",source:"garmin",type:"run",trk:1,laps:[[500,120,120],[500,120,125]]};
const fallback = ui.svbZones(hills);
assert.match(fallback,/From each split's average heart rate and your zones\./);
assert.match(fallback,/Z2 [^<]+<\/span><span>4:00/);
ui.edit(hills,async (method,url)=>{
  assert.equal(url,"/api/activity/hills/track");
  return {track:{t:[0,120,132,240],h:[120,120,165,121]}};
});
assert.equal(ui.slot.outerHTML,fallback);
await new Promise(setImmediate);
assert.match(ui.slot.outerHTML,/Z4 [^<]+<\/span><span>0:12/);
assert.doesNotMatch(ui.slot.outerHTML,/split|display:contents/);
assert.match(ui.workoutRows(hills),/Z4 [^<]+<\/span><span>0:12/);
assert.ok(ui.slot.outerHTML.includes(ui.workoutRows(hills).replace(/^<h4.*?<\/h4>/,"")));
assert.doesNotMatch(ui.svbZones({id:"empty",type:"run"}),/svb-zon"|Heart rate zones/);
assert.match(ui.svbZones(avg),/132 bpm/);
ui.edit({...hills,id:"offline"},async()=>{throw Error("offline")});
await new Promise(setImmediate);
assert.equal(ui.slot.outerHTML,fallback);
// Dec 26: the wrapper was display:contents, so the card's own panel was painted over the rows and the box looked empty
const wraps = [...html.matchAll(/<div data-heart-rows="(card|detail)"([^>]*)>/g)];
assert.deepEqual(wraps.map(w=>w[1]).sort(),["card","detail"]);
for (const w of wraps) assert.equal(w[2],' class="hrows"');
assert.match(html,/\n\.hrows\{display:grid;/);
console.log("Progress heart rate tests passed");
