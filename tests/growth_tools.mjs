// PostHog and Sentry (Dec 1, 2026). Pure Node, no network.
// Checks: both off without keys or with junk keys; PostHog sends only the two allowed events with only their allowed
// properties, never a synced (Strava/Garmin) workout, never an email or the raw member id; Sentry reports are scrubbed
// (no emails, URLs, tokens or long numbers) and rate-limited; and the worker and privacy page are wired as expected.
// Runs in PR checks from tests/webhooks.mjs (pr-checks.yml is a protected file).   node tests/growth_tools.mjs
import {readFileSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const G = await import(join(ROOT, "api", "growth_tools.mjs"));
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "growth tools: " + m); if (!c) failed++; };

// fake keys shaped like the real ones (not real keys)
const PH = "phc_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0uv";
const DSN = "https://" + "0123456789abcdef0123456789abcdef" + "@o123456.ingest.us.sentry.io/4500000000000001";
const env = {POSTHOG_KEY: PH, SENTRY_DSN: DSN};

// off without keys
ok(G.posthogKey({}) === "" && G.posthogKey(undefined) === "" && G.sentryDsn({}) === null, "no keys means both are off");
for (const junk of ["abc", "phc_short", "sk_live_" + "x".repeat(30), "phc_" + "x".repeat(30) + "\"<script>"])
  ok(G.posthogKey({POSTHOG_KEY: junk}) === "", "a junk PostHog key is refused: " + junk.slice(0, 20));
for (const junk of ["https://evil.example/1", "http://0123456789abcdef0123456789abcdef@o1.ingest.sentry.io/1", DSN + "/x", "https://key@o1.ingest.sentry.io/1"])
  ok(G.sentryDsn({SENTRY_DSN: junk}) === null, "a junk Sentry DSN is refused: " + junk.slice(0, 30));
ok(G.phRequest({}, "signed_up", "a".repeat(32), {src: "home"}) === null, "no PostHog key: nothing to send");
ok(G.sentryRequest({}, new Error("x"), "cron") === null, "no Sentry DSN: nothing to send");
let calls = 0; const fake = async () => { calls++; return {ok: true}; };
ok(await G.track({}, "signed_up", "abc", {src: "x"}, fake) === false && calls === 0, "track() makes no request without a key");
ok(await G.reportError({}, new Error("x"), "cron", fake) === false && calls === 0, "reportError() makes no request without a DSN");

// PostHog: who
const k1 = await G.memberKey("abc123"), k2 = await G.memberKey("abc123"), k3 = await G.memberKey("abc124");
ok(/^[a-f0-9]{32}$/.test(k1) && k1 === k2 && k1 !== k3 && !k1.includes("abc123"), "members are a stable one-way hash, never the raw id");
ok(G.phRequest(env, "signed_up", "abc123", {src: "x"}) === null, "a raw id (not a hash) is refused as distinct_id");

// PostHog: what
const r = G.phRequest(env, "signed_up", k1, {src: "ambassador-jo", email: "a@b.com", name: "Jo"}, "2026-12-01T00:00:00Z");
const b = JSON.parse(r.init.body);
ok(r.url === "https://us.i.posthog.com/i/v0/e/" && b.api_key === PH && b.event === "signed_up" && b.distinct_id === k1, "signed_up goes to PostHog US with the hashed id");
ok(JSON.stringify(Object.keys(b.properties).sort()) === JSON.stringify(["$geoip_disable", "$lib", "src"]) && b.properties.$geoip_disable === true, "signed_up carries only src (no email, no name) and geoip is off");
ok(!r.init.body.includes("a@b.com") && !r.init.body.includes("Jo\""), "nothing the member typed reaches PostHog");
ok(JSON.parse(G.phRequest(env, "signed_up", k1, {src: "bad src!"}).init.body).properties.src === "unknown", "a malformed src becomes unknown");
const w = JSON.parse(G.phRequest(env, "workout_logged", k1, {type: "run", source: "manual", mi: 9, avg_hr: 150, name: "Easy"}).init.body);
ok(JSON.stringify(Object.keys(w.properties).sort()) === JSON.stringify(["$geoip_disable", "$lib", "source", "type"]) && w.properties.type === "run", "workout_logged carries only type and source: no miles, heart rate or name");
for (const src of ["strava", "garmin", "apple", undefined, ""])
  ok(G.phRequest(env, "workout_logged", k1, {type: "run", source: src}) === null, "a " + (src || "missing") + " source is never sent (Strava API Policy 5.4, Garmin data stays with listed providers)");
ok(G.phRequest(env, "page_view", k1, {}) === null && G.phRequest(env, "health", k1, {}) === null, "events outside the two allowed are refused");
ok(JSON.parse(G.phRequest(env, "workout_logged", k1, {type: "yoga", source: "manual"}).init.body).properties.type === "other", "an unknown workout type becomes other");
calls = 0;
ok(await G.track(env, "workout_logged", "abc123", {type: "run", source: "manual"}, fake) === true && calls === 1, "track() sends one request with a key");
ok(await G.track(env, "workout_logged", "abc123", {type: "run", source: "strava"}, fake) === false && calls === 1, "track() sends nothing for a Strava workout");
ok(await G.track(env, "signed_up", "abc123", {}, async () => { throw new Error("down"); }) === false, "a PostHog outage never throws");

