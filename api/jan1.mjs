// Midnight on January 1, 2027, New York time (Matthew, Dec 31, 2026: "i want everything to go out at 1AM", his time zone): the finished new web app and its
// features reach every member by the clock, together with the new logo (logo_switch.mjs), so nothing has to be released at midnight.
//
//   app       /jan1/ holds the new web app (index.html, plan.js, sw.js and what they need). From JAN1 the Worker hands those out on the app's addresses in
//             place of the old ones. Before it, nobody is sent there. The website and HQ are never touched. Make the folder: node tools/jan1_build.mjs <commit>
//   features  build13.mjs opens the names in JAN1_OPEN (wrangler.toml) from the same moment. "" there: nothing changes at midnight.
//   closing   a row in `switches`, read at most every 30 seconds and only after JAN1, puts yesterday's app and closed features back within a minute, with no
//             release:  INSERT OR REPLACE INTO switches (name, value, at) VALUES ('jan1', 'off', datetime('now'))   ('on' opens it again)
//             If the row can't be read, things stay as they are. Members' plans, workouts and food are never touched by either.
//
// This is scaffolding: Hybrid #877 puts the same app at its normal place and takes this file, /jan1/ and the logo switch away. Tests: tests/jan1.mjs
import { LOGO_START } from "./logo_switch.mjs";
export const JAN1 = LOGO_START, READ_MS = 30e3, WAIT_MS = 1500;
export const JAN1_FILES = new Set(["/index.html", "/plan.js", "/share.js", "/share_looks.js", "/sw.js", "/units.js", "/vendor/share/look-name.woff2", "/vendor/share/look-text.woff2"]);

let off = false, at = 0;
/** Reads the closing row, only after midnight and at most every 30 seconds. Never throws, never waits longer than WAIT_MS. */
export async function jan1Read(env, now = Date.now()){
  if (now < JAN1 || !env || !env.JAN1_OPEN || now - at < READ_MS && now >= at) return;
  at = now; let timer;
  try {
    const row = await Promise.race([env.DB.prepare("SELECT value FROM switches WHERE name = 'jan1'").first(), new Promise((_, no) => { timer = setTimeout(() => no(new Error("slow")), WAIT_MS); })]);
    off = !!row && row.value === "off";
  } catch(e){ /* keep the last answer */ } finally { clearTimeout(timer); }
}
export const jan1On = (env, now = Date.now()) => now >= JAN1 && !off && !!(env && env.JAN1_OPEN);
/** Where a file of the web app is read from. "/" and /index.html are the app's page (an open tab asks for the second one to see if there's a newer version). */
export function jan1Path(path, env, now){
  if (!jan1On(env, now)) return null;
  return path === "/" || path === "/index.html" ? "/jan1/" : JAN1_FILES.has(path) ? "/jan1" + path : null;
}
export const jan1Reset = () => { off = false; at = 0; };   // tests only
