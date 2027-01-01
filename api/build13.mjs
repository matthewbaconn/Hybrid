/* Build 13 preview list (Dec 23, 2026). Matthew: new Build 13 features stay off for members, on the web and in the beta, until Apple
   approves Build 13. Until then only two accounts have them: Apple's review account (not_members, why = 'review') and Matthew's own.
   This only reads not_members, it never writes to it, so no member count changes. How to use it: docs/build13-preview.md.
   - Add a feature: put its name in BUILD13, ask B13.ok(env, userId, "name") on the server, read me.features.name in the app.
   - Release: BUILD13_OPEN in wrangler.toml. "all" opens every feature except NOT_ALL, "autoshare" just that one. Missing or empty: all stay off. */
import { jan1On } from "./jan1.mjs";   // from midnight on January 1, 2027 the names in JAN1_OPEN are open too
export const BUILD13 = ["autoshare", "raceplan", "effort", "nextmeal", "weekreview", "simple", "classes", "weekswap", "dragday", "eatplan", "longdays", "weekmix", "tabtips", "calmstart", "widget", "overlays", "whyrep", "livescan", "hardnext", "hardgarmin", "setorder", "liftgap", "friendmap", "eachset", "hrpace", "offplan", "moveone", "countday", "plyo", "ride3", "clean", "depth", "nav", "nowatch", "connectask", "easyplan", "fasting", "weekrow", "applebar"];
// Opened only when BUILD13_OPEN names it: not by "all", and not for the two early accounts. both are named since January 1, 2027
// `connectask`: also needs CONNECT_FROM (the release day), so it is opened on purpose, with that date, never by "all"
export const BY_NAME = ["hardgarmin", "connectask"], REST = BUILD13.filter(k => !BY_NAME.includes(k));
// Open for every member since January 1, 2027, by name (Matthew, Dec 30: "everything should go live, including all of that, with build 13").
// This list holds nobody back: it only keeps the shortcut "all" from opening these four, so each stays a choice made by name.
export const GARMIN_WAIT = ["depth", "friendmap", "nav", "hrpace"], NOT_ALL = [...BY_NAME, ...GARMIN_WAIT, "weekrow", "applebar"];   // weekrow: the week row on Today (Jan 1). It waits for the iPhone build that carries it, so "all" skips it; the two early accounts have it. applebar: Apple's own tab bar in the iPhone app (iOS 26); taking its name out of BUILD13_OPEN brings our own bar back
// nowatch: day one without a watch. connectask: one reminder to connect, a week in; off for everyone, early accounts too, until its name is in BUILD13_OPEN, and it also needs CONNECT_FROM
export const build13 = ({ownerId}) => {
  const open = (env, k) => { if (!BUILD13.includes(k)) throw new Error("Not on the Build 13 list: " + k);   // a typo must not switch a feature on
    const o = String(env.BUILD13_OPEN || "").split(",").map(x => x.trim()); return o.includes(k) || (jan1On(env) && String(env.JAN1_OPEN).split(",").includes(k)) || (o.includes("all") && !NOT_ALL.includes(k)); };
  // the accounts that have held features early. If this can't be read, nobody has them
  const ids = async env => { try { const own = await ownerId(env), r = await env.DB.prepare("SELECT user_id FROM not_members WHERE why = 'review'").all(); return new Set([own, ...r.results.map(x => x.user_id)].filter(Boolean)); } catch(e){ return new Set(); } };
  const ok = async (env, id, k) => open(env, k) || (!BY_NAME.includes(k) && (await ids(env)).has(id));
  const features = async (env, id) => { const early = REST.every(k => open(env, k)) || (await ids(env)).has(id); return Object.fromEntries(BUILD13.map(k => [k, open(env, k) || (early && !BY_NAME.includes(k))])); };
  return {open, ids, ok, features};
};
