// Opening the app keeps the member's time zone current (Dec 28). Runs tzFresh() from index.html on its own: no browser, no server.
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const fn = /function tzFresh\(\)\{[\s\S]*?\n\}/.exec(src)[0];
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const run = (device, saved, mode = "account") => { const sent = [];
  const Intl2 = {DateTimeFormat: () => ({resolvedOptions: () => ({timeZone: device})})};
  new Function("Intl", "mode", "api", "uset", fn + "; tzFresh();")(Intl2, mode, (m, u, b) => { sent.push([m, u, b]); return Promise.resolve({}); }, {tz: saved});
  return sent; };
const moved = run("America/Denver", "America/New_York");
ok(moved.length === 1 && moved[0][0] === "PUT" && moved[0][1] === "/api/settings" && JSON.stringify(moved[0][2]) === '{"tz":"America/Denver"}', "travelled: only the new time zone is saved");
ok(run("America/New_York", "America/New_York").length === 0, "same place: nothing is sent");
ok(run("America/Denver", "America/New_York", "demo").length === 0, "no account: nothing is sent");
ok(run(undefined, "America/New_York").length === 0 && run("UTC", "America/New_York").length === 0, "phone doesn't say where it is: the saved one stays");
ok(/takeTier\(j\); tzFresh\(\);/.test(src), "runs when the account loads");
process.exit(bad ? 1 : 0);
