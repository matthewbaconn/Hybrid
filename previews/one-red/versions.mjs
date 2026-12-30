// PREVIEW ONLY, never merged. One red (#A81F23) in place of the bright one (#F04E53), three ways. Each takes the app's page and returns it changed.
// All three: words and small icons that were bright red on dark become cream (--red-t). Light mode already uses the one red, so its words stay red.
const words = html => html
  // words and icons: color:var(--accent-2) -> --red-t (fills, bars, outlines and strokes keep --accent-2, which is now the one red)
  .replace(/(^|[^-a-z])color:var\(--accent-2\)/gm, "$1color:var(--red-t)")
  // a card's or workout's own color, where it is used for words
  .replace(/(^|[^-a-z])color:var\(--tone\)/gm, "$1color:var(--tone-t,var(--tone))")
  .replace(/--tone:var\(--(accent-2|long|work|race|hyrox|easy)\)/g, "--tone:var(--$1);--tone-t:var(--red-t)")
  .replace(/(^|[^-a-z])color:var\(--(tc|tcx|kc),/gm, "$1color:var(--tct,var(--$2),").replace(/color:var\(--tct,var\(--(tc|tcx|kc)\),/g, "color:var(--tct,var(--$1,")
  .replace(/(color:var\(--tct,var\(--(?:tc|tcx|kc),[^;}]*?)(!important)?(?=[;}])/g, (m, a, b) => a + ")" + (b || ""))
  .replace(/(^|[^-a-z])color:var\(--(tc|tcx)\)/gm, "$1color:var(--tct,var(--$2))");
const RED_T = "html:root{--red-t:#F6F2EB;--accent-2:#A81F23;--cat-long:#A81F23;--cat-race:#A81F23}html[data-theme=light]:root{--red-t:#A81F23}" +
  ".t-long,.t-workout,.t-race,.t-hyrox,.t-easy{--tct:var(--red-t)}.t-lift{--tct:var(--ink)}.t-rest,.t-walk{--tct:var(--muted)}.t-swim,.t-bike,.t-cardio{--tct:var(--rose-t)}";
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "css"), css = f => fs.existsSync(path.join(dir, f + ".css")) ? fs.readFileSync(path.join(dir, f + ".css"), "utf8") : "";
const put = (html, s) => html.replace(/<\/body>(?![\s\S]*<\/body>)/, () => "<style id=onered>" + s + "</style></body>");
export function app(html, v){ return v === "before" ? html : put(words(html), RED_T + css("all") + css(v)); }
export function site(html, v){ return v === "before" ? html : put(html.replace(/color:#F04E53/gi, "color:var(--red-t)").replace(/#F04E53/gi, "#A81F23").replace(/(^|[^-a-z])color:var\(--accent-2\)/gm, "$1color:var(--red-t)"), ":root{--red-t:#F6F2EB;--accent-2:#A81F23}:root[data-theme=light]{--red-t:#A81F23}" + css("site-all") + css("site-" + v)); }
