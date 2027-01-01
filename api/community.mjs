/* Community (Dec 21, 2026): a small profile, friends, shared workouts, kudos, and clubs (the existing crews).
   This is the ONLY code that reads one member's workouts for another member. The rules, each one tested in tests/community.mjs:
   - Off until the member makes a profile. Nothing is shared until they share a workout themselves,
     or switch on Share workouts automatically (autoShare below): new workouts only, friends only, no map or lifts unless they say so.
   - Friends only. A club sees only what was shared with that club, with the member's club nickname, and never a map or lifts.
   - Never leaves here: sleep, heart rate, recovery, calories, weight, food, plan, notes, descriptions, the time of day,
     Garmin's own workout name (it holds the town), a member's id, email or real name, or a workout's own id.
   - A Strava workout is never shown to anyone else (Strava's terms), nor Oura's; an Apple Health workout only when we know
     which app wrote it and it was neither. Checked when sharing AND every time it is read.
   - A map is off by default and is cut around the start and finish before it is stored: the full route is never kept here.
   - Apple 1.2: word filter, report, block, remove. "Not found", "blocked you" and "turned it off" all answer the same.
   Names and handles travel in request bodies, never in an address, so they can't end up in a log.
   - Comments: friends only, never through a club (api/community_comments.mjs).
   - A profile photo: friends only (anyone else sees initials), checked by the AI before it is saved, hidden from everyone at the
     first report until the owner decides, and after two taken down that member can't add another.
   COMMUNITY_OFF = "1" switches all of it off at once. */
import { hideCopies } from "./apple_health.mjs";
import { badWords, reservedName } from "./community_words.mjs";
import { more, MORE_SOCIAL } from "./community_more.mjs";   // train together, same race, links, club meetups
import { comments, COMMENT_SOCIAL } from "./community_comments.mjs";

export const FOCUS = {both: "Runs and lifts", run: "Runs", lift: "Lifts", hyrox: "HYROX", tri: "Triathlon"};
export const REASONS = ["name", "nudity", "hate", "violence", "fake", "spam", "other"];
const SUSPENDED = "Your community profile was taken down. Email hello@milesetapp.com if that's a mistake.";
const DAYS = 56, FEED = 40, MAX_FRIENDS = 500, MAX_PENDING = 50, HIDE_AT = 3, SOCIAL_PER_DAY = 3;
const GENERIC = {run: "Run", bike: "Ride", swim: "Swim", lift: "Strength"};
// what may be shown to someone else, by where the workout came from (a = activities)
const SOURCE_OK = "(a.source IN ('manual', 'garmin', 'whoop', 'polar') OR (a.source = 'apple' AND a.origin IN ('garmin', 'other')))";
export const sharable = a => ["manual", "garmin", "whoop", "polar"].includes(a.source) || (a.source === "apple" && ["garmin", "other"].includes(a.origin));
// Garmin asks for its name beside its data, also when it came by way of Apple Health
const label = a => a.source === "garmin" || (a.source === "apple" && a.origin === "garmin") ? "Garmin" : a.source === "whoop" ? "WHOOP" : a.source === "polar" ? "Polar" : a.source === "apple" ? "Apple Health" : "Mileset";
/* which app wrote an Apple Health workout, from its bundle id or name. "" = we weren't told, and then it can't be shared */
export const originOf = s => { const t = String(s || "").toLowerCase(); return !t.trim() ? null : /strava/.test(t) ? "strava" : /oura/.test(t) ? "oura" : /garmin/.test(t) ? "garmin" : "other"; };

/* ---------- the map: everything near the start and the finish is cut out ----------
   The hidden circle is 600 m wide each way and its centre sits up to 200 m from the true point, so the true start is always at
   least 400 m from any line shown and never in the middle of the gap. The shift comes from the member's own secret and the
   ~1 km square the point is in, so ten runs from one door hide the same circle and can't be averaged back to the door. */
const R = 600, SHIFT = 200;
export function decodePolyline(s){
  const out = []; let i = 0, la = 0, ln = 0;
  const one = () => { let b, sh = 0, r = 0; do { b = s.charCodeAt(i++) - 63; if (!(b >= 0)) return NaN; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length){ const a = one(), b = one(); if (!Number.isFinite(a) || !Number.isFinite(b)) break; la += a; ln += b; out.push([la / 1e5, ln / 1e5]); }
  return out;
}
const KY = 111320, metres = (o, p) => [(p[1] - o[1]) * KY * Math.cos(o[0] * Math.PI / 180), (p[0] - o[0]) * KY];
async function circle(salt, p){
  const cell = Math.round(p[0] * 100) + "," + Math.round(p[1] * 100);
  const d = new DataView(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + "|" + cell)));
  const ang = d.getUint32(0) / 2 ** 32 * 2 * Math.PI, r = SHIFT * Math.sqrt(d.getUint32(4) / 2 ** 32);
  return [p[0] + r * Math.sin(ang) / KY, p[1] + r * Math.cos(ang) / (KY * Math.max(.01, Math.cos(p[0] * Math.PI / 180)))];
}
const near = (c, a, b) => { const [ax, ay] = metres(c, a), [bx, by] = metres(c, b), dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0; return Math.hypot(ax + t * dx, ay + t * dy); };
/* the lines that may be shown, or null when too little is left */
export async function cutRoute(pts, salt){
  if (!pts || pts.length < 3) return null;
  const cs = [await circle(salt, pts[0]), await circle(salt, pts[pts.length - 1])];
  const lines = []; let cur = [], len = 0;
  const end = () => { if (cur.length > 1) lines.push(cur); cur = []; };
  for (let i = 0; i < pts.length; i++){
    if (cs.some(c => Math.hypot(...metres(c, pts[i])) < R)){ end(); continue; }
    if (cur.length && cs.some(c => near(c, pts[i - 1], pts[i]) < R)) end();   // two far points whose line crosses the circle
    if (cur.length) len += Math.hypot(...metres(pts[i - 1], pts[i]));
    cur.push(pts[i]);
  }
  end();
  return len >= 800 ? lines : null;
}

/* A profile photo as the phone sent it (base64 JPEG, already shrunk). Everything that isn't picture (location, camera, text) is
   cut out here too, since an app can't be trusted to have done it. null = not a small JPEG. */
export function cleanPhoto(b64){
  let raw; try { raw = Uint8Array.from(atob(String(b64 || "")), c => c.charCodeAt(0)); } catch(e){ return null; }
  if (raw.length < 100 || raw.length > 150000 || raw[0] !== 0xff || raw[1] !== 0xd8) return null;
  const out = [raw.subarray(0, 2)]; let i = 2, size = 0;
  while (i + 4 <= raw.length){
    if (raw[i] !== 0xff) return null;
    const m = raw[i + 1], n = raw[i + 2] * 256 + raw[i + 3]; if (n < 2 || i + 2 + n > raw.length) return null;
    if (m >= 0xc0 && m <= 0xc2) size = Math.max(raw[i + 5] * 256 + raw[i + 6], raw[i + 7] * 256 + raw[i + 8]);
    if (!((m >= 0xe1 && m <= 0xef) || m === 0xfe)) out.push(raw.subarray(i, i + 2 + n));   // APP1-15 and comments go
    if (m === 0xda){   // the picture itself, up to its end mark: nothing glued on after it is kept
      let e = -1; for (let k = raw.length - 2; k > i; k--) if (raw[k] === 0xff && raw[k + 1] === 0xd9){ e = k + 2; break; }
      if (e < 0 || size < 64 || size > 640) return null;
      out.push(raw.subarray(i + 2 + n, e));
      let s = ""; for (const p of out) for (let k = 0; k < p.length; k += 8192) s += String.fromCharCode(...p.subarray(k, k + 8192));
      return btoa(s);
    }
    i += 2 + n;
  }
  return null;
}

/* ---------- medals (Matthew, Dec 21: "earn achievements but not annoying", "i like the medals idea") ----------
   Seventeen real milestones, worked out from the member's own history: nothing is stored, nothing expires, no streaks, nothing about
   weight, food or sleep. One lift shows only its best. acts: [{id, date, type, mi, tag, source, origin}], lifts: [{date, ex, weight, reps, hit}]. */
