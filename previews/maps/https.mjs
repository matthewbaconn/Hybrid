// PREVIEW ONLY: this copy, served on the runner itself under app.milesetapp.com (hosts file), so Safari and Apple see the real address.
import https from "node:https"; import fs from "node:fs"; import path from "node:path";
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
https.createServer({key: fs.readFileSync("/tmp/k.pem"), cert: fs.readFileSync("/tmp/c.pem")}, (q, r) => { const [u, s] = q.url.split("?"); if (u === "/zz"){ fs.appendFileSync("/tmp/zzw", decodeURIComponent(s) + "\n"); r.writeHead(204); return r.end(); }
  if (u === "/sw.js"){ r.writeHead(404); return r.end(); }
  fs.readFile(path.join(process.cwd(), "web", u === "/" ? "index.html" : path.normalize(u)), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": T[path.extname(u) || ".html"] || "application/octet-stream"}); r.end(b); }); }).listen(443, "127.0.0.1");
