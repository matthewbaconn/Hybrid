// Owner HQ "Give free access" (comp) controls:
//   - Owner grants lifetime or until-date comp with note, logged in comp_log
//   - Non-owner gets 403 on GET/POST/DELETE /api/admin/comp
//   - Comped members skip paywalls/checkout/Apple verify; expired temporary comp reverts to free
//   - Removing comp restores founding tier if Founding 100, else free, and logs removal
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import worker from "../api/worker.js";

const root = fileURLToPath(new URL("..", import.meta.url));
function openSqliteD1(){
  const raw = new DatabaseSync(":memory:");
  const wrapStmt = (sql, params = []) => {
    const stmt = raw.prepare(sql);
    return {
      bind(...args){ return wrapStmt(sql, args); },
      async first(col){
        const row = stmt.get(...params);
        if (!row) return null;
        return col ? row[col] : row;
      },
      async all(){ return { results: stmt.all(...params), success: true }; },
      async run(){
        if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) return { results: stmt.all(...params), success: true };
        const info = stmt.run(...params);
        return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
      },
    };
  };
  const db = {
    raw,
    prepare(sql){ return wrapStmt(sql); },
    async exec(sql){ raw.exec(sql); },
    async batch(stmts){
      const out = [];
      raw.exec("BEGIN");
      try {
        for (const s of stmts) out.push(await s.run());
        raw.exec("COMMIT");
      } catch (e){
        try { raw.exec("ROLLBACK"); } catch {}
        throw e;
      }
      return out;
    },
  };
  const migDir = path.join(root, "api", "migrations");
  for (const f of fs.readdirSync(migDir).filter(x => x.endsWith(".sql")).sort()){
    raw.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }
  return db;
}

const db = openSqliteD1();
const env = {
  DB: db,
  OWNER_EMAIL: "owner@comp.test",
  PAYWALL_ENABLED: "1",
  STRIPE_SECRET_KEY: "sk_test_mock",
  APP_URL: "https://app.milesetapp.com",
  OUTBOX_URL: "http://127.0.0.1:1/none",
};
const ctx = { waitUntil(p){ return Promise.resolve(p).catch(() => {}); } };
async function api(method, p, { tok, body } = {}){
  const headers = { Origin: "https://app.milesetapp.com" };
  if (tok) headers.Authorization = "Bearer " + tok;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env, ctx);
  const j = await r.json().catch(() => ({}));
  return { s: r.status, j };
}

// 1. Create owner, regular member, founding member
const suOwner = await api("POST", "/api/signup", { body: { email: "owner@comp.test", password: "Password123!", name: "Matthew", agree: true } });
assert.equal(suOwner.s, 200);
const suMem = await api("POST", "/api/signup", { body: { email: "member@comp.test", password: "Password123!", name: "Alex", agree: true } });
assert.equal(suMem.s, 200);
const suFound = await api("POST", "/api/signup", { body: { email: "founder@comp.test", password: "Password123!", name: "Founding", agree: true } });
assert.equal(suFound.s, 200);
await db.prepare("UPDATE users SET created = '2026-12-01T12:00:00.000Z' WHERE id = ?").bind(suFound.j.user.id).run();   // joined before January 1, 2027: new accounts have no founding number any more
// Post-Jan 1 2027 normal member vs pre-Jan 1 2027 Founding 100 member (foundingNo() checks created < FOUNDING_END)
await db.prepare("UPDATE users SET created = '2027-02-01T00:00:00.000Z' WHERE id = ?")
  .bind(suMem.j.user.id).run();

// 2. Non-owner rejected with 403
assert.equal((await api("GET", "/api/admin/comp", { tok: suMem.j.token })).s, 403);
assert.equal((await api("POST", "/api/admin/comp", { tok: suMem.j.token, body: { email: "member@comp.test", mode: "lifetime" } })).s, 403);
assert.equal((await api("DELETE", "/api/admin/comp/" + suMem.j.user.id, { tok: suMem.j.token })).s, 403);

