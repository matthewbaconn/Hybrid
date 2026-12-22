// Design tokens (Boss, Dec 21, 2026: one fixed set of text sizes, colors and corners on every screen, so Mileset looks like one designed app).
// Every size, color and corner is defined once, in the DESIGN TOKENS block at the top of index.html's styles. This reads index.html only (no
// browser, no network) and fails, with the line, when anything outside that block:
//   1. sets a text size that isn't a --fs-* token
//   2. rounds a corner with anything but a --r-* token (or 50% for a circle)
//   3. writes a raw color (#hex, rgb(), hsl(), white, black) instead of a color token
//   4. uses a weight heavier than 700, or a name (var(--x)) nobody defines
//   5. defines a token a second time, or the light look leaves a dark color without a light one
// Fix: use the nearest token. A new color goes in BOTH the dark and the light block; there are no new text sizes or corners.
// Run: node tests/design_tokens.mjs   (design_guard.mjs runs it too, so pull request checks cover it)
import fs from "node:fs"; import path from "node:path";

const SIZES = {11: "0.6875rem", 12: "0.75rem", 13: "0.8125rem", 15: "0.9375rem", 17: "1.0625rem", 20: "1.25rem", 22: "1.375rem", 28: "1.75rem", 34: "2.125rem", 44: "2.75rem", 56: "3.5rem", 72: "4.5rem"};
const CORNERS = {xs: "4px", sm: "8px", in: "12px", card: "16px", sheet: "20px", pill: "999px"};
// The only places allowed a raw color: other companies' brand marks, and the Appearance picker's little previews of each look
const BRAND = /\.thm-|\.src-strava|\.btn\.strava|\.brt|\.ob-ah(?:tile|icon)|\.tb-lens/;
const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(|(?<![-\w.])(?:white|black)(?![-\w])/;

export function checkTokens(html){
  const out = [], add = (name, bad) => out.push({name, bad});
  const lineAt = i => html.slice(0, i).split("\n").length;
  const start = html.indexOf("/* ===== DESIGN TOKENS"), rules = [];
  // every style block, comments blanked so the positions still match the file
  for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)){
    if (m[1].length < 200) continue;   // the one-line page color for the first paint, before the tokens load
    const at = m.index + m[0].indexOf(m[1]), css = m[1].replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, " "));
    for (const r of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
      const body = at + r.index + r[1].length + 1, sel = r[1].replace(/\s+/g, " ").trim();
      // split on ; outside brackets and quotes
      let i = 0, depth = 0, q = "", from = 0; const s = r[2] + ";", decl = [];
      for (; i < s.length; i++){ const c = s[i]; if (q){ if (c === q) q = ""; } else if (c === '"' || c === "'") q = c; else if (c === "(") depth++; else if (c === ")") depth--;
        else if (c === ";" && !depth){ const d = s.slice(from, i), k = d.indexOf(":"); if (k > 0) decl.push({p: d.slice(0, k).trim(), v: d.slice(k + 1).replace("!important", "").trim(), at: body + from}); from = i + 1; } }
      rules.push({sel, decl, at: at + r.index});
    }
  }
  const roots = rules.filter(r => r.at >= start - 3 && /^(?::root|html\[data-theme="light"\]:root)$/.test(r.sel)).slice(0, 3);
  const [dark, light] = roots, ok = start > 0 && dark && light && dark.sel === ":root" && /light/.test(light.sel);
  add("the DESIGN TOKENS block is at the top: dark, then light", ok ? [] : ["not found"]);
  if (!ok) return out;
  const val = r => Object.fromEntries(r.decl.filter(d => /^--/.test(d.p)).map(d => [d.p, d.v])), D = val(dark), L = val(light);
  const where = d => "line " + lineAt(d.at) + ": ";
  const sizes = Object.keys(D).filter(k => /^--fs-\d+$/.test(k)), corners = Object.keys(D).filter(k => /^--r-/.test(k));
  add("text sizes are the fixed 12 (11 to 72)", sizes.length === 12 && Object.entries(SIZES).every(([k, v]) => D["--fs-" + k] === v) ? [] : sizes.map(k => k + ":" + D[k]));
  add("corners are the fixed 6 (4, 8, 12, 16, 20, round)", corners.length === 6 && Object.entries(CORNERS).every(([k, v]) => D["--r-" + k] === v) ? [] : corners.map(k => k + ":" + D[k]));
  const same = /^--(?:accent|accent-press|on-accent|white|black|cat-long|cat-race|fs-|r-|lg-blur)/;   // red, and white on red, are the same in both looks
  add("every dark color has a light one", Object.keys(D).filter(k => COLOR.test(D[k]) && !same.test(k) && !(k in L)));

  const rest = rules.filter(r => !roots.includes(r)), all = rest.flatMap(r => r.decl.map(d => ({...d, sel: r.sel})));
  const show = d => where(d) + d.sel.slice(0, 70) + " { " + d.p + ":" + d.v.slice(0, 80) + " }";
  // 1. a size is a token, on its own or inside min()/max()/clamp() with screen-width units; px limits only cap how far larger phone text grows it
  const okSize = v => /^(?:inherit|0|100%|1em)$/.test(v) || /var\(--fs-[\w-]+\)/.test(v) && !/\d(?:rem|em)\b/.test(v);
  const FONT = /^(?:(?:normal|italic|small-caps|bold|\d{3})\s+)*((?:(?:clamp|min|max|var)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))|[^\s\/]+)/;
  add("every text size is a token", all.filter(d => d.p === "font-size" && !okSize(d.v) || d.p === "font" && !/^(?:inherit|var\()/.test(d.v) && !okSize((FONT.exec(d.v) || [])[1] || "")).map(show));
  add("no weight heavier than 700", all.filter(d => (d.p === "font-weight" || d.p === "font") && /(?:^|\s)[89]00\b/.test(d.v)).map(show));
  // 2.
  add("every corner is a token (or 50% for a circle)", all.filter(d => /radius$/.test(d.p) && !d.v.split(/\s+/).every(x => /^(?:0|50%|inherit|var\(--r-[a-z]+\))$/.test(x))).map(show));
  // 3. a mask's black is a shape, not a color
  add("every color is a token", all.filter(d => !/mask/.test(d.p) && COLOR.test(d.v.replace(/url\([^)]*\)/g, "")) && !BRAND.test(d.sel)).map(show));
  // 5.
  const own = new Set([...Object.keys(D), ...Object.keys(L)]);
  add("no token is defined a second time", all.filter(d => own.has(d.p)).map(show));
  // 4. names used anywhere (styles or script) that nothing defines; names built in the script end in a quote and are skipped
  const defined = new Set([...html.matchAll(/(--[a-zA-Z0-9-]+)["']?\s*[:,]/g)].map(m => m[1]));
  add("every var(--name) used is defined", [...new Map([...html.matchAll(/var\((--[a-zA-Z0-9-]*[a-zA-Z0-9])\)/g)].filter(m => !defined.has(m[1])).map(m => [m[1], "line " + lineAt(m.index) + ": " + m[1]])).values()]);
  // sizes and corners written inside the script's HTML
  const js = html.lastIndexOf("</style>");
  add("no raw size or corner in the script's own HTML", [...html.slice(js).matchAll(/(?:font-size|border-radius):\s*[\d.]+(?:px|rem|em)|font:\s*\d{3}\s+[\d.]+(?:px|rem)/g)].map(m => "line " + lineAt(js + m.index) + ": " + m[0]));
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)){
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8"), res = checkTokens(html);
  // the check itself is checked: one slip of each kind, put into a copy, has to be caught
  const slip = (css, name) => { const at = html.lastIndexOf("</style>"), r = checkTokens(html.slice(0, at) + css + html.slice(at)).find(x => x.name === name); return {name: "catches " + css, bad: r && r.bad.length > (res.find(x => x.name === name).bad.length) ? [] : ["missed"]}; };
  if (res.length > 1) res.push(slip(".zz{font-size:14px}", "every text size is a token"), slip(".zz{font:600 0.875rem/1.2 var(--f-body)}", "every text size is a token"), slip(".zz{border-radius:14px}", "every corner is a token (or 50% for a circle)"),
    slip(".zz{color:#8E8E93}", "every color is a token"), slip(".zz{background:rgba(255,255,255,.1)}", "every color is a token"), slip(".zz{font-weight:800}", "no weight heavier than 700"), slip(".zz{--bg:#000}", "no token is defined a second time"), slip(".zz{color:var(--nope-9)}", "every var(--name) used is defined"));
  for (const r of res) console.log((r.bad.length ? "FAIL " : "ok   ") + r.name + (r.bad.length ? "\n     " + r.bad.slice(0, 40).join("\n     ") + (r.bad.length > 40 ? "\n     and " + (r.bad.length - 40) + " more" : "") : ""));
  const bad = res.filter(r => r.bad.length).length; console.log(bad ? bad + " design token check(s) failed" : "design tokens: all checks pass"); process.exit(bad ? 1 : 0);
}
