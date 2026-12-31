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
ok(G.phRequest(env, "page_view", k1, {}) === null && G.phRequest(env, "health", k1, {}) === null, "events outside the allowed list are refused");
ok(JSON.parse(G.phRequest(env, "workout_logged", k1, {type: "yoga", source: "manual"}).init.body).properties.type === "other", "an unknown workout type becomes other");
calls = 0;
ok(await G.track(env, "workout_logged", "abc123", {type: "run", source: "manual"}, fake) === true && calls === 1, "track() sends one request with a key");
ok(await G.track(env, "workout_logged", "abc123", {type: "run", source: "strava"}, fake) === false && calls === 1, "track() sends nothing for a Strava workout");
ok(await G.track(env, "signed_up", "abc123", {}, async () => { throw new Error("down"); }) === false, "a PostHog outage never throws");

// First run variant (Dec 4, 2026): signed_up carries the variant; first_run_step, first_workout and the $identify link are allowlisted
const props = ev => Object.keys(JSON.parse(ev.init.body).properties).sort().join(",");
const sv = JSON.parse(G.phRequest(env, "signed_up", k1, {src: "home", variant: "week", email: "a@b.com"}).init.body);
ok(props(G.phRequest(env, "signed_up", k1, {src: "home", variant: "week"})) === "$geoip_disable,$lib,src,variant" && sv.properties.variant === "week", "signed_up carries the variant (week) and still nothing else");
ok(!("variant" in JSON.parse(G.phRequest(env, "signed_up", k1, {src: "home", variant: "evil<script>"}).init.body).properties), "a made-up variant is dropped from signed_up");
const anon = "0123456789abcdef0123456789abcdef", ak = await G.memberKey("fr:" + anon);
const st = JSON.parse(G.phRequest(env, "first_run_step", ak, {step: "fr_week_seen", variant: "week", src: "home", email: "a@b.com", name: "Jo", ip: "1.2.3.4"}).init.body);
ok(st.event === "first_run_step" && props(G.phRequest(env, "first_run_step", ak, {step: "fr_week_seen", variant: "week", src: "home"})) === "$geoip_disable,$lib,src,step,variant", "first_run_step carries only step, variant and src");
ok(st.properties.step === "fr_week_seen" && st.properties.variant === "week" && st.properties.src === "home" && !JSON.stringify(st).includes("a@b.com") && !JSON.stringify(st).includes("Jo\"") && !JSON.stringify(st).includes("1.2.3.4"), "first_run_step sends nothing a visitor typed");
for (const [step, variant] of [["fr_days", "week"], ["fr_goal", "week"], ["fr_week_seen", "week"], ["fr_save", "week"], ["fr_signed_up", "week"], ["door", "current"], ["q1", "current"], ["q4", "current"], ["d1_ask", "current"], ["d1_show", "current"], ["form", "current"], ["made", "current"]])
  ok(G.phRequest(env, "first_run_step", ak, {step, variant, src: "none"}) !== null, "first_run_step accepts " + variant + "/" + step);
for (const [step, variant] of [["door", "week"], ["fr_days", "current"], ["fr_days", "other"], ["email", "week"], ["", "week"], ["fr_days", undefined]])
  ok(G.phRequest(env, "first_run_step", ak, {step, variant, src: "home"}) === null, "first_run_step refuses " + variant + "/" + step);
