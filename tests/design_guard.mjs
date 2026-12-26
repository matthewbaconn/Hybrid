// Design guard (Matthew, Dec 5: "i want the app as smooth as possible and not have to constantly be doing upgrades to make it look official").
// Reads index.html only, with no browser and no network, and fails when a change brings back something the Dec 5 polish took out:
//   1. thin text characters used as icons in buttons (‹ › × + −): arrows, close and steppers are drawn SVG icons
//   2. a typeface other than the app's own (Apple's system font for text, Archivo for numbers: Boss's pick B, Dec 21)
//   3. a chosen option drawn in brand red: red is only for actions, a chosen option is white
//   4. "Loading…" as plain text: slow screens show placeholder shapes (skBox) instead
//   5. a new "Are you sure?" pop-up: reversible changes get an Undo toast; confirm() stays only for the ones that delete data
//   6. a sheet without role="dialog" and aria-modal, which screen readers and pull-down-to-close rely on
//   8/9. root text size and page edges, and one set of sizes, colors and corners (tests/design_tokens.mjs)
//   7. APP_VERSION out of step with sw.js's CACHE
// Run: node tests/design_guard.mjs
import fs from "node:fs"; import path from "node:path";
import { checkTokens } from "./design_tokens.mjs";
import { checkPromises } from "./promises.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8"), sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const lineOf = i => html.slice(0, i).split("\n").length;
const hits = (re, txt = html) => [...txt.matchAll(re)].map(m => "line " + lineOf(m.index) + ": " + m[0].slice(0, 90));

// 1. text glyph icons
const glyph = hits(/>\s*(?:‹|›|×|\+|−|&lsaquo;|&rsaquo;|&times;)\s*<\/(?:button|i|span)>/g);
t(!glyph.length, "no text characters as icons in buttons (use an SVG: .chev, .rchev, svg.stp)", glyph.join("\n     "));

