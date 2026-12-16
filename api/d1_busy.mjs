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
// Dec 6: members' food log hit it too. After #304 went live, the live check's "food by hand" save ran during the few
// seconds a backup export took (a PR-triggered backup run) and got a 500. Any member saving or deleting food while a
// backup runs (nightly, and every manual or PR-triggered run) got "Something went wrong on our side" and the entry
// wasn't saved. Those two routes are safe to run again: before their one write they only read and refresh last_seen,
// the save is ONE D1 batch (all rows or none, with fresh ids each try) and the delete is one statement, and D1 turns a
// busy query away before running any of it. So they're tried again over about 5 seconds (an export takes a few), then
// get the same 503 "busy, try again shortly" as HQ's reads, never a 500.
/** waits for the food save/delete: 4 tries over about 5 seconds, enough to outlast one export */
export const WRITE_WAITS = [500, 1500, 3000];
/** the member's food save and delete: tried again whole (with a fresh copy of the request each time) while busy */
// Dec 11: the plan save (PUT /api/profile) and checking a workout off (PUT /api/done) hit it too: a nightly live check's
// plan change ran during a backup export and got a 500, which any member saving their plan at that moment would see.
// Both are safe to run again the same way: one D1 batch (an upsert, plus an optional "clear check-offs from this date")
// or one INSERT OR IGNORE / DELETE, all the same on a second run, and D1 refuses a busy query before running any of it.
// Dec 15: the sign-up steps hit it too. Two live nightly checks on main ecf7683 built a plan at 10:30 AM ET while a
// PR-triggered backup exported the database, and "POST /api/account/setup-step" came back as a 500 (the check failed on
// "No JavaScript errors"; the app ignores that answer, so members saw nothing). setup-step only ever moves a number
// forward and the terms box only stamps a time: both are the same on a second run, so they are tried again the same way.
export const foodWrite = (method, path) => (method === "POST" && path === "/api/food") || (method === "DELETE" && /^\/api\/food\/[a-f0-9]{20}$/.test(path))
  || (method === "PUT" && (path === "/api/profile" || path === "/api/done"))
  || (method === "POST" && (path === "/api/account/setup-step" || path === "/api/account/terms"));
/** routes that answer 503 "busy, try again shortly" instead of a 500 when the export outlasts the waits */
export const answersBusy = (method, path) => retriesWhenBusy(method, path) || foodWrite(method, path);
/** Run fn; while D1 is busy exporting, wait and run it again. Any other error, or the last busy one, is thrown. */
export async function whileExportRuns(fn, {waits = BUSY_WAITS, sleep = ms => new Promise(r => setTimeout(r, ms))} = {}){
  for (let i = 0; ; i++){
    try { return await fn(); }
    catch(e){ if (!isD1Busy(e) || i >= waits.length) throw e; await sleep(waits[i]); }
  }
}
