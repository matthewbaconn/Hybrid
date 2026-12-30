// AI spend guard (Dec 4, 2026). Every call that spends Mileset's Anthropic key goes through paidFetch(), so the
// controls live in one place and hold even when someone calls an endpoint directly:
//   1. a pause switch per feature group (AI_PAUSE: "all", or any of "coach", "food", "mail", or one feature name),
//   2. a cap on calls in flight (AI_USER_INFLIGHT per account, AI_INFLIGHT across every worker), held as leases in D1,
//   3. a dollar cap per account per day (AI_USER_DAY_USD) and one for all of Mileset per day (AI_DAY_USD), both
//      RESERVED atomically in D1 before the provider is called, at the call's worst-case price (input estimate plus
//      max_tokens), then settled down to the real price from the reply's usage,
//   4. an alert to the owner once a day when the day's spend passes AI_ALERT_PCT of AI_DAY_USD, and once when it hits it.
// D1 is one database for every worker and location, and each statement below is atomic, so simultaneous requests
// can't all pass the same check. If D1 can't be reached the guard says no: paid calls pause until it's back.
// Only token counts and dollar amounts are stored (ai_spend, migration 0046): never a coach message or a food photo.
// Tested by tests/ai_guard.mjs with a mocked provider (no real AI calls).

// Prices, US dollars per million tokens. Unknown models are priced like Opus 5.5 so the cap errs on the safe side.
export const PRICES = {"claude-haiku-5-5": [0.10, 0.50], "claude-sonnet-5-5": [2, 10]};
const UNKNOWN_PRICE = [4, 20];
const SEARCH_MICROS = 10000;      // web search: $10 per 1,000 searches
const SEARCH_TOKENS = 10000;      // input a search's results can add, for the worst-case estimate
const IMAGE_TOKENS = 1600;        // the provider scales photos down to about this many tokens
const LEASE_MS = 180000;          // a lease outlives the longest call's timeout; a crashed worker's lease expires
export const GROUPS = {food: "food", meal: "food", s180: "food", ask: "coach", review: "coach", morning: "coach", race: "coach", photo: "photo", weekly: "mail"};
export const PAUSED_MSG = "This AI feature is paused for now. Try again later.";
const API = "https://api.anthropic.com/v1/messages";