const RUNS = [[3.1, 5, "First 5K"], [6.2, 10, "First 10K"], [10, 16.1, "First 10 miles"], [13.1, 21.1, "First half"], [26.2, 42.2, "First marathon"]];
const LIFTS = [["Bench press", /^(barbell |flat )*bench( press)?$/i, [95, 135, 225], [40, 60, 100]], ["Squat", /^(barbell |back )*squats?$/i, [135, 225, 315], [60, 100, 140]], ["Deadlift", /^(barbell |conventional |sumo )*deadlifts?$/i, [135, 225, 315], [60, 100, 140]]];
const monday = d => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x.toISOString().slice(0, 10); };
export function medals(acts, lifts, metric){
  const out = [], A = [...acts].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0), L = [...lifts].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const src = xs => xs.some(a => label(a) === "Garmin") ? "Garmin" : "";
  for (const [mi, km, t] of RUNS){ const a = A.find(x => x.type === "run" && x.mi >= mi); if (a) out.push({key: "run" + km, n: String(metric ? km : mi), u: metric ? "km" : "mi", t, date: a.date, src: src([a]), act: a.id}); }
  for (const [t, re, lb, kg] of LIFTS){
    const w = l => metric ? l.weight / 2.20462 + .3 : l.weight; let best = null;
    for (const goal of metric ? kg : lb){ const l = L.find(x => re.test(String(x.ex).trim()) && x.weight > 0 && x.reps !== 0 && x.hit !== 0 && w(x) >= goal); if (l) best = {key: "lift" + t[0] + goal, n: String(goal), u: metric ? "kg" : "lb", t, date: l.date, src: ""}; }
    if (best) out.push(best);
  }
  const race = A.find(x => x.tag === "race"); if (race) out.push({key: "race", n: "1st", u: "race", t: "First race", date: race.date, src: src([race]), act: race.id});
  // weeks in a row with at least one run and one lift
  const wk = {}; for (const a of A){ const k = wk[monday(a.date)] = wk[monday(a.date)] || {xs: []}; if (a.type === "run") k.run = k.run || a.date; if (a.type === "lift") k.lift = k.lift || a.date; k.xs.push(a); }
  for (const l of L){ const k = wk[monday(l.date)] = wk[monday(l.date)] || {xs: []}; k.lift = k.lift || l.date; }
  for (const need of [4, 12]){ let run = [], prev = null;
    for (const m of Object.keys(wk).sort()){ const k = wk[m]; if (!(k.run && k.lift)){ run = []; prev = null; continue; }
      if (prev && Date.parse(m) - Date.parse(prev) !== 7 * 864e5) run = [];
      run.push(k); prev = m; if (run.length === need){ out.push({key: "weeks" + need, n: String(need), u: "weeks", t: "Runs and lifts", date: k.run > k.lift ? k.run : k.lift, src: src(run.flatMap(x => x.xs))}); break; } } }
  return out.reverse().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);   // one workout can earn several: the biggest comes first
}
/* ---------- notifications about what someone else did: two short lines, WHOOP style (tests/notif_copy.mjs rules) ---------- */
const first = (n, max = 14) => { const w = String(n || "").trim().split(/\s+/)[0] || "Someone"; return w.length > max ? w.slice(0, max - 1) + "…" : w; };
export const SOCIAL = {request: "n_freq", accepted: "n_fyes", kudos: "n_kudos", club: "n_club", owner: "n_club", ...COMMENT_SOCIAL, ...MORE_SOCIAL};
export function socialPush(kind, x){
  const url = "./#go=friends", who = first(x.names[0]);
  if (kind === "request") return {title: who + " wants to be friends", body: "Accept or decline.", url, tag: "fr-" + x.ref};
  if (kind === "accepted") return {title: first(x.names[0], 12) + " accepted your request", body: "You can see each other's shared workouts now.", url, tag: "fy-" + x.ref};
  if (kind === "club") return {title: who + " joined your club", body: x.club + " has " + x.members + " members.", url: "./#club=" + x.ref, tag: "cl-" + x.ref};
  if (kind !== "kudos" || !x.what) return null;
  const n = x.names.length, rest = x.names.slice(0, 2).map(t => first(t));
  return n === 1 ? {title: who + " gave you kudos", body: "For your " + x.what + ".", url: "./#shared=" + x.sid, tag: "ku-" + x.ref}
    : {title: n + " kudos on your " + x.what, body: n === 2 ? rest.join(" and ") + "." : rest.join(", ") + " and " + (n - 2) + " more.", url: "./#shared=" + x.sid, tag: "ku-" + x.ref};
}

