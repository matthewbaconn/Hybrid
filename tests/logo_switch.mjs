// The new logo from January 1, 2027, midnight New York time (api/logo_switch.mjs, window.NL in index.html, tools/logo_preview.mjs): nothing changes a second
// before, everything together after, and the iPhone app's own copy never changes.   node tests/logo_switch.mjs   (SHOTS=<folder> saves pictures)
import { chromium } from "playwright"; import fs from "node:fs"; import path from "node:path"; import { createHash } from "node:crypto";
import { LOGO_START, NEW_FILES, logoOn, logoPath, logoHtml } from "../api/logo_switch.mjs"; import { MAIL_HEAD, mailHead } from "../api/mail_look.mjs"; import { serve } from "../tools/logo_preview.mjs"; import { MARK, WORD, wordSvg } from "../tools/logo.mjs";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), rd = p => fs.readFileSync(path.join(ROOT, p)), W = WORD.join("");
let bad = 0; const t = (ok, name) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name); };
const walk = d => fs.readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const APP = rd("index.html").toString(), MIDNIGHT = Date.UTC(2027, 0, 1, 5);

/* 1. the moment, and the files */
t(LOGO_START === MIDNIGHT && new Date(MIDNIGHT).toLocaleString("en-US", {timeZone: "America/New_York"}) === "1/1/2027, 12:00:00 AM", "it starts at midnight New York time on January 1, 2027");
t(APP.includes('Date.now()>=Date.parse("2027-01-01T05:00:00Z")'), "the web app uses the same moment");
t(!logoOn(MIDNIGHT - 1) && logoOn(MIDNIGHT) && logoPath("/home/icon.png", MIDNIGHT - 1) === "/home/icon.png" && logoPath("/home/icon.png", MIDNIGHT) === "/newlogo/home/icon.png" && logoPath("/home/index.html", MIDNIGHT) === "/home/index.html" && logoPath("/plan.js", MIDNIGHT) === "/plan.js", "old files until then, new ones after, everything else untouched");
const have = walk(path.join(ROOT, "newlogo")).map(f => f.slice(path.join(ROOT, "newlogo").length)).sort();
t(JSON.stringify(have) === JSON.stringify([...NEW_FILES].sort()), "the Worker's list is exactly the /newlogo/ folder (" + have.length + " files)");
t(have.every(f => fs.existsSync(path.join(ROOT, f))), "each one replaces a file that exists");
const h = b => createHash("sha1").update(b).digest("hex");
t(have.every(f => h(rd(f)) !== h(rd("newlogo" + f))), "and none is the old picture again " + have.filter(f => h(rd(f)) === h(rd("newlogo" + f))));
const size = b => b.toString("latin1", 1, 4) === "PNG" ? b.readUInt32BE(16) + "x" + b.readUInt32BE(20) : "";
t(have.filter(f => f.endsWith(".png")).every(f => size(rd(f)) === size(rd("newlogo" + f))), "icons and launch pictures keep their sizes");
/* the two script copies may differ from the live files only where the logo is drawn: a fix to the old file must reach the copy too */
const lines = f => rd(f).toString().split("\n"), extra = (a, b) => { const B = new Map(); lines(b).forEach(l => B.set(l, (B.get(l) || 0) + 1)); return lines(a).filter(l => { const n = B.get(l) || 0; if (n) B.set(l, n - 1); return !n; }); };
{ const o = extra("share.js", "newlogo/share.js"); t(o.length <= 13 && o.every(l => /shC|SH_MARK|shLogo|foot|MILESET|mw \+ gap|ph = tall/.test(l)), "newlogo/share.js is share.js with only the logo changed" + (o.length > 13 ? " (" + o.length + " lines)" : "")); if (process.env.V) console.log(o.map(l => l.slice(0, 90)).join("\n")); }
{ const o = extra("home/theme.js", "newlogo/home/theme.js"); t(o.length <= 6 && o.every(l => /\.bw|tsw|drops the word/.test(l)), "newlogo/home/theme.js is theme.js with only the top bar changed"); }

