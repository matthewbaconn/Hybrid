// Fake-clock check for UTC vs America/New_York date drift (Dec 18, 2026).
// Between 7/8 PM and midnight New York time, UTC is already tomorrow while the server uses America/New_York.
// Runs the clock-sensitive tests (ask.mjs, webhooks.mjs, food_retry.mjs) in-process against api/worker.js +
// node:sqlite under a fake clock pinned to 11 PM New York time (both EST and EDT).
// Runs in PR checks from tests/webhooks.mjs (pr-checks.yml is a protected file).
//   cd api && node ../tests/clock_ny_evening.mjs
import {createRequire} from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {DatabaseSync} from "node:sqlite";
import {fileURLToPath, pathToFileURL} from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const APIDIR = path.join(ROOT, "api");

const nyDate = (d = new Date()) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"
}).format(d);
const nyHour = (d = new Date()) => Number(new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", hour: "numeric", hourCycle: "h23"
}).format(d)) % 24;

function parseWranglerVars(){
  const txt = fs.readFileSync(path.join(APIDIR, "wrangler.toml"), "utf8");
  const vars = {};
  let inVars = false;
  for (const raw of txt.split(/\r?\n/)){
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    if (line.startsWith("[")){ inVars = line === "[vars]"; continue; }
    if (!inVars) continue;
    const m = line.match(/^([A-Za-z0-9_]+)\s*=\s*"([^"]*)"/);
    if (m) vars[m[1]] = m[2];
  }
  return vars;
}

const normArg = v => v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v;
function makeD1(raw){
  const wrap = (sql, params = []) => ({
    bind: (...a) => wrap(sql, a.map(normArg)),
    first: async col => { const r = raw.prepare(sql).get(...params); return !r ? null : col ? r[col] : {...r}; },
    all: async () => ({results: raw.prepare(sql).all(...params).map(r => ({...r})), success: true}),
    run: async () => {
      if (/^\s*(SELECT|WITH|PRAGMA)\b|\bRETURNING\b/i.test(sql)) return {results: raw.prepare(sql).all(...params).map(r => ({...r})), success: true};
      const info = raw.prepare(sql).run(...params);
      return {success: true, results: [], meta: {changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid)}};
    }
  });
  return {
    prepare: sql => wrap(sql),
    exec: async sql => { raw.exec(sql); },
    batch: async stmts => {
      const out = [];
      raw.exec("BEGIN");
      try { for (const s of stmts) out.push(await s.run()); raw.exec("COMMIT"); }
      catch(e){ try { raw.exec("ROLLBACK"); } catch{} throw e; }
      return out;
    }
  };
}

function makeLimiter(limit, periodSec){
  const map = new Map();
  return {
    async limit({key}){
      const w = Math.floor(Date.now() / (periodSec * 1000));
      const k = key + ":" + w;
      const n = (map.get(k) || 0) + 1;
      map.set(k, n);
      return {success: n <= limit};
    }
  };
}

function wranglerArgs(file, args){
  if (!Array.isArray(args)) return null;
  if (file === "npx" && args[0] === "wrangler") return args.slice(1);
  if (file === process.execPath && typeof args[0] === "string" && /(^|[\\/])wrangler\.js$/.test(args[0])) return args.slice(1);
  return null;
}

