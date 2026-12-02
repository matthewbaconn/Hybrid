// D1 "busy exporting" (Dec 2, 2026). While the nightly backup (.github/workflows/d1-backup.yml) exports the database,
// D1 turns queries away with "D1_ERROR: Currently processing a long-running export". On Dec 2 at 12:57 AM ET one of
// HQ's reads hit that and came back as a 500 (Sentry MILESETAPP-WEB-1). It is not a bug: the export ends on its own.
// So HQ's reads try again a moment later (twice, about 2 s in all), and if the export is still running the answer is a
// 503 with Retry-After: "busy, ask again shortly", not a 500 and not a Sentry report. Nothing is written or deleted.
export const D1_BUSY = /long-running export/i;
/** true when e is D1 refusing a query because an export is running (also when it's wrapped as e.cause) */
export const isD1Busy = e => !!e && (D1_BUSY.test(String(e.message || e)) || !!(e.cause && D1_BUSY.test(String(e.cause.message || e.cause))));
/** waits between tries: 3 tries over about 2 seconds */
export const BUSY_WAITS = [500, 1500];
/** seconds HQ is told to wait before asking again */
export const BUSY_RETRY_AFTER = 5;
/** Only reads are tried again: every GET under /api/hq/ and /api/hq-state only reads (HQ's polls). */
export const retriesWhenBusy = (method, path) => method === "GET" && (path === "/api/hq-state" || path.startsWith("/api/hq/"));
/** Run fn; while D1 is busy exporting, wait and run it again. Any other error, or the last busy one, is thrown. */
export async function whileExportRuns(fn, {waits = BUSY_WAITS, sleep = ms => new Promise(r => setTimeout(r, ms))} = {}){
  for (let i = 0; ; i++){
    try { return await fn(); }
    catch(e){ if (!isD1Busy(e) || i >= waits.length) throw e; await sleep(waits[i]); }
  }
}
