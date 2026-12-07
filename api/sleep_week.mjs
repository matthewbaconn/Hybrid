// The bedtime push's "This week you're averaging X h of sleep" (Dec 6, 2026). It used to average
// Object.values(checkins).slice(-7): check-ins loaded with no ORDER BY, so "the last 7" could be any 7 of the
// last 14 days, and a member with one check-in got an "average" of one night. Now it is the 7 nights ending
// last night (dates today-6 .. today, where today's row is last night's sleep), each night from the member's own
// sleep tracker when it has hours (the same `dev` rows readiness and the morning push use), else their check-in.
// Fewer than 3 nights: null, and the push leaves the sentence out. tests/sleep_week.mjs
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const hours = x => { const h = x ? +x.sleep_h : NaN; return h > 0 && h < 24 ? h : null; };
export function weekSleepAvg(dev, checkins, today){
  const nights = [];
  for (let k = 0; k < 7; k++){
    const d = addDays(today, -k), h = hours(dev && dev[d]) ?? hours(checkins && checkins[d]);
    if (h != null) nights.push(h);
  }
  return nights.length >= 3 ? nights.reduce((a, b) => a + b, 0) / nights.length : null;
}
