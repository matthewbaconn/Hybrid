// Scan a barcode has a barcode icon (Dec 15, Matthew: "Use a proper barcode icon for Scan a barcode"). It used "bars", the
// bar-chart icon the app uses for weekly totals and trends, so the row looked like a chart. Reads index.html and checks:
//   - the icon set has a "barcode" icon: a scan frame (four corners) and vertical bars, no chart axis
//   - every Scan a barcode / Scan barcode control uses it, and none uses the chart icon
// Run: node tests/barcode_icon.mjs
import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const icon = k => { const m = html.match(new RegExp("\\n  " + k + ":'([^']*)'")); return m ? m[1] : null; };
const bc = icon("barcode"), chart = icon("bars");
t(!!bc, "the icon set has a barcode icon");
t(bc && (bc.match(/v8/g) || []).length >= 4 && /M3 7V5/.test(bc) && /M21 17v2/.test(bc), "it draws a scan frame and vertical bars");
t(bc && chart && bc !== chart && !/M3 3v16/.test(bc), "it isn't the bar-chart icon");
const uses = [...html.matchAll(/(?:(?:file|row)\("([a-z]+)", "Scan a barcode"|ic\("([a-z]+)"\) \+ '<span>Scan barcode)/g)].map(m => m[1] || m[2]);
t(uses.length >= 3 && uses.every(k => k === "barcode"), "every Scan a barcode control uses it (" + uses.join(", ") + ")");
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