export function community(D){
  const {HttpError, body, limit, limitBurst, rand, now, cleanText, nickKey, ownerId, logEvent, notifyOwner, encodePolyline, checkPhoto, settingsOf, quietNow, pushTo, localNow} = D;
  const bad = (n, m, x) => new HttpError(n, m, x), nope = () => bad(404, "No one with that username. Check the spelling with them.");
  const all = async q => (await q.all()).results;
  const dayAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const clean = (t, fallback) => t && !badWords(t, nickKey) ? t : fallback;
  const okName = (v, n, what) => { const t = cleanText(v, n); if (!/\p{L}/u.test(t)) throw bad(400, "Add " + what + "."); if (badWords(t, nickKey) || reservedName(t, nickKey)) throw bad(400, "Pick a different name."); return t; };
  const NOT_BLOCKED = (a, b) => "NOT EXISTS (SELECT 1 FROM community_blocks b WHERE (b.user_id = " + a + " AND b.blocked_id = " + b + ") OR (b.user_id = " + b + " AND b.blocked_id = " + a + "))";
  const FRIENDS = (a, b) => "EXISTS (SELECT 1 FROM community_friends f WHERE f.status = 'accepted' AND ((f.from_id = " + a + " AND f.to_id = " + b + ") OR (f.from_id = " + b + " AND f.to_id = " + a + ")))";
  // the same people as a list, for reads that start from them: checking FRIENDS on every row read every shared workout there is (Dec 27, tests/crowd)
  const FRIEND_IDS = v => "(SELECT f.to_id AS id FROM community_friends f WHERE f.from_id = " + v + " AND f.status = 'accepted' UNION SELECT f.from_id FROM community_friends f WHERE f.to_id = " + v + " AND f.status = 'accepted')";
  // the photo id someone may load: only a friend's (or your own), never one that was reported
  const PHOTO = (v, who) => "(SELECT ph.id FROM community_photos ph WHERE ph.user_id = " + who + " AND ph.id IS NOT NULL AND (ph.user_id = " + v + " OR (ph.held = 0 AND " + FRIENDS(v, who) + ")))";
  /* Every read of a shared workout goes through here. ?1 = the person looking. */
  const REST = " JOIN activities a ON a.id = s.activity_id AND a.user_id = s.user_id JOIN community_profiles p ON p.user_id = s.user_id AND p.status = 'on'", FROM = " FROM community_shares s" + REST;
  const SEEN = " WHERE s.hidden = 0 AND " + SOURCE_OK + " AND " + NOT_BLOCKED("?1", "s.user_id") + " AND NOT EXISTS (SELECT 1 FROM community_reports r WHERE r.share_id = s.id AND r.reporter_id = ?1)";
  const K = comments({bad, all, clean, SEEN, FROM, PHOTO, FRIENDS, NOT_BLOCKED, seeShare: (e, m, i) => seeShare(e, m, i), rel: (e, a, b) => rel(e, a, b), ping: (...x) => ping(...x), flush: (...x) => flush(...x), later: (c, p) => later(c, p), limitBurst, rand, now, cleanText, nickKey});
  const COLS = "s.id AS sid, s.user_id AS uid, s.user_id = ?1 AS own, s.route, s.lifts, s.created, a.date, COALESCE(a.type_set, a.type) AS type, a.title, a.mi, a.minutes, a.source, a.origin, p.name AS pname, p.handle, " + PHOTO("?1", "s.user_id") + " AS photo, " +
    "(SELECT COUNT(*) FROM community_kudos k WHERE k.share_id = s.id) AS kudos, EXISTS (SELECT 1 FROM community_kudos k WHERE k.share_id = s.id AND k.user_id = ?1) AS you, " + K.COLS;
  const IN_CLUB = "EXISTS (SELECT 1 FROM community_share_clubs sc JOIN crew_members m1 ON m1.crew_id = sc.crew_id AND m1.user_id = ?1 JOIN crew_members m2 ON m2.crew_id = sc.crew_id AND m2.user_id = s.user_id WHERE sc.share_id = s.id)";
  /* With a map, a friend gets the distance to a tenth, which is all the card shows. The exact total minus the line on the map is the exact
     length of the hidden part, and on a street map that points at a door (Dec 30, 2026; tests/community.mjs). Yours stays exact for you. */
  const milesFor = r => r.route && !r.own ? Math.round((r.mi || 0) * 10) / 10 : r.mi || 0;
  const post = async (env, r, club) => {
    const o = {sid: r.sid, type: r.type, title: clean(r.title, GENERIC[r.type] || "Workout"), date: r.date, mi: milesFor(r), minutes: r.minutes || 0, source: label(r), kudos: r.kudos, you: !!r.you};
    if (club) return o;
    o.who = {name: clean(r.pname, "Athlete"), handle: r.handle, photo: r.photo || null}; Object.assign(o, K.onPost(r));
    if (r.route && r.type !== "lift") try { o.route = JSON.parse(r.route); } catch(e){}
    if (r.lifts && r.type === "lift") o.lifts = (await all(env.DB.prepare("SELECT ex, weight, reps, sets, each FROM lift_logs WHERE user_id = ? AND date = ? ORDER BY rowid LIMIT 8").bind(r.uid, r.date))).map(l => ({ex: clean(l.ex, "Exercise"), weight: l.weight || 0, reps: l.reps || 0, sets: l.sets || 1, ...(l.each ? {top: 1} : {})}));
    return o;
  };
  const mine = (env, id) => env.DB.prepare("SELECT * FROM community_profiles WHERE user_id = ?").bind(id).first();
  const rel = async (env, me, them) => {
    const r = await all(env.DB.prepare("SELECT from_id, status FROM community_friends WHERE (from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1)").bind(me, them));
    if (r.some(x => x.status === "accepted")) return "friends";
    if (r.some(x => x.from_id === me && x.status !== "dropped")) return "sent";   // a declined request still reads "sent"
    return r.some(x => x.from_id === them && x.status === "pending") ? "asked" : "none";
  };
  /* the one way to turn a typed username into a person: off, suspended, blocked (either way) and unknown are all the same 404 */
  const byHandle = async (env, me, h) => {
    const k = String(h == null ? "" : h).trim().replace(/^@/, "").toLowerCase();
    const p = /^[a-z0-9_]{3,20}$/.test(k) ? await env.DB.prepare("SELECT * FROM community_profiles p WHERE handle = ?2 AND status = 'on' AND " + NOT_BLOCKED("?1", "p.user_id")).bind(me, k).first() : null;
    if (!p) throw nope(); return p;
  };
  const isClub = async (env, me, id) => { const c = /^[a-f0-9]{16}$/.test(String(id || "")) ? await env.DB.prepare("SELECT c.* FROM crews c JOIN crew_members m ON m.crew_id = c.id AND m.user_id = ? WHERE c.id = ?").bind(me, id).first() : null; if (!c) throw bad(404, "Club not found."); return c; };
  // a club member is named by a code made for that club only, so it can't be matched to a profile or another club
  const refOf = async (club, uid) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("club|" + club + "|" + uid)))].slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
  const byRef = async (env, club, ref) => { for (const m of await all(env.DB.prepare("SELECT user_id FROM crew_members WHERE crew_id = ?").bind(club))) if (await refOf(club, m.user_id) === ref) return m.user_id; throw bad(404, "Not found."); };
  const seeShare = async (env, me, sid) => { const r = await env.DB.prepare("SELECT " + COLS + FROM + SEEN + " AND s.id = ?2 AND (s.user_id = ?1 OR " + FRIENDS("?1", "s.user_id") + " OR " + IN_CLUB + ")").bind(me, String(sid || "")).first(); if (!r) throw bad(404, "That workout isn't shared anymore."); return r; };
  const friendCount = (env, id) => env.DB.prepare("SELECT COUNT(*) AS n FROM community_friends WHERE status = 'accepted' AND (from_id = ?1 OR to_id = ?1)").bind(id).first("n");
  const unfriend = (env, a, b) => env.DB.prepare("DELETE FROM community_friends WHERE (from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1)").bind(a, b);
  const wipe = (env, id) => [
    ...K.wipe(env, id),
    env.DB.prepare("DELETE FROM community_kudos WHERE user_id = ?1 OR share_id IN (SELECT id FROM community_shares WHERE user_id = ?1)").bind(id),
    env.DB.prepare("DELETE FROM community_share_clubs WHERE share_id IN (SELECT id FROM community_shares WHERE user_id = ?)").bind(id),
    env.DB.prepare("DELETE FROM community_shares WHERE user_id = ?").bind(id),
    env.DB.prepare("DELETE FROM community_private WHERE user_id = ?").bind(id),
    env.DB.prepare("DELETE FROM community_friends WHERE from_id = ?1 OR to_id = ?1").bind(id),
    ...X.wipe(env, id),
    env.DB.prepare("UPDATE community_photos SET id = NULL, data = NULL WHERE user_id = ?").bind(id)];   // the count of photos taken down stays, so deleting the profile doesn't reset it
  /* Share workouts automatically (Dec 23, 2026; Matthew: "like Strava, like that automatically gets uploaded"). Runs right before
     shared workouts are read, so every way a workout can arrive (a watch, Apple Health, by hand) is covered in one place and a route
     that comes in after its workout is still added. The member's own rules decide:
     - only workouts that arrived after the switch went on AND happened that day or later: connecting a watch never shares its history
     - the same sources as by hand (never Strava or Oura), never a name the word filter refuses, never one they took back
     - friends only, never a club, and nobody gets a notification
     - one workout that came in twice is shared once, and taking one copy back takes back both.
     who: SQL for whose workouts, with ?1 = me. Never stops the page it runs for. */
  const TWIN = "a2.user_id = a.user_id AND a2.id != a.id AND a2.date = a.date AND ABS(COALESCE(a2.minutes, 0) - COALESCE(a.minutes, 0)) <= 5 AND a.start_local IS NOT NULL AND a2.start_local IS NOT NULL AND ABS(strftime('%s', a2.start_local) - strftime('%s', a.start_local)) <= 900";
  const FREE = "NOT EXISTS (SELECT 1 FROM community_shares x WHERE x.activity_id = a.id) AND NOT EXISTS (SELECT 1 FROM community_private x WHERE x.activity_id = a.id) AND NOT EXISTS (SELECT 1 FROM activities a2 WHERE " + TWIN + " AND (EXISTS (SELECT 1 FROM community_shares x WHERE x.activity_id = a2.id) OR EXISTS (SELECT 1 FROM community_private x WHERE x.activity_id = a2.id)))";
  const AUTO = " FROM community_profiles p JOIN activities a ON a.user_id = p.user_id WHERE p.status = 'on' AND p.auto_from IS NOT NULL AND a.created >= p.auto_from AND a.date >= p.auto_day AND a.date >= ?2 AND " + SOURCE_OK;
  /* On the Build 13 preview list (api/build13.mjs): off for members until Apple approves Build 13. For them the server sends no `auto`,
     /auto isn't there and nothing is shared by itself, even if it was on before. */
  const autoOk = (env, id) => D.b13.ok(env, id, "autoshare");
  const autoShare = async (env, me, who) => { try {
    const early = D.b13.open(env, "autoshare") ? null : await D.b13.ids(env), has = r => !early || early.has(r.uid);
    const cut = async r => { const l = r.poly ? await cutRoute(decodePolyline(r.poly), r.salt) : null; return l ? JSON.stringify(l.map(encodePolyline)) : null; };
    const rows = await all(env.DB.prepare("SELECT a.id, a.user_id AS uid, a.title, COALESCE(a.type_set, a.type) AS type, CASE WHEN p.auto_map = 1 THEN a.poly END AS poly, p.salt, p.auto_lifts AS lifts, p.auto_from AS since" + AUTO + " AND " + who + " AND " + FREE + " ORDER BY a.date DESC, a.created DESC LIMIT 60").bind(me, dayAgo(DAYS)));
    for (const r of rows){
      if (!has(r) || (r.title && badWords(r.title, nickKey))) continue;
      // everything is checked again in the same statement: switched off, taken back or shared by hand a moment ago wins
      await env.DB.prepare("INSERT OR IGNORE INTO community_shares (id, activity_id, user_id, route, lifts, auto, created) SELECT ?3, a.id, a.user_id, ?4, ?5, 1 + p.auto_map, ?6" + AUTO + " AND a.id = ?1 AND p.auto_from = ?7 AND " + FREE).bind(r.id, dayAgo(DAYS), rand(12), r.type === "lift" ? null : await cut(r), r.type === "lift" && r.lifts ? 1 : 0, now(), r.since).run();
    }
    // a watch often sends the route a little after the workout: added for a day, only to one shared with the map on (auto = 2)
    for (const r of await all(env.DB.prepare("SELECT s.id, s.user_id AS uid, a.poly, p.salt FROM community_shares s JOIN activities a ON a.id = s.activity_id AND a.user_id = s.user_id JOIN community_profiles p ON p.user_id = s.user_id WHERE s.auto = 2 AND s.route IS NULL AND s.created >= ?2 AND p.auto_from IS NOT NULL AND p.auto_map = 1 AND a.poly IS NOT NULL AND COALESCE(a.type_set, a.type) != 'lift' AND " + who + " LIMIT 20").bind(me, new Date(Date.now() - 864e5).toISOString()))){
      if (!has(r)) continue;
      const route = await cut(r); if (route) await env.DB.prepare("UPDATE community_shares SET route = ? WHERE id = ? AND auto = 2 AND route IS NULL").bind(route, r.id).run(); }
  } catch(e){ console.log("auto share", e && e.message); } };
  const photoOf = (env, v, who) => env.DB.prepare("SELECT " + PHOTO("?1", "?2") + " AS photo").bind(v, who).first("photo");
  const self = async (env, id) => {
    const p = await mine(env, id); if (!p) return {on: false};
    if (p.status === "suspended") return {on: false, suspended: true};
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM community_friends f JOIN community_profiles p ON p.user_id = f.from_id AND p.status = 'on' WHERE f.to_id = ? AND f.status = 'pending'").bind(id).first("n");
    return {on: p.status === "on", name: p.name, handle: p.handle, focus: p.focus, focusName: FOCUS[p.focus] || "", medals: !!p.medals, race: !!p.race, comments: p.comments !== 0, ...(await autoOk(env, id) ? {auto: {on: !!p.auto_from, map: !!p.auto_map, lifts: !!p.auto_lifts}} : {}), friends: await friendCount(env, id), requests: n, photo: await photoOf(env, id, id)};
  };
  const people = async (env, me, where) => (await all(env.DB.prepare("SELECT p.name, p.handle, p.focus, " + PHOTO("?1", "p.user_id") + " AS photo FROM community_profiles p WHERE p.status = 'on' AND " + NOT_BLOCKED("?1", "p.user_id") + " AND " + where + " ORDER BY p.name COLLATE NOCASE LIMIT 500").bind(me))).map(p => ({name: clean(p.name, "Athlete"), handle: p.handle, focusName: FOCUS[p.focus] || "", photo: p.photo || null}));

  const medalsOf = async (env, id, own) => {
    const [st, acts, lifts] = await Promise.all([settingsOf(env, id),
      all(env.DB.prepare("SELECT a.id, a.date, COALESCE(a.type_set, a.type) AS type, CASE WHEN a.type_set IS NOT NULL THEN a.type END AS src_type, CASE WHEN a.title IS NOT NULL THEN 1 END AS src_name, a.mi, a.minutes, a.avg_hr, a.start_local, a.rpe, a.descr, a.note, a.gear_id, a.said, a.said_auto, a.tag, a.source, a.origin, " +
        "EXISTS (SELECT 1 FROM reviews r WHERE r.activity_id = a.id) AS noted FROM activities a WHERE a.user_id = ?" + (own ? "" : " AND " + SOURCE_OK) + " ORDER BY a.date, a.created").bind(id)).then(hideCopies),   // the medal sits on the copy the app shows
      all(env.DB.prepare("SELECT date, ex, weight, reps, hit FROM lift_logs WHERE user_id = ?").bind(id))]);
    if (st.show_medals === false) return [];
    return medals(acts, lifts, st.units_pref === "metric").map(m => own ? m : {key: m.key, n: m.n, u: m.u, t: m.t, date: m.date, src: m.src});
  };
  const ping = (env, to, kind, from, ref = "") => env.DB.prepare("INSERT OR IGNORE INTO community_pings (user_id, kind, from_id, ref, created) VALUES (?, ?, ?, ?, ?)").bind(to, kind, from, ref, now()).run();
  /* one row of the queue into words, or null when it's no longer true (the pushes and the bell both read these) */
  const nameFor = async (env, id, x) => { const q = await env.DB.prepare("SELECT p.name FROM community_profiles p WHERE p.user_id = ?2 AND p.status = 'on' AND " + NOT_BLOCKED("?1", "?2")).bind(id, x).first(); return q ? clean(q.name, "Someone") : null; };
  const kudosOn = (env, r) => env.DB.prepare("SELECT 1 FROM community_kudos WHERE share_id = ? AND user_id = ?").bind(r.ref, r.from_id).first();
  async function clubNews(env, id, r){
    const c = await env.DB.prepare("SELECT c.id, c.name, m.nickname, (SELECT COUNT(*) FROM crew_members WHERE crew_id = c.id) AS n FROM crews c JOIN crew_members m ON m.crew_id = c.id AND m.user_id = ?3 WHERE c.id = ?2 AND c.owner_id = ?1 AND " + NOT_BLOCKED("?1", "?3")).bind(id, r.ref, r.from_id).first();
    return c ? {...socialPush("club", {names: [clean(c.nickname, "Someone")], club: clean(c.name, "Your club"), members: c.n, ref: c.id}), who: clean(c.nickname, "Someone")} : null;
  }
  async function ownerNews(env, id, r){   // the club's owner left and it's theirs now
    const c = await env.DB.prepare("SELECT id, name FROM crews WHERE id = ? AND owner_id = ?").bind(r.ref, id).first();
    return c ? {title: "You run " + clean(c.name, "your club") + " now", body: "Its owner left. You can set the meetup and the challenge.", url: "./#club=" + c.id, tag: "co-" + c.id} : null;
  }
  async function kudosNews(env, id, st, sid, names){
    const a = await env.DB.prepare("SELECT COALESCE(a.type_set, a.type) AS type, a.mi" + FROM + " WHERE s.id = ? AND s.user_id = ? AND s.hidden = 0").bind(sid, id).first(); if (!a) return null;
    const km = st.units_pref === "metric", d = Math.round((a.mi || 0) * (km ? 1.60934 : 1) * 10) / 10, w = {run: "run", bike: "ride", swim: "swim", lift: "strength workout"}[a.type] || "workout";
    return socialPush("kudos", {names, what: (d > 0 && a.type !== "lift" ? d + (km ? " km " : " mi ") : "") + w, sid, ref: sid.slice(0, 8)});
  }
  /* Sends what's waiting for one member. Everything is looked at again first: a request taken back, a kudos undone, a workout no
     longer shared, a block or a switched-off kind sends nothing. Quiet hours keep it all for the morning. */
  async function flush(env, id, kudosToo){
    const st = await settingsOf(env, id); if (quietNow(st)) return 0;
    const old = new Date(Date.now() - 15 * 60e3).toISOString(), kudosOk = kudosToo && !(await env.DB.prepare("SELECT 1 FROM community_pings WHERE user_id = ? AND kind = 'kudos' AND sent > ? LIMIT 1").bind(id, new Date(Date.now() - 3 * 3600e3).toISOString()).first());
    // comments: the first one goes out right away, then at most one push an hour with whatever came in between
    const talkOk = !(await env.DB.prepare("SELECT 1 FROM community_pings WHERE user_id = ? AND kind IN ('comment', 'reply') AND sent > ? LIMIT 1").bind(id, new Date(Date.now() - 3600e3).toISOString()).first());
    // the claim: one statement, so two runs at once can't both send the same thing
    const rows = await all(env.DB.prepare("UPDATE community_pings SET sent = ?1 WHERE user_id = ?2 AND sent IS NULL AND (kind != 'kudos' OR (?3 = 1 AND EXISTS (SELECT 1 FROM community_pings k WHERE k.user_id = ?2 AND k.kind = 'kudos' AND k.sent IS NULL AND k.created <= ?4))) AND (kind NOT IN ('comment', 'reply') OR ?5 = 1) RETURNING kind, from_id, ref").bind(now(), id, kudosOk ? 1 : 0, old, talkOk ? 1 : 0));
    if (!rows.length) return 0;
    const p = await mine(env, id), msgs = [], kud = {}, talk = {};
    for (const r of rows){
      if (st[SOCIAL[r.kind]] === false) continue;
      if (r.kind === "meet" || r.kind === "skip"){ const m = await X.meetMessage(env, id, r); if (m) msgs.push({...m, meet: r.kind === "skip" ? 2 : 1}); continue; }
      if (r.kind === "owner"){ msgs.push(await ownerNews(env, id, r)); continue; }
      if (r.kind === "club"){
        const m = await clubNews(env, id, r); if (m){ const {who, ...x} = m; msgs.push(x); } continue; }
      if (!p || p.status !== "on") continue;
      const name = await nameFor(env, id, r.from_id); if (!name) continue;
      if (r.kind === "kudos"){ if (await kudosOn(env, r)) (kud[r.ref] = kud[r.ref] || []).push(name); continue; }
      if (r.kind in COMMENT_SOCIAL){ const c = await K.one(env, id, r.ref), text = c && K.okText(c.text); if (text) (talk[c.sid] = talk[c.sid] || []).push({kind: r.kind, name, text, at: c.created, type: c.type}); continue; }
      if (r.kind in MORE_SOCIAL){ msgs.push(await X.message(env, id, r, name)); continue; }
      const want = r.kind === "request" ? "asked" : "friends";
      if (await rel(env, id, r.from_id) === want) msgs.push(socialPush(r.kind, {names: [name], ref: (await refOf("ping", r.from_id)).slice(0, 8)}));
    }
    // kudos: one push for the workout with the most; kudos on others from the same stretch wait in the app, not on the lock screen
    const top = Object.entries(kud).sort((a, b) => b[1].length - a[1].length)[0];
    if (top) msgs.push(await kudosNews(env, id, st, top[0], top[1]));
    const chat = Object.entries(talk).sort((a, b) => b[1].length - a[1].length)[0];   // the same for comments
    if (chat) msgs.push(K.news(chat[0], chat[1][0].type, chat[1].sort((a, b) => a.at < b.at ? -1 : 1)));
    /* three a day at most (Jan 1, 2027), a club meetup first. The rest is under the bell in the app. A meetup that's off always goes:
       nobody should drive to one that isn't happening. One row per place, so two runs at once can't both take the last one. */
    const day = localNow(st.tz).date, slot = async () => { for (let k = 1; k <= SOCIAL_PER_DAY; k++) if ((await env.DB.prepare("INSERT OR IGNORE INTO notif_log (user_id, kind, day) VALUES (?, ?, ?)").bind(id, "fr" + k, day).run()).meta.changes) return "fr" + k; return null; };
    let n = 0; for (const m of msgs.filter(Boolean).sort((a, b) => (b.meet || 0) - (a.meet || 0)).slice(0, 4)){
      const {meet, ...msg} = m, k = meet === 2 ? "" : await slot(); if (k === null) break;
      if (await pushTo(env, id, msg).catch(() => 0) > 0) n++;
      else if (k) await env.DB.prepare("DELETE FROM notif_log WHERE user_id = ? AND kind = ? AND day = ?").bind(id, k, day).run();
    }
    return n;
  }
  /* the Notifications bell (Dec 21): the same news as the pushes, read back from the same queue and checked again the same way, so
     something taken back, a block or a workout no longer shared is gone from here too. Nothing extra is stored but when it was last opened.
     A switched-off push still shows here: the switch is about the lock screen. No user id leaves the server. */
  const KIND = {request: "friend_request", accepted: "friend_accepted", joined: "friend_accepted", train: "invite", trainyes: "invite", trainno: "invite", cheer: "likes", comment: "likes", reply: "likes", club: "club", owner: "club", meet: "club", skip: "club"};
  const initials = t => String(t || "").trim().split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  async function inbox(env, id){
    const p = await mine(env, id); if (!p || p.status !== "on") return {unseen: 0, items: []};
    const st = await settingsOf(env, id), rows = await all(env.DB.prepare("SELECT rowid AS n, kind, from_id, ref, created FROM community_pings WHERE user_id = ? AND created > ? ORDER BY created DESC LIMIT 80").bind(id, new Date(Date.now() - 30 * 864e5).toISOString()));
    const items = [], kud = {}, talk = {}, add = (r, m, who, photo, more) => { if (m) items.push({id: "n" + r.n, kind: KIND[r.kind] || "likes", title: m.title, line: m.body, at: r.created, seen: !!p.inbox_at && r.created <= p.inbox_at, photo: photo || null, initials: initials(who), open: String(m.url || "./#go=friends").slice(2), ...more}); };
    for (const r of rows){
      if (r.kind === "meet" || r.kind === "skip"){ const c = await env.DB.prepare("SELECT name FROM crews WHERE id = ?").bind(String(r.ref).split("|")[0]).first("name"); add(r, await X.meetMessage(env, id, r), clean(c, "Club")); continue; }
      if (r.kind === "owner"){ add(r, await ownerNews(env, id, r), ""); continue; }
      if (r.kind === "club"){ const m = await clubNews(env, id, r); add(r, m, m && m.who); continue; }
      const name = await nameFor(env, id, r.from_id); if (!name) continue;
      if (r.kind === "kudos"){ if (await kudosOn(env, r)) (kud[r.ref] = kud[r.ref] || {names: [], r}).names.push(name); continue; }
      if (r.kind in COMMENT_SOCIAL){ const c = await K.one(env, id, r.ref), text = c && K.okText(c.text); if (text){ const t = talk[c.sid] = talk[c.sid] || {xs: [], r, type: c.type}; t.xs.unshift({kind: r.kind, name, text}); } continue; }
      const photo = await photoOf(env, id, r.from_id);
      if (r.kind in MORE_SOCIAL) add(r, await X.message(env, id, r, name), name, photo, r.kind === "train" ? {answers: [{label: "I'm in", yes: true}, {label: "Can't make it", yes: false}], train: await env.DB.prepare("SELECT date, kind FROM community_trains WHERE id = ?").bind(r.ref).first()} : null);
      else if (await rel(env, id, r.from_id) === (r.kind === "request" ? "asked" : "friends")) add(r, socialPush(r.kind, {names: [name], ref: "x"}), name, photo, r.kind === "request" ? {answers: [{label: "Accept", yes: true}, {label: "Decline", yes: false}]} : null);
    }
    for (const sid in kud){ const {names, r} = kud[sid], m = await kudosNews(env, id, st, sid, names); add({...r, kind: "kudos"}, m, names[0], names.length === 1 ? await photoOf(env, id, r.from_id) : null); }
    for (const sid in talk){ const {xs, r, type} = talk[sid]; add(r, K.news(sid, type, xs), xs[xs.length - 1].name, new Set(xs.map(x => x.name)).size === 1 ? await photoOf(env, id, r.from_id) : null, {open: "#post=" + sid}); }   // one line a workout
    items.sort((a, b) => a.at < b.at ? 1 : -1);
    return {unseen: items.filter(x => !x.seen).length, items: items.slice(0, 50)};
  }
  /* the bell's own three calls. Answering goes through the same code as the buttons in Friends */
  async function bell(req, env, M, path, user, ctx){
    if (env.COMMUNITY_OFF === "1") throw bad(404, "Not found.");
    const me = user.id;
    if (M === "GET" && path === "/api/notifications") return inbox(env, me);
    if (M === "POST" && path === "/api/notifications/seen"){ await env.DB.prepare("UPDATE community_profiles SET inbox_at = ? WHERE user_id = ?").bind(now(), me).run(); return {ok: true, unseen: 0}; }
    if (M === "POST" && path === "/api/notifications/answer"){
      const b = (await body(req)) || {}, r = /^n\d{1,12}$/.test(String(b.id)) ? await env.DB.prepare("SELECT kind, from_id, ref FROM community_pings WHERE rowid = ? AND user_id = ? AND kind IN ('request', 'train')").bind(Number(String(b.id).slice(1)), me).first() : null;
      if (!r || typeof b.yes !== "boolean") throw bad(404, "That's not waiting anymore.");
      if (r.kind === "train") await act(env, M, "/train-answer", {id: r.ref, yes: b.yes, kind: b.kind, mi: b.mi}, me, ctx);
      else { const t = await env.DB.prepare("SELECT handle FROM community_profiles WHERE user_id = ?").bind(r.from_id).first("handle"); if (!t || (await rel(env, me, r.from_id)) !== "asked") throw bad(404, "That request was taken back."); await act(env, M, "/friend", {handle: t, do: b.yes ? "accept" : "decline"}, me, ctx); }
      return inbox(env, me);
    }
    throw bad(404, "Not found.");
  }
  const X = more({bad, all, clean, okName, badText: t => badWords(t, nickKey), mine, rel, byHandle, isClub, PHOTO, FRIENDS, FRIEND_IDS, NOT_BLOCKED, ping, flush, later: (c, p) => later(c, p), limit, limitBurst, rand, now, cleanText, settingsOf, localNow, friendCount, MAX_FRIENDS});
  const later = (ctx, p) => { const q = p.catch(e => console.log("community ping", e && e.message)); return ctx ? ctx.waitUntil(q) : q; };

  /* a club you're in: the meetup, who's in it, and (with your own profile on) the workouts shared with it, under club nicknames */
  async function club(env, me, b, on){
    const c = await isClub(env, me, b.club);
    const rows = on ? await all(env.DB.prepare("SELECT " + COLS + ", m.nickname" + FROM + " JOIN community_share_clubs sc ON sc.share_id = s.id AND sc.crew_id = ?2 JOIN crew_members m ON m.crew_id = sc.crew_id AND m.user_id = s.user_id" + SEEN + " AND a.date >= ?3 ORDER BY a.date DESC, s.created DESC LIMIT " + FEED).bind(me, c.id, dayAgo(DAYS))) : [];
    const ppl = await all(env.DB.prepare("SELECT m.user_id, m.nickname FROM crew_members m WHERE m.crew_id = ?2 AND " + NOT_BLOCKED("?1", "m.user_id") + " ORDER BY m.joined LIMIT 500").bind(me, c.id));
    return {id: c.id, name: clean(c.name, "Club"), about: clean(c.about, null), owner: c.owner_id === me, code: c.code, meet: await X.meetOf(env, c, me), needProfile: !on,
      members: await Promise.all(ppl.map(async m => ({ref: await refOf(c.id, m.user_id), nickname: clean(m.nickname, "Member"), you: m.user_id === me}))),
      posts: await Promise.all(rows.map(async r => ({...await post(env, r, true), who: {name: clean(r.nickname, "Member"), ref: await refOf(c.id, r.uid)}, mine: r.uid === me})))};
  }
  async function route(req, env, M, path, user, ctx){
    if (env.COMMUNITY_OFF === "1") throw bad(404, "Not found.");
    const me = user.id, at = path.replace("/api/community", "") || "/";
    if (M === "GET" && at === "/") return self(env, me);
    if (M === "GET" && at === "/medals") return {medals: await medalsOf(env, me, true)};   // your own, with or without a profile
    return act(env, M, at, M === "POST" ? (await body(req)) || {} : {}, me, ctx);
  }
  async function act(env, M, at, b, me, ctx){
    if (M === "POST" && at === "/profile"){
      await limit(env, "comm-p:" + me);
      const old = await mine(env, me); if (old && old.status === "suspended") throw bad(403, SUSPENDED);
      const name = okName(b.name, 30, "your name"), handle = String(b.handle || "").trim().replace(/^@/, "").toLowerCase(), focus = FOCUS[b.focus] ? b.focus : null;
      if (!/^[a-z0-9_]{3,20}$/.test(handle) || !/[a-z]/.test(handle)) throw bad(400, "Usernames are 3 to 20 letters, numbers or underscores.");
      if (badWords(handle.replace(/_/g, " "), nickKey) || badWords(handle, nickKey) || reservedName(handle, nickKey)) throw bad(400, "Pick a different username.");
      const taken = () => bad(409, "That username is taken. Try another."), key = nickKey(handle);
      if (await env.DB.prepare("SELECT 1 FROM community_profiles WHERE (handle = ? OR handle_key = ?) AND user_id != ?").bind(handle, key, me).first()) throw taken();
      try { await env.DB.prepare("INSERT INTO community_profiles (user_id, handle, handle_key, name, focus, status, salt, created) VALUES (?, ?, ?, ?, ?, 'on', ?, ?) ON CONFLICT (user_id) DO UPDATE SET handle = excluded.handle, handle_key = excluded.handle_key, name = excluded.name, focus = excluded.focus, status = 'on' WHERE community_profiles.status != 'suspended'").bind(me, handle, key, name, focus, rand(16), now()).run(); }
      catch(e){ if (/UNIQUE/i.test(String(e && e.message))) throw taken(); throw e; }
      return self(env, me);
    }
    if (M === "POST" && at === "/off"){ await env.DB.prepare("UPDATE community_profiles SET status = 'off', auto_from = NULL WHERE user_id = ? AND status = 'on'").bind(me).run(); return self(env, me); }
    if (M === "POST" && at === "/delete"){   // blocks and reports stay: deleting a profile is no way around either
      const p = await mine(env, me);
      await env.DB.batch([...wipe(env, me), p && p.status === "suspended" ? env.DB.prepare("UPDATE community_profiles SET name = 'Athlete', handle = ?2, handle_key = ?2, focus = NULL WHERE user_id = ?1").bind(me, "-" + rand(8)) : env.DB.prepare("DELETE FROM community_profiles WHERE user_id = ?").bind(me)]);
      return {on: false};
    }
    // safety first: blocking, unblocking and reporting work even with your own profile switched off
    const target = async () => b.comment ? (await K.need(env, me, b.comment)).uid : b.sid ? (await seeShare(env, me, b.sid)).uid : b.club && b.ref ? byRef(env, (await isClub(env, me, b.club)).id, String(b.ref)) : (await byHandle(env, me, b.handle)).user_id;
    if (M === "GET" && at === "/blocked") return {blocked: await all(env.DB.prepare("SELECT b.rowid AS id, COALESCE(p.name, 'Athlete') AS name FROM community_blocks b LEFT JOIN community_profiles p ON p.user_id = b.blocked_id WHERE b.user_id = ? ORDER BY b.created DESC").bind(me))};
    if (M === "POST" && at === "/block"){ const id = await target(); if (id === me) throw bad(400, "That's you.");
      await env.DB.batch([env.DB.prepare("INSERT OR IGNORE INTO community_blocks (user_id, blocked_id, created) VALUES (?, ?, ?)").bind(me, id, now()), unfriend(env, me, id),
        env.DB.prepare("DELETE FROM community_kudos WHERE (user_id = ?1 AND share_id IN (SELECT id FROM community_shares WHERE user_id = ?2)) OR (user_id = ?2 AND share_id IN (SELECT id FROM community_shares WHERE user_id = ?1))").bind(me, id), K.block(env, me, id)]);
      return {ok: true}; }
    if (M === "POST" && at === "/unblock"){ await env.DB.prepare("DELETE FROM community_blocks WHERE rowid = ? AND user_id = ?").bind(Number(b.id) || 0, me).run(); return {ok: true}; }
    if (M === "POST" && at === "/report"){
      await limit(env, "comm-r:" + me);
      if (!REASONS.includes(b.reason)) throw bad(400, "Pick a reason.");
      const com = b.comment ? await K.need(env, me, b.comment) : null, club = !com && b.club && !b.sid && !b.photo ? (await isClub(env, me, b.club)).id : null, sid = !com && b.sid && !b.photo ? String(b.sid) : null, who = com ? com.uid : club && !b.ref ? null : await target();   // club + person: their nickname in that club
      if (who === me) throw bad(400, "That's yours.");
      // a photo: gone for everyone at the first report (initials show instead) until the owner keeps it or takes it down
      const photo = b.photo && !com ? await photoOf(env, me, who) : null; if (b.photo && !com && !photo) throw bad(404, "That photo isn't there anymore.");
      if (photo) await env.DB.prepare("UPDATE community_photos SET held = 1 WHERE user_id = ? AND id = ?").bind(who, photo).run();
      // a comment the same way. The report keeps its words, so deleting it afterwards changes nothing
      if (com) await env.DB.prepare("UPDATE community_comments SET hidden = 1 WHERE id = ?").bind(com.id).run();
      const dup = await env.DB.prepare("SELECT 1 FROM community_reports WHERE reporter_id = ? AND target_id IS ? AND share_id IS ? AND crew_id IS ? AND photo_id IS ? AND comment_id IS ? AND status = 'open'").bind(me, who, sid, club, photo, com && com.id).first();
      if (dup) return {ok: true};
      const id = rand(8);
      await env.DB.prepare("INSERT INTO community_reports (id, reporter_id, target_id, share_id, crew_id, photo_id, comment_id, quote, reason, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)").bind(id, me, who, sid, club, photo, com && com.id, com && com.text, b.reason, now()).run();
      if (sid) await env.DB.prepare("UPDATE community_shares SET hidden = 1 WHERE id = ?1 AND (SELECT COUNT(DISTINCT reporter_id) FROM community_reports WHERE share_id = ?1 AND status = 'open') >= " + HIDE_AT).bind(sid).run();
      const tell = notifyOwner(env, "Community report", "A member reported " + (club ? who ? "someone in a club" : "a club" : sid ? "a shared workout" : photo ? "a profile photo" : com ? "a comment" : "a profile") + " (" + b.reason + "). Look at it within 24 hours. Report " + id + ".").catch(() => {});
      if (ctx) ctx.waitUntil(tell); else await tell;
      return {ok: true};
    }
    const p = await mine(env, me), on = !!p && p.status === "on";
    if (M === "POST" && X.FREE.includes(at)) return X.route(env, ctx, M, at, b, me, null);
    if (M === "POST" && at === "/club") return club(env, me, b, on);
    if (!on) throw bad(403, "Turn on your community profile first.", {code: "COMMUNITY_OFF"});

    const x = await X.route(env, ctx, M, at, b, me, p) || await K.route(env, ctx, M, at, b, me); if (x) return x;
    if (M === "POST" && at === "/medals"){ await env.DB.prepare("UPDATE community_profiles SET medals = ? WHERE user_id = ?").bind(b.friends === true ? 1 : 0, me).run(); return self(env, me); }
    if (M === "POST" && at === "/auto"){   // {on, map, lifts}. Already on: only the map and lifts change, for workouts from now on
      if (!(await autoOk(env, me))) throw bad(404, "Not found.");
      if (typeof b.on !== "boolean") throw bad(400, "Bad request.");
      await limitBurst(env, "comm-s:" + me);
      if (p.auto_from) await autoShare(env, me, "p.user_id = ?1");   // what already came in goes out the way it was set when it did
      let day; try { day = localNow((await settingsOf(env, me)).tz).date; } catch(e){ day = dayAgo(0); }
      await (b.on ? env.DB.prepare("UPDATE community_profiles SET auto_from = COALESCE(auto_from, ?2), auto_day = CASE WHEN auto_from IS NULL THEN ?3 ELSE auto_day END, auto_map = ?4, auto_lifts = ?5 WHERE user_id = ?1 AND status = 'on'").bind(me, now(), day, b.map === true ? 1 : 0, b.lifts === true ? 1 : 0)
        : env.DB.prepare("UPDATE community_profiles SET auto_from = NULL WHERE user_id = ?").bind(me)).run();
      return self(env, me);
    }
    if (M === "GET" && at === "/friends") return {
      friends: await people(env, me, "p.user_id IN " + FRIEND_IDS("?1")),
      requests: await people(env, me, "EXISTS (SELECT 1 FROM community_friends f WHERE f.from_id = p.user_id AND f.to_id = ?1 AND f.status = 'pending')"),
      sent: await people(env, me, "EXISTS (SELECT 1 FROM community_friends f WHERE f.from_id = ?1 AND f.to_id = p.user_id AND f.status IN ('pending', 'declined'))")};
    if (M === "POST" && at === "/find"){ await limit(env, "comm-f:" + me); const t = await byHandle(env, me, b.handle); return {name: clean(t.name, "Athlete"), handle: t.handle, focusName: FOCUS[t.focus] || "", rel: t.user_id === me ? "you" : await rel(env, me, t.user_id)}; }
    if (M === "POST" && at === "/friend"){
      await limitBurst(env, "comm-a:" + me);
      const id = (await byHandle(env, me, b.handle)).user_id; if (id === me) throw bad(400, "That's you.");
      const set = (from, to, st) => env.DB.prepare("UPDATE community_friends SET status = ? WHERE from_id = ? AND to_id = ?").bind(st, from, to);
      const full = async () => { if (await friendCount(env, me) >= MAX_FRIENDS || await friendCount(env, id) >= MAX_FRIENDS) throw bad(400, "That friends list is full."); };
      if (b.do === "add"){
        const them = await env.DB.prepare("SELECT status FROM community_friends WHERE from_id = ? AND to_id = ?").bind(id, me).first("status"), r = await rel(env, me, id);
        if (r === "friends" || r === "sent") return {rel: r};
        if (them === "pending" || them === "declined"){ await full(); await set(id, me, "accepted").run(); await later(ctx, ping(env, id, "accepted", me).then(() => flush(env, id))); return {rel: "friends"}; }   // they asked first
        if ((await env.DB.prepare("SELECT COUNT(*) AS n FROM community_friends WHERE from_id = ? AND status = 'pending'").bind(me).first("n")) >= MAX_PENDING) throw bad(400, "You have a lot of requests waiting. Give people time to answer.");
        // "dropped" = declined, then taken back: asking again goes quietly back to declined, so nobody can be asked over and over
        await env.DB.prepare("INSERT INTO community_friends (from_id, to_id, status, created) VALUES (?, ?, 'pending', ?) ON CONFLICT (from_id, to_id) DO UPDATE SET status = CASE WHEN status = 'dropped' THEN 'declined' ELSE status END").bind(me, id, now()).run();
        if (await rel(env, id, me) === "asked") await later(ctx, ping(env, id, "request", me).then(() => flush(env, id)));   // a quietly declined one never rings
        return {rel: "sent"};
      }
      if (b.do === "accept"){ await full(); const r = await env.DB.prepare("UPDATE community_friends SET status = 'accepted' WHERE from_id = ? AND to_id = ? AND status = 'pending'").bind(id, me).run(); if (!r.meta.changes && await rel(env, me, id) !== "friends") throw bad(404, "That request was taken back."); if (r.meta.changes) await later(ctx, ping(env, id, "accepted", me).then(() => flush(env, id))); return {rel: "friends"}; }
      if (b.do === "decline") await env.DB.prepare("UPDATE community_friends SET status = 'declined' WHERE from_id = ? AND to_id = ? AND status = 'pending'").bind(id, me).run();
      else if (b.do === "cancel") await env.DB.batch([env.DB.prepare("DELETE FROM community_friends WHERE from_id = ? AND to_id = ? AND status = 'pending'").bind(me, id), env.DB.prepare("UPDATE community_friends SET status = 'dropped' WHERE from_id = ? AND to_id = ? AND status = 'declined'").bind(me, id)]);
      else if (b.do === "remove") await env.DB.prepare("DELETE FROM community_friends WHERE status = 'accepted' AND ((from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1))").bind(me, id).run();
      else throw bad(400, "Bad request.");
      return {rel: "none"};
    }
    if (M === "GET" && at === "/feed"){   // friends' workouts from the last 8 weeks, newest first: it ends, it never loops
      await autoShare(env, me, "p.user_id IN " + FRIEND_IDS("?1"));
      const rows = await all(env.DB.prepare("SELECT " + COLS + " FROM " + FRIEND_IDS("?1") + " fr CROSS JOIN community_shares s ON s.user_id = fr.id" + REST + SEEN + " AND s.user_id != ?1 AND a.date >= ?2 ORDER BY a.date DESC, s.created DESC LIMIT " + FEED).bind(me, dayAgo(DAYS)));
      return {posts: await Promise.all(rows.map(r => post(env, r)))};
    }
    if (M === "POST" && at === "/person"){   // a friend's profile: what they shared, nothing more
      const t = await byHandle(env, me, b.handle), r = t.user_id === me ? "you" : await rel(env, me, t.user_id);
      const o = {name: clean(t.name, "Athlete"), handle: t.handle, focusName: FOCUS[t.focus] || "", rel: r, photo: await photoOf(env, me, t.user_id), posts: []};
      if (r === "you") await autoShare(env, me, "p.user_id = ?1"); else if (r === "friends") await autoShare(env, t.user_id, "p.user_id = ?1");
      if (r === "friends" || r === "you") o.posts = await Promise.all((await all(env.DB.prepare("SELECT " + COLS + FROM + SEEN + " AND s.user_id = ?2 AND a.date >= ?3 ORDER BY a.date DESC, s.created DESC LIMIT 100").bind(me, t.user_id, dayAgo(DAYS)))).map(x => post(env, x)));
      if (r === "friends" && t.medals) o.medals = await medalsOf(env, t.user_id, false);
      if (r === "friends") o.race = await X.sameRace(env, me, p, t.user_id);
      return o;
    }
    if (M === "POST" && at === "/photo"){   // {data} saves one, {remove: true} takes it away
      if (b.remove === true){ await env.DB.prepare("UPDATE community_photos SET id = NULL, data = NULL WHERE user_id = ?").bind(me).run(); return self(env, me); }
      await limit(env, "comm-ph:" + me);
      const old = await env.DB.prepare("SELECT held, removed FROM community_photos WHERE user_id = ?").bind(me).first();
      if (old && old.removed >= 2) throw bad(403, "Two of your photos were taken down, so you can't add another.");
      if (old && old.held) throw bad(403, "Your photo was reported and we're looking at it. You can add a new one after that.");
      const jpg = cleanPhoto(b.data); if (!jpg) throw bad(400, "That photo couldn't be read. Try another one.");
      const v = await checkPhoto(env, me, jpg);
      if (v !== "ok") throw v === "no" ? bad(400, "That photo can't be used here. Pick a photo of you.") : bad(503, "We couldn't check that photo just now. Try again in a minute.");
      await env.DB.prepare("INSERT INTO community_photos (user_id, id, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET id = excluded.id, data = excluded.data, updated = excluded.updated WHERE held = 0 AND removed < 2").bind(me, rand(12), jpg, now()).run();
      return self(env, me);
    }
    if (M === "POST" && at === "/photo-data"){
      const r = await env.DB.prepare("SELECT ph.data FROM community_photos ph JOIN community_profiles p ON p.user_id = ph.user_id AND p.status = 'on' WHERE ph.id = ?2 AND " + NOT_BLOCKED("?1", "ph.user_id") + " AND ph.id = " + PHOTO("?1", "ph.user_id")).bind(me, String(b.id || "")).first();
      if (!r) throw bad(404, "Not found."); return {data: r.data};
    }
    if (M === "GET" && at === "/shared"){   // your own switches: which of your workouts are shared, and with whom
      await autoShare(env, me, "p.user_id = ?1");
      const rows = await all(env.DB.prepare("SELECT s.id AS sid, s.activity_id AS activity, s.route IS NOT NULL OR s.lifts AS detail, s.hidden, (SELECT COUNT(*) FROM community_kudos k WHERE k.share_id = s.id) AS kudos, (SELECT group_concat(crew_id) FROM community_share_clubs c WHERE c.share_id = s.id) AS clubs, " + K.COLS + " FROM community_shares s JOIN community_profiles p ON p.user_id = s.user_id WHERE s.user_id = ?1 ORDER BY s.created DESC LIMIT 500").bind(me));
      return {shared: rows.map(({cl, cn, ...r}) => ({...r, comments: cn, detail: !!r.detail, hidden: !!r.hidden, clubs: r.clubs ? r.clubs.split(",") : []}))};
    }
    if (M === "POST" && at === "/share"){
      await limitBurst(env, "comm-s:" + me);
      const a = await env.DB.prepare("SELECT id, source, origin, COALESCE(type_set, type) AS type, title, poly FROM activities WHERE id = ? AND user_id = ?").bind(String(b.activity || ""), me).first();
      if (!a) throw bad(404, "Workout not found.");
      if (!sharable(a)) throw bad(400, a.source === "strava" || a.origin === "strava" ? "Strava doesn't let other apps show its workouts to friends. Connect your watch to Mileset to share these." : "This workout can't be shared because of where it came from.", {code: "SOURCE"});
      if (a.title && badWords(a.title, nickKey)) throw bad(400, "Rename this workout before you share it.");
      const old = await env.DB.prepare("SELECT id, hidden FROM community_shares WHERE activity_id = ? AND user_id = ?").bind(a.id, me).first();
      if (old && old.hidden) throw bad(403, "This one was taken down after a report.");
      const clubs = [...new Set(Array.isArray(b.clubs) ? b.clubs.map(String) : [])].slice(0, 10); for (const c of clubs) await isClub(env, me, c);
      const lines = b.detail === true && a.type !== "lift" && a.poly ? await cutRoute(decodePolyline(a.poly), p.salt) : null, sid = old ? old.id : rand(12);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO community_shares (id, activity_id, user_id, route, lifts, created) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (activity_id) DO UPDATE SET route = excluded.route, lifts = excluded.lifts, auto = 0 WHERE user_id = excluded.user_id").bind(sid, a.id, me, lines ? JSON.stringify(lines.map(encodePolyline)) : null, b.detail === true && a.type === "lift" ? 1 : 0, now()),
        env.DB.prepare("DELETE FROM community_share_clubs WHERE share_id = ?").bind(sid),
        env.DB.prepare("DELETE FROM community_private WHERE activity_id = ? AND user_id = ?").bind(a.id, me),
        ...clubs.map(c => env.DB.prepare("INSERT OR IGNORE INTO community_share_clubs (share_id, crew_id) VALUES (?, ?)").bind(sid, c))]);
      return {ok: true, sid, map: !!lines};
    }
    if (M === "POST" && at === "/unshare"){   // one taken down after reports keeps its row, so it can't simply be shared again
      await env.DB.prepare("INSERT OR IGNORE INTO community_private (activity_id, user_id, created) SELECT id, user_id, ?3 FROM activities WHERE id = ?1 AND user_id = ?2").bind(String(b.activity || ""), me, now()).run();   // first, so the automatic switch can't put it straight back
      const s = await env.DB.prepare("SELECT id FROM community_shares WHERE activity_id = ? AND user_id = ? AND hidden = 0").bind(String(b.activity || ""), me).first();
      if (s) await env.DB.batch(["community_comments WHERE share_id", "community_kudos WHERE share_id", "community_share_clubs WHERE share_id", "community_shares WHERE id"].map(t => env.DB.prepare("DELETE FROM " + t + " = ?").bind(s.id)));
      return {ok: true};
    }
    if (M === "POST" && at === "/kudos"){
      await limitBurst(env, "comm-k:" + me);
      const s = await seeShare(env, me, b.sid); if (s.uid === me) throw bad(400, "That's your own workout.");
      await (b.on === false ? env.DB.prepare("DELETE FROM community_kudos WHERE share_id = ? AND user_id = ?").bind(s.sid, me) : env.DB.prepare("INSERT OR IGNORE INTO community_kudos (share_id, user_id, created) VALUES (?, ?, ?)").bind(s.sid, me, now())).run();
      if (b.on !== false) await later(ctx, ping(env, s.uid, "kudos", me, s.sid));   // goes out with the others, 15 minutes later
      return {kudos: await env.DB.prepare("SELECT COUNT(*) AS n FROM community_kudos WHERE share_id = ?").bind(s.sid).first("n"), you: b.on !== false};
    }
    if (M === "POST" && at === "/club-remove"){
      const c = await isClub(env, me, b.club); if (c.owner_id !== me) throw bad(403, "Only the person who made the club can remove someone.");
      const id = await byRef(env, c.id, String(b.ref || "")); if (id === me) throw bad(400, "Leave the club instead.");
      const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), x => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x % 32]).join("");
      await env.DB.batch([env.DB.prepare("DELETE FROM crew_members WHERE crew_id = ? AND user_id = ?").bind(c.id, id), env.DB.prepare("DELETE FROM community_going WHERE crew_id = ? AND user_id = ?").bind(c.id, id), leftClub(env, c.id, id), env.DB.prepare("UPDATE crews SET code = ? WHERE id = ?").bind(code, c.id)]);   // the old invite stops working
      return {ok: true, code};
    }
    throw bad(404, "Not found.");
  }

  /* the owner's review list: what was reported, as other members see it. Nothing private is added to it. */
  async function admin(req, env, M, user){
    if (user.id !== await ownerId(env)) throw bad(403, "Not allowed.");
    if (M === "GET") return {reports: await all(env.DB.prepare("SELECT r.id, r.reason, r.created, CASE WHEN r.crew_id IS NOT NULL AND r.target_id IS NOT NULL THEN 'member' WHEN r.crew_id IS NOT NULL THEN 'club' WHEN r.share_id IS NOT NULL THEN 'workout' WHEN r.photo_id IS NOT NULL THEN 'photo' WHEN r.comment_id IS NOT NULL THEN 'comment' ELSE 'profile' END AS kind, p.name, p.handle, p.status AS profile, (SELECT data FROM community_photos ph WHERE ph.id = r.photo_id) AS photo, r.quote, a.title, s.hidden, c.name AS club, CASE WHEN r.target_id IS NULL THEN c.about END AS about, CASE WHEN r.target_id IS NULL THEN c.meet_place END AS place, (SELECT nickname FROM crew_members m WHERE m.crew_id = r.crew_id AND m.user_id = r.target_id) AS nickname FROM community_reports r LEFT JOIN community_profiles p ON p.user_id = r.target_id LEFT JOIN community_shares s ON s.id = r.share_id LEFT JOIN activities a ON a.id = s.activity_id AND " + SOURCE_OK + " LEFT JOIN crews c ON c.id = r.crew_id WHERE r.status = 'open' ORDER BY r.created LIMIT 100"))};
    const b = await body(req) || {}, r = await env.DB.prepare("SELECT * FROM community_reports WHERE id = ? AND status = 'open'").bind(String(b.id || "")).first();
    if (!r) throw bad(404, "Not found.");
    const done = {dismiss: "dismissed", remove: "removed", suspend: "suspended"}[b.do], ops = []; if (!done) throw bad(400, "Bad request.");
    const club = r.crew_id && !r.target_id ? await env.DB.prepare("SELECT owner_id FROM crews WHERE id = ?").bind(r.crew_id).first() : null;
    const who = r.target_id || (club && club.owner_id);   // a reported club: suspending is about the person who runs it
    if (b.do === "suspend" && (!who || who === user.id)) throw bad(400, "Bad request.");
    if (r.share_id) ops.push(env.DB.prepare("UPDATE community_shares SET hidden = ? WHERE id = ?").bind(b.do === "dismiss" ? 0 : 1, r.share_id));
    // everything its owner wrote goes, the club and its members stay
    if (b.do !== "dismiss" && club) ops.push(env.DB.prepare("UPDATE crews SET name = 'Club', about = NULL, meet_day = NULL, meet_time = NULL, meet_place = NULL, meet_tz = NULL, meet_skip = NULL WHERE id = ?").bind(r.crew_id), env.DB.prepare("DELETE FROM community_going WHERE crew_id = ?").bind(r.crew_id));
    if (b.do === "remove" && r.crew_id && r.target_id) ops.push(env.DB.prepare("UPDATE crew_members SET nickname = 'Member' WHERE crew_id = ? AND user_id = ?").bind(r.crew_id, r.target_id));
    // kept: back on show. Taken down (or the member suspended): the picture itself is deleted. A photo they already removed or changed is left alone
    if (r.photo_id) ops.push(b.do === "dismiss" ? env.DB.prepare("UPDATE community_photos SET held = 0 WHERE user_id = ?").bind(r.target_id) : env.DB.prepare("UPDATE community_photos SET id = NULL, data = NULL, held = 0, removed = removed + 1 WHERE user_id = ?").bind(r.target_id));
    if (r.comment_id) ops.push(b.do === "dismiss" ? env.DB.prepare("UPDATE community_comments SET hidden = 0 WHERE id = ?").bind(r.comment_id) : env.DB.prepare("DELETE FROM community_comments WHERE id = ?").bind(r.comment_id));
    if (b.do === "remove" && r.target_id && !r.share_id && !r.photo_id && !r.comment_id) ops.push(env.DB.prepare("UPDATE community_profiles SET name = 'Athlete' WHERE user_id = ?").bind(r.target_id));
    // suspended: no profile (a blank row marks someone who never had one) and out of every club, as if they had left
    if (b.do === "suspend") ops.push(env.DB.prepare("INSERT INTO community_profiles (user_id, handle, handle_key, name, status, salt, created) VALUES (?1, ?2, ?2, 'Athlete', 'suspended', ?3, ?4) ON CONFLICT (user_id) DO UPDATE SET status = 'suspended'").bind(who, "-" + rand(8), rand(16), now()),
      env.DB.prepare("DELETE FROM community_share_clubs WHERE share_id IN (SELECT id FROM community_shares WHERE user_id = ?)").bind(who), env.DB.prepare("DELETE FROM community_going WHERE user_id = ?").bind(who), env.DB.prepare("DELETE FROM crew_members WHERE user_id = ?").bind(who),
      env.DB.prepare("DELETE FROM crews WHERE owner_id = ? AND id NOT IN (SELECT crew_id FROM crew_members)").bind(who), env.DB.prepare("UPDATE crews SET owner_id = (SELECT user_id FROM crew_members m WHERE m.crew_id = crews.id ORDER BY joined LIMIT 1) WHERE owner_id = ?").bind(who));
    ops.push(env.DB.prepare("UPDATE community_reports SET status = ?, quote = NULL WHERE status = 'open' AND target_id IS ? AND share_id IS ? AND crew_id IS ? AND photo_id IS ? AND comment_id IS ?").bind(done, r.target_id, r.share_id, r.crew_id, r.photo_id, r.comment_id));
    await env.DB.batch(ops); await logEvent(env, "community_report", true, done); return {ok: true};
  }
  /* someone joined a club: its owner hears about it */
  const joined = (env, ctx, crew, id) => later(ctx, (async () => { const c = await env.DB.prepare("SELECT owner_id FROM crews WHERE id = ?").bind(crew).first(); if (c && c.owner_id !== id && env.COMMUNITY_OFF !== "1"){ await ping(env, c.owner_id, "club", id, crew); await flush(env, c.owner_id); } })());
  /* every 15 minutes: kudos that waited long enough, and whatever quiet hours held back */
  const sendDue = async env => { if (env.COMMUNITY_OFF === "1") return; await X.remind(env).catch(e => console.log("club reminder", e && e.message)); for (const r of await all(env.DB.prepare("SELECT DISTINCT user_id FROM community_pings WHERE sent IS NULL ORDER BY created LIMIT 60"))) await flush(env, r.user_id, true).catch(e => console.log("community ping", e && e.message)); };
  const leftClub = (env, crew, id) => env.DB.prepare("DELETE FROM community_share_clubs WHERE crew_id = ? AND share_id IN (SELECT id FROM community_shares WHERE user_id = ?)").bind(crew, id);
  /* a suspended member can't start or join a club */
  const clubOk = async (env, id) => { const p = await mine(env, id); if (p && p.status === "suspended") throw bad(403, SUSPENDED); };
  return {route, bell, admin, leftClub, joined, sendDue, clubOk,
    peek: async (env, code) => { if (env.COMMUNITY_OFF === "1") throw bad(404, "Not found."); return X.peek(env, code); },
    nameOk: t => !badWords(t, nickKey) && !reservedName(t, nickKey),
    /* everything about a member, for account deletion (no foreign key is relied on) */
    forget: (env, id) => [...wipe(env, id), env.DB.prepare("DELETE FROM community_going WHERE user_id = ?").bind(id), env.DB.prepare("DELETE FROM community_pings WHERE user_id = ?1 OR from_id = ?1").bind(id), env.DB.prepare("DELETE FROM community_photos WHERE user_id = ?").bind(id), env.DB.prepare("DELETE FROM community_blocks WHERE user_id = ?1 OR blocked_id = ?1").bind(id), env.DB.prepare("DELETE FROM community_reports WHERE target_id = ?").bind(id), env.DB.prepare("UPDATE community_reports SET reporter_id = NULL WHERE reporter_id = ?").bind(id), env.DB.prepare("DELETE FROM community_profiles WHERE user_id = ?").bind(id)],
    /* a watch's own copy replaced another copy of the same workout: what was shared stays shared, what was kept private stays private. Never stops a sync. */
    move: (env, userId, oldId, source, ext) => Promise.all(["community_shares", "community_private"].map(t => env.DB.prepare("UPDATE OR IGNORE " + t + " SET activity_id = (SELECT id FROM activities WHERE user_id = ?1 AND source = ?2 AND ext_id = ?3) WHERE activity_id = ?4 AND user_id = ?1 AND EXISTS (SELECT 1 FROM activities WHERE user_id = ?1 AND source = ?2 AND ext_id = ?3)").bind(userId, source, ext, oldId).run())).catch(() => {}),
    /* shares whose workout is gone (they are already invisible: every read joins the workout) */
    newOwner: (env, to, from, crew) => env.COMMUNITY_OFF === "1" ? Promise.resolve() : ping(env, to, "owner", from, crew),
    tidy: env => env.DB.batch([...X.tidy(env), env.DB.prepare("DELETE FROM community_pings WHERE created < ?").bind(new Date(Date.now() - 60 * 864e5).toISOString()), env.DB.prepare("DELETE FROM community_shares WHERE activity_id NOT IN (SELECT id FROM activities)"), env.DB.prepare("DELETE FROM community_private WHERE activity_id NOT IN (SELECT id FROM activities)"), env.DB.prepare("DELETE FROM community_comments WHERE share_id NOT IN (SELECT id FROM community_shares)"), env.DB.prepare("DELETE FROM community_kudos WHERE share_id NOT IN (SELECT id FROM community_shares)"), env.DB.prepare("DELETE FROM community_share_clubs WHERE share_id NOT IN (SELECT id FROM community_shares)")])};
}