async function installPreload(){
  // Shift Date to FAKE_NOW while advancing naturally with elapsed real time.
  const RealDate = globalThis.Date;
  const realNow = RealDate.now.bind(RealDate);
  const startReal = realNow();
  const fakeBase = RealDate.parse(process.env.FAKE_NOW);
  if (!Number.isFinite(fakeBase)) throw new Error("Invalid FAKE_NOW: " + process.env.FAKE_NOW);
  let skipped = 0;
  const nowMs = () => fakeBase + (realNow() - startReal) + skipped;
  globalThis.clockSkip = ms => { skipped += ms; };   // Jan 1: a test that waits for the next minute moves this clock on instead of really waiting
  function FakeDate(...args){
    if (!new.target) return new RealDate(nowMs()).toString();
    if (args.length === 0) return new RealDate(nowMs());
    return new RealDate(...args);
  }
  FakeDate.prototype = RealDate.prototype;
  Object.setPrototypeOf(FakeDate, RealDate);
  FakeDate.now = () => nowMs();
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  globalThis.Date = FakeDate;

  const now = new Date();
  const utcDay = now.toISOString().slice(0, 10), nyDay = nyDate(now), hr = nyHour(now);
  if (process.env.CLOCK_ALLOW_ANY !== "1" && (hr !== 23 || nyDay === utcDay)){
    throw new Error(`Fake clock must be 11 PM NY with UTC on next day (got ny=${nyDay} hr=${hr}, utc=${utcDay})`);
  }

  const worker = (await import(pathToFileURL(path.join(APIDIR, "worker.js")).href)).default;
  const migDir = path.join(APIDIR, "migrations");
  const migrations = fs.readdirSync(migDir).filter(f => f.endsWith(".sql")).sort()
    .map(f => fs.readFileSync(path.join(migDir, f), "utf8"));

  const dbs = new Map(), servers = new Map(), portMap = new Map();
  let nextPid = 900000;
  const origFetch = globalThis.fetch;
  globalThis.fetch = function(input, init){
    if (typeof input === "string"){
      for (const [from, to] of portMap) input = input.replace("127.0.0.1:" + from, "127.0.0.1:" + to);
    }
    return origFetch.call(this, input, init);
  };
  const getDb = dir => {
    if (!dbs.has(dir)){
      const raw = new DatabaseSync(":memory:");
      for (const m of migrations) raw.exec(m);
      dbs.set(dir, raw);
    }
    return dbs.get(dir);
  };

  const req = createRequire(import.meta.url);
  const cp = req("node:child_process");
  const origSpawn = cp.spawn;
  const origExecFileSync = cp.execFileSync;
  const origKill = process.kill;

  cp.execFileSync = function(file, args, opts){
    const w = wranglerArgs(file, args);
    if (w && w[0] === "d1"){
      const dirIdx = w.indexOf("--persist-to");
      const dir = dirIdx !== -1 ? w[dirIdx + 1] : "default";
      const raw = getDb(dir);
      if (w[1] === "migrations" && w[2] === "apply") return "";
      if (w[1] === "execute"){
        const cmdIdx = w.indexOf("--command");
        const q = cmdIdx !== -1 ? w[cmdIdx + 1] : "";
        const single = !/;/.test(q.trim().replace(/;$/, ""));
        if (single && /^\s*(SELECT|WITH|PRAGMA)\b/i.test(q)){
          return JSON.stringify([{results: raw.prepare(q).all().map(r => ({...r}))}]);
        }
        raw.exec(q);
        return JSON.stringify([{results: []}]);
      }
    }
    if (file === "taskkill" && Array.isArray(args)){
      const pidIdx = args.indexOf("/pid");
      const pid = pidIdx !== -1 ? Math.abs(Number(args[pidIdx + 1])) : NaN;
      if (servers.has(pid)){
        try { servers.get(pid).close(); } catch(e){}
        servers.delete(pid);
        return "";
      }
    }
    if (file === "sleep" && Array.isArray(args)){
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(0, Number(args[0]) || 1) * 1000);
      return "";
    }
    return origExecFileSync.apply(this, arguments);
  };

  cp.spawn = function(file, args, opts){
    const w = wranglerArgs(file, args);
    if (w && w[0] === "dev"){
      let port = 8787, dir = "default";
      const vars = parseWranglerVars();
      for (let i = 1; i < w.length; i++){
        if (w[i] === "--port") port = Number(w[++i]);
        else if (w[i] === "--persist-to") dir = w[++i];
        else if (w[i] === "--var"){
          const v = w[++i], k = v.indexOf(":");
          if (k !== -1) vars[v.slice(0, k)] = v.slice(k + 1);
        }
      }
      const raw = getDb(dir);
      const env = {
        ...vars,
        DB: makeD1(raw),
        LIMITER: makeLimiter(10, 60),
        APPLE_LIMITER: makeLimiter(120, 60),
      };
      const ctx = {
        waitUntil: p => Promise.resolve(p).catch(e => console.error("waitUntil:", e)),
        passThroughOnException: () => {}
      };
      const srv = http.createServer(async (q, s) => {
        const chunks = [];
        q.on("data", c => chunks.push(c));
        q.on("end", async () => {
          try {
            const url = "http://" + (q.headers.host || "127.0.0.1:" + port) + q.url;
            const headers = new Headers();
            for (const [k, v] of Object.entries(q.headers)){
              if (v == null) continue;
              if (Array.isArray(v)) for (const x of v) headers.append(k, x);
              else headers.set(k, v);
            }
            const body = q.method === "GET" || q.method === "HEAD" ? undefined : Buffer.concat(chunks);
            const request = new Request(url, {method: q.method, headers, body});
            const resp = q.url.startsWith("/__scheduled")
              ? (await worker.scheduled({cron: "*/15 * * * *", scheduledTime: Date.now()}, env, ctx), new Response("ok", {status: 200}))
              : await worker.fetch(request, env, ctx);
            const outHeaders = {};
            resp.headers.forEach((v, k) => { outHeaders[k] = v; });
            s.writeHead(resp.status, outHeaders);
            s.end(Buffer.from(await resp.arrayBuffer()));
          } catch(e){
            s.writeHead(500);
            s.end(String(e && e.stack || e));
          }
        });
      }).listen(0, "127.0.0.1", () => { portMap.set(port, srv.address().port); });
      const pid = nextPid++;
      servers.set(pid, srv);
      return {pid, kill: () => srv.close(), on: () => {}, stdout: {on: () => {}}, stderr: {on: () => {}}};
    }
    return origSpawn.apply(this, arguments);
  };

  process.kill = function(pid, sig){
    const p = Math.abs(pid);
    if (servers.has(p)){
      try { servers.get(p).close(); } catch(e){}
      servers.delete(p);
      return true;
    }
    return origKill.apply(this, arguments);
  };
}

