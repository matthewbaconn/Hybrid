// tools/indexnow.mjs: only our own listed pages are ever sent, the public key file holds the key, and nothing is sent by this test.
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url"; import {KEY, HOST, urls, body, listed} from "../tools/indexnow.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
t(/^[0-9a-f]{32}$/.test(KEY) && fs.readFileSync(path.join(root, "home", KEY + ".txt"), "utf8") === KEY, "the key file on the site holds the key");
t(urls(["home/index.html", "home/hybrid-training-plan.html", "home/hybrid-training-plan.html"]).join() === "https://milesetapp.com/,https://milesetapp.com/hybrid-training-plan", "page files become page addresses, once each");
t(urls(["index.html", "hq/index.html", "api/worker.js", "home/llms.txt", "home/not-a-listed-page.html", "home/../api/x.html", ""]).length === 0, "anything that isn't a listed website page is left out");
const b = body(urls(["home/index.html"]));
t(Object.keys(b).join() === "host,key,keyLocation,urlList" && b.urlList.every(u => u.startsWith("https://" + HOST + "/")), "only the site name, the public key and page addresses are sent");
t(listed().size > 20, "reads the sitemap (" + listed().size + " pages)");
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
