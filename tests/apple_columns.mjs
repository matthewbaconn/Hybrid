// The Apple Health Shortcut sends each kind as columns (one Dictionary of lists, a list becoming one item per line) instead
// of one Dictionary per sample built in a Repeat loop, which stalled first runs (Dec 8; docs/apple-health-shortcut.md).
// Checks api/apple_health.mjs reads that shape exactly like the per-sample one. Run: node tests/apple_columns.mjs
import {normalize} from "../api/apple_health.mjs";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "FAIL ") + m); if (!c) failed++; };
const iso = h => { const d = new Date(Date.now() - h * 36e5 - 5 * 36e5); return d.toISOString().slice(0, 19) + "-05:00"; };
const st = [iso(30), iso(29), iso(28), iso(27.5)], en = [iso(29), iso(28), iso(27.5), iso(27)], val = ["Core", "Deep", "Awake", "REM"], src = Array(4).fill("Apple Watch");
const rows = st.map((s, i) => ({start: s, end: en[i], value: val[i], source: src[i]}));
const tz = "America/New_York";
const a = await normalize({sleep: rows, hrv: [{date: iso(26), value: "58 ms"}, {date: iso(50), value: "61 ms"}], rhr: [{date: iso(25), value: "52 count/min"}]}, tz);
const b = await normalize({sleep: {start: st.join("\n"), end: en.join("\n"), value: val.join("\n"), source: src.join("\n")},
  hrv: {date: iso(26) + "\n" + iso(50), value: "58 ms\n61 ms"}, rhr: {date: iso(25), value: "52 count/min"}}, tz);
const c = await normalize({sleep: {start: st, end: en, value: val, source: src}, hrv: {date: [iso(26), iso(50)], value: ["58 ms", "61 ms"]}, rhr: {date: [iso(25)], value: ["52 count/min"]}}, tz);
const key = r => JSON.stringify(r.samples.map(x => [x.uid, x.kind, x.date, x.stage, x.value]));
ok(a.samples.length === 6, "per-sample shape: 3 sleep stages (awake skipped), 2 HRV, 1 resting HR (" + a.samples.length + ")");
ok(key(b) === key(a), "newline columns give the same samples and ids as the per-sample shape");
ok(key(c) === key(a), "list columns give the same samples and ids too");
// size: a month of watch sleep stages in one post, read in one go
const N = 2000, t0 = Date.now() - 29 * 864e5, S = [], E = [];
for (let i = 0; i < N; i++){ const s = new Date(t0 + i * 20 * 60e3); S.push(s.toISOString()); E.push(new Date(+s + 15 * 60e3).toISOString()); }
const t = Date.now(), big = await normalize({sleep: {start: S.join("\n"), end: E.join("\n"), value: Array(N).fill("Core").join("\n")}}, tz);
ok(big.samples.length === N, "2,000 sleep stages in one column post all read (" + big.samples.length + ", " + (Date.now() - t) + " ms)");
console.log(failed ? failed + " FAILED" : "ALL PASS"); process.exit(failed ? 1 : 0);
