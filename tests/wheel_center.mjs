// The picked number sits in the middle of the grey bar on every wheel (Boss, Dec 22, 2026). It sat about 6 px high: a font shorthand
// after line-height reset the row's line height. The app's own CSS on each kind of wheel, light and dark.
// Run: node tests/wheel_center.mjs
import {createRequire} from "node:module"; import fs from "node:fs";
const {chromium} = createRequire(import.meta.url)("playwright");
const css = [...fs.readFileSync(new URL("../index.html", import.meta.url), "utf8").matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(x => x[1]).join("\n");
const rows = Array.from({length: 40}, (_, i) => '<div class="wh-i" aria-selected="' + (i === 10) + '">' + i + ' mi</div>').join(""), wh = '<div class="wheels"><i class="wh-band"></i><div class="wh">' + rows + '</div><div class="wh">' + rows + '</div></div>';
const ob = '<div class="ob-wh-wrap"><div class="ob-wh-band"></div>' + ['<div class="ob-wh">', '<div class="ob-wh">'].map(x => x + Array.from({length: 40}, (_, i) => '<button class="ob-wh-opt" aria-selected="' + (i === 10) + '">' + i + ' <small>lb</small></button>').join("") + '</div>').join("") + '</div>';
const KINDS = {"sign-up sheet (height, longest run)": '<div class="ob-psheet">' + wh + '</div>', "sign-up miles": '<div class="ob-miles">' + wh + '</div>', "Goals and plan sheets": '<div class="sheet hpk eds"><div class="eds-b">' + wh + '</div></div>', "log sheets": '<div class="sheet hpk">' + wh + '</div>', "sign-up weight": ob};
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {}); let bad = 0;
for (const theme of ["dark", "light"]) for (const w of [320, 393, 440]) for (const [k, h] of Object.entries(KINDS)){
  const p = await b.newPage({viewport: {width: w, height: 852}}); await p.setContent('<html data-theme="' + theme + '"><style>' + css + ' *{animation:none!important;transition:none!important;scroll-behavior:auto!important}</style><body>' + h + '</body></html>');
  const off = await p.evaluate(() => Math.max(...[...document.querySelectorAll(".wh,.ob-wh")].map(w => { const it = w.children[10], H = it.offsetHeight; w.scrollTop = 10 * H; const r = document.createRange(); r.selectNodeContents(it); const a = r.getBoundingClientRect(), bd = document.querySelector(".wh-band,.ob-wh-band").getBoundingClientRect(); return Math.abs((a.top + a.bottom) / 2 - (bd.top + bd.bottom) / 2); })));
  if (!(off < 1.5)){ bad++; console.log("FAIL " + k + ", " + theme + " " + w + ": " + off.toFixed(1) + " px off"); } await p.close(); }
await b.close(); console.log(bad ? bad + " failed" : "ALL PASS: every wheel's number is centered in its bar"); process.exit(bad ? 1 : 0);
