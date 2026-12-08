// Matthew's own phone alerts (Dec 8, Matthew: "I also got two signups over night and heard nothing from mileset all, which
// usually updates me whenever somebody joins"). The server sent each one, but every sign-up push had the same tag: a
// notification with a tag already on the phone replaces it with no sound or banner, and the push service collapses pushes
// that share a topic (made from the tag). Checks each owner alert gets its own tag, still kept in the event log.
// Run: node tests/owner_alerts.mjs
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const {safeDetail} = await import(path.join(ROOT, "api/events_safe.mjs"));
let fails = 0; const ok = (c, m, d) => { if (c) console.log("ok   " + m); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); } };
const w = fs.readFileSync(path.join(ROOT, "api/worker.js"), "utf8");
const own = [...w.matchAll(/pushTo\(env, own, \{([^]*?)\}\)/g)].map(m => m[1]);
ok(own.length >= 4, "found the owner alerts (" + own.length + ")");
const fixed = own.filter(t => /tag: "[^"]*"\s*(,|$)/.test(t));   // "mail-" + id and the like are already one per send
ok(!fixed.length, "no owner alert uses one fixed tag", fixed.map(t => t.slice(0, 60)));
const m = w.match(/const ownTag = (kind => [^\n]+);/); ok(!!m, "ownTag is defined");
const ownTag = m ? eval(m[1]) : k => k, a = ownTag("signup"), b = ownTag("signup");
ok(a !== b && /^signup-[a-z0-9]+$/.test(a), "two sign-ups in the same moment get different tags", [a, b]);
ok(safeDetail(a) === a && safeDetail(ownTag("report")) !== "[removed]", "the event log still keeps sign-up and report tags", safeDetail(a));
console.log(fails ? fails + " owner-alert check(s) failed" : "owner alerts: all checks pass"); process.exit(fails ? 1 : 0);
