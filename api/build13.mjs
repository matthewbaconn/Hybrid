/* Build 13 preview list (Dec 23, 2026). Matthew: new Build 13 features stay off for members, on the web and in the beta, until Apple
   approves Build 13. Until then only two accounts have them: Apple's review account (not_members, why = 'review') and Matthew's own.
   This only reads not_members, it never writes to it, so no member count changes. How to use it: docs/build13-preview.md.
   - Add a feature: put its name in BUILD13, ask B13.ok(env, userId, "name") on the server, read me.features.name in the app.
   - Release: BUILD13_OPEN in wrangler.toml. "all" opens every feature, "autoshare" just that one. Missing or empty: all stay off. */
export const BUILD13 = ["autoshare", "raceplan", "effort", "nextmeal", "weekreview", "simple", "classes", "weekswap", "dragday", "eatplan", "longdays", "weekmix", "tabtips", "calmstart", "widget", "overlays", "whyrep", "ride3"];
// for the update after Build 13 (Dec 25: three rides from the start on a long triathlon plan): "all" doesn't open these, only their own name
// does, because the iPhone app has to carry the same plan code first or the phone and the web would show two different weeks
export const LATER = ["ride3"];
export const build13 = ({ownerId}) => {
  const open = (env, k) => { if (!BUILD13.includes(k)) throw new Error("Not on the Build 13 list: " + k);   // a typo must not switch a feature on
    const o = String(env.BUILD13_OPEN || "").split(",").map(x => x.trim()); return o.includes(k) || o.includes("all") && !LATER.includes(k); };
  // the accounts that have held features early. If this can't be read, nobody has them
  const ids = async env => { try { const own = await ownerId(env), r = await env.DB.prepare("SELECT user_id FROM not_members WHERE why = 'review'").all(); return new Set([own, ...r.results.map(x => x.user_id)].filter(Boolean)); } catch(e){ return new Set(); } };
  const ok = async (env, id, k) => open(env, k) || (await ids(env)).has(id);
  const features = async (env, id) => { const early = BUILD13.every(k => open(env, k)) || (await ids(env)).has(id); return Object.fromEntries(BUILD13.map(k => [k, early || open(env, k)])); };
  return {open, ids, ok, features};
};
