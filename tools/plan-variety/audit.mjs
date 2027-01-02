import path from "node:path";
const dir = process.argv[2]; await import(dir+"/units.js"); await import(dir+"/plan.js"); const HP = globalThis.HP;
const T="2027-01-04"; const at=n=>HP.addDays(T,n);
const mk=(goal,wks,o={})=>({name:"A",weight:165,heightIn:70,age:30,sex:"m",pv:HP.PLAN_V,rwFit:1,vary:+process.env.VARY||0,built:T,start:T,prDist:"10k",prSec:3000,liftExp:"Some",fitLevel:"some",goal,raceDate:at(wks*7-2),days:[0,1,2,3,5,6],longDay:5,hours:8,weekly:15,longest:6,swimLevel:"ok",longRide:25,...o});
const C=[["tri_half",39],["tri_half",20],["hyrox",15],["tri_sprint",12],["tri_olympic",16],["tri_full",24],["tri_full",39],["swim",12,{swimEvent:"1500",hours:3.5}],["swim",16,{swimEvent:"5000",hours:4.5}],["bike",16,{bikeEvent:"62"}],["bike",20,{bikeEvent:"100"}],["half",16],["marathon",20,{weekly:25}],["5k",12],["everyday",0,{raceDate:null,bodyGoal:"maintain",cardio:"mix"}]];
for(const [g,w,o] of C){ let pl; try{pl=HP.buildPlan(mk(g,w,o),T);}catch(e){console.log(g,w,"ERR",e.message);continue;}
 const W=pl.weeks.filter(x=>!/Race/.test(x.phase)); 
 const row=(ty,f)=>{const all=W.flatMap(x=>x.days.flatMap(d=>d.sessions)).filter(f); if(!all.length)return; const sig=s=>s.steps.map(x=>(Array.isArray(x)?x[0]:x)).join("|"); const shape=s=>sig(s).replace(/[\d.,]+/g,"#");
  const perWk=W.map(x=>x.days.flatMap(d=>d.sessions).filter(f).map(shape).sort().join("~")); let run=1,best=1; for(let i=1;i<perWk.length;i++){run=perWk[i]&&perWk[i]===perWk[i-1]?run+1:1;best=Math.max(best,run);}
  return `${ty}: ${all.length} sess, ${new Set(all.map(sig)).size} exact, ${new Set(all.map(shape)).size} kinds, same kinds ${best} wks running`;};
 console.log(`\n${g} ${w}wk (plan ${pl.weeks.length})`); for(const [t,f] of [["swim",s=>s.type=="swim"],["bike(not long)",s=>s.type=="bike"&&!s.long],["run quality",s=>s.type=="workout"],["hyrox",s=>s.type=="hyrox"],["lift",s=>s.type=="lift"],["long run",s=>s.type=="long"]]){const r=row(t,f); if(r)console.log("  "+r);} }
if(process.argv[3]){const [g,w]=process.argv[3].split(":"); const o=(C.find(c=>c[0]==g&&c[1]==+w)||[])[2]; const pl=HP.buildPlan(mk(g,+w,o),T); for(const x of pl.weeks){console.log("\n#"+x.n,x.phase,x.hours+"h",x.miles+"mi"); x.days.forEach(d=>d.sessions.forEach(s=>console.log("  ",["Mo","Tu","We","Th","Fr","Sa","Su"][HP.dow(d.date)],s.title,"::",s.steps.map(z=>Array.isArray(z)?z[0]:z).join(" | ").slice(0,200))));}}
