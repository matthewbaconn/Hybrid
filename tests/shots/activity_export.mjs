// Preview setup for the CSV export (Dec 3), for tests/gate_shots.mjs --setup. Local test build only: signs up a throwaway TEST
// member on the local API (http://localhost:8787), gives it a plan and three workouts, opens Activities and scrolls to the
// Export workouts as CSV button. Never touches the live site or a real member.
//   node tests/gate_shots.mjs --url http://localhost:8000/#activities --out <dir>/<head7> --setup tests/shots/activity_export.mjs
const API = process.env.API || "http://localhost:8787";
const call = async (tok, M, p, b) => { const r = await fetch(API + p, {method: M, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: b ? JSON.stringify(b) : undefined}); return r.json().catch(() => ({})); };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
export default async (page, {url}) => {
  if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(API)) throw new Error("test members only: the API must be local");
  const tok = (await call(null, "POST", "/api/signup", {email: "shots-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7) + "@example.com", password: "shots-test-12345", name: "Alex", agree: true})).token;
  if (!tok) throw new Error("couldn't sign up a test member on the local API");
  await call(tok, "PUT", "/api/profile", {profile: {name: "Alex", goal: "half", raceDate: day(70), days: [0, 1, 3, 5, 6], longDay: 6, weekly: 20, longest: 8, age: 30}, resetFrom: day(0)});
  await call(tok, "POST", "/api/activity", {date: day(-1), type: "run", name: "Easy run", mi: 4.1, minutes: 38});
  await call(tok, "POST", "/api/activity", {date: day(-2), type: "lift", name: "Leg day", minutes: 50});
  await call(tok, "POST", "/api/activity", {date: day(-3), type: "run", name: "Tempo", mi: 5, minutes: 40});
  await page.evaluate(t => { localStorage.setItem("hp-token", t); }, tok);
  await page.goto(url.replace(/#.*$/, "") + "#activities", {waitUntil: "networkidle"});
  await page.keyboard.press("Escape").catch(() => {});
  const b = page.locator('[data-act="actcsv"]'); await b.waitFor({timeout: 15000}); await b.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 120)); await page.waitForTimeout(300);
};