ok(JSON.parse(G.phRequest(env, "first_run_step", ak, {step: "fr_days", variant: "week", src: "ambassador-jo.smith"}).init.body).properties.src === "other", "first_run_step src is a link group, never free text");
ok(G.phRequest(env, "first_run_step", "not-a-hash", {step: "fr_days", variant: "week", src: "home"}) === null, "first_run_step needs a hashed id");
const fw = JSON.parse(G.phRequest(env, "first_workout", k1, {variant: "current", type: "run", mi: 5, source: "strava", name: "Run"}).init.body);
ok(props(G.phRequest(env, "first_workout", k1, {variant: "current"})) === "$geoip_disable,$lib,variant" && fw.properties.variant === "current", "first_workout carries only the variant: no type, miles, name or source");
ok(JSON.parse(G.phRequest(env, "first_workout", k1, {}).init.body).properties.variant === "none", "first_workout without a variant says none");
const idf = JSON.parse(G.phRequest(env, "$identify", k1, {anon: ak, variant: "week", email: "a@b.com"}).init.body);
ok(idf.event === "$identify" && idf.distinct_id === k1 && idf.properties.$anon_distinct_id === ak && idf.properties.$set.first_run_variant === "week" && !JSON.stringify(idf).includes("a@b.com"), "$identify links the anonymous hash to the member hash and sets the variant only");
ok(G.phRequest(env, "$identify", k1, {anon: "abc", variant: "week"}) === null && G.phRequest(env, "$identify", k1, {anon: ak, variant: "x"}) === null, "$identify needs a hashed anonymous id and a known variant");
calls = 0; let bodies = [];
const spy = async (u, init) => { calls++; bodies.push(JSON.parse(init.body)); return {ok: true}; };
ok(await G.trackFirstRun(env, anon, "fr_days", "week", "home", spy) === true && calls === 1 && bodies[0].distinct_id === ak && bodies[0].distinct_id !== anon && !JSON.stringify(bodies[0]).includes(anon), "trackFirstRun hashes the browser's random id before it leaves the Worker");
ok(await G.trackFirstRun(env, "short", "fr_days", "week", "home", spy) === false && await G.trackFirstRun({}, anon, "fr_days", "week", "home", spy) === false && calls === 1, "no request for a bad id or without a PostHog key");
ok(await G.linkFirstRun(env, "member1", anon, "week", spy) === true && bodies[1].event === "$identify" && bodies[1].distinct_id === await G.memberKey("member1") && bodies[1].properties.$anon_distinct_id === ak, "linkFirstRun sends one $identify: member hash plus anonymous hash");
ok(await G.linkFirstRun(env, "member1", anon, "nope", spy) === false && await G.linkFirstRun({}, "member1", anon, "week", spy) === false && await G.linkFirstRun(env, "member1", anon, "week", async () => { throw new Error("down"); }) === false, "no link for a bad variant, without a key, or when PostHog is down");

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
ok(/import \{ track, reportError, trackFirstRun, linkFirstRun, FR_VARIANTS, FR_STEP_NAMES \} from "\.\/growth_tools\.mjs";/.test(W), "the worker imports the module");
ok(/track\(env, "signed_up", id, \{src, variant: fr && fr\.variant\}\)/.test(W), "sign-ups are tracked, with the first-run variant");
ok(/track\(env, "workout_logged", user\.id, \{type: x\.type, source: "manual"\}\)/.test(W), "hand-logged workouts are tracked");
ok((W.match(/track\(env, "workout_logged"/g) || []).length === 1, "workouts are tracked in exactly one place (the hand-logged route)");
ok(/track\(env, "first_workout", user\.id, \{variant: b\.variant\}\)/.test(W) && (W.match(/track\(env, "first_workout"/g) || []).length === 1, "the first workout is tracked in one place (a check-off in the app), with the variant only");
ok(/path === "\/api\/first-run"/.test(W) && /limit(?:Burst)?\(env, "frstep:"/.test(W) && /FR_STEP_NAMES\[v\]\.includes\(st\)/.test(W) && /trackFirstRun\(env, b\.id, st, v, guestSrc\(b\.src\)\)/.test(W), "the first-run endpoint is rate limited, allowlists steps per variant and sends only the step, variant and link group");
ok(/linkFirstRun\(env, id, fr\.id, fr\.variant\)/.test(W), "sign-up links the anonymous first-run id to the member");
ok(/reportError\(env, e, "cron"\)/.test(W) && /reportError\(env, e, "site"\)/.test(W) && /reportError\(env, e, req\.method \+ " " \+ routeOf\(path\)\)/.test(W), "server errors, site errors and failed cron runs are reported");
const T = readFileSync(join(ROOT, "api", "wrangler.toml"), "utf8");
ok(!/POSTHOG_KEY|SENTRY_DSN/.test(T.split("[triggers]")[0].split("[vars]")[1] || ""), "keys are secrets, never plain vars in wrangler.toml");
const P = readFileSync(join(ROOT, "privacy.html"), "utf8");
ok(/<strong>PostHog<\/strong>/.test(P) && /<strong>Sentry<\/strong>/.test(P), "the privacy page lists PostHog and Sentry");
ok(/first-run step/i.test(P) && /random code/i.test(P) && /first workout/i.test(P), "the privacy page says what the first-run events and the first workout send");
const D = readFileSync(join(ROOT, "docs", "growth-tools.md"), "utf8");
ok(/first_run_step/.test(D) && /first_workout/.test(D) && /\$identify/.test(D), "docs/growth-tools.md lists the first-run events");
const A = readFileSync(join(ROOT, "index.html"), "utf8");
// Dec 15 (Matthew: "it should all be uniform"): the coin flip is retired, so the split is 0 and every visitor gets the one start page
ok(/const FR_SPLIT = 0(?:\.\d+)?;/.test(A) && /\/api\/first-run/.test(A) && /fr: frBody\(\)/.test(A), "the app has the one split constant, sends first-run steps and puts the variant in the sign-up");
ok(!/first-run[^\n]{0,200}(strava|garmin)/i.test(A.split("const FR_SPLIT")[1].split("function gstep")[0]), "the first-run code never touches Strava or Garmin data");
// Second-worker review (Dec 1): shorter tokens, IPs, hex ids, JWTs and key=value secrets are scrubbed too; stacks keep code locations only
for (const [raw, leak] of [["Bearer abc123def456 failed", "abc123def456"], ["from 203.0.113.9", "203.0.113.9"], ["from 2001:db8::1", "2001:db8::1"],
  ["user ab12cd34ef56 missing", "ab12cd34ef56"], ["token=sk_1234567890abcdef", "sk_1234567890abcdef"], ["password: hunter2", "hunter2"],
  ["mail bob@localhost now", "bob@localhost"], ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig", "eyJzdWIiOiIxIn0"]])
  ok(!G.scrub(raw).includes(leak), "scrub removes " + leak);
ok(G.scrub("D1_ERROR: no such table: foo at 12:30") === "D1_ERROR: no such table: foo at 12:30", "ordinary error text and times are kept");
const fr = G.stackFrames("TypeError: bob@x.com broke on 203.0.113.9\n    at route (worker.js:1970:12)\n    at async fetch (worker.js:2325:5)");
ok(fr.includes("at route (worker.js:1970:12)") && !fr.includes("bob") && !fr.includes("203.0"), "the stack sent keeps only code locations, not the message");
process.exit(failed ? 1 : 0);
