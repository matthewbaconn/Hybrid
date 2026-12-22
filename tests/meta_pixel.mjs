// Meta Pixel (Dec 7, 2026). Pure Node, no network.   node tests/meta_pixel.mjs
// Checks: the website tag (api/meta_pixel.mjs) is the standard base code with auto config off and no user data, on the
// public website only (not the app, embeds or our own browsers); the app's copy (index.html, between px:start and px:end)
// loads only for signed-out visitors on a clean address, fires CompleteRegistration exactly once per sign-up (never on a
// reload, a retry or a second call), only after the server confirmed the account, with a random event ID and no personal
// data; the page CSP still lets connect.facebook.net and www.facebook.com through; the privacy page says so.
// Runs in PR checks from tests/webhooks.mjs (pr-checks.yml is a protected file).
import {readFileSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
import vm from "node:vm";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const {pixelId, pixelTag, pixelBase} = await import(join(ROOT, "api", "meta_pixel.mjs"));
const {PAGE_HEADERS, EMBED_HEADERS} = await import(join(ROOT, "api", "security.mjs"));
const read = f => readFileSync(join(ROOT, f), "utf8");
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "meta pixel: " + m); if (!c) failed++; };
const ID = "2638138973279384";
const PII = /@|email|e-mail|phone|"em"|'em'|"fn"|'fn'|"ph"|'ph'|external_id|user_id|member/i;

// ---------- website tag (Worker) ----------
ok(pixelId({}) === "" && pixelId({META_PIXEL_ID: ""}) === "" && pixelId(undefined) === "", "no ID set means off");
for (const junk of ["123", "26381389732793x4", "1'+alert(1)+'", ID + "\"><script>", "https://evil.example/1234567890"])
  ok(pixelId({META_PIXEL_ID: junk}) === "", "a junk ID is refused: " + junk.slice(0, 30));
