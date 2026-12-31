// Workout category colours: numbers, not eyeballing. Reads the --cat-* tokens out of index.html (dark :root and
// html[data-theme="light"]), then checks every pair of fills (CIEDE2000) in normal vision and under protan/deutan/tritan
// simulation (Machado 2009, severity 1.0, linear RGB), and each fill's contrast against its card surface.
// Dec 21, 2026: Boss locked the color key (v3): every run is Mileset Red in three strengths, race is the same red, other cardio is
// rose, rest is ash, and an icon, shape or word always goes with it. So those can't be 20 apart, and that isn't asked of them:
//   - a mark is 3:1 on its card, by its fill or, for the paler reds, by the edge drawn around it (--cat-edge)
//   - the words on a filled day are 4.5:1 on it (--ct in .cl)
//   - easy still steps apart from tempo and long (9 or more); tempo and long do in light, and on dark they are the same red (Boss, Dec 31: one
//     red everywhere), so there a long run is the longer mark, with a line under it once done, and strength, the one other kind, stays 20 apart from every kind (10 when color blind)
//   - the rest of the pairs are printed, not judged: race has its diamond, rest its hollow dot, cardio its icon and word
// Run: node tests/cat_colors.mjs   (exit 1 on failure)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "index.html"), "utf8");
const KINDS = ["easy", "tempo", "long", "strength", "cross", "race", "extra", "rest"];
const block = html.slice(html.indexOf("/* ===== DESIGN TOKENS"), html.indexOf("</style>", html.indexOf("/* ===== DESIGN TOKENS")));
function tokens(sel, base = {}) {   // the light block lists only what differs from dark
  const i = block.indexOf(sel + "{"); if (i < 0) throw new Error("missing " + sel);
  const body = block.slice(i, block.indexOf("}", i)), out = {};
  for (const k of KINDS) { const m = body.match(new RegExp("--cat-" + k + ":(#[0-9A-Fa-f]{6})")); if (!m && !base[k]) throw new Error("missing --cat-" + k + " in " + sel); out[k] = m ? m[1].toUpperCase() : base[k]; }
  return out;
}
const THEMES = { dark: { t: tokens(":root"), surf: "#14151A" }, light: { t: tokens('html[data-theme="light"]:root', tokens(":root")), surf: "#FFFFFF" } };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const gam = c => { c = Math.min(1, Math.max(0, c)); return c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055; };
const MACH = {
  normal: null,
  protan: [[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]],
  deutan: [[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.011820, .042940, .968881]],
  tritan: [[1.255528, -.076749, -.178779], [-.078411, .930809, .147602], [.004733, .691367, .303900]],
};
const sim = (h, m) => { const l = rgb(h).map(lin); return MACH[m] ? MACH[m].map(r => r[0] * l[0] + r[1] * l[1] + r[2] * l[2]) : l; };
function lab(l) { // linear sRGB -> Lab D65
  const X = (.4124564 * l[0] + .3575761 * l[1] + .1804375 * l[2]) / .95047, Y = .2126729 * l[0] + .7151522 * l[1] + .0721750 * l[2], Z = (.0193339 * l[0] + .1191920 * l[1] + .9503041 * l[2]) / 1.08883;
  const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116, fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function de00(a, b) {
  const [L1, a1, b1] = a, [L2, a2, b2] = b, rad = Math.PI / 180, deg = 180 / Math.PI;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2, G = .5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const ap1 = (1 + G) * a1, ap2 = (1 + G) * a2, Cp1 = Math.hypot(ap1, b1), Cp2 = Math.hypot(ap2, b2);
  const hp = (y, x) => { if (!x && !y) return 0; const h = Math.atan2(y, x) * deg; return h < 0 ? h + 360 : h; };
  const h1 = hp(b1, ap1), h2 = hp(b2, ap2), dL = L2 - L1, dC = Cp2 - Cp1;
  let dh = 0; if (Cp1 * Cp2) { dh = h2 - h1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin(dh * rad / 2), Lb = (L1 + L2) / 2, Cpb = (Cp1 + Cp2) / 2;
  let hb = h1 + h2; if (Cp1 * Cp2) { hb = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : (h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2); }
  const T = 1 - .17 * Math.cos((hb - 30) * rad) + .24 * Math.cos(2 * hb * rad) + .32 * Math.cos((3 * hb + 6) * rad) - .2 * Math.cos((4 * hb - 63) * rad);
  const Sl = 1 + .015 * (Lb - 50) ** 2 / Math.sqrt(20 + (Lb - 50) ** 2), Sc = 1 + .045 * Cpb, Sh = 1 + .015 * Cpb * T;
  const Rt = -2 * Math.sqrt(Cpb ** 7 / (Cpb ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hb - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}
const lum = l => .2126 * l[0] + .7152 * l[1] + .0722 * l[2];
const contrast = (a, b) => { const x = lum(sim(a, "normal")), y = lum(sim(b, "normal")); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
// the reds are drawn with an edge in --cat-edge (light on dark, red in Light; on dark the long run and race too); the words on a filled day come from .cl's --ct
const EDGE = Object.fromEntries([["dark", ":root{"], ["light", 'html[data-theme="light"]:root{']].map(([k, sel]) => { const i = block.indexOf(sel), m = /--cat-edge:(#[0-9A-Fa-f]{6})/.exec(block.slice(i, block.indexOf("}", i))); if (i < 0 || !m) throw new Error("no --cat-edge in " + k); return [k, m[1]]; }));
if (!/\.wb\.c-easy[^{]*,\.wb\.c-tempo[^{]*:is\(\.c-long,\.c-race\)[^{]*\{box-shadow:[^}]*var\(--cat-edge\)/.test(html) || !/\.cl\.c-easy,\.cl\.c-tempo,\.cl\.c-long,\.cl\.c-race\{box-shadow:[^}]*var\(--cat-edge\)/.test(html)) throw new Error("the easy and tempo marks lost their edge (--cat-edge)");
if (!/\.wb\.c-long\{width:30px/.test(html) || !/\.cl\.c-long\.s-done\{box-shadow:inset 0 -2px 0 var\(--ink\)\}/.test(html)) throw new Error("the long run lost its longer mark or its line: on dark nothing else tells it from a workout");
const EDGED = {dark: ["easy", "tempo", "long", "race"], light: ["easy", "tempo"]}, TOK = {dark: {ink: "#F6F2EB", "on-ink": "#090A0D", "on-red": "#F6F2EB", black: "#000000"}, light: {ink: "#090A0D", "on-ink": "#F6F2EB", "on-red": "#F6F2EB", black: "#000000"}};
const words = (k, theme) => { const m = new RegExp("\\.cl\\.c-" + k + "\\{[^}]*--ct:var\\(--([a-z-]+)\\)").exec(html); if (!m || !TOK[theme][m[1]]) throw new Error("no text color for .cl.c-" + k); return TOK[theme][m[1]]; };
// not planned is a gray plus (Dec 30), so against the rest dot and the cardio bar its shape does the telling: it must keep that shape
if (!/\.wb\.c-extra\{width:11px;height:11px;/.test(html) || !/\.cl\.c-extra::before\{content:"\+"/.test(html)) throw new Error("the not planned mark lost its plus");
let fail = 0; const mins = {};
for (const [name, { t, surf }] of Object.entries(THEMES)) {
  console.log("\n== " + name + " (surface " + surf + ")");
  console.log("fill      hex      contrast");
  for (const k of KINDS) { const c = contrast(t[k], surf); const e = EDGED[name].includes(k) ? contrast(EDGE[name], surf) : 0, ok = Math.max(c, e) >= 3; if (!ok) fail++; console.log(k.padEnd(9), t[k], c.toFixed(2).padStart(6), ok ? e ? "  its edge " + e.toFixed(2) : "" : "  FAIL < 3"); mins[name + " contrast"] = Math.min(mins[name + " contrast"] ?? 99, Math.max(c, e)); }
  for (const k of KINDS.filter(k => k !== "rest")) { const w = words(k, name), c = contrast(w, t[k]); if (c < 4.5) fail++; console.log("words on " + k.padEnd(9), w, c.toFixed(2).padStart(6), c < 4.5 ? "  FAIL < 4.5" : ""); }
  console.log("\npair".padEnd(18) + Object.keys(MACH).map(m => m.padStart(8)).join(""));
  for (let i = 0; i < KINDS.length; i++) for (let j = i + 1; j < KINDS.length; j++) {
    const a = KINDS[i], b = KINDS[j]; let row = (a + "/" + b).padEnd(18), note = "";
    for (const m of Object.keys(MACH)) {
      const d = de00(lab(sim(t[a], m)), lab(sim(t[b], m))), run = [a, b].every(k => ["easy", "tempo", "long"].includes(k)), need = run ? (m === "normal" ? 9 : 8) : m === "normal" ? 20 : 10, sameRed = name === "dark" && [a, b].every(k => ["tempo", "long"].includes(k)), exempt = sameRed || !run && ![a, b].includes("strength") && (![a, b].includes("extra") || ["rest", "cross"].some(k => [a, b].includes(k)));
      const key = name + " " + m; mins[key] = Math.min(mins[key] ?? 99, exempt ? 99 : d);
      let flag = ""; if (d < need) { if (exempt) note = "  (told apart by its shape, icon or word)"; else { fail++; flag = "!"; } }
      row += (d.toFixed(1) + flag).padStart(8);
    }
    console.log(row + note);
  }
}
console.log("\nminimums (judged pairs):"); for (const [k, v] of Object.entries(mins)) console.log(" ", k.padEnd(18), v.toFixed(2));
console.log(fail ? "\nFAIL: " + fail + " check(s)" : "\nOK"); process.exit(fail ? 1 : 0);