// 1b. every icon asked for by name exists: ic("swim") drew an empty space for weeks, with no error anywhere (Dec 23)
{ const a = html.indexOf("const IC = {"), have = new Set([...html.slice(a, html.indexOf("\n};", a)).matchAll(/(?:^|',)\s*(\w+):\s*'/gm)].map(m => m[1])), gone = [];
  for (const m of html.matchAll(/(?<![\w$.])ic\(((?:[^()"']|"[^"]*"|'[^']*')*)\)/g)) for (const s of m[1].split(/,\s*(?=["'][^"']*["']\s*$)/)[0].matchAll(/([=!]==?\s*)?["']([a-z]\w*)["']/g)) if (!s[1] && !have.has(s[2])) gone.push("line " + lineOf(m.index) + ": " + m[0].slice(0, 90));
  for (const m of html.matchAll(/const \w+_(?:IC|GL) = \{([^<>]*?)\};/g)) for (const s of m[1].matchAll(/:\s*\[?"(\w+)"/g)) if (!have.has(s[1])) gone.push("line " + lineOf(m.index) + ": " + s[1]);
  t(have.size > 30 && !gone.length, "every icon asked for by name exists in IC", gone.join("\n     ")); }

// 2. typefaces
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const OK_FACES = /^(Archivo|system-ui|-apple-system|BlinkMacSystemFont|Segoe UI|Roboto|Helvetica|Arial|sans-serif|ui-monospace|SFMono-Regular|Menlo|monospace|inherit|serif)$/i;
const faces = new Set();
for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/g)) m[1].split(",").map(x => x.trim().replace(/^["']|["']$/g, "")).filter(x => !/^var\(/.test(x)).forEach(x => faces.add(x));
for (const m of css.matchAll(/@font-face\s*{[^}]*font-family\s*:\s*["']?([^;"'}]+)/g)) faces.add(m[1].trim());
for (const m of html.matchAll(/\.font\s*=\s*["'`][^"'`]*?(?:px|em)\s+([^"'`,]+)/g)) faces.add(m[1].trim().replace(/^["']|["']$/g, ""));
const odd = [...faces].filter(f => !OK_FACES.test(f));
t(!odd.length, "only the app's typefaces (Apple system font, Archivo, system fallbacks)", "found: " + odd.join(", "));
const link = /fonts\.googleapis\.com\/css2\?([^"']+)/.exec(html);
t(link && /family=Archivo/.test(link[1]) && (link[1].match(/family=/g) || []).length === 1, "the font link loads exactly Archivo");

// 3. chosen options are never red (the last rule for a selector wins, as in the browser)
const SEL = /\[aria-pressed="true"\]|\[aria-selected="true"\]|\[aria-checked="true"\]|:checked|\.(?:on|sel|selected|active|picked)\b(?![-\w])/;
const RED = /var\(--(?:accent|d-red|red)\)|#BE383E|#FF4D5E|#A81F23|#C8102E|#E5484D/i, last = new Map();
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const bg = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/.exec(m[2]); if (!bg) continue;
  for (let sel of m[1].split(",")) { sel = sel.replace(/\s+/g, " ").trim(); if (SEL.test(sel) && !/steps-bar|rwbar|\.logo|tabbar|\.tl-|::/.test(sel)) last.set(sel, {bg: bg[1], line: lineOf(html.indexOf(m[1].trim()))}); }
}
// the locked color key v3 (Dec 21) draws a selected tab, segment and day in Mileset red; these are those, plus the run days on the
// Training plan page (Dec 22, the drawing Boss approved: run days red, lift days Bone or black, as on the calendar)
const KEY_RED = /^(?:\.pa-seg button|\.fz \.fd-d|\.apl-g button|\.ed-d\.run)\[/;
const red = [...last].filter(([k, v]) => RED.test(v.bg) && !KEY_RED.test(k)).map(([k, v]) => k + " (line " + v.line + ")");
t(!red.length, "a chosen option is white, never brand red", red.join("\n     "));

// 4. no "Loading…" text in the interface (screen-reader-only labels are fine)
const plain = hits(/<p class="sub">Loading|["']Loading(?: the [a-z]+)?…["']\)/g);
t(!plain.length, "slow screens show placeholder shapes, not \"Loading…\" text", plain.join("\n     "));

// 5. confirm() only where data is deleted for good
const ALLOWED = [/^Disconnect /, /^"Disconnect /, /^Leave this club/, /^Turn this off\? Your Shortcut/, /^"Send \\"/,
  /^Make a new calendar link\?/, /^Turn off your calendar link\?/];   // Dec 6: a reset or turned-off calendar link can't come back
const conf = [...html.matchAll(/confirm\(\s*("?)([^)]{0,60})/g)].map(m => ({txt: m[2].replace(/^"/, ""), line: lineOf(m.index)})).filter(c => !ALLOWED.some(a => a.test(c.txt) || a.test('"' + c.txt)));
t(!conf.length, "no new \"Are you sure?\" pop-ups: use toast(msg, undo) instead", conf.map(c => "line " + c.line + ": confirm(" + c.txt).join("\n     "));

// 6. sheets are dialogs
const sheets = [...html.matchAll(/<div class="sheet[^"]*"([^>]*)>/g)].filter(m => !/role="dialog"/.test(m[1]) || !/aria-modal="true"/.test(m[1])).map(m => "line " + lineOf(m.index) + ": " + m[0].slice(0, 80));
t(!sheets.length, "every sheet is a dialog (role=\"dialog\" aria-modal=\"true\")", sheets.join("\n     "));

// 7. version and cache move together
const v = /const APP_VERSION = "(\d+)"/.exec(html), c = /const CACHE = "hybrid-v(\d+)"/.exec(sw);
t(v && c && v[1] === c[1], "APP_VERSION matches sw.js CACHE (" + (v && v[1]) + " / " + (c && c[1]) + ")");

// 8. page scale and root text size stay as they were (Dec 11: #535 added a second 16px page edge for every build, so on an
// iPhone Settings, Activities, Plan and Food rendered 32px narrower and looked shrunk). The viewport tags, the root and body text
// size, text-size-adjust, and every side padding, zoom or scale on html, :root, body, #app and .wrap must match this list
// exactly. A deliberate design change updates the list in the same PR (and the nightly baseline, tests/screen_size_audit.mjs).
const VIEWPORTS = ["width=device-width,initial-scale=1,viewport-fit=cover",   // the page, web and Home Screen
  "width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"];   // the iPhone app: same scale, no pinch zoom
const vps = [...html.matchAll(/<meta name="viewport" content="([^"]*)"|vp\.content = "([^"]*)"/g)].map(m => m[1] || m[2]);
t(vps[0] === VIEWPORTS[0] && vps.every(x => VIEWPORTS.includes(x)), "viewport tags unchanged (" + VIEWPORTS[0] + ")", "found: " + vps.join(" | "));
const ROOT_SIZING = [
  'html: -webkit-text-size-adjust:100% | text-size-adjust:100%',
  'body: font:var(--fs-15)/1.55 var(--f-body) | padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) 0 env(safe-area-inset-left,0px)',
  '.wrap: padding:14px 14px calc(118px + env(safe-area-inset-bottom,0px))',
  '.wrap: padding-inline:14px',
  '.wrap: padding:0 0 calc(92px + env(safe-area-inset-bottom,0px))',
  'html,body: -webkit-text-size-adjust:100%',
  '.wrap: padding-left:16px | padding-right:16px',
  '.wrap: padding-inline:0'];
const sizing = [];
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].replace(/\s+/g, " ").trim();
  if (!sel.split(",").some(s => /^(?:html|:root|body|#app|(?:#app)?\.wrap)(?:[.:#[][^ >+~]*)?$/.test(s.trim()))) continue;
  const d = m[2].match(/(?:^|;)\s*(?:padding(?:-left|-right|-inline(?:-start|-end)?)?|zoom|font-size|font|transform|scale|-webkit-text-size-adjust|text-size-adjust)\s*:[^;]*/g);
  if (d) sizing.push(sel + ": " + d.map(x => x.replace(/^;?\s*/, "").trim()).join(" | "));
}
// in order and counted, so a second copy of an existing rule (exactly what #535 added) is caught too
const same = sizing.length === ROOT_SIZING.length && sizing.every((x, i) => x === ROOT_SIZING[i]);
const extra = sizing.filter((x, i) => x !== ROOT_SIZING[i]), gone = ROOT_SIZING.filter((x, i) => x !== sizing[i]);
t(same, "root text size, text-size-adjust and page edges unchanged (no extra page edge, zoom or scale)",
  [...extra.map(x => "new:  " + x), ...gone.map(x => "gone: " + x)].join("\n     "));

// 9. one set of text sizes, colors and corners (tests/design_tokens.mjs has the rules and how to fix a failure)
t((/--fs-15:([^;]+)/.exec(html) || [])[1] === "0.9375rem", "body text is still 15px (--fs-15)");
for (const r of checkTokens(html)) t(!r.bad.length, "tokens: " + r.name, r.bad.slice(0, 25).join("\n     "));

// 10. the words against the code they describe (tests/promises.mjs)
for (const r of checkPromises()) t(!r.bad.length, "promises: " + r.name, r.bad.slice(0, 25).join("\n     "));

// 11. the rules that protect a member stay free (tests/free_safety.mjs throws when one doesn't)
try { await import("./free_safety.mjs"); t(true, "safety rules stay free"); } catch (e){ t(false, "safety rules stay free", e.message); }

console.log(bad ? bad + " design check(s) failed" : "design guard: all checks pass");
process.exit(bad ? 1 : 0);
