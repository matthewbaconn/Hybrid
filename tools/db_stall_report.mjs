// What holds the live database up? (Dec 23, 2026.) Right after some ten-minute marks every request waits up to 20 seconds:
// log-ins and sign-ups too. Nothing is written meanwhile and the database isn't restarted, so something long reads or copies it.
// .github/workflows/db-stall.yml runs this by hand. The repo and its logs are PUBLIC, so only these ever leave here:
//   slow queries: the first word (SELECT ...), names of our own tables, average seconds, how often, and a 6-letter fingerprint
//   minutes:      which minutes made requests wait longest, and which queries worked hardest in one minute (same words only)
//   account log:  what was done to a database, by a person or a key (never which one), how often and at which minutes
// Never the text of a query, a value in it, a name, an email, an address or a key's name. Tested by tests/db_stall_report.mjs
import {createHash} from "node:crypto";
import {readFileSync, readdirSync} from "node:fs";
import {pathToFileURL} from "node:url";

const VERBS = new Set(["select", "with", "insert", "update", "delete", "pragma", "create", "alter", "drop", "replace"]);
/** Table names from our own migrations: the only words of a query that may be shown. */
export function ourTables(dir){
  const out = new Set();
  for (const f of readdirSync(dir)) if (f.endsWith(".sql"))
    for (const m of readFileSync(dir + "/" + f, "utf8").matchAll(/create\s+(?:table|view)\s+(?:if\s+not\s+exists\s+)?["']?([a-z_][a-z0-9_]*)/gi)) out.add(m[1].toLowerCase());
  return out;
}
export function shape(sql, tables){
  const words = String(sql || "").toLowerCase().match(/[a-z_][a-z0-9_]*/g) || [];
  const verb = VERBS.has(words[0]) ? words[0].toUpperCase() : "OTHER";
  const used = [...new Set(words.filter(w => tables.has(w)))].slice(0, 6);
  return verb + " " + (used.join(", ") || "(no table of ours)") + " #" + createHash("sha256").update(String(sql || "")).digest("hex").slice(0, 6);
}
const sec = ms => (Number(ms) / 1000 || 0).toFixed(2);
export function slowLines(rows, tables){
  return (Array.isArray(rows) ? rows : []).slice(0, 15).map(r => sec(r.avgDurationMs) + " s on average, " + (Number(r.numberOfTimesRun) || 0) + " runs: " + shape(r.query, tables));
}
const word = v => /^[a-z][a-z0-9_ .-]{0,40}$/i.test(String(v || "")) ? String(v).toLowerCase() : "?";
/** The account's own log, only what touches a database: kind of act, person or key, count, and the minutes it falls on. */
export function auditLines(items, dbId){
  const by = new Map();
  for (const it of Array.isArray(items) ? items : []){
    const res = it.resource || {}, act = it.action || {}, actor = it.actor || {}, raw = it.raw || {};
    const text = [res.product, res.type, act.type, act.description, raw.uri].join(" ").toLowerCase();
    if (!(/\bd1\b|database/.test(text) || (dbId && text.includes(dbId)))) continue;
    const at = new Date(act.time || it.when || 0); if (!(at.getTime() > 0)) continue;
    const what = /export/.test(text) ? "EXPORT (a full copy)" : /import/.test(text) ? "IMPORT" : /time.?travel|restore/.test(text) ? "RESTORE" : /query|raw/.test(text) ? "query" : "other: " + word(act.type);
    const k = what + ", by " + word(actor.type) + " through " + word(actor.context);
    const g = by.get(k) || {n: 0, ten: 0, first: at, last: at};
    g.n++; if (at.getUTCMinutes() % 10 === 0) g.ten++;
    if (at < g.first) g.first = at; if (at > g.last) g.last = at;
    by.set(k, g);
  }
  return [...by].map(([k, g]) => k + ": " + g.n + " times, " + g.ten + " of them in the first minute of a ten-minute mark, " +
    g.first.toISOString().slice(0, 16) + " to " + g.last.toISOString().slice(0, 16) + " UTC");
}

// Averages over a day hide one 20-second minute among thousands of quick ones, so these two look minute by minute.
// If waiting is long while no query of ours worked long in that minute, the hold-up is Cloudflare's, not a query's.
const minute = v => { const d = new Date(v); return d.getTime() > 0 ? d.toISOString().slice(5, 16).replace("T", " ") : "?"; };
/** One day's minutes: how many made somebody wait over 5 s, how many of those are ten-minute marks, and the worst ones. */
export function waitLines(day, groups){
  const g = (Array.isArray(groups) ? groups : []).map(x => ({m: (x.dimensions || {}).datetimeMinute, ms: Number((x.quantiles || {}).queryBatchTimeMsP99) || 0})).filter(x => x.ms >= 5000);
  const ten = g.filter(x => new Date(x.m).getUTCMinutes() % 10 === 0).length;
  return (/^\d{4}-\d\d-\d\d$/.test(day) ? day : "?") + ": " + g.length + " minutes with a wait over 5 s, " + ten + " of them ten-minute marks" +
    (g.length ? "; worst " + g.sort((a, b) => b.ms - a.ms).slice(0, 12).map(x => minute(x.m) + " " + (x.ms / 1000).toFixed(0) + " s").join(", ") : "");
}
/** The queries that worked longest within one minute. */
export function workLines(groups, tables){
  return (Array.isArray(groups) ? groups : []).slice(0, 25).map(x => minute((x.dimensions || {}).datetimeMinute) + "  " + sec((x.sum || {}).queryDurationMs) + " s of work, " +
    (Number(x.count) || 0) + " runs, " + (Number((x.sum || {}).rowsWritten) || 0) + " rows written: " + shape((x.dimensions || {}).query, tables));
}
/** Cloudflare's reason for refusing, short, with ids and anything quoted taken out. */
export const reason = e => String(e || "").replace(/"[^"]*"|'[^']*'|[0-9a-f-]{16,}|\S+@\S+/gi, "*").replace(/[^a-z0-9_ .,:*-]/gi, " ").slice(0, 160);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href){
  const [slowFile, dbId] = process.argv.slice(2);
  const tables = ourTables(new URL("../api/migrations", import.meta.url).pathname);
  let rows = null; try { rows = JSON.parse(readFileSync(slowFile, "utf8")); } catch(e){}
  console.log("Slowest queries, last day:"); console.log(rows ? slowLines(rows, tables).join("\n") || "none" : "couldn't be read with this key");
  const acct = process.env.CLOUDFLARE_ACCOUNT_ID, since = new Date(Date.now() - 864e5).toISOString(), before = new Date().toISOString();
  const items = []; let cursor = "", bad = 0;
  for (let i = 0; i < 20; i++){
    const u = "https://api.cloudflare.com/client/v4/accounts/" + acct + "/logs/audit?limit=1000&since=" + since + "&before=" + before + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
    let r, j; try { r = await fetch(u, {headers: {Authorization: "Bearer " + process.env.CLOUDFLARE_API_TOKEN}}); j = await r.json(); } catch(e){ bad = -1; break; }
    if (!r.ok || !j.success){ bad = r.status; break; }
    items.push(...(j.result || [])); cursor = j.result_info && j.result_info.cursor; if (!cursor || !(j.result || []).length) break;
  }
  console.log("\nAccount log about databases, last day:");
  console.log(bad ? "couldn't be read with this key (" + bad + ")" : auditLines(items, dbId).join("\n") || "nothing (" + items.length + " other entries)");

  const ask = async (query, variables) => {
    try {
      const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {method: "POST", headers: {Authorization: "Bearer " + process.env.CLOUDFLARE_API_TOKEN, "Content-Type": "application/json"}, body: JSON.stringify({query, variables})});
      const j = await r.json(); if (j.errors && j.errors.length) return {err: reason(j.errors[0].message)};
      return {acc: j.data.viewer.accounts[0] || {}};
    } catch(e){ return {err: "no answer"}; }
  };
  const head = "query ($a: string!, $db: string!, $from: Time!, $to: Time!) { viewer { accounts(filter: {accountTag: $a}) { x: ";
  // The finest clock Cloudflare offers for these lists: the first of these it knows.
  let clock = "datetimeMinute";
  const build = (set, order, fields) => head + set.replace("FILTER", "filter: {databaseId: $db, " + clock + "_geq: $from, " + clock + "_lt: $to}, orderBy: [" + order + "]") + " { " + fields.replace("CLOCK", "datetimeMinute: " + clock) + " } } } }";
  const WAITS = ["d1AnalyticsAdaptiveGroups(limit: 300, FILTER)", "quantiles_queryBatchTimeMsP99_DESC", "quantiles { queryBatchTimeMsP99 } dimensions { CLOCK }"];
  for (const c of ["datetimeMinute", "datetimeFiveMinutes", "datetimeFifteenMinutes"]){ clock = c; if (!(await ask(build(...WAITS), {a: acct, db: dbId, from: since, to: before})).err) break; }
  console.log("\nLongest waits (UTC, by " + clock.replace("datetime", "") + "), day by day:");
  for (let i = 9; i >= 0; i--){
    const to = i ? new Date(new Date().setUTCHours(24, 0, 0, 0) - i * 864e5) : new Date(), from = new Date(new Date(to - 1).setUTCHours(0, 0, 0, 0));
    const w = await ask(build(...WAITS), {a: acct, db: dbId, from: from.toISOString(), to: to.toISOString()});
    console.log(w.err ? from.toISOString().slice(0, 10) + ": couldn't be read: " + w.err : waitLines(from.toISOString().slice(0, 10), w.acc.x));
  }
  const q = await ask(build("d1QueriesAdaptiveGroups(limit: 25, FILTER)", "sum_queryDurationMs_DESC", "count sum { queryDurationMs rowsWritten } dimensions { CLOCK query }"), {a: acct, db: dbId, from: since, to: before});
  console.log("\nMost work by one query in one minute (UTC), last day:");
  console.log(q.err ? "couldn't be read: " + q.err : workLines(q.acc.x, tables).join("\n") || "none");
}
