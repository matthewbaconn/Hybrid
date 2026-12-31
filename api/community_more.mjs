/* Community, part two (Dec 21, 2026; Matthew: "lets do 1 and 2, add them to build 11", "yes to all three"): Train together, Same race,
   friend and club links, and a club's weekly meetup. Used only by api/community.mjs. The same rules hold here:
   - Train together sends the day, the kind of workout, the distance and the time and place the member typed. Never a plan, pace or title.
   - Same race shows only when BOTH turned it on and it is the same race; a friend in another race sees nothing. The name shown is
     the viewer's own race name, so nothing the other person typed is ever shown.
   - Before joining, a club's page has its name, description, size and meeting day and time. No member names, no place. */
const TRAIN = {easy: "Easy run", long: "Long run", workout: "Hard run", run: "Run", lift: "Strength", bike: "Ride", swim: "Swim", other: "Workout"};
const VERB = {lift: "to lift", bike: "to ride", swim: "to swim", other: "to train"};
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const CLUB_MAX = 500;
const LINK_DAYS = 14, LINK_USES = 20, ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => ABC[x % 32]).join("");
const okDay = d => /^\d{4}-\d\d-\d\d$/.test(d || "") && !isNaN(Date.parse(d + "T12:00:00Z")) && new Date(d + "T12:00:00Z").toISOString().slice(0, 10) === d;
const okTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || "");
const plus = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dow = d => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7;
const mondayOf = d => plus(d, -dow(d));
const clock = t => { const h = +t.slice(0, 2); return (h % 12 || 12) + ":" + t.slice(3) + (h < 12 ? " AM" : " PM"); };
const cut = (t, n) => { t = String(t || ""); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };
/* the same race: same day, same distance, and the same name once "2027", "marathon", "half" and the like are taken off */
export function raceKey(p){
  if (!p || !okDay(p.raceDate) || !p.raceName) return null;
  const raw = String(p.raceName).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, ""), word = raw.replace(/\b(20\d\d|the|marathon|half|race|run|5k|10k|50k)\b/g, " ").replace(/[^\p{L}\p{N}]/gu, "");
  return p.raceDate + "|" + p.goal + "|" + (word || raw.replace(/[^\p{L}\p{N}]/gu, ""));
}
/* the club's next meetup: this week's until two hours after it starts, then next week's */
export function nextMeet(c, L){
  if (c.meet_day == null || !okTime(c.meet_time)) return null;
  let d = plus(L.date, (c.meet_day - dow(L.date) + 7) % 7);
  if (d === L.date && +L.hm.slice(0, 2) * 60 + +L.hm.slice(3) > +c.meet_time.slice(0, 2) * 60 + +c.meet_time.slice(3) + 120) d = plus(d, 7);
  return {date: d, time: c.meet_time, day: c.meet_day, off: c.meet_skip === d};
}
/* two short lines each, WHOOP style */
export function morePush(kind, x){
  const url = "./#go=friends", first = (n, max) => { const w = String(n || "").trim().split(/\s+/)[0] || "Someone"; return w.length > max ? w.slice(0, max - 1) + "…" : w; };
  const when = x.date ? DAYS[dow(x.date)] + (x.time ? " at " + clock(x.time) : "") : "", what = (TRAIN[x.kind] || "Workout").toLowerCase();
  if (kind === "train") return {title: first(x.name, 13) + " invited you " + (VERB[x.kind] || "to run"), body: when + ", " + what + ".", url, tag: "tr-" + x.ref};
  if (kind === "trainyes") return {title: first(x.name, 14) + " is in", body: (TRAIN[x.kind] || "Workout") + ", " + when + ".", url, tag: "tr-" + x.ref};
  if (kind === "trainno") return {title: first(x.name, 14) + " can't make it", body: (TRAIN[x.kind] || "Workout") + ", " + when + ".", url, tag: "tr-" + x.ref};
  if (kind === "cheer") return {title: first(x.name, 14) + " is cheering you on", body: (x.days === 0 ? "Race day: " : x.days === 1 ? "1 day to " : x.days + " days to ") + cut(x.race, 60) + ".", url, tag: "ch-" + x.ref};
  if (kind === "joined") return {title: first(x.name, 12) + " joined from your link", body: "You're friends on Mileset now.", url, tag: "fj-" + x.ref};
  if (kind === "meet") return {title: "Club meetup tomorrow", body: cut(x.club, 40) + ", " + clock(x.time) + ".", url: "./#club=" + x.id, tag: "cm-" + x.ref};
  if (kind === "skip") return {title: "No club meetup this week", body: cut(x.club, 40) + " skips " + DAYS[dow(x.date)] + ".", url: "./#club=" + x.id, tag: "cm-" + x.ref};
  return null;
}
export const MORE_SOCIAL = {train: "n_train", trainyes: "n_train", trainno: "n_train", cheer: "n_kudos", joined: "n_fyes", meet: "n_club", skip: "n_club"};

