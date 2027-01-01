/* The first time the iPhone app is opened on a phone (Boss, Jan 1, 2027: "i just want to know when someone downloads an app" and "it would be good
   to know if people do download it and never sign up"). Apple tells nobody about a single download, only a total the next day, so the first open
   is the earliest sign of one. It needs no app update: the app already says when a signed-out person reaches a start screen (POST /api/guest-step).
   Which phones were seen is kept on the phone, not here: our answer leaves it a note (a cookie) with the quarter hour of its first open, and after
   a sign-up or log-in the note says "done". Every phone in that quarter hour gets the same note, so it can't tell two apart. We keep numbers only.
   One alert per person (Boss, Jan 1: his alerts shouldn't overlap): an open waits 15 to 30 minutes before it is told. Someone who signs up in that
   time is taken off and only sends the sign-up alert; the cron tells the rest together. Someone who logs in stays on: no other alert speaks of them.
   Counted wrongly: someone who deletes the app and gets it again is a first open again; a phone whose owner has an account shows under logins.
   tests/first_open.mjs */
import { isAppRequest } from "./hq_launch.mjs";

const NOTE = "ms_app", DAY = 864e5, AGE = 400 * 86400;
export const QUARTER = 9e5, quarterOf = t => Math.floor(t / QUARTER);
export const appleDay = t => new Date(t).toLocaleDateString("en-CA", {timeZone: "America/Los_Angeles"});
const note = req => { const m = /(?:^|;\s*)ms_app=(done|\d{7})(?:;|$)/.exec(req.headers.get("Cookie") || ""); return m ? m[1] : null; };
const leave = v => NOTE + "=" + v + "; Max-Age=" + AGE + "; Path=/; Secure; HttpOnly; SameSite=Lax";
const DOORS = new Set(["/api/signup", "/api/login", "/api/login/2fa", "/api/auth/google", "/api/auth/apple", "/api/password/reset"]);

export const firstOpenText = (n, d) => ({title: n === 1 ? "New iPhone app download" : n + " new iPhone app downloads",
  body: "Today: " + d.opens + " new, " + d.signups + " signed up" + (d.logins ? ", " + d.logins + " already member" + (d.logins === 1 ? "" : "s") : "") + "."});

/** After a route answered well: the note to leave on the phone, or null. Never throws: a count never breaks an answer. */
export async function firstOpen(req, env, path, out, nowMs = Date.now()){
  try {
    if (!isAppRequest(req) || req.method === "GET" || !out || out instanceof Response) return null;
    const had = note(req); if (had === "done") return null;
    if (path === "/api/guest-step"){
      if (had || !out.counted) return null;
      const q = quarterOf(nowMs);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO iphone_first_opens (day, opens) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET opens = opens + 1").bind(appleDay(nowMs)),
        env.DB.prepare("INSERT INTO iphone_opens_untold (quarter, n) VALUES (?, 1) ON CONFLICT(quarter) DO UPDATE SET n = n + 1").bind(q)]);
      return leave(q);
    }
    if (DOORS.has(path)){
      if (!out.token) return null;   // the code step of a log-in comes next
      const at = had * QUARTER, joined = path === "/api/signup" || out.created;
      // counted on the day that phone first opened the app, so a day's "signed up" is never more than its opens
      if (had && nowMs - at < 60 * DAY){
        await env.DB.prepare("UPDATE iphone_first_opens SET " + (joined ? "signups = signups + 1" : "logins = logins + 1") + " WHERE day = ?").bind(appleDay(at)).run();
        if (joined) await env.DB.prepare("UPDATE iphone_opens_untold SET n = n - 1 WHERE quarter = ? AND n > 0").bind(+had).run();   // already told: no row, nothing changes
      }
      return leave("done");
    }
    // a member's phone from before this existed: it's known, so logging out later is never a first open
    return req.headers.get("Authorization") ? leave("done") : null;
  } catch(e){ console.log("first open", e && e.message); return null; }
}

/** Every 15 minutes, from the cron: the opens that had their time to sign up, as one alert, or null. Each is told once. */
export async function untoldOpens(env, nowMs = Date.now()){
  const r = await env.DB.prepare("DELETE FROM iphone_opens_untold WHERE quarter < ? RETURNING n").bind(quarterOf(nowMs) - 1).all();
  const n = (r.results || []).reduce((t, x) => t + x.n, 0); if (!n) return null;
  const d = await env.DB.prepare("SELECT opens, signups, logins FROM iphone_first_opens WHERE day = ?").bind(appleDay(nowMs)).first();
  return firstOpenText(n, d || {opens: 0, signups: 0, logins: 0});
}
