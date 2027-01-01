// D1 "busy exporting" (Dec 2, 2026). While the nightly backup (.github/workflows/d1-backup.yml) exports the database,
// D1 turns queries away with "D1_ERROR: Currently processing a long-running export". On Dec 2 at 12:57 AM ET one of
// HQ's reads hit that and came back as a 500 (Sentry MILESETAPP-WEB-1). It is not a bug: the export ends on its own.
export const D1_BUSY = /\bCurrently processing a long-running export\b/i;
/** true when e is D1 refusing a query because an export is running (also when it's wrapped as e.cause) */
export const isD1Busy = e => !!e && (D1_BUSY.test(String(e.message || e)) || !!(e.cause && D1_BUSY.test(String(e.cause.message || e.cause))));
/* Dec 31 (launch day test, tests/crowd/launch.mjs): D1 answers one question at a time and turns new ones away when its line is full:
   "D1 DB is overloaded. Too many requests queued." or "Requests queued for too long." (developers.cloudflare.com/d1/observability/debug-d1).
   The question was refused before it ran, so asking again can't save anything twice. Before this, one refused question ended a
   sign-up or a plan save with "Something went wrong". */
export const D1_FULL = /\bD1 DB is overloaded\b/i;
export const isD1Full = e => !!e && (D1_FULL.test(String(e.message || e)) || !!(e.cause && D1_FULL.test(String(e.cause.message || e.cause))));
/** seconds HQ is told to wait before asking again */
export const BUSY_RETRY_AFTER = 5;
// Preserve the existing Retry-After response for these routes. Never replay a handler.
export const retriesWhenBusy = (method, path) => method === "GET" && (path === "/api/hq-state" || path.startsWith("/api/hq/"));
export const foodWrite = (method, path) => (method === "POST" && path === "/api/food") || ((method === "DELETE" || method === "PUT") && /^\/api\/food\/[a-f0-9]{20}$/.test(path))
  || (method === "PUT" && (path === "/api/profile" || path === "/api/done"))
  || (method === "POST" && (path === "/api/account/setup-step" || path === "/api/account/terms"));
/** routes that answer 503 "busy, try again shortly" instead of a 500 when the export outlasts the waits */
export const answersBusy = (method, path) => retriesWhenBusy(method, path) || foodWrite(method, path);
// D1 refuses a query before running any of it during an export (Dec 6 and Dec 11
// food and plan save notes). Retry just that operation, including an atomic batch.
// All calls in one request share the deadline, including error logging.
export async function whileExportRuns(fn, {remaining, sleep = ms => new Promise(r => setTimeout(r, ms)), rescued}){
  let retried = false, waits = 0;
  for (;;){
    let result;
    try { result = await fn(); }
    catch(e){
      const full = isD1Full(e);
      if (!full && !isD1Busy(e)) throw e;
      const left = remaining();
      if (left <= 0) throw e;
      // a full line gets longer and longer pauses, each a little different, so everyone waiting doesn't come back at once
      const ms = full ? Math.min(2000, 150 * 2 ** waits++) * (0.5 + Math.random()) : 400 + Math.random() * 201;
      await sleep(Math.min(left, Math.floor(ms)));
      retried = full ? retried || "full" : true;
      continue;
    }
    if (retried) rescued?.(retried);
    return result;
  }
}

let fullAt = -Infinity;   // a full line is written down once a minute per copy of the Worker: more notes would only make it longer
export function withExportRetry(env, rescued){
  const db = env.DB;
  if (!db) return env;
  const told = rescued && (why => { if (why !== "full") return rescued(); if (Date.now() - fullAt >= 60e3){ fullAt = Date.now(); rescued(why); } });
  let deadline;
  const remaining = () => {
    const now = Date.now();
    deadline ??= now + 8000;
    return deadline - now;
  };
  const run = fn => whileExportRuns(fn, {remaining, rescued: told});
  const originals = new WeakMap();
  function wrap(stmt){
    const wrapped = {
      bind: (...args) => wrap(stmt.bind(...args)),
      first: (...args) => run(() => stmt.first(...args)),
      all: (...args) => run(() => stmt.all(...args)),
      raw: (...args) => run(() => stmt.raw(...args)),
      run: (...args) => run(() => stmt.run(...args))
    };
    originals.set(wrapped, stmt);
    return wrapped;
  }
  return {...env, DB: {
    prepare: sql => wrap(db.prepare(sql)),
    batch(stmts){
      const native = stmts.map(s => originals.get(s) ?? s);
      return run(() => db.batch(native));
    }
  }};
}
