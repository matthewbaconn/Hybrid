// Errors in the app itself (Dec 26, 2026). Pure Node, no network.   node tests/app_errors.mjs
// The app sends the kind of error, our own code lines and the tab; the server keeps only that. Runs from tests/webhooks.mjs.
import {readFileSync} from "node:fs";
import {appError, sentryRequest, APP_ERRORS_DAY} from "../api/growth_tools.mjs";
import {safeDetail} from "../api/events_safe.mjs";
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "app errors: " + m); if (!c) failed++; };
const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const env = {SENTRY_DSN: "https://" + "0123456789abcdef0123456789abcdef" + "@o123456.ingest.us.sentry.io/4500000000000001"};

// the server
const good = {name: "TypeError", says: "Cannot read properties of undefined (reading 'sessions')", at: [{f: "dayCard", file: "index.html", l: 8123, c: 17}], tab: "plan", v: "418", from: "web"};
const g = appError(good), sent = sentryRequest(env, g.err, g.where).init.body;
ok(g.detail === "web TypeError plan 418" && safeDetail(g.detail) === g.detail, "the event log keeps the kind of error, the tab and the app version");
ok(sent.includes("dayCard (index.html v418:8123:17)") && sent.includes("reading 'sessions'") && sent.includes("app/web/plan"), "Sentry gets the code line, the browser's sentence and the tab");
for (const tab of ["today", "plan", "food", "progress", "activities", "zzz"]) for (const from of ["web", "iphone"])
  ok(!/removed/.test(safeDetail(appError({...good, tab, from}).detail)), "the event log accepts " + from + " " + tab);
const nosy = {...good, says: "Bad weight 178 for Jordan sam@x.com", tab: "sam@x.com", email: "sam@x.com", user: "u123", at: [{f: "Jordan Smith", file: "https://x/?token=abc", l: 5, c: 1, name: "Jordan"}, {f: "a", l: "7; drop", c: 1}]};
// A random event ID or timestamp can contain the fixture weight "178".
const cleaned = appError(nosy);
const n = JSON.stringify(cleaned) + sentryRequest(env, cleaned.err, cleaned.where, "a".repeat(32), "2026-12-28T18:42:12.720Z").init.body;
ok(!/Jordan|sam@|178|token|u123|drop/.test(n), "a name, an email, a weight or an id never gets through " + n);
ok(appError({...good, name: "SyntaxError", says: "Unexpected token 'h', \"heart rate 61\" is not valid JSON"}).err.message === "", "a sentence quoting data is dropped");
for (const bad of [null, 7, "x", {}, {at: "x"}, {at: [null, 3]}, {...good, at: []}]) ok(appError(bad) === null, "junk is ignored: " + JSON.stringify(bad));
ok(APP_ERRORS_DAY * 31 <= 5000 * .7, "a month of the daily most leaves room on the free plan");
const W = read("api/worker.js"), T = read("api/wrangler.toml");
ok(/startsWith\("app\/iphone\/"\) && env\.APP_ERRORS_IOS !== "on"/.test(W) && /^APP_ERRORS_IOS = "off"$/m.test(T), "the iPhone app's errors are off until the privacy answers say so");

// the app
const A = read("index.html"), code = A.slice(A.indexOf("const oops = "), A.indexOf('addEventListener("error", e => oopsSend'));
function app(o = {}){
  const posts = [], origin = o.phone ? "capacitor://localhost" : o.origin || "https://app.milesetapp.com";
  const f = new Function("window", "location", "fetch", "API", "APP_VERSION", "tab", code + "; return {oops, oopsSend};");
  const x = f(o.phone ? {Capacitor: {isNativePlatform: () => true}} : {}, {origin, hostname: new URL(origin.replace("capacitor:", "http:")).hostname}, async (u, q) => { posts.push([u, JSON.parse(q.body), q]); }, "https://api", "418", "food");
  return {...x, posts, origin};
}
const err = (stack, name = "TypeError", message = "x is not a function") => ({name, message, stack});
let a = app();
a.oopsSend(err("TypeError: x is not a function\n    at dayCard (https://app.milesetapp.com/?src=ig&t=secret#a:8123:17)\n    at https://app.milesetapp.com/plan.js:20:3"));
ok(a.posts.length === 1 && JSON.stringify(a.posts[0][1].at) === JSON.stringify([{f: "dayCard", file: "index.html", l: 8123, c: 17}, {f: "", file: "plan.js", l: 20, c: 3}]), "Chrome's lines are read " + JSON.stringify(a.posts[0] && a.posts[0][1].at));
ok(!JSON.stringify(a.posts).includes("secret") && a.posts[0][2].credentials === "omit" && !a.posts[0][2].headers.Authorization, "no address and no log-in goes along");
ok(appError(a.posts[0][1]).detail === "web TypeError food " + a.posts[0][1].v, "the server takes what the app sends");
a.oopsSend(err("x\n    at dayCard (https://app.milesetapp.com/:8123:17)"));
ok(a.posts.length === 1, "the same error goes once");
for (let i = 1; i < 9; i++) a.oopsSend(err("x\n    at f (https://app.milesetapp.com/:" + i + ":1)"));
ok(a.posts.length === 3, "three at most per opening");
a = app(); a.oopsSend(err("dayCard@https://app.milesetapp.com/:8123:17\n@https://app.milesetapp.com/:9:1"));
ok(a.posts.length === 1 && a.posts[0][1].at.length === 2 && a.posts[0][1].at[0].f === "dayCard", "Safari's lines are read");
a = app();
a.oopsSend(err("x\n    at z (chrome-extension://abc/c.js:1:1)\n    at f (https://app.milesetapp.com/:5:1)"));
a.oopsSend(err("x\n    at z (https://connect.facebook.net/x.js:1:1)\n    at f (https://app.milesetapp.com/:5:1)"));
a.oopsSend(err("x\n    at f (https://app.milesetapp.com/:5:1)", "TypeError", "Failed to fetch")); a.oopsSend("text"); a.oopsSend(null); a.oopsSend(new DOMException("x", "AbortError"));
ok(a.posts.length === 0, "other scripts, a lost signal and things that aren't errors are left out " + JSON.stringify(a.posts));
a = app({origin: "http://localhost:8000"}); a.oopsSend(err("x\n    at f (http://localhost:8000/:5:1)")); ok(a.posts.length === 0, "only the app's own addresses report");
a = app({phone: true}); const ph = err("f@capacitor://localhost/:5:1"); a.oopsSend(ph); ok(a.posts.length === 0, "the iPhone app sends nothing while it's off");
a.oops.ios = true; a.oopsSend(ph); ok(a.posts.length === 1 && a.posts[0][1].from === "iphone", "and does once the server turns it on");
process.exit(failed ? 1 : 0);