export function more(H){
  const {bad, all, clean, okName, badText, mine, rel, byHandle, isClub, PHOTO, FRIENDS, FRIEND_IDS, NOT_BLOCKED, ping, flush, later, limit, limitBurst, rand, now, cleanText, settingsOf, localNow, friendCount, MAX_FRIENDS} = H;
  const today = async (env, id) => localNow((await settingsOf(env, id)).tz).date;
  const miOf = v => { const n = Number(v); return n > 0 && n < 300 ? Math.round(n * 10) / 10 : 0; };
  const text = (v, n, what) => { const t = cleanText(v, n); if (t && badText(t)) throw bad(400, "Change the words in " + what + "."); return t || null; };

  /* ---------- train together ---------- */
  const trains = async (env, me) => (await all(env.DB.prepare("SELECT t.*, p.name AS pname, p.handle, " + PHOTO("?1", "p.user_id") + " AS photo FROM community_trains t JOIN community_profiles p ON p.status = 'on' AND p.user_id = CASE WHEN t.from_id = ?1 THEN t.to_id ELSE t.from_id END " +
    "WHERE (t.from_id = ?1 OR (t.to_id = ?1 AND t.status != 'no')) AND t.status != 'off' AND t.date >= ?2 AND " + FRIENDS("?1", "p.user_id") + " AND " + NOT_BLOCKED("?1", "p.user_id") + " ORDER BY t.date, t.time LIMIT 60").bind(me, await today(env, me))))
    .map(t => ({id: t.id, mine: t.from_id === me, status: t.status, who: {name: clean(t.pname, "Athlete"), handle: t.handle, photo: t.photo || null}, date: t.date, time: t.time, place: clean(t.place, null), kind: t.kind, label: TRAIN[t.kind], mi: t.mi,
      ...(t.status === "yes" ? {their: {label: TRAIN[t.to_kind] || null, mi: t.to_mi}} : {})}));

  /* ---------- same race ---------- */
  const raceOf = async (env, id) => { const r = await env.DB.prepare("SELECT data FROM profiles WHERE user_id = ?").bind(id).first(); let p = null; try { p = r && JSON.parse(r.data); } catch(e){} return p && raceKey(p) ? {date: p.raceDate, name: cleanText(p.raceName, 60), key: raceKey(p)} : null; };
  const daysTo = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
  /* friends in my race; nobody unless I turned it on too */
  const racers = async (env, me, R, day) => {
    if (!R || R.date < day) return [];
    const wk = mondayOf(day), rows = await all(env.DB.prepare("SELECT p.user_id, p.name, p.handle, pr.data, " + PHOTO("?1", "p.user_id") + " AS photo, EXISTS (SELECT 1 FROM community_pings g WHERE g.user_id = p.user_id AND g.kind = 'cheer' AND g.from_id = ?1 AND g.ref = ?3) AS cheered FROM community_profiles p JOIN profiles pr ON pr.user_id = p.user_id " +
      "WHERE p.status = 'on' AND p.race = 1 AND json_valid(pr.data) AND json_extract(pr.data, '$.raceDate') = ?2 AND p.user_id IN " + FRIEND_IDS("?1") + " AND " + NOT_BLOCKED("?1", "p.user_id") + " ORDER BY p.name COLLATE NOCASE LIMIT 200").bind(me, R.date, wk));
    return rows.filter(r => { try { return raceKey(JSON.parse(r.data)) === R.key; } catch(e){ return false; } });
  };
  const raceView = async (env, me, p) => {
    const R = await raceOf(env, me), day = await today(env, me), on = !!p.race;
    if (!R || R.date < day) return {on, race: null, friends: []};
    return {on, race: {name: R.name, date: R.date, days: daysTo(day, R.date)}, friends: on ? (await racers(env, me, R, day)).map(r => ({name: clean(r.name, "Athlete"), handle: r.handle, photo: r.photo || null, cheered: !!r.cheered})) : []};
  };
  /* for a friend's profile: only when both are on and it's the same race */
  const sameRace = async (env, me, p, them) => { if (!p.race) return null; const R = await raceOf(env, me), day = await today(env, me), f = (await racers(env, me, R, day)).find(r => r.user_id === them); return f ? {name: R.name, days: daysTo(day, R.date), cheered: !!f.cheered} : null; };

  /* ---------- clubs ---------- */
  const goingN = (env, id, d) => env.DB.prepare("SELECT COUNT(*) AS n FROM community_going g JOIN crew_members m ON m.crew_id = g.crew_id AND m.user_id = g.user_id WHERE g.crew_id = ? AND g.date = ?").bind(id, d).first("n");
  const meetOf = async (env, c, me) => { const m = nextMeet(c, localNow(c.meet_tz || "UTC")); if (!m) return null;
    const [n, you] = await Promise.all([goingN(env, c.id, m.date), env.DB.prepare("SELECT 1 FROM community_going WHERE crew_id = ? AND user_id = ? AND date = ?").bind(c.id, me, m.date).first()]);
    return {...m, place: clean(c.meet_place, null), going: n, you: !!you}; };
  const own = async (env, me, id) => { const c = await isClub(env, me, id); if (c.owner_id !== me) throw bad(403, "Only the person who made the club can do that."); return c; };

  /* what a link shows before anyone joins: open to everyone, so it holds nothing private */
  async function peek(env, raw){
    const k = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (k.length === 6){
      const c = await env.DB.prepare("SELECT c.*, (SELECT COUNT(*) FROM crew_members WHERE crew_id = c.id) AS n FROM crews c WHERE c.code = ?").bind(k).first();
      if (c) return {kind: "club", code: k, name: clean(c.name, "Club"), about: clean(c.about, null), members: c.n, full: c.n >= CLUB_MAX, ...(c.meet_day != null ? {day: c.meet_day, time: c.meet_time} : {})};
    }
    if (k.length === 8){
      const p = await env.DB.prepare("SELECT p.name FROM community_links l JOIN community_profiles p ON p.user_id = l.user_id AND p.status = 'on' WHERE l.code = ? AND l.until > ? AND l.uses > 0").bind(k, now()).first();
      if (p) return {kind: "friend", code: k, name: clean(p.name, "Athlete")};
    }
    throw bad(404, "This link doesn't work anymore. Ask for a new one.");
  }

  /* routes that need a profile (p) unless listed in FREE */
  const FREE = ["/going", "/club-edit", "/club-meet", "/club-skip", "/club-link"];
  async function route(env, ctx, M, at, b, me, p){
    if (M === "POST" && at === "/going"){
      await limitBurst(env, "comm-g:" + me);
      const c = await isClub(env, me, b.club), m = nextMeet(c, localNow(c.meet_tz || "UTC")); if (!m || m.off || m.date !== b.date) throw bad(400, "That meetup changed. Open the club again.");
      await (b.on === false ? env.DB.prepare("DELETE FROM community_going WHERE crew_id = ? AND user_id = ? AND date = ?").bind(c.id, me, m.date) : env.DB.prepare("INSERT OR IGNORE INTO community_going (crew_id, user_id, date) VALUES (?, ?, ?)").bind(c.id, me, m.date)).run();
      return {meet: await meetOf(env, c, me)};
    }
    if (M === "POST" && at === "/club-edit"){
      await limitBurst(env, "comm-g:" + me);
      const c = await own(env, me, b.club), name = okName(b.name, 30, "a club name"), about = text(b.about, 140, "the description");
      await env.DB.prepare("UPDATE crews SET name = ?, about = ? WHERE id = ?").bind(name, about, c.id).run(); return {ok: true, name, about};
    }
    if (M === "POST" && at === "/club-meet"){
      await limitBurst(env, "comm-g:" + me);
      const c = await own(env, me, b.club);
      if (b.off === true) await env.DB.batch([env.DB.prepare("UPDATE crews SET meet_day = NULL, meet_time = NULL, meet_place = NULL, meet_skip = NULL WHERE id = ?").bind(c.id), env.DB.prepare("DELETE FROM community_going WHERE crew_id = ?").bind(c.id)]);
      else {
        if (!(Number.isInteger(b.day) && b.day >= 0 && b.day <= 6) || !okTime(b.time)) throw bad(400, "Pick a day and a time.");
        const place = text(b.place, 60, "the place"); if (!place) throw bad(400, "Add where you meet, so people know where to go.");
        const tz = (await settingsOf(env, me)).tz, ops = [env.DB.prepare("UPDATE crews SET meet_day = ?, meet_time = ?, meet_place = ?, meet_tz = ?, meet_skip = NULL WHERE id = ?").bind(b.day, b.time, place, tz, c.id)];
        if (c.meet_day !== b.day || c.meet_time !== b.time) ops.push(env.DB.prepare("DELETE FROM community_going WHERE crew_id = ?").bind(c.id));   // they said yes to another time
        await env.DB.batch(ops);
      }
      return {meet: await meetOf(env, await isClub(env, me, c.id), me)};
    }
    if (M === "POST" && at === "/club-skip"){
      await limitBurst(env, "comm-g:" + me);
      const c = await own(env, me, b.club), m = nextMeet(c, localNow(c.meet_tz || "UTC")); if (!m || m.date !== b.date) throw bad(400, "That meetup changed. Open the club again.");
      await env.DB.prepare("UPDATE crews SET meet_skip = ? WHERE id = ?").bind(b.skip === false ? null : m.date, c.id).run();
      if (b.skip !== false) await env.DB.prepare("INSERT OR IGNORE INTO community_pings (user_id, kind, from_id, ref, created) SELECT g.user_id, 'skip', ?1, ?2, ?3 FROM community_going g WHERE g.crew_id = ?4 AND g.date = ?5 AND g.user_id != ?1").bind(me, c.id + "|" + m.date, now(), c.id, m.date).run();
      return {meet: await meetOf(env, await isClub(env, me, c.id), me)};
    }
    if (M === "POST" && at === "/club-link"){ await limit(env, "comm-l:" + me); const c = await own(env, me, b.club), k = code(6); await env.DB.prepare("UPDATE crews SET code = ? WHERE id = ?").bind(k, c.id).run(); return {code: k}; }
    if (!p) return null;
    /* ---- */
    if (M === "POST" && at === "/link"){
      await limit(env, "comm-l:" + me);
      const old = await env.DB.prepare("SELECT code, until, uses FROM community_links WHERE user_id = ?").bind(me).first();
      if (old && b.new !== true && old.uses > 3 && Date.parse(old.until) - Date.now() > 3 * 864e5) return {code: old.code, until: old.until};
      const k = code(8), until = new Date(Date.now() + LINK_DAYS * 864e5).toISOString();
      await env.DB.prepare("INSERT INTO community_links (user_id, code, until, uses) VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET code = excluded.code, until = excluded.until, uses = excluded.uses").bind(me, k, until, LINK_USES).run();
      return {code: k, until};
    }
    if (M === "POST" && at === "/use-link"){
      await limit(env, "comm-u:" + me);
      const gone = () => bad(404, "This link doesn't work anymore. Ask for a new one."), k = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const l = k.length === 8 ? await env.DB.prepare("SELECT l.user_id, p.name, p.handle FROM community_links l JOIN community_profiles p ON p.user_id = l.user_id AND p.status = 'on' WHERE l.code = ?2 AND l.until > ?3 AND l.uses > 0 AND " + NOT_BLOCKED("?1", "p.user_id")).bind(me, k, now()).first() : null;
      if (!l) throw gone(); if (l.user_id === me) throw bad(400, "That's your own link. Send it to a friend.");
      const who = {name: clean(l.name, "Athlete"), handle: l.handle};
      if (await rel(env, me, l.user_id) === "friends") return {friend: who, rel: "friends"};
      if (await friendCount(env, me) >= MAX_FRIENDS || await friendCount(env, l.user_id) >= MAX_FRIENDS) throw bad(400, "That friends list is full.");
      const took = await env.DB.prepare("UPDATE community_links SET uses = uses - 1 WHERE user_id = ? AND code = ? AND uses > 0").bind(l.user_id, k).run(); if (!took.meta.changes) throw gone();
      await env.DB.batch([env.DB.prepare("DELETE FROM community_friends WHERE from_id = ? AND to_id = ?").bind(l.user_id, me), env.DB.prepare("INSERT INTO community_friends (from_id, to_id, status, created) VALUES (?, ?, 'accepted', ?) ON CONFLICT (from_id, to_id) DO UPDATE SET status = 'accepted'").bind(me, l.user_id, now())]);
      await later(ctx, ping(env, l.user_id, "joined", me).then(() => flush(env, l.user_id)));
      return {friend: who, rel: "friends"};
    }
    if (M === "GET" && at === "/train") return {trains: await trains(env, me)};
    if (M === "POST" && at === "/train"){
      await limitBurst(env, "comm-t:" + me);
      const to = (await byHandle(env, me, b.handle)).user_id; if (await rel(env, me, to) !== "friends") throw bad(400, "You can only invite friends.");
      const day = await today(env, me); if (!okDay(b.date) || b.date < day || b.date > plus(day, 120)) throw bad(400, "Pick a workout that's coming up.");
      const time = b.time ? (okTime(b.time) ? b.time : null) : null, place = text(b.place, 60, "the place"), kind = Object.prototype.hasOwnProperty.call(TRAIN, String(b.kind)) ? b.kind : "other", mi = miOf(b.mi);
      const old = await env.DB.prepare("SELECT id, status FROM community_trains WHERE from_id = ? AND to_id = ? AND date = ? AND kind = ?").bind(me, to, b.date, kind).first();
      if (old && old.status === "yes") throw bad(400, "You're already doing this one together. Cancel it first to change it.");
      if (old && old.status === "no") throw bad(400, "They can't make it that day.");
      if (old && old.status === "pending") await env.DB.prepare("UPDATE community_trains SET time = ?, place = ?, mi = ? WHERE id = ?").bind(time, place, mi, old.id).run();
      else {
        if ((await env.DB.prepare("SELECT COUNT(*) AS n FROM community_trains WHERE from_id = ? AND status = 'pending' AND date >= ?").bind(me, day).first("n")) >= 20) throw bad(400, "You have a lot of invites waiting. Give people time to answer.");
        const id = rand(8); await env.DB.batch([env.DB.prepare("DELETE FROM community_trains WHERE from_id = ? AND to_id = ? AND date = ? AND kind = ? AND status = 'off'").bind(me, to, b.date, kind),
          env.DB.prepare("INSERT INTO community_trains (id, from_id, to_id, date, time, place, kind, mi, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, me, to, b.date, time, place, kind, mi, now())]);
        await later(ctx, ping(env, to, "train", me, id).then(() => flush(env, to)));
      }
      return {trains: await trains(env, me)};
    }
    if (M === "POST" && at === "/train-answer"){   // {id, yes, kind, mi}: what your own plan says that day goes back only with a yes
      await limitBurst(env, "comm-t:" + me);
      const t = await env.DB.prepare("SELECT * FROM community_trains WHERE id = ? AND to_id = ? AND status IN ('pending', 'yes')").bind(String(b.id || ""), me).first();
      if (!t || await rel(env, me, t.from_id) !== "friends") throw bad(404, "That invite was taken back.");
      await env.DB.prepare("UPDATE community_trains SET status = ?, to_kind = ?, to_mi = ? WHERE id = ?").bind(b.yes === true ? "yes" : "no", b.yes === true && Object.prototype.hasOwnProperty.call(TRAIN, String(b.kind)) ? b.kind : null, b.yes === true ? miOf(b.mi) : 0, t.id).run();
      if (b.yes === true ? t.status !== "yes" : true) await later(ctx, ping(env, t.from_id, b.yes === true ? "trainyes" : "trainno", me, t.id).then(() => flush(env, t.from_id)));
      return {trains: await trains(env, me)};
    }
    if (M === "POST" && at === "/train-cancel"){
      const t = await env.DB.prepare("SELECT * FROM community_trains WHERE id = ? AND from_id = ? AND status != 'off'").bind(String(b.id || ""), me).first();
      if (t){ await env.DB.prepare("UPDATE community_trains SET status = 'off' WHERE id = ?").bind(t.id).run(); if (t.status === "yes") await later(ctx, ping(env, t.to_id, "trainno", me, t.id).then(() => flush(env, t.to_id))); }
      return {trains: await trains(env, me)};
    }
    if (M === "GET" && at === "/race") return raceView(env, me, p);
    if (M === "POST" && at === "/race"){ await env.DB.prepare("UPDATE community_profiles SET race = ? WHERE user_id = ?").bind(b.on === true ? 1 : 0, me).run(); return raceView(env, me, {...p, race: b.on === true ? 1 : 0}); }
    if (M === "POST" && at === "/cheer"){   // one a week for each friend, so it stays a cheer
      await limitBurst(env, "comm-t:" + me);
      const them = (await byHandle(env, me, b.handle)).user_id, r = await sameRace(env, me, p, them); if (!r) throw bad(404, "You're not in the same race anymore.");
      if (!r.cheered) await later(ctx, ping(env, them, "cheer", me, mondayOf(await today(env, me))).then(() => flush(env, them)));
      return {cheered: true};
    }
    return null;
  }

  /* one waiting notification into words, or null when it's no longer true. name = the other person (already checked: profile on, not blocked) */
  async function message(env, id, r, name){
    const ref = String(r.ref || "").replace(/[^a-z0-9]/gi, "").slice(0, 20) || r.kind;
    if (r.kind === "train" || r.kind === "trainyes" || r.kind === "trainno"){
      const t = await env.DB.prepare("SELECT * FROM community_trains WHERE id = ?").bind(r.ref).first(), want = {train: ["pending"], trainyes: ["yes"], trainno: ["no", "off"]}[r.kind];
      if (!t || !want.includes(t.status) || t.date < await today(env, id) || await rel(env, id, r.from_id) !== "friends") return null;
      return morePush(r.kind, {name, date: t.date, time: t.time, kind: t.kind, ref: t.id.slice(0, 8)});
    }
    if (r.kind === "cheer"){ const p = await mine(env, id), s = p && await sameRace(env, id, p, r.from_id); return s ? morePush("cheer", {name, race: s.name, days: s.days, ref}) : null; }
    if (r.kind === "joined") return await rel(env, id, r.from_id) === "friends" ? morePush("joined", {name, ref: "link"}) : null;
    return null;
  }
  /* meetup reminders and "no meetup this week": only for people who said they're going */
  async function meetMessage(env, id, r){
    const [crew, date] = String(r.ref).split("|"), c = await env.DB.prepare("SELECT c.* FROM crews c JOIN crew_members m ON m.crew_id = c.id AND m.user_id = ? WHERE c.id = ?").bind(id, crew).first(); if (!c) return null;
    const m = nextMeet(c, localNow(c.meet_tz || "UTC")); if (!m || m.date !== date || m.off !== (r.kind === "skip")) return null;
    if (r.kind === "meet" && localNow(c.meet_tz || "UTC").date !== plus(date, -1)) return null;   // held overnight: "tomorrow" isn't true anymore
    return morePush(r.kind, {club: clean(c.name, "Your club"), time: m.time, date, id: crew, ref: crew.slice(0, 8)});
  }
  /* cron: from 6 pm the evening before, everyone who's going goes on the waiting list once (the list sends a few at a time) */
  async function remind(env){
    for (const c of await all(env.DB.prepare("SELECT * FROM crews WHERE meet_day IS NOT NULL"))){
      const L = localNow(c.meet_tz || "UTC"); if (L.hm < "18:00" || L.hm >= "22:00") continue;
      const d = plus(L.date, 1); if (dow(d) !== c.meet_day || c.meet_skip === d) continue;
      await env.DB.prepare("INSERT OR IGNORE INTO community_pings (user_id, kind, from_id, ref, created) SELECT g.user_id, 'meet', ?1, ?2, ?3 FROM community_going g JOIN crew_members m ON m.crew_id = g.crew_id AND m.user_id = g.user_id WHERE g.crew_id = ?4 AND g.date = ?5").bind(c.owner_id, c.id + "|" + d, now(), c.id, d).run();
    }
  }
  const wipe = (env, id) => [env.DB.prepare("DELETE FROM community_trains WHERE from_id = ?1 OR to_id = ?1").bind(id), env.DB.prepare("DELETE FROM community_links WHERE user_id = ?").bind(id)];
  const tidy = env => { const old = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10); return [env.DB.prepare("DELETE FROM community_trains WHERE date < ?").bind(old), env.DB.prepare("DELETE FROM community_going WHERE date < ?").bind(old), env.DB.prepare("DELETE FROM community_links WHERE until < ?").bind(now())]; };
  return {FREE, route, peek, message, meetMessage, meetOf, sameRace, remind, wipe, tidy};
}
