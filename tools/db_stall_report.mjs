// What holds the live database up? (Dec 23, 2026.) Right after some ten-minute marks every request waits up to 20 seconds:
// log-ins and sign-ups too. Nothing is written meanwhile and the database isn't restarted, so something long reads or copies it.
// .github/workflows/db-stall.yml runs this by hand. The repo and its logs are PUBLIC, so only these ever leave here:
//   slow queries: the first word (SELECT ...), names of our own tables, average seconds, how often, and a 6-letter fingerprint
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
}
