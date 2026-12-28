// Slow answers grouped by route for the public "Recent server events" workflow (Dec 26, 2026, incident fail-other).
//   node tests/slow_by_route.mjs      (plain Node, no network, no database)
import {slowAnswersSQL, formatSlowAnswers, safeDetail} from "../api/events_safe.mjs";
import {slowDetail} from "../api/slow_answers.mjs";
import {readFileSync} from "node:fs";
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "slow by route: " + m); if (!c) failed++; };
const wrap = rows => JSON.stringify([{results: rows}]);
// what the Worker really writes survives the privacy filter and is read back by the report
const real = [slowDetail("GET", "/api/me", 20000, 15000, true), slowDetail("POST", "/api/login", 8000, 0, true), slowDetail("GET", "/api/me", 25000, 25000, false)];
ok(real.every(d => safeDetail(d) === d), "the Worker's own detail lines pass the event privacy filter: " + real.join(" | "));
const out = formatSlowAnswers(wrap([
  {detail: real[0], n_24h: 5, n_3d: 12}, {detail: real[1], n_24h: 2, n_3d: 3}, {detail: real[2], n_24h: 1, n_3d: 4}]));
const row = r => out.split("\n").find(l => l.startsWith(r)).trim().split(/\s+/).slice(2).map(Number);
ok(JSON.stringify(row("GET /api/me")) === JSON.stringify([6, 16, 16, 0, 4, 25]), "GET /api/me: 6 in 24h, 16 in 3d, all while the database was stuck, 4 never finished, longest 25 s: " + row("GET /api/me"));
ok(JSON.stringify(row("POST /api/login")) === JSON.stringify([2, 3, 0, 3, 0, 8]), "POST /api/login: db fine in all 3: " + row("POST /api/login"));
ok(out.indexOf("GET /api/me") < out.indexOf("POST /api/login"), "the busiest route comes first");
ok(/no slow answers/.test(formatSlowAnswers(wrap([]))), "an empty day prints a plain line");
for (const bad of ["GET /api/me 20, db 15 jane.doe@gmail.com", "POST /api/login/jane 20, db 1", "DELETE /api/me 5, db 1", "GET /api/me 20", "<script>"]){
  let threw = false; try { formatSlowAnswers(wrap([{detail: bad, n_24h: 1, n_3d: 1}])); } catch(e){ threw = true; }
  ok(threw, "refuses to print a row that is not a plain route line: " + bad);
}
let extra = false; try { formatSlowAnswers(wrap([{detail: real[0], n_24h: 1, n_3d: 1, member: "x"}])); } catch(e){ extra = true; }
ok(extra, "refuses an extra column");
const q = slowAnswersSQL();
ok(/kind = 'slow_answer'/.test(q) && !/user|email|member/i.test(q) && /GROUP BY detail/.test(q), "the query reads only slow_answer details and counts");
const wf = readFileSync(new URL("../.github/workflows/events.yml", import.meta.url), "utf8");
ok(/slowAnswersSQL/.test(wf) && /formatSlowAnswers/.test(wf), "the events workflow prints the report");
// Dec 28: the live database is hybrid-2; reading "hybrid" showed zero Apple Health failures from a stale copy
ok(!/d1 execute hybrid --remote/.test(wf) && (wf.match(/d1 execute hybrid-2 --remote/g) || []).length === 2, "the events workflow reads the live database (hybrid-2), not the old one");
console.log(failed ? failed + " slow-by-route check(s) failed" : "slow by route: all checks pass");
process.exit(failed ? 1 : 0);
