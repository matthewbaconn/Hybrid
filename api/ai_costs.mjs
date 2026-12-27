// What the app's own AI calls cost, for HQ (Dec 22, 2026, Boss: show what the Mileset app spends through the AI API).
// Reads the spend guard's ledger (ai_spend, api/ai_guard.mjs) and nothing else: "g:<UTC day>" is the whole app's day and
// "f:<UTC day>:<feature>" one feature's day. The per-account rows ("u:...") are never read here, so no member id can leave.
// These are the app's own estimates (tokens times the price list in ai_guard.mjs), not Anthropic's bill, and they are
// separate from Vesper's spend, which runs on its own ledger. It only reads.
import { limits } from "./ai_guard.mjs";
import { monthOf } from "./revenue.mjs";

const usd = micros => Math.round(micros) / 1e6;
const dayOf = ms => new Date(ms).toISOString().slice(0, 10);

/** Rows [{k, micros, calls}] to HQ's block. `month` turns over at midnight Eastern, like revenue's, so HQ can put the two
 *  side by side (Dec 27): after 7 PM Eastern on Dec 31 the ledger's new UTC day already belongs to January. Pure (tests/hq_state.mjs). Days and features cover the last 30 UTC days. */
export function aiCostsBlock(rows, nowMs, capMicros){
  const today = dayOf(nowMs), from = dayOf(nowMs - 29 * 864e5), mon = monthOf(nowMs), days = {}, feats = {};
  let total = 0, calls = 0, month = 0, since = null;
  for (const r of rows || []){
    const m = /^(g|f):(\d{4}-\d\d-\d\d)(?::([a-z0-9_]+))?$/.exec(r.k); if (!m) continue;
    const [, kind, day, feature] = m, micros = +r.micros || 0, n = +r.calls || 0;
    if (kind === "g" && !feature){
      total += micros; calls += n;
      if (!since || day < since) since = day;
      if (day.slice(0, 7) === mon) month += micros;
      if (day >= from) days[day] = [micros, n];
    } else if (kind === "f" && feature && day >= from){ const f = feats[feature] || (feats[feature] = [0, 0]); f[0] += micros; f[1] += n; }
  }
  const list = [];                                            // a day with no AI call has no row: show it as a real zero
  if (since) for (let t = Date.parse(since > from ? since : from); dayOf(t) <= today; t += 864e5){ const d = days[dayOf(t)] || [0, 0]; list.push([dayOf(t), usd(d[0]), d[1]]); }
  return {since, today_usd: usd((days[today] || [0])[0]), cap_usd: usd(capMicros), month: mon, month_usd: usd(month), total_usd: usd(total), calls, days: list,
    features: Object.entries(feats).sort((a, b) => b[1][0] - a[1][0]).map(([k, v]) => [k, usd(v[0]), v[1]])};
}

export async function aiCosts(env, nowMs = Date.now()){
  const r = await env.DB.prepare("SELECT k, micros, calls FROM ai_spend WHERE k GLOB 'g:*' OR k GLOB 'f:*'").all();
  return aiCostsBlock(r.results, nowMs, limits(env).day);
}
