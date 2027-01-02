// Is the old bolt logo still anywhere? The two checks for Build 13 (docs/new-logo-checks.md).
//   node tools/logo_sweep.mjs [another repo folder ...]   every tracked file here (and there): old shape in the code, old pictures by content
//   node tools/logo_sweep.mjs --live                      the live app, website, HQ and email pictures against this repo's new ones
// It can't see an old logo inside a screenshot or photo: docs/new-logo-checks.md lists what to look at by eye.
import fs from "node:fs"; import path from "node:path"; import {createHash} from "node:crypto"; import {execFileSync} from "node:child_process"; import {fileURLToPath} from "node:url";
import {MARK} from "./logo.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), sha = b => createHash("sha256").update(b).digest("hex");
const brand = fs.readFileSync(path.join(root, "tests/brand.mjs"), "utf8"), old = new Set([...brand.matchAll(/"([0-9a-f]{64})": "/g)].map(m => m[1]));
const OLD_HQ = new Set(JSON.parse(brand.match(/OLD_HQ = (\[[^\]]*\])/)[1]));
const isOld = b => old.has(sha(b)) || OLD_HQ.has(sha(b).slice(0, 16));
// the old mark's two drawings: the zigzag trace and the small bolt icon
const SHAPE = /550\.09[ ,]158\.45|512\.15[ ,]300\.73|M13 2 4 14h7l-1 8 9-12h-7z/;
// history kept on purpose: never shown to a member. Say so in the report, don't change them.
const KEPT = /^(brand\/logos\/|brand\/(hybrid-300|profile-240)\.png|brand\/ig\/|home\/email\/logo\.png|docs\/|previews\/|store-assets\/screenshots|tests\/|tools\/logo_sweep\.mjs|tv-board-logo\/|tools\/test_|backups?\/)/;
if (process.argv.includes("--live")){
  const A = "https://app.milesetapp.com/", W = "https://milesetapp.com/"; let bad = 0;
  const say = (ok, what) => { console.log((ok ? "new      " : "STILL OLD ") + what); if (!ok) bad++; };
  const get = async u => { const r = await fetch(u + "?logo=" + Date.now(), {redirect: "follow"}); if (!r.ok) throw new Error("answered " + r.status); return Buffer.from(await r.arrayBuffer()); };
  const same = [[A, "icon-192.png"], [A, "icon-512.png"], [A, "icon-maskable-512.png"], [A, "apple-touch-icon.png"], [A, "favicon.ico"], [A, "favicon.svg"], [A, "brand/mileset-mark-192.png"], [A, "hq/icon-512.png"], [A, "hq/apple-touch-icon.png"],
    [W, "favicon.ico", "home/favicon.ico"], [W, "favicon-192.png", "home/favicon-192.png"], [W, "icon.png", "home/icon.png"], [W, "brand/mileset-mark-192.png"],
    ...fs.readdirSync(path.join(root, "home")).filter(f => /^og.*\.(png|jpg)$/.test(f)).map(f => [W, f, "home/" + f])];
  for (const [h, f, local] of same) await get(h + f).then(b => say(b.equals(fs.readFileSync(path.join(root, local || f))), h + f), e => say(false, h + f + " (" + e.message + ")"));
  for (const u of [A, W, A + "hq/"]) await get(u).then(b => { const s = b.toString("utf8"); say(!SHAPE.test(s) && (u === W || s.includes(MARK)), u + " (the page itself)"); }, e => say(false, u + " (" + e.message + ")"));
  console.log(bad ? bad + " to look at" : "Every live picture is the new one. Now look at the list in docs/new-logo-checks.md."); process.exit(bad ? 1 : 0);
}
let bad = 0;
for (const dir of [root, ...process.argv.slice(2).map(d => path.resolve(d))]){
  const files = execFileSync("git", ["-C", dir, "ls-files", "-z"], {maxBuffer: 1 << 28}).toString().split("\0").filter(Boolean), hit = [], kept = {};
  for (const f of files){ let b; try { b = fs.readFileSync(path.join(dir, f)); } catch(e){ continue; }
    const why = isOld(b) ? "old picture" : /\.(png|jpe?g|webp|gif|ico|woff2?|mp4|webm|mp3|wav|pdf)$/i.test(f) ? "" : SHAPE.test(b.toString("utf8")) ? "old shape in the code" : "";
    if (!why) continue; if (KEPT.test(f)){ const k = f.split("/").slice(0, 2).join("/"); kept[k] = (kept[k] || 0) + 1; } else hit.push(f + ": " + why); }
  console.log(path.basename(dir) + ": " + files.length + " files looked at"); hit.forEach(h => console.log("  STILL OLD " + h)); bad += hit.length;
  if (Object.keys(kept).length) console.log("  history, kept on purpose: " + Object.entries(kept).map(([k, n]) => k + (n > 1 ? " (" + n + ")" : "")).join(", "));
}
console.log(bad ? bad + " still old" : "No old logo left outside history."); process.exit(bad ? 1 : 0);
