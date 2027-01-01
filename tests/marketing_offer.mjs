// The free-for-life offer closed on January 1, 2027. What someone reads without running any script (link previews, search engines, AI
// assistants) must not make it, or send people to the beta, or count down. Terms, support and ambassadors still protect who has it.
//   node tests/marketing_offer.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
const dir = new URL("../home/", import.meta.url), files = fs.readdirSync(dir).filter(f => /\.(html|txt|js)$/.test(f)).map(f => ["home/" + f, fs.readFileSync(new URL(f, dir), "utf8")]);
files.push(...["tools/seo-guides.mjs", "tools/partner-page.template.html"].map(f => [f, fs.readFileSync(new URL("../" + f, import.meta.url), "utf8")]));
const plans = "Mileset has a free plan. Mileset Pro is $12.99 a month or $79.99 a year with 7 days free.";
const OLD = /before january 1|by december 31|first 100|never pay|founding 100|claim (my|a|your) spot|spots left|testflight|\bbeta\b|countdown to the|app store launch, jan|starting in january|everyone has the automatic part today|next update/i;
let n = 0;
for (const [f, s] of files){
  const t = s.replace(/<!--[\s\S]*?-->/g, "").replace(/\/\*[\s\S]*?\*\//g, "");   // notes for us aren't the page
  if (!/(terms|support)\.html$/.test(f)) assert.ok(!OLD.test(t), f + " still says: " + (OLD.exec(t) || [""])[0]);
  if (!/(terms|support|ambassadors)\.html$|apply\.js$/.test(f)) assert.ok(!/free for life/i.test(t.replace(/Train on Mileset free for life and get a spot on the site/g, "")), f + " still makes the closed offer");
  assert.ok(!/src="\/(launch|jan|offer)\.js"|createElement\("script"\)\)\.src = "\/launch/.test(s), f + " loads a script that only changed words on January 1");
  assert.ok(!/© 20\d\d/.test(s), f + ": the year at the bottom is typed in, so it goes stale");
  if (t.includes(plans)) n++;
}
assert.ok(n >= 20, "the free plan and Pro prices are in the source of " + n + " pages");
console.log("No page's source makes the ended offer; " + n + " say the free plan and the prices.");
