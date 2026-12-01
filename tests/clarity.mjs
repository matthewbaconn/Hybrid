// Microsoft Clarity on the website (Dec 1, 2026, Matthew: "Add Clarity"). Pure Node, no network.
// Checks: no tag while CLARITY_ID is empty or junk, the public website only (never the app), never for our own browsers
// (the ms_own cookie from ?count=off, #175), real HTML page loads only, the tag lands once before </head>, and the worker,
// wrangler.toml and privacy page are wired the way this test expects.
// Runs in PR checks from tests/webhooks.mjs (pr-checks.yml is a protected file).   node tests/clarity.mjs
import {readFileSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const {clarityId, clarityTag, addClarity} = await import(join(ROOT, "api", "clarity.mjs"));
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "clarity: " + m); if (!c) failed++; };

// the ID: off unless it looks like a real Clarity project ID
ok(clarityId({}) === "" && clarityId({CLARITY_ID: ""}) === "" && clarityId(undefined) === "", "no ID set means off");
for (const junk of ["abc", "abc\"><script>alert(1)</script>", "abc123'+x+'", "ab c123", "x".repeat(30), "https://evil.example/x"])
  ok(clarityId({CLARITY_ID: junk}) === "", "a junk ID is refused: " + junk.slice(0, 40));
ok(clarityId({CLARITY_ID: " Abc123xyz "}) === "abc123xyz", "a real-looking ID is used (trimmed, lowercase)");

// which page loads get the tag
const page = {id: "abc123xyz", host: "milesetapp.com", method: "GET", status: 200, contentType: "text/html; charset=utf-8", own: false};
const tag = clarityTag(page);
ok(tag.includes('https://www.clarity.ms/tag/"+i') && tag.includes('"abc123xyz"') && tag.startsWith("<script>") && tag.endsWith("</script>"), "the website's pages get the Clarity tag with the ID");
ok(clarityTag({...page, id: ""}) === "", "empty ID: no tag, so the change is safe to merge before the ID exists");
ok(clarityTag({...page, id: "bad\"id"}) === "", "an ID that isn't plain letters and digits never reaches the page");
for (const h of ["app.milesetapp.com", "app.hybrdrunning.com", "hybrid-api.hybridapp.workers.dev", "evil.example"])
  ok(clarityTag({...page, host: h}) === "", "no tag on " + h + " (website only, never the app)");
ok(clarityTag({...page, own: true}) === "", "our own browsers (ms_own cookie, ?count=off) are never recorded");
ok(clarityTag({...page, method: "HEAD"}) === "" && clarityTag({...page, status: 404}) === "" && clarityTag({...page, status: 304}) === "", "only real page loads (GET, 200)");
ok(clarityTag({...page, contentType: "image/png"}) === "" && clarityTag({...page, contentType: "application/javascript"}) === "" && clarityTag({...page, contentType: ""}) === "", "never added to images, scripts or files without a type");

// where the tag lands
const html = '<!doctype html><html><head><meta charset="utf-8"><title>Mileset</title></head><body><p>&lt;/head&gt;</p></body></html>';
const out = addClarity(html, tag);
ok(out.split(tag).length === 2 && out.indexOf(tag) < out.indexOf("</head>") && out.indexOf("</head>") - out.indexOf(tag) === tag.length, "the tag lands once, right before </head>");
ok(out.replace(tag, "") === html, "nothing else on the page changes");
ok(addClarity(html, "") === html, "no tag: the page is untouched");
ok(addClarity("<p>no head here</p>", tag) === "<p>no head here</p>", "a page without </head> is left alone");
ok(addClarity("<HEAD></HEAD >", tag) === "<HEAD>" + tag + "</HEAD >", "upper-case </HEAD > works too");

// wiring: the worker uses the module on the website proxy, with the #175 cookie check; the var ships empty
const W = readFileSync(join(ROOT, "api", "worker.js"), "utf8");
const SITE = W.slice(W.indexOf("async function site("), W.indexOf("function countView"));
ok(/import \{ clarityId, clarityTag, addClarity \} from "\.\/clarity\.mjs";/.test(W), "worker imports api/clarity.mjs");
ok(/clarityTag\(\{id: clarityId\(env\), host, method: req\.method, status: r\.status, contentType: r\.headers\.get\("Content-Type"\), own: isOwn\(req\)\}\)/.test(SITE), "site() asks clarityTag with the env ID and the ms_own check");
ok(/if \(tag\)\{ h\.delete\("Content-Length"\); h\.delete\("ETag"\); return new Response\(addClarity\(await r\.text\(\), tag\)/.test(SITE), "site() adds the tag and drops the old length and ETag");
ok(SITE.indexOf("clarityTag(") > SITE.indexOf("countView("), "visit counting is unchanged and runs first");
ok((W.match(/clarity\.ms/g) || []).length === 0, "no Clarity address or ID hard-coded in the worker");
const T = readFileSync(join(ROOT, "api", "wrangler.toml"), "utf8");
const vars = T.slice(T.indexOf("[vars]"), T.indexOf("[triggers]"));
{ const m = vars.match(/^CLARITY_ID = "([^"]*)"$/m);
  ok(m && (m[1] === "" || clarityId({CLARITY_ID: m[1]}) === m[1]), "wrangler.toml sets CLARITY_ID under [vars] to a valid ID or empty (off) (" + (m ? JSON.stringify(m[1]) : "missing") + ")"); }
const P = readFileSync(join(ROOT, "privacy.html"), "utf8");
ok(/Microsoft Clarity/.test(P) && !/doesn't use advertising or tracking cookies/.test(P), "the privacy page says the website uses Clarity");
for (const f of ["index.html", "home/index.html"]) ok(!/clarity\.ms/.test(readFileSync(join(ROOT, f), "utf8")), f + " has no Clarity tag of its own (the Worker adds it)");

console.log(failed ? failed + " clarity check(s) failed" : "clarity: all checks pass");
process.exit(failed ? 1 : 0);
