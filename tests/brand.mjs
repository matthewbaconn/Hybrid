// Brand check (Matthew, Nov 30, 2026: the member emails still showed the old logo, "stuff like that should've already
// been caught by workers"). Fails when a member email, the app or the site points at a retired logo or uses an old
// brand name (HYBRD, HYBRD Running, Hybrid as the brand). Pure Node, no network, runs in a second.
//   node tests/brand.mjs      (tests/plan_features.mjs also runs it, so every pull request's checks include it)
// Legit leftovers are allowed by name below: the @milesetapp Instagram handle (until the rename), the old
// hybrdrunning.com domain (still served and rewritten to milesetapp.com by brandLinks), internal ids and AI rules.
import {readFileSync, readdirSync, existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const read = f => readFileSync(join(ROOT, f), "utf8");
const sha = f => createHash("sha256").update(readFileSync(join(ROOT, f))).digest("hex");

// logos members must never see again: the file names, and the pictures themselves (so a copy under a new name fails too)
const RETIRED_FILES = ["brand/hybrid-300.png"];
const RETIRED_NAMES = ["profile-240.png", "hybrid-300.png"];            // retired paths: nothing may point at them
const RETIRED_SHA = {
  "790aff89710cfb911f124ad3e3db977cbaf49bfc570d5fe12dd468c99e6588a3": "old solid-bolt HYBRD picture (brand/profile-240.png, Nov 12)",
  "c64d8fb7109edfc9862f614a392a6615b2b453ccaf61b89f507c3d117ef0768d": "old solid-bolt HYBRD picture (brand/hybrid-300.png)",
};
// the current Mileset marks (stroked bolt, Nov 14 brand) an email may show
const EMAIL_LOGOS = ["brand/mileset-mark-192.png", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

// what members see: the app, the site, privacy page, manifest, the one-off member email, and the Worker (emails, push)
const htmlIn = d => readdirSync(join(ROOT, d)).filter(f => f.endsWith(".html")).map(f => d + "/" + f);
const SURFACES = ["index.html", "plan.js", "sw.js", "privacy.html", "manifest.webmanifest", "mail/outbox.json", "api/worker.js", ...htmlIn("home")]
  .filter(f => existsSync(join(ROOT, f)));

// 1. no retired logo file is referenced anywhere members can see
for (const f of SURFACES){
  const hits = RETIRED_NAMES.filter(n => read(f).includes(n));
  t(!hits.length, f + ": no retired logo" + (hits.length ? " (points at " + hits.join(", ") + ")" : ""));
}

// 2. every picture in an email is a current Mileset mark: hosted (absolute https), sized, alt text, file exists, not an old picture
const worker = read("api/worker.js").replaceAll("\r\n", "\n");
const look = read("api/mail_look.mjs"), mails = read("api/member_mail.mjs") + read("api/trial_mail.mjs") + read("api/weekly_mail.mjs");
const imgs = [...look.replaceAll("' + BRAND + '", "https://app.milesetapp.com/brand/").split("export const h1")[0].matchAll(/<img\b[^>]*>/g)].map(m => m[0]);
t(imgs.length > 0, "the Worker's emails have a logo");
for (const tag of imgs){
  const src = (tag.match(/\bsrc="([^"]+)"/) || [])[1] || "";
  const path = src.replace(/^https:\/\/app\.(hybrdrunning|milesetapp)\.com\//, "").replace(/\?v=\d+$/, "");   // ?v=2 is the new logo from January 1: the Worker reads /newlogo/ + path then (tests/logo_switch.mjs)
  t(/^https:\/\//.test(src), "email logo is a hosted https image: " + src);
  t(EMAIL_LOGOS.includes(path), "email logo is a current Mileset mark: " + path);
  t(/\bwidth="\d+"/.test(tag) && /\balt="Mileset"/.test(tag), "email logo has a width and alt=\"Mileset\"");
  if (existsSync(join(ROOT, path))) t(!RETIRED_SHA[sha(path)], path + " is not an old picture" + (RETIRED_SHA[sha(path)] ? " (" + RETIRED_SHA[sha(path)] + ")" : ""));
  else t(false, path + " exists in the repo (Pages serves it)");
}
const head = (look.match(/const MAIL_HEAD = ([\s\S]*?);\n/) || [])[1] || "";
t(/>MILESET</.test(head), "the email header wordmark says MILESET, like the app header");
t(/mailHead\(\) \+ newShots\(inner\)/.test(look) && (mails.match(/\bmailPage\(\{/g) || []).length === 6 && (mails.match(/\bplainPage\(\{/g) || []).length === 1 && /mileset-mark-192\.png/.test(look.split("function plainPage")[1] || "") && !/max-width:560px;margin:0 auto;padding:24px/.test(worker), "welcome, first workout and its smaller follow-up share the plain page; the comeback, nudge, password reset, member update, trial and Friday emails share the card page and header");
// Dec 23: email buttons and links match the app's red (#A81F23)
t(/export const RED = "#A81F23"/.test(look) && !/#BE383E|#B02A30/i.test(worker + look + mails), "every member email's button and links use the app's red, not the old one");

// 3. every current mark file differs from the retired pictures
for (const f of [...EMAIL_LOGOS, "brand/mileset-profile-1024.png", "brand/profile-240.png"].filter(f => existsSync(join(ROOT, f))))
  t(!RETIRED_SHA[sha(f)], f + " is not an old picture");
t(RETIRED_FILES.every(f => !existsSync(join(ROOT, f)) || !SURFACES.some(s => read(s).includes(f.split("/").pop()))), "retired logo files are unused");

// 4. no old brand name in anything members read
const OLD = /\bHYBRD\b|\bhybrd[ -]running\b|\bhybrid[ -]running\b|\bHybrid app\b|\bWelcome to Hybrid\b|\bHybrid team\b/i;
const ALLOW = [                                                             // lines that keep an old name on purpose
  /Never write HYBRD/,                                                     // the AI email writer's rule
  /hybrd\|\\\*\\\*/,                                                       // the regex that rejects AI drafts naming HYBRD
  /HYBRD Food/,                                                            // Matthew's own claude.ai connector name (only he sees it)
  /workoutSourceId: "HYBRD"/,                                              // Garmin's id for workouts already sent (renaming duplicates them)
];
const strip = line => line
  .replace(/https?:\/\/[^\s"'<>)]+/g, " ")                                 // links: old domains are still served
  .replace(/@?hybrdrunning(\.com)?/gi, " ")                                // the Instagram handle and old domain
  .replace(/\b[\w.-]*hybridrunnin\.com\b/gi, " ");                         // old typo domain the app redirects
for (const f of SURFACES){
  const hits = read(f).split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => !ALLOW.some(a => a.test(l)) && OLD.test(strip(l)));
  t(!hits.length, f + ": no old brand name" + (hits.length ? " (line " + hits.slice(0, 3).map(([n, l]) => n + ": " + strip(l).match(OLD)[0]).join("; line ") + ")" : ""));
}
const mf = JSON.parse(read("manifest.webmanifest"));
t(mf.name === "Mileset" && (mf.short_name || "Mileset") === "Mileset", "home-screen name is Mileset");
t(/<title>Mileset/.test(read("index.html")), "app title is Mileset");

// 5. the check itself catches what it should (so it can't silently pass)
t(OLD.test(strip("Welcome to HYBRD Running")) && OLD.test(strip("the Hybrid app")) && !OLD.test(strip("Follow @milesetapp at https://app.hybrdrunning.com/")) && !OLD.test(strip("a hybrid athlete plan")),
  "brand check: flags old names, keeps the handle, the domain and 'hybrid athlete'");

// 4. partner logos (Dec 5, 2026): only live integrations, official unmodified files, every file's source written down
const README = read("brand/README.txt"), appJs = read("index.html"), LIVE = ["strava", "garmin", "oura", "whoop", "wahoo", "apple-health"];
const logoFiles = [...new Set([...appJs.matchAll(/brand\/([a-z0-9-]+\.(?:svg|png|jpg))/g), ...read("home/index.html").matchAll(/brand\/([a-z0-9-]+\.(?:svg|png|jpg))/g)].map(m => "brand/" + m[1]))]
  .filter(f => /strava|garmin|oura|whoop|polar|suunto|wahoo|coros|zwift|apple/i.test(f));
t(logoFiles.length >= 5, "the app and homepage use partner logo files (" + logoFiles.length + ")");
for (const f of logoFiles){
  t(existsSync(join(ROOT, f)), f + " exists");
  t(README.includes(f.split("/")[1]) && new RegExp(f.split("/")[1].replace(/\./g, "\\.") + "[\\s\\S]{0,400}https://").test(README), f + " has its source URL and guideline in brand/README.txt");
}
const bl = (appJs.match(/const BRAND_LOGOS = \{([^}]*)\}/) || [])[1] || "";
const blIds = [...bl.matchAll(/(["']?)([a-z-]+)\1\s*:/g)].map(m => m[2]);
t(blIds.length > 0 && blIds.every(i => LIVE.includes(i)), "BRAND_LOGOS only lists live integrations (" + blIds.join(", ") + ")");
for (const m of bl.matchAll(/"(brand\/[^"]+)"/g)) t(existsSync(join(ROOT, m[1])), "BRAND_LOGOS file exists: " + m[1]);
t(!/polar|suunto|coros|zwift|apple/i.test(logoFiles.filter(f => !["brand/works-with-apple-health.svg", "brand/apple-health-icon.png"].includes(f)).join(" ")), "no logo file for brands that haven't said yes (Polar, Suunto, COROS, Zwift; Apple only its own badge and icon)");
// Dec 15: Apple's Works with Apple Health badge (Matthew accepted Apple's artwork license): Apple's file byte for byte, 30px+ high, a quarter clear space, its own line
{ const AHB = "brand/works-with-apple-health.svg";
  t(existsSync(join(ROOT, AHB)) && createHash("sha256").update(read(AHB).replaceAll("\r\n", "\n")).digest("hex") === "31782111fb788796a204688ac9eaba0a0b5d33c9711c14f4f9f60fd03b81bb13", "the Apple Health badge is Apple's own file, unchanged");
  const ah = [...appJs.matchAll(/img\.ww-ahb\{[^}]*height:(\d+)px[^}]*margin:(\d+)px/g)].map(m => [+m[1], +m[2]]);
  t(ah.length === 1 && ah[0][0] >= 30 && ah[0][1] * 4 >= ah[0][0] && !/ww-ahb\{[^}]*height:([0-2]?\d)px/.test(appJs.replace(/img\.ww-ahb\{[^}]*\}/, "")), "the Apple Health badge is 30px+ high with a quarter of its height clear all round (" + JSON.stringify(ah) + ")");
  t(/<\/span>' \+[\s\S]{0,1200}<img class="ww-ahb" src="brand\/works-with-apple-health\.svg" alt="Works with Apple Health"/.test(wf0()), "the Apple Health badge sits on its own line under the logo row"); }
t(!/wahoo/i.test(read("home/index.html")) || !/brand\/wahoo/.test(read("home/index.html")), "no Wahoo logo on the website (Wahoo's API Agreement: no Wahoo Marks in advertising without written consent)");
t(!/brand\/wahoo/.test(wf0()), "the Wahoo logo is only on its card tile, not in the Connects-to row");
// Dec 21 (Matthew: "make sure everything i mean everything has a logo"): Zwift, COROS, Polar and Suunto have a first letter in our own font until they say yes
t(!/const SOON/.test(appJs) && /class="mono" aria-hidden="true"/.test(appJs) && !/coros|polar|suunto|zwift/i.test(bl), "brands without permission get a plain letter tile, not a logo file");
// Dec 7: each brand's minimum size. WHOOP wordmark 200x32, min 100px wide => 16px high. Oura wordmark 2215x697, min 50px wide => 16px high.
const hts = cls => [...appJs.matchAll(new RegExp("\\." + cls + "\\{height:(\\d+)px", "g"))].map(m => +m[1]);
t(hts("ww-w").length >= 2 && Math.min(...hts("ww-w")) >= 16 && !/img\.ww-w\{height:1[0-5]px/.test(appJs), "the WHOOP wordmark is never under WHOOP's 100px minimum width (" + hts("ww-w").join(",") + "px high)");
t(hts("ww-o").length >= 2 && Math.min(...hts("ww-o")) >= 16, "the Oura wordmark is never under Oura's 50px minimum width (" + hts("ww-o").join(",") + "px high)");
t(/oura: "brand\/oura-logomark-white\.png"/.test(bl) && /\.atile img\.brt-oura\{padding:2\d%\}/.test(appJs), "Oura's tile is its white logomark on black with clear space");
t(/<img class="ww-o" src="brand\/oura-white\.svg" alt="Oura"/.test(appJs) && !/<b>Oura<\/b>/.test(wf0()), "the Connects-to row shows Oura's own wordmark, not text");
t(!/brand\/garmin-(white|black)\.png/.test(appJs + read("home/index.html") + read("sw.js")), "the old unsourced Garmin pictures are gone");
t(/const FILES = [^;]*garmin-tag-on-black\.png/.test(read("sw.js")), "the service worker caches the logo files");
function wf0(){ return (appJs.match(/function worksWith\(\)[\s\S]*?\n\}/) || [""])[0]; }
// Dec 21 (Matthew: "make sure we are using the actual brands logos"): a brand shows its own official file or a plain tile, never a look-alike
t(!/APP_LOOK|ob-ahtile/.test(appJs) && !/#FC5200|#C8102E|#F0631E/i.test((appJs.match(/function appTile[^\n]*/) || [""])[0]), "no tile imitates a brand's icon or colours");
t(/strava: "brand\/compatible-strava-stack-white\.svg"/.test(bl) && createHash("sha256").update(read("brand/compatible-strava-stack-white.svg")).digest("hex") === "981be3e598ffebee714c6c951e4ab9ef5cc80518223139056812a00b59565e2c", "the Strava tile is Strava's own whole stacked logo, unchanged");
t(/"apple-health": "brand\/apple-health-icon\.png"/.test(bl) && /\.atile:has\(\.brt-garmin\),\.atile:has\(\.brt-apple-health\)\{[^}]*overflow:visible/.test(appJs), "Apple's Health icon and Garmin's tile are shown whole, not masked");
t(!/\.onb-row\.off\{opacity/.test(appJs), "a brand's logo is never faded (brands ask for their files unaltered)");
// Dec 21 (Matthew: "for the onboarding make sure the actual logos are showing like the do for the device settings page"): every list of watches and apps
// draws its tile with appTile(), which reads BRAND_LOGOS, so no screen can drift. tests/onboarding_guided.mjs compares what is on screen.
{ const code = appJs.replace(/const BRAND_LOGOS = \{[^}]*\};/, "").replace(/\/\*[\s\S]*?\*\//g, ""), tileFiles = [...bl.matchAll(/"(brand\/[^"]+)"/g)].map(m => m[1]);
  t(tileFiles.length >= 6 && tileFiles.every(f => !code.includes(f)), "a tile's logo file is named once, in BRAND_LOGOS (" + tileFiles.filter(f => code.includes(f)).join(", ") + ")");
  const spans = [...code.matchAll(/<span class="atile[^\n]{0,40}/g)].map(m => m[0]);
  t(spans.length === 2 && spans.some(x => /ic\("moon"\)/.test(x)), "only appTile() draws a brand tile (the other one is the moon for \"whichever has the night\"): " + spans.length);
  for (const [cls, what] of [["ob-wrow", "sign-up's Connect your wearable"], ["onb-row", "Connect your gear"], ["srow arow icard", "Devices and apps"], ["dvh", "a device's sheet"]]){
    const rows = [...code.matchAll(new RegExp('<div class="' + cls + "[^\\n]{0,160}", "g"))].map(m => m[0]).filter(x => !/^[^>]*">' \+ ic\(/.test(x) && !/'">' \+ ic\(/.test(x));   // a row that draws an app icon (the first-week reminder row) is not a brand row
    t(/const head = \(x, line\) => [^\n]*appTile\(x\)/.test(code) && rows.length > 0 && rows.every(x => /appTile\(|head\(x,/.test(x)), what + " uses appTile() for every row (" + rows.length + ")"); } }
t(/\.dvs \.atile\{width:88px;height:88px/.test(appJs), "a brand's sheet shows its tile at 88px, Garmin's stated minimum");
const swFiles = (read("sw.js").match(/const FILES = [^;]*;/) || [""])[0];
// Dec 26: one listed picture had been deleted on Dec 22, so the service worker never installed on a new phone: no offline copy and no notifications there
{ const gone = [...swFiles.matchAll(/"\.\/([^"]+)"/g)].map(m => m[1]).filter(f => !existsSync(join(ROOT, f))); t(/"\.\/index\.html"/.test(swFiles) && !gone.length, "every file the service worker saves exists" + (gone.length ? ": missing " + gone.join(", ") : "")); }
for (const f of logoFiles) t(swFiles.includes(f.split("/")[1]), f + " is cached by the service worker");
// Dec 5 redesign: logos are footnotes. Activities say where they came from in plain text, and the Works-with row is one bare line.
const wf = (appJs.match(/function worksWith\(\)[\s\S]*?\n\}/) || [""])[0];
t(wf.includes("mix-blend-mode") === false && /<p class="ww">/.test(wf) && !/class="wwc|<span class="wk-l"/.test(wf), "worksWith() is one bare inline row (no chips)");
t(/<p class="ww"><span class="ww-row">/.test(wf) && !/ww-l(?![a-z-])|>Connects to</.test(wf) && !/text-transform\s*:\s*uppercase/.test((appJs.match(/\.ww\{[^}]*\}/) || [""])[0]), "the logo row has no label (Matthew, Dec 8), just the logos on their own row");
t(!/Works with/.test(wf.replace(/\/\*[\s\S]*?\*\//g, "").replace('alt="Works with Apple Health"', "")) && /alt="Compatible with Strava"/.test(wf), "the label doesn't say 'with' twice next to Strava's 'Compatible with Strava' logo, which stays as is");
// Dec 21 (Matthew: "download the official logos and only use the square ones that look good"): the homepage's app strip shows each live app's
// own official file beside its name, at or over its minimum size, and nothing for apps that are not live or not licensed.
{ const strip = (read("home/index.html").match(/<ul class="apps".*?<\/ul>/s) || [""])[0], css = read("home/index.html");
  const files = [...strip.matchAll(/brand\/([a-z0-9-]+\.(?:svg|png|jpg))/g)].map(m => m[1]).sort().join();
  t(files === "compatible-strava-orange.svg,compatible-strava-white.svg,garmin-connect-tile-480.png,oura-logomark-white.png,whoop-puck-black.svg,whoop-puck-white.svg,works-with-apple-health.svg", "the homepage strip uses only the official Garmin, Apple Health, WHOOP, Oura and Strava files (" + files + ")");
  t(/<b>Garmin Connect<\/b>/.test(strip) && /\.sq\{width:44px;height:44px\}/.test(css) && /\.oura\{[^}]*background:#151619/.test(css) && /\.ah\{width:auto;height:38px\}/.test(css), "its tiles are 44px, Garmin's says Garmin Connect, Oura's sits on Oura Black, and Apple's badge is over 30px high");
  t(!/through Strava/.test(css), "the homepage doesn't send other watches through Strava while its spots are limited"); }
t(/\.ww-row\{[^}]*justify-content:center/.test(appJs), "the logo row is centred so it wraps cleanly on a 360px phone");
// Dec 8: the Devices and apps redesign builds its rows with row(...) instead of card(...); the sentence itself must stay word for word.
t(/add\(A\("garmin"\), \{[^\n]*After you connect, you choose whether the AI coach may read them\."/.test(appJs), "the Garmin card says up front that AI use is the member's choice");
t(/mix-blend-mode:screen/.test(appJs), "the Garmin tag's black field is dropped with mix-blend-mode: screen (app; the new homepage shows no Garmin picture)");
t(/const srcName = /.test(appJs) && !/brand\/(strava|garmin|whoop)[a-z-]*\.(svg|png)[^\n]*(?:a\.source|t\.source)/.test(appJs), "workout sources are plain text, with no logo image next to an activity");
t(!/class="gmbtn"|class="ahbtn"|src-garmin|gbadge/.test(appJs), "no big branded Connect buttons or Garmin badges are left");
t(!/Connect with Garmin|CONNECT WITH GARMIN/.test(appJs), "Garmin's button says Connect, not a branded phrase");
t(/small\("dvopen", "Connect", "Connect Garmin"/.test(appJs) && /big\("gmconnect", "Connect Garmin"\)/.test(appJs), "Garmin's Connect opens its sheet (the AI sentence comes first), then connects");
// Dec 21 (Strava's review): every tap that opens Strava's sign-in is Strava's own "Connect with Strava" button, their file byte for byte,
// 48px high, unmodified; joining the waitlist opens no sign-in and keeps Mileset's small button.
t(existsSync(join(ROOT, "brand/strava-connect.svg")) && createHash("sha256").update(read("brand/strava-connect.svg").replaceAll("\r\n", "\n")).digest("hex") === "cc5b78798ae02919cfde7c2d9f66a9298e51d2c0bb3e9523c9d9b1aec8a63857", "the Connect with Strava button is Strava's own file, unchanged");
t(/\.stbtn img\{[^}]*height:48px;width:auto/.test(appJs) && /const stvOfficial = [^\n]*<img src="brand\/strava-connect\.svg" alt="Connect with Strava" width="237" height="48">/.test(appJs), "Strava's button is shown at 48px high and keeps its shape");
t(/const stvBtn = \(\) => stvFull\(\) \? '<button class="abtn"[^']*Join waitlist<\/button>' : stvAsk\(\);/.test(appJs) && /data-act="stvask"/.test(appJs) && /act === "stvask"\)\{ stvSheet\(/.test(appJs), "in the lists Strava has the same small Connect button as the others, and it opens the sheet");
{ const sh = (appJs.match(/function stvSheet\(from\)\{[\s\S]*?\n\}/) || [""])[0];
  t(/stvOfficial\("onbcon"/.test(sh) && /stvOfficial\("stconnect"\)/.test(sh) && !/btn\((?:true, )?"stconnect", "(?:Connect|Reconnect)/.test(appJs) && !/data-act="stconnect"[^>]*>(?:Connect|Reconnect)</.test(appJs), "the sheet holds Strava's own button, and no other button opens Strava's sign-in"); }
t(/choose to use the Connect with\s+Strava button/.test(appJs) && /choose to use the Connect with Strava button/.test(README), "the code comment and README quote Strava guideline 1.1 correctly");

// Dec 5: the in-app welcome screen names the brands once (the Works-with line), has one red primary, and keeps every data-act.
const wel = (appJs.match(/if \(st\.step === -1\)\{[\s\S]*?<\/section>';/) || [""])[0];
// Dec 19 (Build 11, Option A as Matthew approved it): the welcome is calm, the icon, one line and two paths; the watches and apps are
// named once, on "Connect your wearable" (GUIDED_WEARABLES), never as loose text on the welcome
t(wel.length > 0 && (wel.match(/Garmin|Oura|WHOOP/g) || []).length === 0, "the welcome screen names no brands (they're on Connect your wearable)");
t(/const GUIDED_WEARABLES = \[[\s\S]*?"Apple Health"[\s\S]*?"Garmin Connect"[\s\S]*?"Oura"[\s\S]*?"WHOOP"[\s\S]*?"COROS"[\s\S]*?"Strava"/.test(appJs), "Connect your wearable lists Apple Health, Garmin, Oura, WHOOP, COROS and Strava");
// Dec 15 (Matthew: "only two different paths, make an account or login"): Create my plan (d1, the one primary, which ends in the
// account form) and Log in; the separate sign-up button is gone. The sample link stays for test browsers only.
t(["d1", "authlogin", "sample"].every(a => wel.includes('data-act="' + a + '"')) && /class="btn primary block go(?: [^"]*)?"[^>]*data-act="d1"/.test(wel), "the welcome screen keeps Create my plan (the one primary) and Log in");
t(!/style="--c:/.test(wel), "the welcome feature icons share one colour (no per-row tints)");
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