const num = (v, d) => { if (v === undefined || v === null || v === "") return d; const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
export function limits(env){
  return {day: Math.round(num(env.AI_DAY_USD, 10) * 1e6), user: Math.round(num(env.AI_USER_DAY_USD, 2) * 1e6),
    alertPct: num(env.AI_ALERT_PCT, 80), userInflight: Math.floor(num(env.AI_USER_INFLIGHT, 2)), inflight: Math.floor(num(env.AI_INFLIGHT, 20)),
    queueMs: Math.min(20000, Math.floor(num(env.AI_QUEUE_MS, 12000)))};
}
export function paused(env, feature){
  const p = String(env.AI_PAUSE || "").toLowerCase().split(",").map(s => s.trim()).filter(Boolean);
  return p.includes("all") || p.includes(GROUPS[feature] || "") || p.includes(feature);
}
const price = model => PRICES[model] || UNKNOWN_PRICE;
// micro-dollars: $ per million tokens times tokens is exactly millionths of a dollar
export const costOf = (model, inTok, outTok, searches = 0) => { const [pi, po] = price(model); return Math.ceil(inTok * pi + outTok * po + searches * SEARCH_MICROS); };
export function estimate(payload){
  let images = 0;
  const text = JSON.stringify(payload, (k, v) => { if (v && typeof v === "object" && v.type === "base64" && typeof v.data === "string"){ images++; return {type: "base64"}; } return v; });
  const searches = (payload.tools || []).filter(t => t && /^web_search/.test(t.type)).reduce((n, t) => n + (Number(t.max_uses) || 5), 0);
  const inTok = Math.ceil(text.length / 3) + images * IMAGE_TOKENS + searches * SEARCH_TOKENS;
  return {inTok, outTok: Number(payload.max_tokens) || 4096, searches};
}
export function usageCost(model, u){
  const inTok = (u.input_tokens || 0) + 1.25 * (u.cache_creation_input_tokens || 0) + 0.1 * (u.cache_read_input_tokens || 0);
  return costOf(model, inTok, u.output_tokens || 0, (u.server_tool_use && u.server_tool_use.web_search_requests) || 0);
}

// one atomic statement: add amount to row k unless that takes it over cap; no row back = refused
const CAPPED = "INSERT INTO ai_spend (k, micros, calls) VALUES (?1, ?2, 1) ON CONFLICT (k) DO UPDATE SET micros = ai_spend.micros + excluded.micros, calls = ai_spend.calls + 1 WHERE ai_spend.micros + excluded.micros <= ?3 RETURNING micros";
const ADD = "INSERT INTO ai_spend (k, micros, calls) VALUES (?1, ?2, ?3) ON CONFLICT (k) DO UPDATE SET micros = MAX(ai_spend.micros + excluded.micros, 0), calls = ai_spend.calls + excluded.calls";
const LEASE = "INSERT INTO ai_inflight (id, user_id, feature, expires) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM ai_inflight WHERE user_id = ?2 AND expires > ?5) < ?6 AND (SELECT COUNT(*) FROM ai_inflight WHERE expires > ?5) < ?7";

export function aiGuard({HttpError, logEvent = async () => {}, alert = async () => {}}){
  const stop = (status, msg, why) => { const e = new HttpError(status, msg); e.aiGuard = why; return e; };
  // any store failure becomes a refusal: no paid call goes out while the quota store is down
  async function store(env, fn){
    try { return await fn(); }
    catch(e){ if (e instanceof HttpError) throw e; console.log("ai guard: store unavailable", e && e.message); await logEvent(env, "ai_guard", false, "failed").catch(() => {});
      throw stop(503, "AI features are paused for a moment. Try again in a few minutes.", "store"); }
  }

  /* Count quotas (food reads, coach questions...): one atomic statement takes a slot, or refuses. */
  async function takeQuota(env, userId, key, max){
    return store(env, async () => !!(await env.DB.prepare("INSERT INTO ai_usage (user_id, day, count) VALUES (?1, ?2, 1) ON CONFLICT (user_id, day) DO UPDATE SET count = ai_usage.count + 1 WHERE ai_usage.count < ?3 RETURNING count").bind(userId, key, max).first()));
  }
  async function giveBack(env, userId, key){
    try { await env.DB.prepare("UPDATE ai_usage SET count = MAX(count - 1, 0) WHERE user_id = ? AND day = ?").bind(userId, key).run(); } catch(e){}
  }

  /* The only way to call the provider. Returns the provider's Response (null if the network failed), or throws an
     HttpError when a control says no; in that case nothing was sent. */
  async function paidFetch(env, {feature, user}, payload, timeoutMs = 60000){
    if (!env.ANTHROPIC_API_KEY) throw stop(503, "AI isn't set up yet.", "nokey");
    if (paused(env, feature)){ await logEvent(env, "ai_guard", false, "stopped").catch(() => {}); throw stop(503, PAUSED_MSG, "paused"); }
    const L = limits(env), day = new Date().toISOString().slice(0, 10), uid = String(user || "system");
    const est = estimate(payload), reserve = costOf(payload.model, est.inTok, est.outTok, est.searches);
    if (reserve > L.user || reserve > L.day) throw stop(503, "That request is too large. Try something shorter.", "toolarge");
    const lease = crypto.randomUUID(), t = Date.now(), uk = "u:" + day + ":" + uid, gk = "g:" + day;
    // Dec 10 (build 4 review): when the app-wide cap is what's full (100 members logging a meal at once), wait a few
    // seconds for a slot instead of refusing at once. The member's own cap ("one answer at a time") still refuses now.
    const waitUntil = t + L.queueMs;
    await store(env, async () => {
      for (let pause = 250; ; pause = Math.min(pause * 1.6, 1500)){
        const n = Date.now();
        const r = await env.DB.prepare(LEASE).bind(lease, uid, feature, n + LEASE_MS, n, L.userInflight, L.inflight).run();
        if (r.meta && r.meta.changes === 1) return;
        const mine = await env.DB.prepare("SELECT COUNT(*) AS c FROM ai_inflight WHERE user_id = ? AND expires > ?").bind(uid, n).first();
        if (mine && mine.c >= L.userInflight){ await logEvent(env, "ai_guard", false, "busy").catch(() => {}); throw stop(429, "One answer at a time. Wait for the last one, then try again.", "inflight"); }
        const wait = pause * (0.75 + Math.random() * 0.5);
        if (Date.now() + wait > waitUntil){
          await logEvent(env, "ai_guard", false, "queue full").catch(() => {});
          const e = stop(429, "Lots of people are logging right now. Give it a few seconds and try again.", "queue");
          e.code = "BUSY"; e.retry_after = 3; throw e;
        }
        await new Promise(res => setTimeout(res, wait));
      }
    });
    const release = () => env.DB.prepare("DELETE FROM ai_inflight WHERE id = ?").bind(lease).run().catch(() => {});
    let held = [];
    try {
      await store(env, async () => {
        if (!(await env.DB.prepare(CAPPED).bind(uk, reserve, L.user).first())){ await logEvent(env, "ai_guard", false, "user limited").catch(() => {});
          throw stop(429, "That's today's AI limit for your account. It resets tomorrow.", "user"); }
        held.push(uk);
        if (!(await env.DB.prepare(CAPPED).bind(gk, reserve, L.day).first())){ await logEvent(env, "ai_guard", false, "limited").catch(() => {});
          await once(env, "x:" + day, () => alert(env, {kind: "cap", spent: L.day, cap: L.day}));
          throw stop(503, "AI features have reached today's limit. They're back tomorrow.", "global"); }
        held.push(gk);
      });
    } catch(e){ await refund(env, held, reserve); await release(); throw e; }

    let res = null;
    try {
      res = await fetch(env.ANTHROPIC_URL || API, {method: "POST",
        headers: {"x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json"},
        body: JSON.stringify(payload), signal: AbortSignal.timeout(timeoutMs)}).catch(() => null);
      // The provider doesn't bill a refused request. A lost connection may still have been billed: keep the reservation.
      let actual = reserve;
      if (res && !res.ok) actual = 0;
      else if (res){ const u = await res.clone().json().then(j => j && j.usage).catch(() => null); if (u) actual = usageCost(payload.model, u); }
      await settle(env, {day, uk, gk, feature, reserve, actual, ok: !!(res && res.ok)}, L);
    } finally { await release(); }
    return res;
  }
  async function refund(env, keys, amount){
    for (const k of keys){ try { await env.DB.prepare("UPDATE ai_spend SET micros = MAX(micros - ?, 0), calls = MAX(calls - 1, 0) WHERE k = ?").bind(amount, k).run(); } catch(e){} }
  }
  async function settle(env, s, L){
    try {
      const d = s.actual - s.reserve;
      await env.DB.batch([env.DB.prepare(ADD).bind(s.uk, d, 0), env.DB.prepare(ADD).bind(s.gk, d, 0),
        env.DB.prepare(ADD).bind("f:" + s.day + ":" + s.feature, s.actual, s.ok ? 1 : 0)]);
      const g = await env.DB.prepare("SELECT micros FROM ai_spend WHERE k = ?").bind(s.gk).first("micros");
      if (g >= L.day * L.alertPct / 100) await once(env, "a:" + s.day, () => alert(env, {kind: "warn", spent: g, cap: L.day}));
    } catch(e){ console.log("ai guard: settle failed, reservation kept", e && e.message); }   // keeping the worst case is the safe side
  }
  // run fn the first time key is seen (one alert per day per kind, across every worker)
  async function once(env, key, fn){
    try { const r = await env.DB.prepare("INSERT OR IGNORE INTO ai_spend (k, micros, calls) VALUES (?, 0, 0)").bind(key).run();
      if (r.meta && r.meta.changes === 1){ await fn(); await logEvent(env, "ai_guard", true, "sent").catch(() => {}); } } catch(e){ console.log("ai guard alert", e && e.message); }
  }
  async function sweep(env){   // cron: drop expired leases
    try { await env.DB.prepare("DELETE FROM ai_inflight WHERE expires < ?").bind(Date.now()).run(); } catch(e){}
  }
  return {paidFetch, takeQuota, giveBack, sweep};
}
