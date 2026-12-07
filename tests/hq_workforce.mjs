// HQ Workforce view check (no network): node tests/hq_workforce.mjs
// Opens hq/workforce with demo data on a phone and a desktop and checks: one card per worker with KPI, last week, health
// and next action; disagreeing counters shown; the Sunday review and the cohort table render; worker text is escaped
// (no injected tags, no javascript: links); nothing scrolls sideways; no script errors.
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
const page = 'file://' + fileURLToPath(new URL('../hq/workforce/index.html', import.meta.url));
const b = await chromium.launch(), errs = [];
for (const [name, w, h] of [['phone', 390, 844], ['desktop', 1280, 900]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  p.on('dialog', d => { errs.push(`${name}: a dialog opened (${d.message()})`); d.dismiss(); });
  await p.goto(page + '?demo'); await p.waitForTimeout(300);
  const r = await p.evaluate(() => ({
    cards: document.querySelectorAll('#rows article').length,
    first: document.querySelector('#rows article').innerText,
    injected: document.querySelectorAll('#rows img, #rows b:not(.kpi b)').length - document.querySelectorAll('#rows .kpi b').length,
    jsLinks: [...document.querySelectorAll('a')].filter(a => /^javascript:/i.test(a.getAttribute('href') || '')).length,
    prLink: [...document.querySelectorAll('#rows a')].map(a => a.href),
    data: document.getElementById('data').innerText, review: document.getElementById('review').innerText,
    cohort: document.querySelectorAll('#cohort tbody tr').length, over: document.documentElement.scrollWidth - innerWidth }));
  if (r.cards !== 3) errs.push(`${name}: expected 3 worker cards, got ${r.cards}`);
  for (const t of ['0.9', 'last week 0', 'Healthy', 'Homepage proof section', 'better']) if (!r.first.includes(t)) errs.push(`${name}: first card misses "${t}"`);
  if (r.injected > 0) errs.push(`${name}: worker text was rendered as HTML`);
  if (r.jsLinks) errs.push(`${name}: a javascript: link was rendered`);
  if (r.prLink.length !== 1 || !r.prLink[0].startsWith('https://github.com/matthewbaconn/')) errs.push(`${name}: only GitHub links to Mileset repos may render (${r.prLink})`);
  if (!/disagree/.test(r.data)) errs.push(`${name}: disagreeing counters must show`);
  for (const t of ['What moved the funnel', 'What failed', 'What each worker does next week']) if (!r.review.includes(t)) errs.push(`${name}: review misses ${t}`);
  if (r.cohort !== 1) errs.push(`${name}: cohort table missing`);
  if (r.over > 1) errs.push(`${name}: scrolls sideways by ${r.over}px`);
  await p.close();
}
await b.close();
if (errs.length) { console.error('HQ WORKFORCE FAIL\n' + errs.join('\n')); process.exit(1); }
console.log('HQ Workforce OK: worker cards with KPI vs last week, health, last shipped, next; review, cohort, escaping; phone + desktop');
