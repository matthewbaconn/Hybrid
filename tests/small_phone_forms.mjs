// Meal prep and Race fueling on small phones (Dec 25, 2026): a row's name and its value share one line, nothing is cut off, whichever choice is picked.
// Drawn from the app's own CSS and form rows, at 320 and 375 wide, with normal and larger text.   node tests/small_phone_forms.mjs
import {readFileSync} from "node:fs"; import {chromium} from "playwright";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8"), css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");
const opts = id => { const i = html.indexOf('<select id="' + id + '">'), m = html.slice(i, html.indexOf("</select>", i)); return [...m.matchAll(/\["?[\w-]+"?, ?"([^"]+)"\]|>([\w ()]+)<\/option>/g)].map(x => x[1] || x[2]); };
if (opts("mp-diet").length < 4 || opts("mp-time").length < 2){ console.log("FAIL can't find the choices in index.html"); process.exit(1); }
const UP = (html.match(/const UPDOWN = '([^']+)'/) || [])[1], sel = (n, id, o) => '<label class="lgA-row"><span>' + n + '</span><span class="selw"><select id="' + id + '">' + opts(id).map(x => "<option" + (x === o ? " selected" : "") + ">" + x + "</option>").join("") + "</select>" + UP + "</span></label>";
const row = (n, v, u) => '<label class="lgA-row"><span>' + n + '</span><input type="text" value="' + v + '">' + (u ? "<em>" + u + "</em>" : "") + "</label>";
const b = await chromium.launch(); let bad = 0;
for (const [w, fs] of [[320, "100%"], [375, "100%"], [320, "125%"], [375, "125%"]]) for (const d of opts("mp-diet")) for (const c of opts("mp-time")){
  const p = await b.newPage({viewport: {width: w, height: 700}}); await p.setContent('<!DOCTYPE html><html style="font-size:' + fs + '"><style>' + css + '</style><div id="app" class="wrap"><div class="view"><section class="card form"><div class="lgA-card wform-ios ios-form">' + sel("Eating style", "mp-diet", d) + sel("Cooking time", "mp-time", c) + row("Expected time", "1:50", "h:mm") + row("Temperature", "70", "°F") + "</div></section></div></div>");
  const r = await p.evaluate(() => [...document.querySelectorAll(".lgA-row")].map(e => { const R = x => x.getBoundingClientRect(), n = R(e.children[0]), v = R(e.children[1]), s = e.querySelector("select"), row = R(e); let cut = 0; if (s){ const c = document.createElement("canvas").getContext("2d"); c.font = getComputedStyle(s).font; cut = c.measureText(s.selectedOptions[0].text).width - s.clientWidth; }
    return {n: e.children[0].textContent, side: v.top < n.bottom && v.left >= n.right - 1, in: [...e.children].every(x => R(x).right <= row.right + 1 && R(x).left >= row.left - 1 && R(x).top < n.bottom), cut: Math.round(cut)}; }));
  const f = r.filter(x => !x.side || !x.in || x.cut > 1); if (f.length){ bad++; console.log("FAIL " + w + " " + fs + ", " + d + ", " + c, JSON.stringify(f)); } await p.close(); }
await b.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
