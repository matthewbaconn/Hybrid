// Tells Bing and the other search engines that share IndexNow (free, no account) which website pages changed, so they come back
// for them in hours instead of weeks. Sends page addresses only, and only pages listed in home/sitemap.xml. The key below is
// public by design: search engines check that https://milesetapp.com/<key>.txt holds it, which proves the site is ours.
//   node tools/indexnow.mjs home/index.html home/hybrid-training-plan.html     (add --dry to print instead of send)
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath, pathToFileURL} from "node:url";
export const KEY = "9078f95884fd35dd805448a4a1b84574", HOST = "milesetapp.com";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const listed = () => new Set([...fs.readFileSync(path.join(root, "home/sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
export function urls(files, known = listed()){   // home/index.html -> https://milesetapp.com/, home/x.html -> https://milesetapp.com/x
  return [...new Set(files.map(f => (f.trim().match(/^home\/([a-z0-9-]+)\.html$/) || [])[1]).filter(Boolean).map(n => "https://" + HOST + "/" + (n === "index" ? "" : n)))].filter(u => known.has(u));
}
export const body = list => ({host: HOST, key: KEY, keyLocation: "https://" + HOST + "/" + KEY + ".txt", urlList: list});
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href){
  const args = process.argv.slice(2), dry = args.includes("--dry"), list = urls(args.filter(a => a !== "--dry"));
  if (!list.length) console.log("no listed page changed, nothing to send");
  else if (dry) console.log(JSON.stringify(body(list), null, 1));
  else {
    const r = await fetch("https://api.indexnow.org/indexnow", {method: "POST", headers: {"Content-Type": "application/json; charset=utf-8"}, body: JSON.stringify(body(list))});
    console.log(r.status + " for " + list.length + " page(s): " + list.join(" "));
    if (![200, 202].includes(r.status)) process.exit(1);
  }
}
