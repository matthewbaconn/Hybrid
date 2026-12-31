// The crowd test's database: one process, one SQLite file, one question at a time, like Cloudflare D1 ("inherently
// single-threaded", developers.cloudflare.com/d1/platform/limits). It enforces D1's limits that code can trip over:
// 100 bound values and 100 KB of SQL per statement. It never leaves this machine: it listens on a file, not on a port.
import http from "node:http";
import {DatabaseSync} from "node:sqlite";
const [file, sock] = process.argv.slice(2), db = new DatabaseSync(file), cache = new Map();
db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA cache_size = -131072; PRAGMA foreign_keys = ON");
// a question that reads a whole table to answer: noted once, with its plan
const scans = new Map(), look = q => { try { const p = db.prepare("EXPLAIN QUERY PLAN " + q).all().map(x => x.detail).filter(d => /^SCAN (?!CONSTANT|\(|.*json_each)/.test(d)); if (p.length) scans.set(q.slice(0, 400), p); } catch(e){} };
let st = {trips: 0, stmts: 0, busy: 0, by: new Map(), errors: {}};
let full = 0;
const clean = r => { const o = {}; for (const k in r) o[k] = typeof r[k] === "bigint" ? Number(r[k]) : r[k]; return o; };
function one({q, a}){
  if (a.length > 100) throw new Error("D1_ERROR: too many SQL variables at offset 0: SQLITE_ERROR");
  if (q.length > 1e5) throw new Error("D1_ERROR: statement too long: SQLITE_TOOBIG");
  const t0 = performance.now(); let s = cache.get(q);
  if (!s){ s = db.prepare(q); s.rows = s.columns().length > 0; if (cache.size > 3000) cache.clear(); cache.set(q, s); look(q); }
  let results = [], changes = 0;
  if (s.rows){ results = s.all(...a).map(clean); } else changes = Number(s.run(...a).changes);
  const ms = performance.now() - t0, k = q.slice(0, 400), b = st.by.get(k) || {n: 0, ms: 0, max: 0};
  b.n++; b.ms += ms; b.max = Math.max(b.max, ms); st.by.set(k, b); st.stmts++; st.busy += ms;
  return {results, success: true, meta: {changes, duration: ms}};
}
http.createServer((req, res) => {
  if (req.url === "/stats"){ res.end(JSON.stringify({...st, by: [...st.by].map(([q, b]) => ({q, ...b, ...(scans.has(q) ? {scan: scans.get(q)} : {})})).sort((x, y) => y.ms - x.ms)})); return; }
  if (req.url === "/reset"){ st = {trips: 0, stmts: 0, busy: 0, by: new Map(), errors: {}}; res.end("ok"); return; }
  if (req.url.startsWith("/full")){ full = +req.url.slice(6); res.end("ok"); return; }   // share of questions turned away, as D1 does when its line is full
  const parts = []; req.on("data", c => parts.push(c)); req.on("end", () => {
    let out; st.trips++; if (Math.random() < full){ st.errors.full = (st.errors.full || 0) + 1; return res.end(JSON.stringify({error: "D1_ERROR: D1 DB is overloaded. Too many requests queued."})); }
    const list = JSON.parse(Buffer.concat(parts));
    try {
      if (list.length > 1){ db.exec("BEGIN"); try { out = list.map(one); db.exec("COMMIT"); } catch(e){ db.exec("ROLLBACK"); throw e; } } else out = [one(list[0])];
    } catch(e){ out = {error: /^D1_/.test(e.message) ? e.message : "D1_ERROR: " + e.message + ": SQLITE_ERROR"}; st.errors[e.message.slice(0, 90)] = (st.errors[e.message.slice(0, 90)] || 0) + 1; }
    res.end(JSON.stringify(out));
  });
}).listen(sock, () => process.send && process.send("ready"));
