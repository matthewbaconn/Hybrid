// A local Mileset server for the iPhone payment practice run (tools/pay-practice/run.sh): the real worker code on a throwaway
// in-memory database, charging switched on, accepting only the simulator's own test receipts on top of Apple's. Never deployed.
import fs from "node:fs"; import path from "node:path"; import http from "node:http";
import {DatabaseSync} from "node:sqlite"; import {fileURLToPath} from "node:url"; import worker from "../../api/worker.js";
const root = fileURLToPath(new URL("../..", import.meta.url)), raw = new DatabaseSync(":memory:"), PORT = 8791;
for (const f of fs.readdirSync(path.join(root, "api/migrations")).filter(x => x.endsWith(".sql")).sort()) raw.exec(fs.readFileSync(path.join(root, "api/migrations", f), "utf8"));
const st = (sql, p = []) => ({bind: (...a) => st(sql, a), first: async c => { const r = raw.prepare(sql).get(...p); return r ? c ? r[c] : r : null; }, all: async () => ({results: raw.prepare(sql).all(...p), success: true}),
  run: async () => { if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sql)) return {results: raw.prepare(sql).all(...p)}; const i = raw.prepare(sql).run(...p); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }});
const DB = {prepare: s => st(s), exec: async s => raw.exec(s), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; }};
const env = {DB, OWNER_EMAIL: "owner@pay.test", PAYWALL_ENABLED: "1", APPLE_ALLOW_XCODE: "1", OUTBOX_URL: "http://127.0.0.1:1/none"};
let n = 0;
const call = (req) => worker.fetch(req, env, {waitUntil: p => Promise.resolve(p).catch(() => {})});
http.createServer(async (q, r) => {
  const chunks = []; for await (const c of q) chunks.push(c); const u = new URL(q.url, "http://localhost:" + PORT);
  const send = (s, o) => { r.writeHead(s, {"content-type": "application/json", "access-control-allow-origin": "*"}); r.end(JSON.stringify(o)); };
  if (u.pathname === "/practice/join"){   // a made-up member: founding (joined in 2026) or new (joined after Jan 1, 2027)
    const email = "practice" + (++n) + "@pay.test", res = await call(new Request("https://x.test/api/signup", {method: "POST", headers: {"content-type": "application/json", "CF-Connecting-IP": "10.0.0." + n}, body: JSON.stringify({email, password: "Practice-run-1!", name: "Practice", agree: true})})), j = await res.json();
    if (u.searchParams.get("founding") !== "1") raw.prepare("UPDATE users SET created = '2027-01-02T00:00:00.000Z' WHERE id = ?").run(j.user.id);
    return send(res.status, {token: j.token, id: j.user.id});
  }
  if (u.pathname === "/practice/newphone"){ raw.exec("UPDATE users SET apple_orig_tx_id = NULL; DELETE FROM subscription_payments; DELETE FROM subscription_status"); return send(200, {}); }   // the test store reuses its purchase numbers, so an earlier made-up member must let go of them
  if (u.pathname === "/practice/forget"){ raw.prepare("UPDATE users SET plan = 'free', expires_at = NULL, trial = 0 WHERE id = ?").run(u.searchParams.get("id")); return send(200, {}); }   // as if the purchase never reached the server
  if (u.pathname === "/practice/ledger") return send(200, {user: raw.prepare("SELECT plan, source, trial, expires_at FROM users WHERE id = ?").get(u.searchParams.get("id")), pays: raw.prepare("SELECT amount_cents, product_id, test FROM subscription_payments WHERE user_id = ?").all(u.searchParams.get("id"))});
  const h = new Headers(q.headers); h.delete("host"); h.delete("content-length");
  const res = await call(new Request("https://hybrid-api.hybridapp.workers.dev" + q.url, {method: q.method, headers: h, body: ["GET", "HEAD"].includes(q.method) ? undefined : Buffer.concat(chunks)}));
  if (/billing/.test(q.url)) console.log(q.method, q.url, res.status);
  r.writeHead(res.status, Object.fromEntries(res.headers)); r.end(Buffer.from(await res.arrayBuffer()));
}).listen(PORT, () => console.log("practice server on " + PORT));