async function runCase(label, fakeNow, testFile, extraEnv = {}){
  const {spawn} = await import("node:child_process");
  const testPath = path.join(HERE, testFile);
  return new Promise(resolve => {
    const out = [];
    const child = spawn(process.execPath, ["--import", import.meta.url, testPath], {
      cwd: APIDIR,
      env: {
        ...process.env,
        CLOCK_NY_PRELOAD: "1",
        FAKE_NOW: fakeNow,
        WEBHOOKS_NO_SUBS: "1",
        WEBHOOKS_PORT: "8891",
        WEBHOOKS_MOCK: "9991",
        ASK_PORT: "8892",
        ASK_MOCK: "9992",
        ...extraEnv
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    child.stdout.on("data", d => out.push(d));
    child.stderr.on("data", d => out.push(d));
    child.on("close", (code, sig) => {
      const ok = code === 0 && !sig;
      const text = Buffer.concat(out).toString("utf8");
      if (!ok){
        console.log("::error::" + label + " failed (code=" + code + ")");
        process.stdout.write(text);
      } else {
        console.log("ok " + label);
      }
      resolve(ok);
    });
  });
}

if (process.env.CLOCK_NY_PRELOAD === "1"){
  await installPreload();
} else {
  const cases = [
    ["11 PM NY EST (Sun Dec 20 NY / Mon Dec 21 UTC): ask.mjs", "2026-12-20T23:00:00-05:00", "ask.mjs"],
    ["11 PM NY EST (Sun Dec 20 NY / Mon Dec 21 UTC): webhooks.mjs", "2026-12-20T23:00:00-05:00", "webhooks.mjs"],
    ["11 PM NY EST (Sun Dec 20 NY / Mon Dec 21 UTC): food_retry.mjs", "2026-12-20T23:00:00-05:00", "food_retry.mjs"],
    ["11 PM NY EDT (Wed Jul 15 NY / Thu Jul 16 UTC): ask.mjs", "2026-07-15T23:00:00-04:00", "ask.mjs"],
    ["11 PM NY EDT (Wed Jul 15 NY / Thu Jul 16 UTC): webhooks.mjs", "2026-07-15T23:00:00-04:00", "webhooks.mjs"],
  ];
  let failed = 0;
  for (const [label, fakeNow, file] of cases){
    if (!(await runCase(label, fakeNow, file))) failed++;
  }
  console.log(failed ? failed + " clock check(s) failed" : "clock NY evening: all checks pass");
  process.exit(failed ? 1 : 0);
}
