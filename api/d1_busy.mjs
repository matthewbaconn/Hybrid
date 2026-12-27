// D1 "busy exporting" (Dec 2, 2026). While the nightly backup (.github/workflows/d1-backup.yml) exports the database,
// D1 turns queries away with "D1_ERROR: Currently processing a long-running export". On Dec 2 at 12:57 AM ET one of
// HQ's reads hit that and came back as a 500 (Sentry MILESETAPP-WEB-1). It is not a bug: the export ends on its own.
export const D1_BUSY = /\bCurrently processing a long-running export\b/i;
/** true when e is D1 refusing a query because an export is running (also when it's wrapped as e.cause) */
export const isD1Busy = e => !!e && (D1_BUSY.test(String(e.message || e)) || !!(e.cause && D1_BUSY.test(String(e.cause.message || e.cause))));
/** seconds HQ is told to wait before asking again */
export const BUSY_RETRY_AFTER = 5;
// Preserve the existing Retry-After response for these routes. Never replay a handler.
export const retriesWhenBusy = (method, path) => method === "GET" && (path === "/api/hq-state" || path.startsWith("/api/hq/"));
export const foodWrite = (method, path) => (method === "POST" && path === "/api/food") || (method === "DELETE" && /^\/api\/food\/[a-f0-9]{20}$/.test(path))
  || (method === "PUT" && (path === "/api/profile" || path === "/api/done"))
  || (method === "POST" && (path === "/api/account/setup-step" || path === "/api/account/terms"));
/** routes that answer 503 "busy, try again shortly" instead of a 500 when the export outlasts the waits */
export const answersBusy = (method, path) => retriesWhenBusy(method, path) || foodWrite(method, path);
// D1 refuses a query before running any of it during an export (Dec 6 and Dec 11
// food and plan save notes). Retry just that operation, including an atomic batch.
// All calls in one request share the deadline, including error logging.
export async function whileExportRuns(fn, {remaining, sleep = ms => new Promise(r => setTimeout(r, ms)), rescued}){
  let retried = false;
  for (;;){
    let result;
    try { result = await fn(); }
    catch(e){
      if (!isD1Busy(e)) throw e;
      const left = remaining();
      if (left <= 0) throw e;
      await sleep(Math.min(left, 400 + Math.floor(Math.random() * 201)));
      retried = true;
      continue;
    }
    if (retried) rescued?.();
    return result;
  }
}

export function withExportRetry(env, rescued){
  const db = env.DB;
  if (!db) return env;
  let deadline;
  const remaining = () => {
    const now = Date.now();
    deadline ??= now + 8000;
    return deadline - now;
  };
  const run = fn => whileExportRuns(fn, {remaining, rescued});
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
