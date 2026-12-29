// Made-up members for the crowd test. Nobody here is real: names are "Crowd 17", addresses end in .invalid (a name that can
// never exist on the internet). How active they are is a guess on the heavy side: 6 in 10 log food, train and wear a watch.
import {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import {readdirSync, readFileSync} from "node:fs";
const sha = t => createHash("sha256").update(t).digest("hex");
export const token = i => sha("crowd-token-" + i), uid = i => sha("crowd-user-" + i).slice(0, 24), clubOf = i => Math.floor(i / 40);
export function seed(file, n, at, {push = .7, days = 60, sameZone = true} = {}){
  const db = new DatabaseSync(file), dir = new URL("../../api/migrations/", import.meta.url), T = Date.parse(at);
  db.exec("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA foreign_keys = OFF");
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const day = k => new Date(T - 5 * 3600e3 - k * 864e5).toISOString().slice(0, 10), iso = ms => new Date(ms).toISOString();
  const ins = (t, cols) => { const s = db.prepare(`INSERT INTO ${t} (${cols}) VALUES (${cols.split(",").map(() => "?").join(",")})`); return (...a) => s.run(...a); };
  const I = {u: ins("users", "id,email,name,pass_hash,salt,created,terms_at,plan,last_seen,first_plan_at,src"), s: ins("sessions", "token_hash,user_id,created,expires"), p: ins("profiles", "user_id,data,updated"), set: ins("settings", "user_id,data"),
    f: ins("food", "id,user_id,date,meal,name,cal,protein,carbs,fat,created"), a: ins("activities", "id,user_id,source,ext_id,date,type,name,mi,minutes,cal,avg_hr,created,laps,poly,start_local"), c: ins("checkins", "user_id,date,sleep_h,sleep_q,soreness,energy,stress"),
    w: ins("weights", "user_id,date,lb"), d: ins("done", "user_id,key"), h: ins("health_daily", "user_id,date,sleep_h,rhr,hrv,steps,active_cal,updated,source"), hn: ins("health_nights", "user_id,date,source,sleep_h,rhr,hrv,updated"),
    ps: ins("push_subs", "endpoint,user_id,p256dh,auth,created"), g: ins("garmin_links", "user_id,garmin_user_id,access_token,refresh_token,expires_at,permissions,connected,last_push,wk_due"), r: ins("reviews", "activity_id,user_id,date,data,created"),
    l: ins("lift_logs", "user_id,date,ex,weight,hit,updated,reps,sets"), cp: ins("community_profiles", "user_id,handle,handle_key,name,salt,created"), cf: ins("community_friends", "from_id,to_id,status,created"), cs: ins("community_shares", "id,activity_id,user_id,created"),
    ck: ins("community_kudos", "share_id,user_id,created"), pg: ins("community_pings", "user_id,kind,from_id,ref,created,sent"), cr: ins("crews", "id,name,code,owner_id,metric,created"), cm: ins("crew_members", "crew_id,user_id,nickname,joined")};
  const goals = ["half", "marathon", "10k", "5k"], poly = "_p~iF~ps|U_ulLnnqC_mqNvxq`@".repeat(30), laps = JSON.stringify(Array.from({length: 6}, () => [1609, 540, 150])), P256 = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
  db.exec("BEGIN");
  for (let i = 0; i < n; i++){
    const id = uid(i), active = i % 10 < 6, watch = i % 10 < 5, joined = iso(T - (i % 90 + 3) * 864e5), jd = joined.slice(0, 10), paid = i % 20 === 0;
    I.u(id, `crowd${i}@crowd.invalid`, "Crowd " + i, "x", "x", joined, joined, paid ? "yearly" : null, iso(T - (active ? 1 : 20) * 864e5), joined, "direct");
    I.s(sha(token(i)), id, joined, iso(T + 60 * 864e5));
    I.p(id, JSON.stringify({name: "Crowd " + i, goal: goals[i % 4], raceDate: new Date(T + (40 + i % 80) * 864e5).toISOString().slice(0, 10), goalSec: [6240, 14400, 2700, 1400][i % 4], weekly: 15 + i % 25, longest: 6 + i % 8, prDist: "10k", prSec: 2910, easyPace: null, weight: 178, goalWeight: 172, lifts: i % 4, liftExp: "Some", days: [1, 2, 3, 5, 6], longDay: 6, start: jd}), joined);
    I.set(id, JSON.stringify({ai: true, tz: sameZone ? "America/New_York" : ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles"][i % 4]}));
    if (i % 100 < push * 100) I.ps("https://push.crowd.invalid/" + i, id, P256, "AAAAAAAAAAAAAAAAAAAAAA", joined);
    if (watch) I.g(id, "g" + i, "t", "t", iso(T + 864e5), '["WORKOUT_IMPORT"]', joined, iso(T - 3600e3), null);
    I.cp(id, "crowd" + i, "crowd" + i, "Crowd " + i, "s", joined);
    for (const j of [1, 2, 3, 4, 5]) if (i + j < n) I.cf(id, uid(i + j), "accepted", joined);
    const club = clubOf(i); if (i % 40 === 0) I.cr(sha("club" + club).slice(0, 16), "Club " + club, sha("code" + club).slice(0, 6).toUpperCase(), id, "minutes", joined);
    I.cm(sha("club" + club).slice(0, 16), id, "Crowd " + i, joined);
    if (!active) continue;
    for (let k = 0; k < days; k++){
      const d = day(k), t = iso(T - k * 864e5 - 6 * 3600e3); if (d < jd) break;
      if (k) for (let m = 0; m < 4; m++) I.f(sha(id + d + m).slice(0, 20), id, d, ["Breakfast", "Lunch", "Dinner", "Snack"][m], "Chicken, rice and greens", 520, 38, 60, 12, t);
      if (watch){ I.h(id, d, 7.2, 52, 61, 9000, 500, t, "garmin"); I.hn(id, d, "garmin", 7.2, 52, 61, t); }
      if (k % 2 === 0) I.c(id, d, 7, 4, 2, 4, 2);
      if (k % 7 === 0) I.w(id, d, 178 - k / 60);
      if (k && k % 2 === 1){ const a = sha(id + "act" + d).slice(0, 20); I.a(a, id, watch ? "garmin" : "manual", "x" + a, d, "run", "Morning run", 5, 45, 500, 148, t, laps, poly, d + "T07:00"); I.d(id, d + "-0");
        if (k < 20) I.r(a, id, d, '{"title":"Good run","text":"Steady effort the whole way."}', t);
        if (k < 30 && i % 3 === 0){ const s = sha("share" + a).slice(0, 16); I.cs(s, a, id, t); if (i > 0){ I.ck(s, uid(i - 1), t); I.pg(id, "kudos", uid(i - 1), s, t, t); } } }
      if (k && k % 4 === 0){ I.l(id, d, "Squat", 185, 1, t, 5, 3); I.l(id, d, "Bench press", 135, 1, t, 5, 3); }
    }
  }
  db.exec("COMMIT"); const pages = db.prepare("PRAGMA page_count").get().page_count * db.prepare("PRAGMA page_size").get().page_size; db.close(); return pages;
}
