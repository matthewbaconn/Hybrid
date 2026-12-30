// See the website and the web app as they will look from January 1, 2027 with the new logo, on this computer, using the live Worker's own rules
// (api/logo_switch.mjs). Nothing is sent anywhere.   node tools/logo_preview.mjs            the new logo
//                                                    node tools/logo_preview.mjs --before   today's logo
// Website http://localhost:8000/?launch=jan1   ·   web app http://localhost:8001/?newlogo=1   (the two switches in the links stand in for the date)
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { LOGO_START, logoPath, logoHtml } from "../api/logo_switch.mjs"; import { sharedRoot } from "../api/domains.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const T = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".pdf": "application/pdf", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".json": "application/json", ".xml": "text/xml", ".txt": "text/plain"};
/** One of our two addresses, served the way the Worker does it. kind: "site" or "app"; on: after the switch or before it. */
export function serve(kind, port, on = true, root = ROOT){
  const at = on ? LOGO_START : LOGO_START - 1;
  return new Promise(ok => { const s = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const shared = sharedRoot(p.replace(/\.html$/, "")) || sharedRoot(p); if (!path.extname(p)) p += ".html";
    const file = path.join(root, logoPath((kind === "app" || shared ? "" : "/home") + p, at));
    if (!file.startsWith(root)) return r.writeHead(404).end();
    fs.readFile(file, (e, b) => { if (e) return r.writeHead(404).end(); const type = T[path.extname(file)] || "application/octet-stream";
      r.writeHead(200, {"content-type": type, "cache-control": "no-store"}); r.end(on && /html/.test(type) && (kind === "site" || shared) ? logoHtml(b.toString()) : b); });
  }).listen(port, () => ok(s)); });
}
if (process.argv[1] === fileURLToPath(import.meta.url)){
  const on = !process.argv.includes("--before"); await serve("site", 8000, on); await serve("app", 8001, on);
  console.log((on ? "New logo" : "Today's logo") + "\nWebsite  http://localhost:8000/" + (on ? "?launch=jan1" : "") + "\nWeb app  http://localhost:8001/" + (on ? "?newlogo=1" : ""));
}
