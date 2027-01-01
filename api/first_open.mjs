/* The first time the iPhone app is opened on a phone (Boss, Jan 1, 2027: "i just want to know when someone downloads an app" and "it would be good
   to know if people do download it and never sign up"). Apple tells nobody about a single download, only a total the next day, so the first open
   is the earliest sign of one. It needs no app update: the app already says when a signed-out person reaches a start screen (POST /api/guest-step).
   Which phones were seen is kept on the phone, not here: our answer leaves it a note (a cookie) saying the day of its first open, and after a
   sign-up or log-in the note says "done". The note is the same for every phone that day, so it can't tell two apart. We keep numbers per day.
   Counted wrongly: someone who deletes the app and gets it again is a first open again; a phone whose owner has an account shows under logins.
   tests/first_open.mjs */
import { isAppRequest } from "./hq_launch.mjs";

const NOTE = "ms_app", DAY = 864e5, AGE = 400 * 86400;
export const PUSHES = 100;   // a day; the count goes on past it, so a made-up flood can't fill Boss's phone
export const appleDay = t => new Date(t).toLocaleDateString("en-CA", {timeZone: "America/Los_Angeles"});
const note = req => { const m = /(?:^|;\s*)ms_app=(done|\d{4}-\d\d-\d\d)(?:;|$)/.exec(req.headers.get("Cookie") || ""); return m ? m[1] : null; };
const leave = v => NOTE + "=" + v + "; Max-Age=" + AGE + "; Path=/; Secure; HttpOnly; SameSite=Lax";
const DOORS = new Set(["/api/signup", "/api/login", "/api/login/2fa", "/api/auth/google", "/api/auth/apple", "/api/password/reset"]);

export function firstOpenText(opens, signups, at){
  const time = new Date(at).toLocaleString("en-US", {timeZone: "America/New_York", hour: "numeric", minute: "2-digit"}).replace(/\u202f/g, " ");
  return {title: "New iPhone app download", body: time + " · first open. Today: " + opens + " new, " + signups + " signed up."};
}

/** After a route answered well: the note to leave on the phone, or null. `tell` sends Boss's notification. Never throws: a count never breaks an answer. */
export async function firstOpen(req, env, path, out, tell, nowMs = Date.now()){
  try {
    if (!isAppRequest(req) || req.method === "GET" || !out || out instanceof Response) return null;
    const had = note(req); if (had === "done") return null;
    if (path === "/api/guest-step"){
      if (had || !out.counted) return null;
      const day = appleDay(nowMs);
      const r = await env.DB.prepare("INSERT INTO iphone_first_opens (day, opens) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET opens = opens + 1 RETURNING opens, signups").bind(day).first();
      if (r.opens <= PUSHES) tell(firstOpenText(r.opens, r.signups, nowMs));
      return leave(day);
    }
    if (DOORS.has(path)){
      if (!out.token) return null;   // the code step of a log-in comes next
      // counted on the day that phone first opened the app, so a day's "signed up" is never more than its opens
      if (had && nowMs - Date.parse(had) < 60 * DAY) await env.DB.prepare("UPDATE iphone_first_opens SET " + (path === "/api/signup" || out.created ? "signups = signups + 1" : "logins = logins + 1") + " WHERE day = ?").bind(had).run();
      return leave("done");
    }
    // a member's phone from before this existed: it's known, so logging out later is never a first open
    return req.headers.get("Authorization") ? leave("done") : null;
  } catch(e){ console.log("first open", e && e.message); return null; }
}
