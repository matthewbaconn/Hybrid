// Design guard (Matthew, Dec 5: "i want the app as smooth as possible and not have to constantly be doing upgrades to make it look official").
// Reads index.html only, with no browser and no network, and fails when a change brings back something the Dec 5 polish took out:
//   1. thin text characters used as icons in buttons (‹ › × + −): arrows, close and steppers are drawn SVG icons
//   2. a typeface other than the app's own (Instrument Sans for text, Archivo for numbers)
//   3. a chosen option drawn in brand red: red is only for actions, a chosen option is white
//   4. "Loading…" as plain text: slow screens show placeholder shapes (skBox) instead
//   5. a new "Are you sure?" pop-up: reversible changes get an Undo toast; confirm() stays only for the ones that delete data
//   6. a sheet without role="dialog" and aria-modal, which screen readers and pull-down-to-close rely on
//   7. APP_VERSION out of step with sw.js's CACHE
// Run: node tests/design_guard.mjs
import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8"), sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const lineOf = i => html.slice(0, i).split("\n").length;
const hits = (re, txt = html) => [...txt.matchAll(re)].map(m => "line " + lineOf(m.index) + ": " + m[0].slice(0, 90));

// 1. text glyph icons
const glyph = hits(/>\s*(?:‹|›|×|\+|−|&lsaquo;|&rsaquo;|&times;)\s*<\/(?:button|i|span)>/g);
t(!glyph.length, "no text characters as icons in buttons (use an SVG: .chev, .rchev, svg.stp)", glyph.join("\n     "));

// 2. typefaces
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const OK_FACES = /^(Instrument Sans|Archivo|system-ui|-apple-system|BlinkMacSystemFont|Segoe UI|Roboto|Helvetica|Arial|sans-serif|ui-monospace|SFMono-Regular|Menlo|monospace|inherit|serif)$/i;
const faces = new Set();
for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/g)) m[1].split(",").map(x => x.trim().replace(/^["']|["']$/g, "")).filter(x => !/^var\(/.test(x)).forEach(x => faces.add(x));
for (const m of css.matchAll(/@font-face\s*{[^}]*font-family\s*:\s*["']?([^;"'}]+)/g)) faces.add(m[1].trim());
for (const m of html.matchAll(/\.font\s*=\s*["'`][^"'`]*?(?:px|em)\s+([^"'`,]+)/g)) faces.add(m[1].trim().replace(/^["']|["']$/g, ""));
const odd = [...faces].filter(f => !OK_FACES.test(f));
t(!odd.length, "only the app's typefaces (Instrument Sans, Archivo, system fallbacks)", "found: " + odd.join(", "));
const link = /fonts\.googleapis\.com\/css2\?([^"']+)/.exec(html);
t(link && /family=Archivo/.test(link[1]) && /family=Instrument\+Sans/.test(link[1]) && (link[1].match(/family=/g) || []).length === 2, "the font link loads exactly Archivo and Instrument Sans");

// 3. chosen options are never red (the last rule for a selector wins, as in the browser)
const SEL = /\[aria-pressed="true"\]|\[aria-selected="true"\]|\[aria-checked="true"\]|:checked|\.(?:on|sel|selected|active|picked)\b(?![-\w])/;
const RED = /var\(--(?:accent|d-red|red)\)|#BE383E|#C8102E|#E5484D/i, last = new Map();
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const bg = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/.exec(m[2]); if (!bg) continue;
  for (let sel of m[1].split(",")) { sel = sel.replace(/\s+/g, " ").trim(); if (SEL.test(sel) && !/steps-bar|rwbar|\.logo|tabbar|\.tl-|::/.test(sel)) last.set(sel, {bg: bg[1], line: lineOf(html.indexOf(m[1].trim()))}); }
}
const red = [...last].filter(([, v]) => RED.test(v.bg)).map(([k, v]) => k + " (line " + v.line + ")");
t(!red.length, "a chosen option is white, never brand red", red.join("\n     "));

// 4. no "Loading…" text in the interface (screen-reader-only labels are fine)
const plain = hits(/<p class="sub">Loading|["']Loading(?: the [a-z]+)?…["']\)/g);
t(!plain.length, "slow screens show placeholder shapes, not \"Loading…\" text", plain.join("\n     "));

// 5. confirm() only where data is deleted for good
const ALLOWED = [/^Disconnect /, /^"Disconnect /, /^Leave this crew/, /^Turn this off\? Your Shortcut/, /^"Send \\"/,
  /^Make a new calendar link\?/, /^Turn off your calendar link\?/];   // Dec 6: a reset or turned-off calendar link can't come back
const conf = [...html.matchAll(/confirm\(\s*("?)([^)]{0,60})/g)].map(m => ({txt: m[2].replace(/^"/, ""), line: lineOf(m.index)})).filter(c => !ALLOWED.some(a => a.test(c.txt) || a.test('"' + c.txt)));
t(!conf.length, "no new \"Are you sure?\" pop-ups: use toast(msg, undo) instead", conf.map(c => "line " + c.line + ": confirm(" + c.txt).join("\n     "));

// 6. sheets are dialogs
const sheets = [...html.matchAll(/<div class="sheet[^"]*"([^>]*)>/g)].filter(m => !/role="dialog"/.test(m[1]) || !/aria-modal="true"/.test(m[1])).map(m => "line " + lineOf(m.index) + ": " + m[0].slice(0, 80));
t(!sheets.length, "every sheet is a dialog (role=\"dialog\" aria-modal=\"true\")", sheets.join("\n     "));

// 7. version and cache move together
const v = /const APP_VERSION = "(\d+)"/.exec(html), c = /const CACHE = "hybrid-v(\d+)"/.exec(sw);
t(v && c && v[1] === c[1], "APP_VERSION matches sw.js CACHE (" + (v && v[1]) + " / " + (c && c[1]) + ")");

console.log(bad ? bad + " design check(s) failed" : "design guard: all checks pass");
process.exit(bad ? 1 : 0);
