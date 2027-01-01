// The server saves a next plan on its first day, in the member's own time zone (api/next_plan.mjs). Run: node tests/next_plan.mjs
import {DatabaseSync} from "node:sqlite"; import {turnPlans} from "../api/next_plan.mjs";
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok ? "" : " " + JSON.stringify(x))); if (!ok) bad++; };
const db = new DatabaseSync(":memory:"); db.exec("CREATE TABLE profiles (user_id TEXT PRIMARY KEY, data TEXT, updated TEXT)");
const env = {DB: {prepare: q => { let a = []; const s = {bind: (...x) => (a = x, s), all: async () => ({results: db.prepare(q).all(...a)}), run: async () => ({meta: {changes: Number(db.prepare(q).run(...a).changes)}})}; return s; }}};
const add = (id, p) => db.prepare("INSERT INTO profiles VALUES (?, ?, '')").run(id, typeof p === "string" ? p : JSON.stringify(p)), get = id => db.prepare("SELECT data FROM profiles WHERE user_id = ?").get(id).data;
const P = {goal: "half", raceDate: "2027-02-07", start: "2026-11-16", next: {start: "2027-02-08", how: "keep", set: {goal: "fitness", start: "2027-02-08"}, drop: [], off: ["raceDate"]}};
add("east", P); add("west", P); add("none", {goal: "10k"}); add("broken", '{"next":{"start":"oops'); add("busy", P); const day = {east: "2027-02-08", west: "2027-02-07", busy: "2027-02-08"}, sent = [];
const dayFor = async id => { if (id === "busy") db.prepare("UPDATE profiles SET data = '{\"goal\":\"5k\"}' WHERE user_id = 'busy'").run(); return day[id]; }, at = Date.parse("2027-02-08T05:10:00Z");
const n = await turnPlans(env, dayFor, async id => { sent.push(id); }, at), e = JSON.parse(get("east"));
t(n === 1 && e.goal === "fitness" && e.start === "2027-02-08" && !e.raceDate && !e.next, "the next plan is saved on its first day", e); t(JSON.parse(get("west")).next, "a member whose day hasn't come keeps the old plan");
t(get("busy") === '{"goal":"5k"}', "a change made at the same moment is never overwritten", get("busy")); t(get("none") === '{"goal":"10k"}' && /oops/.test(get("broken")), "everyone else is untouched"); t(sent.join() === "east", "their watch gets the new week", sent);
t(await turnPlans(env, dayFor, null, at) === 0, "a second run does nothing"); process.exit(bad ? 1 : 0);