// 3. Unknown member returns 404, past end date returns 400
assert.equal((await api("POST", "/api/admin/comp", { tok: suOwner.j.token, body: { email: "nobody@comp.test", mode: "lifetime" } })).s, 404);
assert.equal((await api("POST", "/api/admin/comp", { tok: suOwner.j.token, body: { email: "member@comp.test", mode: "until", until: "2020-01-01" } })).s, 400);

// 4. Owner grants lifetime comp
const grantLife = await api("POST", "/api/admin/comp", {
  tok: suOwner.j.token,
  body: { email: "member@comp.test", mode: "lifetime", note: "Ambassador VIP" },
});
assert.equal(grantLife.s, 200);
assert.equal(grantLife.j.user.plan, "comp");
assert.equal(grantLife.j.user.source, "comp");
assert.equal(grantLife.j.user.expires_at, null);
assert.equal(grantLife.j.user.comp_note, "Ambassador VIP");

const meComped = await api("GET", "/api/me", { tok: suMem.j.token });
assert.equal(meComped.j.entitlement.tier, "comp");
assert.equal(meComped.j.entitlement.active, true);
assert.equal(grantLife.j.user.comp_note, "Ambassador VIP");

// Comped member is blocked from double-buying on Stripe or Apple
assert.equal((await api("POST", "/api/billing/stripe/checkout", { tok: suMem.j.token, body: { plan: "monthly" } })).s, 400);
assert.equal((await api("POST", "/api/billing/apple/verify", { tok: suMem.j.token, body: { signedTransactionInfo: "abc.def.ghi" } })).s, 400);

const adminList1 = await api("GET", "/api/admin/comp", { tok: suOwner.j.token });
assert.equal(adminList1.s, 200);
assert.equal(adminList1.j.comped.length, 1);
assert.equal(adminList1.j.log[0].action, "grant");
assert.equal(adminList1.j.log[0].by_email, "owner@comp.test");

// 5. Temporary until-date grant and expiry check
const grantUntil = await api("POST", "/api/admin/comp", {
  tok: suOwner.j.token,
  body: { email: "member@comp.test", mode: "until", until: "2030-05-01", note: "Spring promo" },
});
assert.equal(grantUntil.s, 200);
assert.equal(grantUntil.j.user.expires_at, "2030-05-01T23:59:59.999Z");
await db.prepare("UPDATE users SET expires_at = '2021-01-01T00:00:00.000Z' WHERE id = ?").bind(suMem.j.user.id).run();
const meExpired = await api("GET", "/api/me", { tok: suMem.j.token });
assert.equal(meExpired.j.entitlement.active, false);
assert.equal(meExpired.j.entitlement.tier, "free");

// 6. Remove comp on regular member (reverts to NULL/free) and Founding 100 (restores founding)
const rmMem = await api("DELETE", "/api/admin/comp/" + suMem.j.user.id, { tok: suOwner.j.token });
assert.equal(rmMem.s, 200);
const meRm = await api("GET", "/api/me", { tok: suMem.j.token });
assert.equal(meRm.j.entitlement.tier, "free");
assert.equal(meRm.j.entitlement.active, false);

await api("POST", "/api/admin/comp", { tok: suOwner.j.token, body: { email: "founder@comp.test", mode: "until", until: "2030-05-01" } });
const rmFound = await api("DELETE", "/api/admin/comp/" + suFound.j.user.id, { tok: suOwner.j.token });
assert.equal(rmFound.s, 200);
const meFound = await api("GET", "/api/me", { tok: suFound.j.token });
assert.equal(meFound.j.entitlement.tier, "founding");
assert.equal(meFound.j.entitlement.active, true);

const adminList2 = await api("GET", "/api/admin/comp", { tok: suOwner.j.token });
assert.equal(adminList2.j.comped.length, 0);
assert.ok(adminList2.j.log.some(r => r.action === "remove" && r.user_id === suMem.j.user.id));
assert.ok(adminList2.j.log.some(r => r.action === "remove" && r.user_id === suFound.j.user.id));

console.log("comp_access: all checks pass");
