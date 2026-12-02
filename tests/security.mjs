// Dec 1 security review: the page headers and the per-account sign-in limit key (api/security.mjs).
import {PAGE_HEADERS, pageHeaders, accountKey} from "../api/security.mjs";
import {readFileSync} from "node:fs";
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL " + m); } else console.log("ok   " + m); };
const h = pageHeaders(new Headers({"content-type": "text/html"}));
ok(/max-age=31536000/.test(h.get("strict-transport-security")) && !/preload|includeSubDomains/i.test(h.get("strict-transport-security")), "HTTPS-only for a year, these hosts only");
ok(h.get("x-frame-options") === "DENY" && /frame-ancestors 'none'/.test(h.get("content-security-policy")), "no other site can frame the app");
ok(/object-src 'none'/.test(h.get("content-security-policy")) && /base-uri 'self'/.test(h.get("content-security-policy")), "no plug-ins, no <base> hijack");
ok(!/script-src|default-src/.test(PAGE_HEADERS["Content-Security-Policy"]), "scripts not restricted (inline app script and Clarity keep working)");
const pp = h.get("permissions-policy");
ok(/microphone=\(\)/.test(pp) && !/geolocation|camera/.test(pp), "mic off; location and camera still allowed for runs and food photos");
ok(h.get("x-content-type-options") === "nosniff" && h.get("content-type") === "text/html", "nosniff, other headers kept");
const a = await accountKey("login", " Runner@Example.com "), b = await accountKey("login", "runner@example.com");
ok(a === b && /^login:[0-9a-f]{32}$/.test(a), "same account, same limit key, no email inside");
ok(a !== await accountKey("forgot", "runner@example.com") && a !== await accountKey("login", "other@example.com"), "keys differ by kind and account");
const w = readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
ok(/accountKey\("login", email\)/.test(w) && /accountKey\("forgot", email\)/.test(w), "login and password reset are limited per account");
ok(/key: "foodmcp"/.test(w), "food tool endpoint is rate limited");
ok(/\/\^https:\\\/\\\/\/\.test\(it\.url/.test(readFileSync(new URL("../hq/v2.js", import.meta.url), "utf8")), "HQ only links https Details");
if (bad) { console.log(bad + " security checks failed"); process.exit(1); }
console.log("security: all checks pass");