ok(pixelId({META_PIXEL_ID: " " + ID + " "}) === ID, "the real ID is used");
const page = {id: ID, host: "milesetapp.com", method: "GET", status: 200, contentType: "text/html; charset=utf-8", own: false, embed: false};
const tag = pixelTag(page);
ok(tag.startsWith("<script>") && tag.endsWith("</script>") && tag.includes("https://connect.facebook.net/en_US/fbevents.js"), "website pages get the base code");
ok(/t\.async=!0/.test(tag) && /if\(f\.fbq\)return/.test(tag), "loaded async and only once (stub returns if fbq exists)");
ok(tag.indexOf("'autoConfig',false,'" + ID + "'") > 0 && tag.indexOf("'autoConfig'") < tag.indexOf("fbq('init'"), "automatic configuration is off, set before init");
ok(tag.includes("fbq('init','" + ID + "');") && !/fbq\('init','\d+',/.test(tag), "init gets the pixel ID only, no user data object");
ok((tag.match(/'PageView'/g) || []).length === 1 && tag.includes("fbq.disablePushState=true"), "one PageView per load, none on history changes");
ok(!/CompleteRegistration/.test(tag), "the website never fires CompleteRegistration");
ok(tag.includes("fbq.disableConfigLoading=true") && tag.indexOf("disableConfigLoading") < tag.indexOf("fbq('init'"), "remote settings are never loaded (no automatic advanced matching of form fields), set before init");
ok(!PII.test(tag), "no personal data in the website tag");
for (const h of ["app.milesetapp.com", "app.hybrdrunning.com", "hybrid-api.hybridapp.workers.dev", "evil.example", "localhost"])
  ok(pixelTag({...page, host: h}) === "", "no website tag on " + h);
ok(pixelTag({...page, host: "hybrdrunning.com"}) !== "", "the old website address gets it too (same site)");
ok(pixelTag({...page, own: true}) === "" && pixelTag({...page, embed: true}) === "", "never our own browsers or /embed/ pages");
ok(pixelTag({...page, method: "HEAD"}) === "" && pixelTag({...page, status: 404}) === "" && pixelTag({...page, contentType: "image/png"}) === "", "real HTML page loads only");
ok(pixelBase("bad", true) === "" && pixelTag({...page, id: ""}) === "", "no ID, no code");

// ---------- worker + settings wiring ----------
const w = read("api/worker.js"), toml = read("api/wrangler.toml"), app = read("index.html");
ok(/import \{ pixelId, pixelTag[, A-Za-z_]*\} from "\.\/meta_pixel\.mjs"/.test(w) && /pixelTag\(\{id: pixelId\(env\), host, method: req\.method, status: r\.status, contentType: r\.headers\.get\("Content-Type"\), own: isOwn\(req\), embed, country: \(req\.cf \|\| \{\}\)\.country\}\)/.test(w), "the Worker adds the tag beside Clarity");
ok(/clarityTag\(\{id: clarityId\(env\), host, method: req\.method, status: r\.status, contentType: r\.headers\.get\("Content-Type"\), own: isOwn\(req\)\}\)/.test(w), "Clarity is still added exactly as before");
ok(new RegExp('^META_PIXEL_ID = "' + ID + '"$', "m").test(toml) && /^CLARITY_ID = "zmaldr5xsv"$/m.test(toml), "wrangler.toml has the pixel ID; Clarity's ID is unchanged");
ok(app.includes('const PX_ID = "' + ID + '";'), "the app uses the same pixel ID");

// ---------- CSP: Meta's hosts are allowed where the pixel runs ----------
for (const [name, csp] of [["page", PAGE_HEADERS["Content-Security-Policy"]], ["embed", EMBED_HEADERS["Content-Security-Policy"]]]){
  const dir = d => (csp.split(";").map(s => s.trim()).find(s => s.startsWith(d + " ")) || "");
  const allows = (d, host) => { const v = dir(d) || dir("default-src"); return !v || v.includes(host) || v.includes("https:"); };
  ok(allows("script-src", "https://connect.facebook.net") && allows("connect-src", "https://www.facebook.com") && allows("img-src", "https://www.facebook.com"),
    name + " CSP lets connect.facebook.net (script) and www.facebook.com (event beacon) through");
}

// ---------- the app's copy (index.html) ----------
const blk = (app.match(/\/\* px:start[\s\S]*?\/\* px:end \*\//) || [""])[0];
ok(blk.length > 500, "the app's pixel block is there");
ok(!PII.test(blk.replace(/\/\*[\s\S]*?\*\//g, "")), "no personal data in the app's pixel code");
ok(/window\.fbq\.disableConfigLoading = true;/.test(blk), "the app never loads the remote settings either (no form-field matching on the sign-up form)");
// Dec 9: two places fire the sign-up event, the email form and the Google button, each only for a new account
ok((app.match(/px\.signedUp\(/g) || []).length === 2 && /if \(up && j && j\.token && j\.user\) px\.signedUp\(a\.pxEid\);/.test(app) && /if \(up && j && j\.created\) px\.signedUp\(a\.pxEid\);/.test(app) && (app.match(/px\.view\(/g) || []).length === 1, "the sign-up event fires from the email form and the Google button (new accounts only), one place the PageView");
ok(/\nif \(API && !token\) px\.view\(\);/.test(app), "the PageView loads for signed-out visitors only");
{ const sub = (app.match(/async function submitAuth\(\)\{[\s\S]*?\n\}\n/) || [""])[0];
  const call = sub.indexOf('await api("POST", up ? "/api/signup"'), fire = sub.indexOf("px.signedUp(");
  ok(call > 0 && fire > call && /if \(up && j && j\.token && j\.user\) px\.signedUp\(a\.pxEid\);/.test(sub), "CompleteRegistration fires only after the sign-up call returns a confirmed account");
  ok(/if \(up && !a\.pxEid\) a\.pxEid = px\.eid\(\);/.test(sub) && sub.indexOf("px.eid()") < call, "one random event ID per sign-up form, made before the call");
  const catchAt = sub.lastIndexOf("} catch(e){"); ok(catchAt > fire, "the error path never fires it"); }

// run the block in a fake browser
function browser({href = "https://app.milesetapp.com/", store = {}, webdriver = false, gpc = false, tz = "America/New_York"} = {}){
  const u = new URL(href), calls = [], scripts = [];
  const location = {get hostname(){ return u.hostname; }, get pathname(){ return u.pathname; }, get search(){ return u.search; }, get hash(){ return u.hash; }, get href(){ return u.href; }};
  const ctx = {
    location: Object.assign(location, {get origin(){ return u.origin; }}), navigator: {webdriver, globalPrivacyControl: gpc}, Intl: {DateTimeFormat: () => ({resolvedOptions: () => ({timeZone: tz})})}, URLSearchParams, JSON, Array, Uint8Array, Set, String,
    crypto: {randomUUID: () => "0123abcd-0123-4abc-8abc-0123456789ab".replace(/[0-9a-f]$/, () => (Math.random() * 16 | 0).toString(16)), getRandomValues: a => a.fill(7)},
    localStorage: {getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); }},
    history: {state: null, replaceState(_s, _t, url){ const n = new URL(url, u); u.search = n.search; u.hash = n.hash; u.pathname = n.pathname; }},
    document: {createElement: () => ({}), getElementsByTagName: () => [{parentNode: {insertBefore: el => scripts.push(el)}}]}
  };
  ctx.window = ctx;
  vm.createContext(ctx); vm.runInContext(blk + "\nwindow.px = px;", ctx);
  const realFbq = ctx.window.fbq;   // none yet; wrap after load
  return {ctx, calls, scripts, store, u, px: ctx.px,
    fb(){ return ctx.window.fbq ? ctx.window.fbq.queue.map(a => Array.from(a)) : []; }};
}
const EID = "0123abcd-0123-4abc-8abc-0123456789ab";
{ const b = browser(); ok(b.px.view() === true, "signed-out visitor on a clean address: PageView");
  const q = b.fb(); ok(JSON.stringify(q) === JSON.stringify([["set", "autoConfig", false, ID], ["init", ID], ["track", "PageView"]]), "base code order: auto config off, init (ID only), PageView");
  ok(b.ctx.window.fbq.disableConfigLoading === true && b.ctx.window.fbq.disablePushState === true, "remote settings and history PageViews are off before anything is sent");
  ok(b.scripts.length === 1 && b.scripts[0].async === true && b.scripts[0].src === "https://connect.facebook.net/en_US/fbevents.js", "one async script tag");
  ok(!q.some(c => c[1] === "CompleteRegistration"), "no CompleteRegistration on page load");
  ok(b.px.signedUp(EID) === true, "confirmed sign-up: CompleteRegistration");
  const cr = b.fb().filter(c => c[1] === "CompleteRegistration");
  ok(cr.length === 1 && JSON.stringify(cr[0]) === JSON.stringify(["track", "CompleteRegistration", {}, {eventID: EID}]), "fires once with an event_id and no other data");
  ok(b.scripts.length === 1 && b.fb().filter(c => c[0] === "init").length === 1, "the pixel is loaded and initialised only once");
  ok(b.px.signedUp(EID) === false && b.px.signedUp(EID) === false, "calling again (double tap, retry) never fires a second time");
  ok(b.fb().filter(c => c[1] === "CompleteRegistration").length === 1, "still exactly one CompleteRegistration");
  // reload: same browser storage, fresh page
  const r = browser({store: b.store}); r.px.view();
  ok(!r.fb().some(c => c[1] === "CompleteRegistration"), "a reload never fires CompleteRegistration");
  ok(r.px.signedUp(EID) === false && !r.fb().some(c => c[1] === "CompleteRegistration"), "a reload replaying the same sign-up never fires it again");
  ok(r.px.signedUp("1111abcd-0123-4abc-8abc-0123456789ab") === true, "a different, new sign-up in the same browser still counts once");
}
{ const b = browser(); ok(b.px.signedUp("a1b2c3d4e5f6") === false && b.px.signedUp("") === false && b.px.signedUp(undefined) === false && b.px.signedUp("runner@example.com") === false, "anything but a random event ID (a member ID, an email, nothing) is refused");
  ok(b.fb().length === 0, "and nothing reaches Meta"); }
for (const href of ["https://app.milesetapp.com/?ref=a1b2c3d4", "https://app.milesetapp.com/?m=1", "https://app.milesetapp.com/#reset=" + "a".repeat(64), "https://app.milesetapp.com/#move=" + "b".repeat(64), "https://app.milesetapp.com/?email=x%40y.com"]){
  const b = browser({href}); ok(b.px.view() === false && b.fb().length === 0, "no PageView on an address carrying more than link tags: " + href.slice(26, 60)); }
{ const b = browser({href: "https://app.milesetapp.com/?src=ig-reel&ref=a1b2c3d4&goal=half#plan"});
  ok(b.px.signedUp(EID) === true && b.u.search === "?src=ig-reel&goal=half" && b.u.hash === "#today", "before the sign-up event the address is trimmed to link tags (invite code dropped, ?src= kept)"); }
{ const b = browser({href: "https://app.milesetapp.com/?src=home&go=plan&utm_source=fb&fbclid=x"}); ok(b.px.view() === true, "?src=, ?go= and utm_ tags are fine"); }
// Dec 7 fix (2 PageViews in a week while the intro ad sent ~146 visits): Meta adds its own tags to ad clicks. Every one of
// these real ad-click shapes must count, and an invite code or sign-in link beside them still must not.
for (const href of ["https://app.milesetapp.com/?src=ig_intro_ad&utm_source=ig&utm_medium=paid&utm_id=120231&utm_content=1202&utm_term=1203&utm_campaign=1204&fbclid=PAZXh0bgNhZW0BMAB",
    "https://app.milesetapp.com/?src=ig_intro_ad&fbclid=PAZXh0bgNhZW0BMAB&campaign_id=1&adset_id=2&ad_id=3&placement=Instagram_Reels&site_source_name=ig",
    "https://app.milesetapp.com/?src=ig_intro_ad&igsh=MWx0bHRz&brid=abc123", "https://app.milesetapp.com/?src=ig_intro_ad"]){
  const b = browser({href}); ok(b.px.view() === true && b.fb().some(c => c[1] === "PageView"), "ad click counts as a PageView: " + href.slice(27, 90)); }
for (const href of ["https://app.milesetapp.com/?src=ig_intro_ad&utm_x=runner%40example.com", "https://app.milesetapp.com/?src=ig_intro_ad&utm_id=1&ref=a1b2c3d4", "https://app.milesetapp.com/?utm_id=1&email=x%40y.com", "https://app.milesetapp.com/?utm_id=1#move=" + "b".repeat(64)]){
  const b = browser({href}); ok(b.px.view() === false && b.fb().length === 0, "still no PageView with an invite, email or sign-in link beside the ad tags: " + href.slice(27, 70)); }
{ const b = browser({href: "https://app.milesetapp.com/?src=ig_intro_ad&utm_id=1&fbclid=PAZXh0bgNhZW0BMAB&ref=a1b2c3d4#plan"});
  ok(b.px.signedUp(EID) === true && b.u.search === "?src=ig_intro_ad&utm_id=1&fbclid=PAZXh0bgNhZW0BMAB", "CompleteRegistration on an ad-click address keeps the ad tags, drops the invite");
  ok(b.fb().filter(c => c[1] === "CompleteRegistration").length === 1, "and fires exactly once, even though no PageView ran first (the pixel loads itself)"); }
{ const SA = (blk.match(/const SAFE = \/(\^[^/]+\$)\//) || [])[1], SW = (read("api/meta_pixel.mjs").match(/const SAFE_Q = \/(\^[^/]+\$)\//) || [])[1];
  ok(SA && SA === SW, "the app and the server's copy allow the same link tags"); }
{ const b = browser({href: "https://localhost:8000/"}); ok(b.px.view() === false && b.px.signedUp(EID) === false && b.fb().length === 0, "off on any other host (local copies, previews)"); }
{ const b = browser({webdriver: true}); ok(b.px.view() === false && b.px.signedUp(EID) === false, "off for automated browsers (the daily sign-up test never counts as a real sign-up)"); }
{ const b = browser({href: "http://localhost:8000/", store: {"ms-px-test": "1"}}); ok(b.px.view() === true, "tests can turn it on with ms-px-test"); }

{ const b = browser({href: "https://app.milesetapp.com/", store: {"ms-px-test": "1"}});
  b.ctx.window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios"};
  ok(b.px.view() === false && b.px.signedUp(EID) === false && b.px.body(EID) === undefined && b.fb().length === 0, "native iOS app: no Meta Pixel and no server-side sign-up event"); }

// ---------- EU/UK and Global Privacy Control: no pixel ----------
for (const tz of ["Europe/London", "Europe/Berlin", "Europe/Dublin", "Atlantic/Reykjavik", "Atlantic/Canary"]){
  const b = browser({tz, store: {"ms-px-test": "1"}}); ok(b.px.view() === false && b.px.signedUp(EID) === false && b.fb().length === 0, "app: nothing in " + tz); }
{ const b = browser({gpc: true, store: {"ms-px-test": "1"}}); ok(b.px.view() === false && b.px.signedUp(EID) === false && b.fb().length === 0, "app: nothing with Global Privacy Control on"); }
for (const tz of ["America/Los_Angeles", "America/Toronto", "Australia/Sydney", "UTC"]){
  const b = browser({tz, store: {"ms-px-test": "1"}}); ok(b.px.view() === true, "app: works in " + tz); }
for (const c of ["DE", "FR", "GB", "IE", "NL", "CH", "NO", "IS", "de"]) ok(pixelTag({...page, country: c}) === "", "website: no tag for visitors in " + c);
for (const c of ["US", "CA", "AU", "", undefined]) ok(pixelTag({...page, country: c}) !== "", "website: tag for " + (c || "unknown country"));
ok(/country: \(req\.cf \|\| \{\}\)\.country\}\);/.test(w), "the Worker passes the visitor's country");
{ // run the website tag itself in a fake page
  const run = (tz, gpc) => { const q = []; const c = {navigator: {globalPrivacyControl: gpc}, Intl: {DateTimeFormat: () => ({resolvedOptions: () => ({timeZone: tz})})},
      document: {createElement: () => ({}), getElementsByTagName: () => [{parentNode: {insertBefore: () => {}}}]}}; c.window = c;
    vm.createContext(c); vm.runInContext(tag.slice(8, -9), c); return c.fbq ? c.fbq.queue.map(a => a[0] + ":" + a[1]) : []; };
  ok(run("America/Chicago", false).join() === "set:autoConfig,init:" + ID + ",track:PageView", "website tag runs in the US: auto config off, init, PageView");
  ok(run("Europe/Paris", false).length === 0 && run("Europe/London", false).length === 0, "website tag does nothing in a European time zone");
  ok(run("America/Chicago", true).length === 0, "website tag does nothing with Global Privacy Control on"); }
const aSkip = (blk.match(/Europe\\\/\|Atlantic\\\/\(([^)]*)\)/) || [])[1], wSkip = (read("api/meta_pixel.mjs").match(/Europe\\\\\/\|Atlantic\\\\\/\(([^)]*)\)/) || [])[1];
ok(aSkip && aSkip === wSkip, "the app and the website skip the same time zones");

// ---------- Conversions API: the server's copy of the sign-up ----------
{ const M2 = await import(join(ROOT, "api", "meta_pixel.mjs"));
  const TOK = "EAAB" + "x".repeat(60), env = {META_PIXEL_ID: ID, META_CAPI_TOKEN: TOK};
  ok(M2.capiReady(env) && !M2.capiReady({META_PIXEL_ID: ID}) && !M2.capiReady({...env, META_CAPI: "off"}) && !M2.capiReady({...env, META_CAPI_TOKEN: "short"}) && !M2.capiReady({META_CAPI_TOKEN: TOK}),
    "server copy is off until the key is set, and META_CAPI=off turns it off");
  // Dec 7 fix: the key pasted with a line break or spaces still works (it was refused without a word), and is sent trimmed
  for (const pasted of [TOK + "\n", " " + TOK + " ", TOK + "\r\n", "\t" + TOK]) ok(M2.capiReady({...env, META_CAPI_TOKEN: pasted}), "a key with stray whitespace is accepted: " + JSON.stringify(pasted.replace(TOK, "<key>")));
  { let u = null; await M2.sendCapi({...env, META_CAPI_TOKEN: TOK + "\n"}, {event_name: "x"}, async url => { u = url; return {ok: true, json: async () => ({events_received: 1})}; });
    ok(u && u.endsWith("access_token=" + TOK), "the key goes to Meta trimmed"); }
  ok(M2.capiSkipReason(env) === "" && M2.capiSkipReason({META_PIXEL_ID: ID}) === "no key" && M2.capiSkipReason({...env, META_CAPI_TOKEN: "has space inside xxxxxxxxxxxxxxxx"}) === "bad key" && M2.capiSkipReason({...env, META_CAPI: "off"}) === "off" && M2.capiSkipReason({META_CAPI_TOKEN: TOK}) === "no pixel", "the reason it's skipped is named");
  { const said = []; M2._resetWarn();
    ok(M2.capiWarnOnce({META_PIXEL_ID: ID}, m => said.push(m)) === true && M2.capiWarnOnce({META_PIXEL_ID: ID}, m => said.push(m)) === false && said.length === 1 && /META_CAPI_TOKEN/.test(said[0]), "missing key: one warning, not one per sign-up");
    M2._resetWarn(); const bad = "secret_value_with space_" + "z".repeat(30); M2.capiWarnOnce({...env, META_CAPI_TOKEN: bad}, m => said.push(m));
    ok(said.length === 2 && !said.join(" ").includes("secret_value") && !said.join(" ").includes("zzzz"), "a malformed key is warned about without ever printing it");
    M2._resetWarn(); ok(M2.capiWarnOnce(env, m => said.push(m)) === false && M2.capiWarnOnce({...env, META_CAPI: "off"}, m => said.push(m)) === false && said.length === 2, "no warning when it works or is switched off on purpose"); }
  ok(M2.safeSourceUrl("https://app.milesetapp.com/?src=ig&utm_id=1&campaign_id=2&ref=a1b2c3d4") === "https://app.milesetapp.com/?src=ig&utm_id=1&campaign_id=2", "Meta's ad tags stay in the address sent, the invite code doesn't");
  ok(M2.safeSourceUrl("https://app.milesetapp.com/?src=ig&ref=a1b2c3d4&m=1#move=abc") === "https://app.milesetapp.com/?src=ig", "address sent: link tags only, no invite code, no #part");
  ok(M2.safeSourceUrl("https://evil.example/?src=x") === "https://app.milesetapp.com/" && M2.safeSourceUrl("javascript:alert(1)") === "https://app.milesetapp.com/" && M2.safeSourceUrl(undefined) === "https://app.milesetapp.com/", "any other address becomes the app's home");
  const FBC = "fb.1.1765100000000.AbCdEf123456";
  const ev = M2.capiSignupEvent({eid: EID, ua: "Mozilla/5.0 (iPhone)", fbc: FBC, url: "https://app.milesetapp.com/?src=ig-reel&ref=a1b2c3d4", nowSec: 1765100000.7});
  ok(JSON.stringify(ev) === JSON.stringify({event_name: "CompleteRegistration", event_time: 1765100000, event_id: EID, action_source: "website",
    event_source_url: "https://app.milesetapp.com/?src=ig-reel", user_data: {client_user_agent: "Mozilla/5.0 (iPhone)", fbc: FBC}}), "the event: same event ID as the browser, trimmed address, user agent and ad click ID only");
  ok(!/em|ph|fn|ln|external_id|client_ip_address|@/.test(JSON.stringify(ev.user_data).replace(/client_user_agent|fbc|Mozilla\/5\.0 \(iPhone\)|fb\.1\.\d+\.\w+/g, "")), "no email, phone, name, member ID or internet address");
  { const e2 = M2.capiSignupEvent({eid: EID, ua: "x", src: "ig_intro_ad"}); ok(JSON.stringify(e2.custom_data) === JSON.stringify({src: "ig_intro_ad"}), "the ?src= tag goes along as a custom parameter");
    ok(!("custom_data" in M2.capiSignupEvent({eid: EID, ua: "x", src: "runner@example.com"})) && !("custom_data" in M2.capiSignupEvent({eid: EID, ua: "x", src: "x".repeat(60)})) && !("custom_data" in M2.capiSignupEvent({eid: EID, ua: "x"})), "a malformed or missing tag is left out"); }
  ok(M2.capiSignupEvent({eid: "a1b2c3d4e5f6", ua: "x"}) === null && M2.capiSignupEvent({ua: "x"}) === null, "no random event ID, no event");
  ok(!("fbc" in M2.capiSignupEvent({eid: EID, ua: "x", fbc: "runner@example.com"}).user_data), "a malformed click ID is dropped");
  // Dec 9: the pixel's browser ID, and "matchable" (Meta refuses a website event whose only key is the user agent)
  { const FBP = "fb.1.1765100000000.1234567890", e3 = M2.capiSignupEvent({eid: EID, ua: "x", fbp: FBP});
    ok(e3.user_data.fbp === FBP && M2.capiMatchable(e3), "a sign-up with no ad click carries the pixel's browser ID and can be sent");
    ok(!("fbp" in M2.capiSignupEvent({eid: EID, ua: "x", fbp: "runner@example.com"}).user_data), "a malformed browser ID is dropped");
    ok(!M2.capiMatchable(M2.capiSignupEvent({eid: EID, ua: "x"})) && M2.capiMatchable(M2.capiSignupEvent({eid: EID, ua: "x", fbc: FBC})), "user agent alone: not sent; with an ad click ID: sent"); }
  // fake Meta
  let seen = null; const fake = (status, j) => async (url, init) => { seen = {url, init}; return {ok: status < 300, status, json: async () => j}; };
  let r = await M2.sendCapi(env, ev, fake(200, {events_received: 1, fbtrace_id: "x"}));
  const sentBody = JSON.parse(seen.init.body);
  ok(r.ok && r.code === "sent" && seen.url === "https://graph.facebook.com/v21.0/" + ID + "/events?access_token=" + TOK && seen.init.method === "POST", "posts to Meta's events endpoint for this pixel");
  ok(JSON.stringify(sentBody) === JSON.stringify({data: [ev]}), "the body is just that one event");
  r = await M2.sendCapi({...env, META_TEST_CODE: "TEST12345"}, ev, fake(200, {events_received: 1})); ok(JSON.parse(seen.init.body).test_event_code === "TEST12345", "a Meta test code can be added for Test Events");
  ok(!(await M2.sendCapi(env, ev, fake(400, {error: {}}))).ok && (await M2.sendCapi(env, ev, fake(400, {}))).code === "http 400", "a refused send is logged as a failure");
  ok((await M2.sendCapi(env, ev, fake(200, {events_received: 0}))).code === "not confirmed", "not counted unless Meta says it received it");
  ok((await M2.sendCapi(env, ev, async () => { throw new Error("down"); })).code === "net", "Meta down: no crash, logged as net");
  seen = null; ok((await M2.sendCapi({META_PIXEL_ID: ID}, ev, fake(200, {events_received: 1}))).code === "off" && seen === null, "no key: nothing is sent");
  ok((await M2.sendCapi({...env, META_GRAPH_BASE: "https://evil.example"}, ev, fake(200, {events_received: 1}))).ok && seen.url.startsWith("https://graph.facebook.com/"), "the test-only address can't point anywhere but the local machine");
  const {safeDetail} = await import(join(ROOT, "api", "events_safe.mjs"));
  for (const c of ["sent", "http 400", "net", "not confirmed"]) ok(safeDetail(c) === c, "log code is allowed in the events table: " + c);
  // HQ block
  ok(JSON.stringify(M2.sumStats({data: [{data: [{value: "PageView", count: 5}, {value: "CompleteRegistration", count: 1}]}, {data: [{value: "PageView", count: 2}, {value: "<x>", count: 9}]}]})) === JSON.stringify({PageView: 7, CompleteRegistration: 1}), "Meta's hourly counts are summed per event");
  const blk2 = M2.metaBlock(env, [{ok: 1, n: 3}, {ok: 0, n: 1}], [{ok: 1, n: 9}], {ts: "2026-12-07T10:00:00Z", detail: "http 400"}, "2026-12-07T11:00:00Z", {ok: true, d7: {PageView: 40, CompleteRegistration: 3}});
  ok(blk2.website_on && blk2.server_on && blk2.server.sent_24h === 3 && blk2.server.failed_24h === 1 && blk2.server.sent_7d === 9 && blk2.server.last_fail.code === "http 400" && blk2.meta_d7.CompleteRegistration === 3, "HQ block: on/off, sent and failed counts, Meta's totals");
  ok(blk2.events_manager === "https://business.facebook.com/events_manager2/list/dataset/" + ID + "/overview" && !JSON.stringify(blk2).includes(TOK), "HQ block links Events Manager and never carries the key");
  ok(M2.metaBlock({META_PIXEL_ID: ID}, [], [], null, null, {ok: false, why: "no key"}).server_on === false, "HQ shows the server copy off until the key is set");
  const hs = read("api/hq_state.mjs"); ok(/meta_pixel: metaBlock\(env, mx24, mx7, mxFail, mxOk, mxStats\)/.test(hs) && /kind = 'meta_capi'/.test(hs), "hq-state carries the Meta Pixel block");
  const v2 = read("hq/v2.js"); ok(/function vPixel\(\)/.test(v2) && /if \(sub === "ads"\) return vAdsCard\(\) \+ vPixel\(\);/.test(v2) && /\^https:\\\/\\\/business\\\.facebook\\\.com\\\//.test(v2), "HQ shows the Meta Pixel card on Growth, Ads and only links Events Manager");
}
// worker wiring: after the account exists, only for real (non-test) sign-ups, only with the app's px body, never EU/UK
// Dec 9: both sign-up routes (email and Google) call metaSignup() after the account is saved
{ const route = w.slice(w.indexOf('if (M === "POST" && path === "/api/signup"){'), w.indexOf("return {token: await newSession(env, id), user: {id, email, name, terms_at: t}};"));
  const groute = w.slice(w.indexOf('if (M === "POST" && path === "/api/auth/google"){'), w.indexOf("created: true};"));
  const sg = w.slice(w.indexOf("function metaSignup("), w.indexOf("function metaSignup(") + 1600);
  ok(route.indexOf("INSERT INTO users") > 0 && route.indexOf("metaSignup(env, ctx, req, email, b, src)") > route.indexOf("INSERT INTO users"), "email sign-up: the server copy only after the account is saved");
  ok(groute.indexOf("INSERT INTO users") > 0 && groute.indexOf("metaSignup(env, ctx, req, email, b, await afterSignup(") > groute.indexOf("INSERT INTO users"), "Google sign-up: the same, after the account is saved");
  ok(sg.includes('if (!ctx || /@example\\.com$/.test(email)) return;'), "never for @example.com test accounts");
  ok(sg.includes('if (ev && !capiMatchable(ev)) ctx.waitUntil(logEvent(env, "meta_capi_skip"'), "no ad click ID and no browser ID: not sent (Meta refuses it), logged as a skip");
  ok(/if \(px && capiReady\(env\) && !PX_SKIP_COUNTRIES\.has\(String\(\(req\.cf \|\| \{\}\)\.country \|\| ""\)\.toUpperCase\(\)\)\)\{/.test(sg), "only with the app's px body, a key, and never for EU/EEA/UK/Swiss visitors");
  ok(sg.includes('capiSignupEvent({eid: px.eid, fbc: px.fbc, fbp: px.fbp, url: px.url, ua: req.headers.get("User-Agent"), nowSec: Date.now() / 1000, src})') && sg.startsWith("function metaSignup(env, ctx, req, email, b, src)"), "the account's saved ?src= tag goes with it");
  ok(/if \(px && !capiReady\(env\)\) capiWarnOnce\(env\);/.test(sg), "a missing or broken key leaves one warning in the Worker log");
  ok(/capiSignupEvent\(\{eid: px\.eid, fbc: px\.fbc, fbp: px\.fbp, url: px\.url, ua: req\.headers\.get\("User-Agent"\)/.test(sg) && !/capiSignupEvent\([^)]*(email|name|\bid:|CF-Connecting-IP)/.test(sg), "no email, name, member ID or IP goes into it");
  ok(/logEvent\(env, "meta_capi", r\.ok, r\.code\)/.test(sg) && /ctx\.waitUntil\(sendCapi/.test(sg), "sent in the background (never slows or blocks the sign-up) and logged for HQ"); }
ok(/fr: frBody\(\), px: px\.body\(a\.pxEid\)\}/.test(app), "the app's sign-up body carries px.body (the event ID) and nothing else new");
{ const b = browser({href: "https://app.milesetapp.com/?src=ig&fbclid=IwAR0abcdefgh&ref=a1b2c3d4"}); const pb = b.px.body(EID);
  ok(pb && pb.eid === EID && pb.url === "https://app.milesetapp.com/?src=ig&fbclid=IwAR0abcdefgh" && /^fb\.1\.\d+\.IwAR0abcdefgh$/.test(pb.fbc), "px.body: event ID, ad click ID from ?fbclid=, address with link tags only");
  ok(Object.keys(pb).join() === "eid,fbc,fbp,url", "px.body has nothing else (fbp: the pixel's browser ID, Dec 9)"); }
{ const st = {}; const b = browser({href: "https://app.milesetapp.com/?fbclid=IwAR0abcdefgh", tz: "Europe/Berlin", store: st});
  ok(b.px.body(EID) === undefined && !("ms-fbc" in st), "Europe: no server copy and the ad click ID isn't even stored"); }
{ const b = browser({webdriver: true}); ok(b.px.body(EID) === undefined, "automated browsers: no server copy"); }
{ const b = browser({gpc: true, store: {"ms-px-test": "1"}}); ok(b.px.body(EID) === undefined, "Global Privacy Control: no server copy"); }
{ const b = browser(); ok(b.px.body("a1b2c3d4e5f6") === undefined && b.px.body(undefined) === undefined, "no random event ID: no server copy"); }

// ---------- privacy page ----------
const priv = read("privacy.html");
ok(/Meta Pixel/.test(priv) && /never your name, email/i.test(priv.slice(priv.indexOf("Meta Pixel"))), "the privacy page explains the Meta Pixel and what it never gets");
ok(/European Union|EU/.test(priv.slice(priv.indexOf("Meta Pixel"))) && /Global Privacy Control/.test(priv), "the privacy page says it is off in the EU/UK and with Global Privacy Control");
ok(!/Mileset doesn't use advertising cookies/.test(priv), "the privacy page no longer says there are no advertising cookies");

if (failed){ console.log(failed + " meta pixel checks failed"); process.exit(1); }
console.log("meta pixel: all checks pass");
