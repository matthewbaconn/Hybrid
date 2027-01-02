// App Store downloads in HQ (Dec 31): api/hq_downloads.mjs against the real migrations in memory, under a chosen clock, with a stand-in
// for Apple and a throwaway key. Checks: only first downloads of Mileset count; the pass is really signed; "no sales" is a zero while "not
// ready" stays missing and is asked again; a refused key, a wrong vendor number, a changed layout and no answer each keep the last
// numbers; it asks at most once an hour; nothing is asked without the four secrets; and the HQ card says all of that in words.
//   node tests/hq_downloads.mjs
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { generateKeyPairSync, verify } from "node:crypto";
import http from "node:http";
import { APP_ID, FIRST_DAY, PER_RUN, downloadsNews, downloadsReady, downloadsRefresh, downloadsState, firstDownloads } from "../api/hq_downloads.mjs";

let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const db = new DatabaseSync(":memory:"), M = new URL("../api/migrations/", import.meta.url); db.exec("PRAGMA foreign_keys = OFF");
for (const f of readdirSync(M).filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(f, M), "utf8"));
const env = {DB: {prepare: q => { let v = []; const o = {bind: (...a) => { v = a; return o; }, first: async () => db.prepare(q).get(...v) || null, run: async () => db.prepare(q).run(...v)}; return o; }}};
const HEAD = "Provider\tProvider Country\tSKU\tDeveloper\tTitle\tVersion\tProduct Type Identifier\tUnits\tDeveloper Proceeds\tBegin Date\tEnd Date\tCustomer Currency\tCountry Code\tCurrency of Proceeds\tApple Identifier";
const row = (type, units, id = APP_ID) => ["APPLE", "US", "sku", "dev", "Mileset", "1.1", type, units, "0", "01/01/2027", "01/01/2027", "USD", "US", "USD", id].join("\t"), rep = (...r) => [HEAD, ...r].join("\n") + "\n";

ok(firstDownloads(rep(row("1F", 5), row("1", 2), row("3F", 9), row("7F", 40), row("IAY", 3), row("1F", 100, "999"))) === 7, "first downloads only: not re-downloads, updates, subscriptions or another app");
ok(firstDownloads(rep(row("7F", 12))) === 0, "a day with only updates is zero downloads");
for (const [t, why] of [["<html>sorry</html>", "a web page"], ["", "an empty answer"], [rep(row("1F", "lots")), "words for a number"]]){ let e; try { firstDownloads(t); } catch(x){ e = x; } ok(e && e.message === "layout", why + " is never read as zero"); }

const {privateKey, publicKey} = generateKeyPairSync("ec", {namedCurve: "P-256"}), asked = []; let mode = "ok", jwtOk = true; const DAYS = {"2026-12-30": [row("1F", 4)], "2026-12-31": "none", "2027-01-01": [row("1F", 30), row("1F", 11), row("7F", 90)], "2027-01-02": "late"};
const srv = http.createServer((q, r) => { const u = new URL(q.url, "http://x"), day = u.searchParams.get("filter[reportDate]"), [h, c, s] = String(q.headers.authorization || "").replace("Bearer ", "").split("."), C = JSON.parse(Buffer.from(c, "base64url")), H = JSON.parse(Buffer.from(h, "base64url"));
  asked.push(day); jwtOk &&= verify("sha256", Buffer.from(h + "." + c), {key: publicKey, dsaEncoding: "ieee-p1363"}, Buffer.from(s, "base64url")) && H.kid === "KID" && C.iss === "ISS" && C.aud === "appstoreconnect-v1" && C.exp - C.iat <= 1200 && u.pathname === "/v1/salesReports" && u.searchParams.get("filter[vendorNumber]") === "8" && u.searchParams.get("filter[reportType]") === "SALES" && u.searchParams.get("filter[reportSubType]") === "SUMMARY" && u.searchParams.get("filter[frequency]") === "DAILY";
  const err = (st, detail) => { r.writeHead(st, {"Content-Type": "application/json"}); r.end(JSON.stringify({errors: [{status: String(st), detail}]})); };
  if (mode === "key") return err(403, "This request is forbidden for security reasons"); if (mode === "vendor") return err(400, "Invalid vendor number specified. Try again."); if (mode === "down") return err(500, "An unexpected error occurred.");
  const d = DAYS[day]; if (d === "none") return err(404, "There were no sales for the date specified."); if (!d || d === "late") return err(404, "Report is not available yet. Daily reports for the Americas are available by 5 am Pacific Time.");
  r.writeHead(200, {"Content-Type": "application/a-gzip"}); r.end(gzipSync(mode === "layout" ? "Something\telse\n1\t2\n" : rep(...d))); });
