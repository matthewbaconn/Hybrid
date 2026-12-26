/* HYROX race-time math, shared by the calculator page (/hyrox-pace-calculator) and the embeddable one
   (/embed/hyrox-pace-calculator). Pure functions, no DOM, no storage. Sets window.HyroxMath in a browser and
   module.exports under Node; tests/embed_calc.mjs evaluates this file with plain node. */
(function(root){
  // [station, distance, default minutes, default seconds]
  var ST = [["SkiErg","1,000 m",4,45],["Sled Push","50 m",3,30],["Sled Pull","50 m",5,0],["Burpee Broad Jumps","80 m",5,0],["Rowing","1,000 m",4,50],["Farmers Carry","200 m",2,0],["Sandbag Lunges","100 m",5,0],["Wall Balls","100 reps",6,30]];
  /* Station loads by division: the HYROX 2026/27 rulebooks and the race page on hyrox.com (checked Dec 21, 2026). Sled numbers
     include the sled. Three sets of loads cover every division; distances and the 100 wall balls are the same for all. In kg:
     [sled push, sled pull, farmers carry per hand, sandbag, wall ball] */
  var LOADS = {light: [102, 78, 16, 10, 4], mid: [152, 103, 24, 20, 6], heavy: [202, 153, 32, 30, 9]};
  var DIVISIONS = [["mo", "Men's Open", "mid"], ["wo", "Women's Open", "light"], ["mp", "Men's Pro", "heavy"], ["wp", "Women's Pro", "mid"], ["md", "Men's Doubles", "mid"],
    ["wd", "Women's Doubles", "light"], ["xd", "Mixed Doubles", "mid"], ["mpd", "Men's Pro Doubles", "heavy"], ["wpd", "Women's Pro Doubles", "mid"]];
  var LOADED = {1: 0, 2: 1, 5: 2, 6: 3, 7: 4};   // station index -> its place in LOADS
  function lb(kg){ return Math.round(kg * 2.20462); }
  // "50 m · 152 kg (335 lb)" for one station in one division; the ergs and burpees have no load
  function spec(i, div){
    var d = DIVISIONS.filter(function(x){ return x[0] === div; })[0] || DIVISIONS[0], k = LOADED[i];
    if (k === undefined) return ST[i][1];
    var kg = LOADS[d[2]][k], two = i === 5;
    return ST[i][1] + " · " + (two ? "2 × " : "") + kg + " kg (" + (two ? "2 × " : "") + lb(kg) + " lb)";
  }
  /* Example splits for a goal: the page's own example times (ST, a 5:30 run, a 5:00 Roxzone), all scaled by the same amount so
     they add up to just under the goal. Not averages. -> {run, st, zone, goal} in seconds */
  var EX_RUN = 330, EX_ZONE = 300;
  function preset(goal){
    var ex = ST.map(function(x){ return x[2] * 60 + x[3]; }), base = EX_RUN * 8 + EX_ZONE + ex.reduce(function(a, b){ return a + b; }, 0), f = goal / base;
    var d5 = function(x){ return Math.floor(x * f / 5) * 5; };
    var run = Math.floor(EX_RUN * f); if (run * 8 + ex.reduce(function(a, x){ return a + d5(x); }, 0) + d5(EX_ZONE) >= goal) run--;
    return {run: run, st: ex.map(d5), zone: d5(EX_ZONE), goal: goal};
  }
  /* 1 km race pace from a 5K time, an estimate: Riegel's formula takes the 5K to a half marathon (time x (21.0975 / 5)^1.06),
     that pace is the starting pace, and 7.5% on top covers a steady fade to 15% slower by run 8. 0 outside 12 to 60 minutes. */
  var FADE = 1.075;
  function runFrom5k(sec){ sec = +sec || 0; return sec >= 720 && sec <= 3600 ? Math.round(sec * Math.pow(21.0975 / 5, 1.06) / 21.0975 * FADE) : 0; }
  var MILE = 1.609344;
  function fmt(s){
    var neg = s < 0; s = Math.round(Math.abs(s));
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (neg ? "-" : "") + (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0");
  }
  /* inputs, all in seconds: {run: 1 km pace, st: [8 station times], zone: Roxzone total, goal: goal finish (0 = none)},
     plus unit: "mi" to word the paces per mile (run stays seconds per km)
     -> {run, st, zone, goal, runT, stT, total, gap, need, mix, needText, status, checkpoints}
     status: "none" (no goal or no total), "over" (behind goal), "on" (on track), "tight" (stations + Roxzone eat the goal) */
  function compute(inp){
    var u = inp.unit === "mi" ? MILE : 1, per = u === 1 ? " per km" : " per mile", run = Math.max(0, +inp.run || 0), zone = Math.max(0, +inp.zone || 0), goal = Math.max(0, +inp.goal || 0);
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
        r.needText = gap > 0 ? "To hit your goal with these station times, every 1 km run needs to average " + fmt(need * u) + per + ", " + fmt((run - need) * u) + " faster than now. Or take " + fmt(gap) + " out of the stations and Roxzone." : "You're on track: you could average " + fmt(need * u) + per + " on the runs and still make your goal.";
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
  var api = {ST: ST, DIVISIONS: DIVISIONS, LOADS: LOADS, MILE: MILE, spec: spec, preset: preset, runFrom5k: runFrom5k, fmt: fmt, compute: compute};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.HyroxMath = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
