/* A made-up member for the widget test: the real app, with the server's answers written here. Every launch is the next state in ORDER. */
(function(){
  var ORDER = ["work", "done", "rest", "out", "work"], n = +(localStorage.getItem("wt-n") || 0), st = window.WT_STATE || ORDER[Math.min(n, ORDER.length - 1)];
  localStorage.setItem("wt-n", n + 1);
  var iso = function(d){ return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  var now = new Date(), add = function(d, k){ var x = new Date(d); x.setHours(12); x.setDate(x.getDate() + k); return x; }, dw = (now.getDay() + 6) % 7, today = iso(now);   // Monday is 0
  var start = iso(add(now, -dw - 14)), off = st === "rest" ? 1 : 0, days = [0, 2, 4].map(function(k){ return (dw + off + k) % 7; }).sort();
  var done = []; for (var k = -dw - 14; k < (st === "done" ? 1 : 0); k++) for (var i = 0; i < 3; i++) done.push(iso(add(now, k)) + "-" + i);
  var eat = {work: 1230, done: 1650, rest: 600}[st] || 0;
  var me = {user: {id: "wt1", name: "Sam", email: "sam@example.com", terms_at: start + "T00:00:00Z", created: start + "T05:00:00Z"},
    profile: {name: "Sam", goal: "half", start: start, raceDate: iso(add(now, 84)), goalSec: 6240, weekly: 24, longest: 9, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 178, lifts: 0, liftExp: "Some", days: days, longDay: (dw + off + 4) % 7},
    done: done, activities: [], lifts: [], food: eat ? [{id: "f1", date: today, meal: "Breakfast", name: "Eggs and oats", cal: eat, protein: 60, carbs: 120, fat: 40}] : [], checkins: [],
    settings: {run_time: "07:00", tips: {today: 1, plan: 1, food: 1, training: 1, activities: 1}}, gear: [], features: {widget: true}, strava: {}, entitlement: {tier: "free", paywall: false}};
  if (st === "out") localStorage.removeItem("hp-token"); else localStorage.setItem("hp-token", "test");
  ["hy-nonew", "hy-ftour"].forEach(function(k){ localStorage.setItem(k, "1"); }); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-actpop", "[]");
  var real = window.fetch; window.fetch = function(u, o){ u = String(u && u.url || u);
    if (!/^https?:/.test(u) || u.indexOf(location.origin) === 0) return real.apply(this, arguments);
    var p = new URL(u).pathname, j = p === "/api/me" ? me : p === "/api/community" ? {on: false} : {};
    return Promise.resolve(new Response(JSON.stringify(j), {status: 200, headers: {"Content-Type": "application/json"}})); };
})();