t(/NEW_ID = NL && NEW_BASE < "2027-01-01" \? "2027-01-01" : NEW_BASE/.test(APP) && /\.\.\.\(NL \? \[\["star", "A new Mileset logo"/.test(APP), "What's new mentions it from the same moment, not before");

/* 2. the shapes are Daniel's */
t(APP.includes('viewBox="0 0 354.77 266.04" fill="currentColor" aria-hidden="true"><path d="' + MARK + '"') && APP.includes(W) && rd("newlogo/share.js").toString().includes(MARK) && rd("newlogo/share.js").toString().includes(W) && rd("api/logo_switch.mjs").toString().includes(W), "the app, the share pictures and the website draw exactly the shapes in tools/logo.mjs");
t(have.filter(f => f.endsWith(".svg")).every(f => rd("newlogo" + f).toString().includes(MARK)), "so do the tab icons");
t(wordSvg("#000").includes(W), "the word file is the same lettering");

/* 3. every page of the website */
const pages = [...fs.readdirSync(path.join(ROOT, "home")).filter(f => /\.html$/.test(f) && !/^google/.test(f)).map(f => "home/" + f), "privacy.html"]; let bars = 0; const wrong = [];
for (const f of pages){ const o = rd(f).toString(), n = logoHtml(o); if (/<a class="(mark|brand)"/.test(o)){ bars++; if (!n.includes('aria-label="Mileset home"><svg') || /<a class="(mark|brand)"[^>]*><(img|span)/.test(n)) wrong.push(f); } if (/favicon\.(ico|svg)\?v=[^4]|apple-touch-icon\.png\?v=[^3]/.test(n)) wrong.push(f + " tab icon"); if (/\/og-[a-z]+\.jpg"/.test(n)) wrong.push(f + " link preview"); if (n.length < o.length - 60) wrong.push(f + " short"); }
t(!wrong.length && bars >= 34, bars + " website pages get the word alone in the top bar, " + pages.length + " get the new tab icon " + wrong);

/* the iPhone frames wait for the same moment: every page that draws a phone links them, and they apply only with the drawn word in the top bar */
{ const css = rd("home/iphone.css").toString().replace(/\/\*[\s\S]*?\*\//g, ""), ON = "html:has(a.mark>svg,a.brand>svg) ", phones = pages.filter(f => /class="(phone|ph|shot)[" ]/.test(rd(f)));
  t([...css.matchAll(/([^{}]+)\{/g)].every(m => m[1].trim().split(",\n").every(x => x.startsWith(ON))), "home/iphone.css changes nothing before the new top bar");
  t(phones.length >= 7 && phones.every(f => rd(f).includes('href="/iphone.css"') && !/<a class="(mark|brand)"[^>]*><svg/.test(rd(f)) && /<a class="(mark|brand)"[^>]*><svg/.test(logoHtml(rd(f).toString()))), phones.length + " pages with a phone on them get the iPhone frame at midnight, not before"); }

/* 4. emails */
t(mailHead(MIDNIGHT - 1) === MAIL_HEAD && /mileset-logo-m-192\.png"/.test(mailHead(MIDNIGHT)) && mailHead(MIDNIGHT).indexOf("<img") < mailHead(MIDNIGHT).indexOf("</tr><tr>") && mailHead(MIDNIGHT).indexOf("MILESET<") > mailHead(MIDNIGHT).indexOf("</tr><tr>"), "emails: today's header until midnight, then the M above MILESET");

{ const { mailPage, shot } = await import("../api/mail_look.mjs"), now = Date.now, at = x => { Date.now = () => x; const h = mailPage({subject: "x", inner: shot("today"), foot: "f"}); Date.now = now; return h; };
  t(/app-today\.jpg"/.test(at(MIDNIGHT - 1)) && at(MIDNIGHT - 1).includes(MAIL_HEAD) && /app-today\.jpg\?v=2"/.test(at(MIDNIGHT)) && at(MIDNIGHT).includes("brand/mileset-logo-m-192.png\"") && !at(MIDNIGHT).includes("mileset-mark-192") && rd("brand/mileset-logo-m-192.png").equals(rd("newlogo/brand/mileset-mark-192.png")), "a whole email changes at midnight, and its pictures get a new address so Gmail doesn't show its old copy"); }
/* the switch's class is its own: it was "nl" at first, which the app's native list already uses, so every h2 would have shrunk on January 1 (Dec 29) */
{ const css = [...APP.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, ""), cls = (APP.match(/if\(NL\)document\.documentElement\.classList\.add\("([\w-]+)"\)/) || [])[1];
  const uses = css.match(new RegExp("[^{},]*\\." + cls + "(?![\\w-])[^{},]*", "g")) || [], odd = uses.map(x => x.trim()).filter(x => !new RegExp("^(html(\\[[^\\]]*\\])?(\\." + cls + "|:not\\(\\." + cls + "\\))|\\." + cls + ") ?([#.]|\\[)").test(x) || /^\S+ (section|h\d|p|button)\b/.test(x));
  t(cls === "newlogo" && uses.length > 40 && !odd.length && !new RegExp('class="[^"]*\\b' + cls + '\\b').test(APP), "the switch's class is used only by the logo's own rules " + odd.slice(0, 3)); }

/* 5. in a browser: before, after, and the iPhone app's own copy */
const servers = [await serve("site", 8171, false), await serve("site", 8172, true), await serve("app", 8173, false), await serve("app", 8174, true)], b = await chromium.launch();
const SH = process.env.SHOTS; if (SH) fs.mkdirSync(SH, {recursive: true});
async function open(url, at, o = {}){ const ctx = await b.newContext({viewport: {width: o.w || 393, height: o.h || 852}, colorScheme: "dark", serviceWorkers: "block"}), p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.got = {};
  p.on("response", async r => { const f = new URL(r.url()).pathname; if (/\.(png|ico|svg)$/.test(f)) p.got[f] = h(await r.body().catch(() => "")); });
  await p.route(/^https?:\/\/(?!localhost)/, r => /workers\.dev/.test(r.request().url()) ? r.fulfill({json: {}}) : r.abort()); await p.clock.install({time: at}); if (o.init) await p.addInitScript(o.init); await p.goto(url); await p.clock.runFor(o.run ?? 3000); await p.waitForTimeout(200); return p; }
try {
  for (const u of ["/", "/hyrox-training-plan", "/terms", "/privacy", "/founder", "/get-the-app"]){
    let p = await open("http://localhost:8171" + u, MIDNIGHT - 60e3); const before = await p.evaluate(() => { const a = document.querySelector("a.mark,a.brand"); return {svg: !!a.querySelector("svg"), txt: a.textContent}; }); await p.context().close();
    t(!before.svg && /mileset/i.test(before.txt), u + " a minute before: the old top bar");
    for (const w of [320, 393, 1280]){ p = await open("http://localhost:8172" + u, MIDNIGHT + 1000, {w});
      const a = await p.evaluate(() => { const a = document.querySelector("a.mark,a.brand"), s = a.querySelector("svg"), r = s && s.getBoundingClientRect(), k = a.getBoundingClientRect(); return {imgs: a.querySelectorAll("img").length, txt: a.textContent.trim(), h: r && r.height, w: r && r.width, tap: k.height, over: document.documentElement.scrollWidth - innerWidth}; });
      t(a.imgs === 0 && a.txt === "" && a.h >= 10 && a.h <= 15.5 && a.w > 70 && a.tap >= 30 && a.over <= 0 && !p.errs.length, u + " after, " + w + " wide: only the word, it fits " + (p.errs[0] || "")); 
      if (SH && w !== 320) await p.screenshot({path: SH + "/site" + u.replace(/\//g, "-") + "-" + w + ".png"}); await p.context().close(); } }
  const look = p => p.evaluate(() => { const tb = document.querySelector(".tabbar .tb-today"); return {nl: NL, tab: tb.textContent.trim(), name: tb.getAttribute("aria-label"), box: tb.querySelector("svg").getAttribute("viewBox"), wel: !!document.querySelector(".wel-word .word-l"), old: !!document.querySelector(".wel-brand img")}; });
  { const p = await open("http://localhost:8173/", MIDNIGHT - 60e3), a = await look(p); t(!a.nl && a.tab === "Today" && a.box === "462 145 103 446" && !a.wel && a.old && !p.errs.length, "web app a minute before: nothing new " + JSON.stringify(a) + p.errs); await p.context().close(); }
  for (const th of ["dark", "light"]){ const p = await open("http://localhost:8174/", MIDNIGHT + 1000, {init: `localStorage.setItem("hy-theme","${th}")`}), a = await look(p);
    t(a.nl && a.tab === "" && a.name === "Today" && a.box === "0 0 354.77 266.04" && a.wel && !a.old && !p.errs.length, "web app after, " + th + ": the word on top, the M in the middle tab " + p.errs); if (SH) await p.screenshot({path: SH + "/app-welcome-" + th + ".png"}); await p.context().close(); }
  { const p = await open("http://localhost:8174/", MIDNIGHT + 1000, {init: 'window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}, registerPlugin: () => ({})}'}), a = await p.evaluate(() => ({nl: NL, c: document.documentElement.classList.contains("newlogo"), old: document.querySelector(".tabbar .tb-today").textContent.trim()})); t(!a.nl && !a.c && a.old === "Today", "inside the iPhone app the date changes nothing"); await p.context().close(); }
  { const p = await open("http://localhost:8174/?newlogo=1", MIDNIGHT - 9e8); t((await look(p)).nl, "?newlogo=1 shows it early on this computer"); await p.context().close(); t(/\^\(localhost\|127/.test(APP.match(/window\.NL=.*/)[0]), "and only on this computer"); }
} finally { await b.close(); servers.forEach(s => s.close()); }
console.log(bad ? bad + " failed" : "logo switch: all checks pass"); process.exit(bad ? 1 : 0);
