/* HYROX race-time math, shared by the calculator page (/hyrox-pace-calculator) and the embeddable one
   (/embed/hyrox-pace-calculator). Pure functions, no DOM, no storage. Sets window.HyroxMath in a browser and
   module.exports under Node; tests/embed_calc.mjs evaluates this file with plain node. */
(function(root){
  // [station, distance, default minutes, default seconds]
  var ST = [["SkiErg","1,000 m",4,45],["Sled Push","50 m",3,30],["Sled Pull","50 m",5,0],["Burpee Broad Jumps","80 m",5,0],["Rowing","1,000 m",4,50],["Farmers Carry","200 m",2,0],["Sandbag Lunges","100 m",5,0],["Wall Balls","Reps by division",6,30]];
  function fmt(s){
    var neg = s < 0; s = Math.round(Math.abs(s));
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (neg ? "-" : "") + (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0");
  }
  /* inputs, all in seconds: {run: 1 km pace, st: [8 station times], zone: Roxzone total, goal: goal finish (0 = none)}
     -> {run, st, zone, goal, runT, stT, total, gap, need, mix, needText, status, checkpoints}
     status: "none" (no goal or no total), "over" (behind goal), "on" (on track), "tight" (stations + Roxzone eat the goal) */
  function compute(inp){
    var run = Math.max(0, +inp.run || 0), zone = Math.max(0, +inp.zone || 0), goal = Math.max(0, +inp.goal || 0);
    var st = ST.map(function(_, i){ return Math.max(0, +(inp.st && inp.st[i]) || 0); });
    var stT = st.reduce(function(a, b){ return a + b; }, 0), runT = run * 8, total = runT + stT + zone;
    var r = {run: run, st: st, zone: zone, goal: goal, runT: runT, stT: stT, total: total, gap: null, need: null, mix: "", needText: "", status: "none", checkpoints: []};
    if (total > 0) r.mix = "Running " + fmt(runT) + " (" + Math.round(runT / total * 100) + "%) · stations " + fmt(stT) + " (" + Math.round(stT / total * 100) + "%) · Roxzone " + fmt(zone) + " (" + Math.round(zone / total * 100) + "%).";
    if (goal > 0 && total > 0){
      var gap = total - goal, need = (goal - stT - zone) / 8;
      r.gap = gap;
      if (need > 120){
        r.need = need;
        r.status = gap > 0 ? "over" : "on";
        r.needText = gap > 0 ? "To hit your goal with these station times, every 1 km run needs to average " + fmt(need) + " per km, " + fmt(run - need) + " faster than now. Or take " + fmt(gap) + " out of the stations and Roxzone." : "You're on track: you could average " + fmt(need) + " per km on the runs and still make your goal.";
      } else { r.status = "tight"; r.needText = "Your station and Roxzone times already use up almost all of the goal time. Cut station time or set a slower goal."; }
    }
    var clock = 0, zEach = zone / 16, k = 0;
    for (var i = 0; i < 8; i++){
      [["Run " + (i + 1), "1 km", run, false], [ST[i][0], ST[i][1], st[i], true]].forEach(function(x){
        clock += x[2] + zEach; k++;
        r.checkpoints.push({n: k, name: x[0], dist: x[1], target: x[2], clock: clock, station: x[3]});
      });
    }
    return r;
  }
  var api = {ST: ST, fmt: fmt, compute: compute};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.HyroxMath = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
