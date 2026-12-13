// Loaded into a disposable iOS simulator app by ios_layout_matrix.mjs.
// Member data and API responses are synthetic; the real Capacitor bridge remains active.
(() => {
  const today = HP.todayISO ? HP.todayISO() : new Date().toISOString().slice(0, 10);
  const date = days => HP.addDays(today, days);
  const profile = {
    name: "Test Runner", goal: "half", raceDate: date(84), goalSec: 6300, weekly: 28, longest: 9,
    prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4],
    liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, start: date(-17), built: date(-17), pv: 3, peak: 40
  };
  const activities = [1, 2, 4, 6].map((n, i) => ({
    id: "fixture-" + n, date: date(-n), type: i === 2 ? "WeightTraining" : "Run",
    name: i === 2 ? "Upper body strength" : "Morning run", distance_mi: i === 2 ? 0 : 4 + i,
    moving_sec: 2400 + i * 300, avg_hr: 148, source: "garmin"
  }));
  const member = {
    user: {id: "fixture", name: "Test Runner", email: "runner@example.com", terms_at: date(-16), created: date(-17)},
    profile, activities, done: [], features: {ask: true}, coach: true,
    strava: {available: true, connected: false}, garmin: {available: true, connected: true}, settings: {ai: "on"}
  };
  for (const [key, value] of Object.entries({
    "hp-token": "simulator-fixture", "hy-nonew": "1", "hy-new": "9999", "hy-ftour": "1",
    "hy-nask": String(Date.now()), "hy-actpop": JSON.stringify(activities.map(a => a.id))
  })) localStorage.setItem(key, value);

  const fetchAsset = window.fetch.bind(window);
  window.fetch = async (request, options) => {
    const url = new URL(typeof request === "string" ? request : request.url, location.href);
    if (url.origin === location.origin && !url.pathname.startsWith("/api/")) return fetchAsset(request, options);
    const response = url.pathname === "/api/me" ? member :
      url.pathname === "/api/admin/members" ? {members: []} : {ok: true, items: [], list: []};
    return new Response(JSON.stringify(response), {headers: {"Content-Type": "application/json"}});
  };
  window.milesetTestProfile = profile;
})();
