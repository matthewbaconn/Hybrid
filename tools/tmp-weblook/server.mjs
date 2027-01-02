// node server.mjs <device> <out>: takes the page's wishes (picture, clip, finger movement)
import http from "node:http"; import fs from "node:fs"; import {spawn, execFile} from "node:child_process";
const [D, OUT] = process.argv.slice(2); let g = null, done = null, rec = null, ended = false, t0 = 0;
const H = {"Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*"};
const shot = n => new Promise(k => execFile("xcrun", ["simctl", "io", D, "screenshot", "--type=png", OUT + "/" + n + ".png"], () => k()));
http.createServer((q, r) => { let b = ""; q.on("data", d => b += d).on("end", async () => { const end = j => { r.writeHead(200, H); r.end(JSON.stringify(j || {ok: 1})); }, u = q.url.slice(1);
  if (q.method === "OPTIONS") return end(); let j = {}; try { j = JSON.parse(b || "{}"); } catch(e){}
  if (u === "next"){ if (ended) return end({k: "end"}); const x = g; g = null; if (x && x.shots) x.shots.forEach(([n, ms]) => setTimeout(() => shot(n), ms)); return end(x || {}); }
  if (u === "did"){ if (done){ done(); done = null; } return end(); }
  if (u === "g"){ done = () => end(); g = j; setTimeout(() => { if (done){ done = null; console.log("NO ANSWER " + b); end({late: 1}); } }, 25000); return; }
  if (u === "shot"){ await shot(j.n); return end(); }
  if (u === "rec"){ rec = spawn("xcrun", ["simctl", "io", D, "recordVideo", "--codec", "h264", "--force", OUT + "/" + j.n + ".mov"]); await new Promise(k => { rec.stderr.on("data", d => /started/i.test(String(d)) && k()); setTimeout(k, 4000); }); return end(); }
  if (u === "stop"){ if (rec){ const p = rec; rec = null; p.kill("SIGINT"); await new Promise(k => { p.on("exit", k); setTimeout(k, 8000); }); } return end(); }
  if (u === "log"){ console.log(j.m); fs.appendFileSync(OUT + "/log.txt", j.m + "\n"); return end(); }
  if (u === "end"){ ended = true; console.log("END"); return end(); }
  end(); }); }).listen(9912);
