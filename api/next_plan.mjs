/* A next plan picked early (profile.next, "What's next?") is saved as the plan on its first day, in the member's own time zone. plan.js already
   builds it from that day on (HP.turnPlan); this makes the saved copy match, for an iPhone app that doesn't know profile.next and for anything
   that reads the saved race date or start day. Never overwrites a change made meanwhile. tests/next_plan.mjs */
import "./next/plan.js";
const HP = globalThis.HP;
export async function turnPlans(env, dayFor, after, at = Date.now()){
  const soon = new Date(at + 864e5).toISOString().slice(0, 10);   // the furthest ahead any time zone can be
  const rows = (await env.DB.prepare("SELECT user_id, data FROM profiles WHERE data LIKE '%\"next\":{\"start\":\"%' LIMIT 500").all()).results || []; let n = 0;
  for (const r of rows){
    try {
      const p = JSON.parse(r.data), s = p.next && p.next.start; if (!s || s > soon) continue;
      const q = HP.turnPlan(p, await dayFor(r.user_id)); if (q === p) continue;
      const x = await env.DB.prepare("UPDATE profiles SET data = ?, updated = ? WHERE user_id = ? AND data = ?").bind(JSON.stringify(q), new Date(at).toISOString(), r.user_id, r.data).run();
      if (!x.meta || !x.meta.changes) continue; n++; if (after) await after(r.user_id).catch(() => {});
    } catch(e){ console.log("next plan", e && e.message); }   // one broken row never stops the rest
  }
  return n;
}