await new Promise(k => srv.listen(0, "127.0.0.1", k));
const T = Date.parse("2027-01-03T14:00:00Z"), HR = 3600e3;   // 6 AM Pacific, January 3
ok(!downloadsReady(env) && await downloadsRefresh(env, T) === false && !asked.length && JSON.stringify(await downloadsState(env)) === '{"on":false}', "without the four secrets nothing is asked and HQ hears it isn't connected");
Object.assign(env, {ASC_HOST: "http://127.0.0.1:" + srv.address().port, ASC_SALES_KEY: privateKey.export({type: "pkcs8", format: "pem"}), ASC_SALES_KEY_ID: " KID ", ASC_ISSUER_ID: "ISS\n", ASC_VENDOR_NUMBER: " 8 "});
ok((await downloadsState(env)).days.length === 0, "connected but nothing read yet: no days, not a zero day");
await downloadsRefresh(env, T); let s = await downloadsState(env);
ok(jwtOk, "Apple gets a properly signed pass and the right question"); ok(asked.join() === "2026-12-30,2026-12-31,2027-01-01,2027-01-02", "it asks for every day since launch, up to yesterday in California");
ok(JSON.stringify(s.days) === '[["2026-12-30",4],["2026-12-31",0],["2027-01-01",41]]' && s.total === 45 && s.err === null && s.missing === 0, "no sales is a zero, a report that isn't ready is left out");
{ const n = asked.length; ok(await downloadsRefresh(env, T + 20 * 60e3) === false && asked.length === n, "at most once an hour"); }
DAYS["2027-01-02"] = [row("1F", 20)]; asked.length = 0; await downloadsRefresh(env, T + HR); s = await downloadsState(env); ok(s.total === 65 && asked.join() === "2027-01-02", "the late day comes in an hour later, and days already in aren't asked again");
for (const [m, e] of [["key", "key"], ["vendor", "vendor"], ["layout", "layout"], ["down", "apple"]]){ mode = m; DAYS["2027-01-03"] = [row("1F", 9)]; await downloadsRefresh(env, T + 24 * HR + ["key", "vendor", "layout", "down"].indexOf(m) * 2 * HR); s = await downloadsState(env); ok(s.err === e && s.total === 65 && s.days.length === 4, "when " + m + " goes wrong it says " + e + " and the last numbers stay"); }
mode = "ok"; await downloadsRefresh(env, T + 40 * HR); s = await downloadsState(env); ok(s.err === null && s.total === 74, "once Apple answers, the trouble clears");
DAYS["2027-01-04"] = "none"; await downloadsRefresh(env, T + 48 * HR); DAYS["2027-01-04"] = [row("1F", 6)]; await downloadsRefresh(env, T + 50 * HR); ok((await downloadsState(env)).total === 80, "an early zero is checked again and put right");
asked.length = 0; await downloadsRefresh(env, T + 60 * 24 * HR); ok(asked.length === PER_RUN, "after a long gap it catches up " + PER_RUN + " days at a time");
{ const bad = {...env, ASC_SALES_KEY: "not a key"}; await downloadsRefresh(bad, T + 61 * 24 * HR); ok((await downloadsState(bad)).err === "key", "a badly pasted key says so instead of crashing"); }
ok(!/BEGIN|KID|ISS/.test(JSON.stringify(await downloadsState(env)) + db.prepare("SELECT value FROM app_config WHERE key = 'hq_downloads'").get().value), "no part of the key is stored or sent to HQ"); ok(FIRST_DAY === "2026-12-30", "counting starts the day Mileset came out in the App Store");
// Jan 2: the daily alert
{ const put = days => db.prepare("INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES ('hq_downloads', ?, 'x')").run(JSON.stringify({days})), N = (d, h) => downloadsNews(env, Date.parse(d + "T" + h + ":00:00-05:00"));
  const D = {"2026-12-30": 3, "2026-12-31": 6}; put(D);
  ok(await N("2027-01-02", "03") === null && await N("2027-01-02", "10") === null, "the alert's first run sends nothing about days that are already in HQ");
  D["2027-01-01"] = 4; put(D); ok(await N("2027-01-02", "08") === null && await N("2027-01-02", "21") === null, "a new day waits for 9 AM, and nothing goes after 9 PM");
  let m = await N("2027-01-02", "11"); ok(m && m.title === "4 downloads on Friday" && m.body === "Apple's count for January 1. 13 since launch.", "then it is told: " + JSON.stringify(m)); ok(await N("2027-01-02", "12") === null, "once");
  D["2027-01-02"] = 0; put(D); ok(await N("2027-01-03", "11") === null, "a day with none sends nothing"); D["2027-01-02"] = 1; put(D); m = await N("2027-01-03", "13"); ok(m && m.title === "1 download on Saturday", "an early zero that fills up is told: " + (m && m.title));
  D["2027-01-03"] = 2; D["2027-01-04"] = 1200; put(D); m = await N("2027-01-05", "11"); ok(m && m.title === "1,200 downloads on Monday" && /Also 2 on Sunday\. 1,216 since launch\.$/.test(m.body), "two days at once are one alert: " + (m && m.body));
  D["2027-01-06"] = 5; put(D); m = await N("2027-01-07", "11"); ok(m && !/since launch/.test(m.body), "no total while a day is missing");
  ok(await downloadsNews({...env, ASC_SALES_KEY: ""}) === null, "nothing without the key"); }
srv.close(); srv.closeAllConnections(); console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
