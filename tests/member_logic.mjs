import "../plan.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

export const date = "2026-12-10"; // Thursday, standard time in both US zones
export const cases = [];
for (const [zone, offset] of [["America/New_York",-5],["America/Los_Angeles",-8],["Asia/Tokyo",9]]) {
  for (const [hour,minute] of [[6,30],[12,15],[19,0],[23,59]]) {
    for (const done of [false,true]) {
      const instant = new Date(Date.UTC(2026,11,10,hour-offset,minute));
      cases.push({zone,hour,minute,instant,done,id:zone+" "+hour+":"+HP.pad(minute)+(done?" done":" pending")});
    }
  }
}
export const profile = {name:"Casey", goal:"half", raceDate:"2027-03-04", days:[0,1,3,5,6], longDay:6,
  weekly:28, longest:9, prDist:"10k", prSec:3000, lifts:0, weight:160, heightIn:69, age:30, sex:"f",
  start:"2026-11-16", built:"2026-11-16", pv:3};
export const hours = Array.from({length:48},(_,i)=>{
  const h=i%24, temp=h>=17 && h<20 ? (i<24?65:50) : 78;
  return {t:HP.addDays(date,Math.floor(i/24))+"T"+HP.pad(h)+":00",temp_f:temp,feels_f:temp,dew_f:40,precip_pct:0,wind_mph:0};
});
export function weatherIssue(label,{hour,done}) {
  const day = hour>17 ? "tomorrow" : done ? "(today|tomorrow)" : "today";
  if (!new RegExp("best time to run: "+day+" 5[–-]8 PM","i").test(label))
    return "Expected "+day+" 5-8 PM local, saw "+label;
}

// Exercise the actual Today formatter without starting a browser.
export function checkLogic(){
  const html=fs.readFileSync("index.html","utf8");
  const helper=html.indexOf("function weatherWindow()");
  const strip=(helper<0?"":html.slice(helper,html.indexOf("\n}",helper)+2))+
    html.slice(html.indexOf("function wxStrip()"),html.indexOf("function fuelTipHtml"));
  const plan=HP.buildPlan({...profile},date);
  assert.ok(HP.dayOf(plan,date).sessions[0]?.mi);
  for(const week of plan.weeks){
    const total=week.days.flatMap(d=>d.sessions).reduce((n,s)=>n+(s.skipped?0:s.mi||0),0);
    assert.equal(week.miles,Math.round(total*2)/2);
  }
  assert.equal(HP.fmtPace(37*60/4),"9:15");
  const findings=[];
  for(const c of cases){
    assert.equal(HP.zonedUtc(date,c.hour*60+c.minute,c.zone),c.instant.toISOString().replace(/[-:]/g,"").replace(".000",""));
    const label=vm.runInNewContext(strip+";wxStrip()",{
      HP,plan,TODAY:date,addDays:HP.addDays,wxLoc:()=>true,wxState:"ok",wx:{hours,now:{temp_f:78,cond:"Clear"}},
      Date:class {getHours(){return c.hour}},isoLocal:()=>date,dayMatches:()=>[],
      done:c.done?{[date+"-0"]:1}:{},sessDone:()=>c.done,
      dayOf:d=>HP.dayOf(plan,d),runWord:()=>"run",ic:()=>"",esc:String,uTn:String,hr12:h=>(h%12||12)+(h<12?" AM":" PM")
    });
    const issue=weatherIssue(label.match(/Best time to run:[^"<]+/)?.[0]||"missing",c);
    if(issue) findings.push(c.id+" "+issue);
  }
  return findings;
}
if(import.meta.main){
  const failures=checkLogic();
  console.log("Plan totals, pace and local clocks passed.",failures.length,"weather failures in",cases.length,"cases");
  failures.forEach(f=>console.error(f));
  if(failures.length) process.exitCode=1;
}