// Sentry
const e = new Error("D1 failed for jo@example.com at https://app.milesetapp.com/api/x?token=abc token " + "Z".repeat(40) + " id 12345678");
e.name = "TypeError";
const s = G.sentryRequest(env, e, "POST /api/activity", "f".repeat(32), "2026-12-01T00:00:00Z");
const lines = s.init.body.trim().split("\n").map(l => JSON.parse(l));
ok(s.url === "https://o123456.ingest.us.sentry.io/api/4500000000000001/envelope/", "reports go to the project's own Sentry envelope address");
ok(s.init.headers["X-Sentry-Auth"].includes("sentry_key=0123456789abcdef0123456789abcdef"), "the DSN's public key authenticates the report");
ok(lines.length === 3 && lines[1].type === "event" && lines[2].exception.values[0].type === "TypeError" && lines[2].tags.where === "POST /api/activity", "one event with the error type and route");
const v = lines[2].exception.values[0].value;
ok(!/jo@example\.com|https?:\/\/|ZZZZ|12345678/.test(s.init.body), "emails, URLs, tokens and long numbers are scrubbed from the message and stack");
ok(v.includes("[email]") && v.includes("[url]") && /\[(token|x)\]/.test(v) && /\[(number|id)\]/.test(v), "scrubbed parts are marked");
ok(!("request" in lines[2]) && !("user" in lines[2]) && !("server_name" in lines[2]), "no request, user or server details");
ok(JSON.parse(G.sentryRequest(env, e, "evil\nwhere<script>").init.body.split("\n")[2]).tags.where === "other", "an odd where-label becomes other");
calls = 0; let sent = 0;
for (let i = 0; i < 30; i++) if (await G.reportError(env, e, "cron", fake)) sent++;
ok(sent === 20 && calls === 20, "at most 20 reports a minute per instance (free plan)");
ok(await G.reportError({SENTRY_DSN: DSN.replace("o123456", "o9")}, e, "cron", async () => { throw new Error("down"); }) === false, "a Sentry outage never throws");

// wiring
const W = readFileSync(join(ROOT, "api", "worker.js"), "utf8");
ok(/import \{ track, reportError \} from "\.\/growth_tools\.mjs";/.test(W), "the worker imports the module");
ok(/track\(env, "signed_up", id, \{src\}\)/.test(W), "sign-ups are tracked");
ok(/track\(env, "workout_logged", user\.id, \{type: x\.type, source: "manual"\}\)/.test(W), "hand-logged workouts are tracked");
ok((W.match(/track\(env, "workout_logged"/g) || []).length === 1, "workouts are tracked in exactly one place (the hand-logged route)");
ok(/reportError\(env, e, "cron"\)/.test(W) && /reportError\(env, e, "site"\)/.test(W) && /reportError\(env, e, req\.method \+ " " \+ routeOf\(path\)\)/.test(W), "server errors, site errors and failed cron runs are reported");
const T = readFileSync(join(ROOT, "api", "wrangler.toml"), "utf8");
ok(!/POSTHOG_KEY|SENTRY_DSN/.test(T.split("[triggers]")[0].split("[vars]")[1] || ""), "keys are secrets, never plain vars in wrangler.toml");
const P = readFileSync(join(ROOT, "privacy.html"), "utf8");
ok(/<strong>PostHog<\/strong>/.test(P) && /<strong>Sentry<\/strong>/.test(P), "the privacy page lists PostHog and Sentry");
// Second-worker review (Dec 1): shorter tokens, IPs, hex ids, JWTs and key=value secrets are scrubbed too; stacks keep code locations only
for (const [raw, leak] of [["Bearer abc123def456 failed", "abc123def456"], ["from 203.0.113.9", "203.0.113.9"], ["from 2001:db8::1", "2001:db8::1"],
  ["user ab12cd34ef56 missing", "ab12cd34ef56"], ["token=sk_1234567890abcdef", "sk_1234567890abcdef"], ["password: hunter2", "hunter2"],
  ["mail bob@localhost now", "bob@localhost"], ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig", "eyJzdWIiOiIxIn0"]])
  ok(!G.scrub(raw).includes(leak), "scrub removes " + leak);
ok(G.scrub("D1_ERROR: no such table: foo at 12:30") === "D1_ERROR: no such table: foo at 12:30", "ordinary error text and times are kept");
const fr = G.stackFrames("TypeError: bob@x.com broke on 203.0.113.9\n    at route (worker.js:1970:12)\n    at async fetch (worker.js:2325:5)");
ok(fr.includes("at route (worker.js:1970:12)") && !fr.includes("bob") && !fr.includes("203.0"), "the stack sent keeps only code locations, not the message");
process.exit(failed ? 1 : 0);
