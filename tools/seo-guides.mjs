// Training guide pages for search (Dec 18, 2026, Matthew: "do everything you can to get us in the search"). Five pages, each
// aimed at searches people already make (see the PR for the queries; a sixth, running-and-lifting-app, Dec 21), built from the 5K plan page's look. Every sample week
// is the real plan builder's output (plan.js buildPlan) for the example athlete named on the page, every number in the
// copy comes from the app's own rules (plan.js, the calorie calculator's math) or a cited study. Nothing is invented.
//   node tools/seo-guides.mjs        rewrites home/<slug>.html for the five pages; re-run after a change to plan.js
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import {fileURLToPath} from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = {}; ctx.globalThis = ctx; ctx.self = ctx; vm.createContext(ctx);
vm.runInContext(read("plan.js"), ctx);
const HP = ctx.HP;
// the small script every page ends with: from Jan 1, 2027 it loads /launch.js, which takes the lifetime offer off the page
const afterLaunch = read("home/fueling-calculator.html").match(/<script>\/\* From Jan 1, 2027 [\s\S]*?<\/script>/)[0];
const START = "2027-01-04";   // a Monday, like tools/seo-weeks.mjs

// ---- the shared look: head assets (styles, icons, theme) and header from the 5K plan page, the first-touch script from the
// fueling calculator (tests/seo_pages.mjs holds every SEO page to that exact script)
const five = read("home/5k-plan-for-beginners.html").replace(/\r\n/g, "\n");
const headAssets = five.slice(five.indexOf('<link rel="icon"'), five.indexOf('<link rel="stylesheet" href="/site.css">') + '<link rel="stylesheet" href="/site.css">'.length);
const header = five.match(/<header class="nav">.*<\/header>/)[0];
const firstTouch = read("home/fueling-calculator.html").replace(/\r\n/g, "\n").match(/<script>\/\* First-touch source[\s\S]*?<\/script>/)[0];
if (!headAssets.includes("<style>") || !header.includes("?src=5k") || firstTouch.length < 100) throw new Error("template pieces not found");

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const strip = s => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CL = {easy: "easy", long: "long", workout: "q", lift: "lift", hyrox: "hyrox", race: "race"};

function plan(p){ return HP.buildPlan({start: START, easyPace: 600, liftExp: "Some", weight: 175, pv: HP.PLAN_V, rwFit: 1, ...p}, START).weeks; }
const build = ws => ws.find(w => w.phase === "Build");
function weekHtml(w){
  return '<div class="week" id="week">' + w.days.map((d, i) => '<div class="day"><b>' + DAYS[i] + '</b><div class="chips">' +
    (d.sessions.length ? d.sessions.map(s => '<details class="s"><summary><span class="chip ' + (CL[s.type] || "easy") + '">' + esc(s.title) +
      (s.min && (s.type === "lift" || s.type === "hyrox") ? ' <i>' + s.min + ' min</i>' : "") + '</span></summary><ul>' +
      (s.steps || []).map(st => "<li>" + esc(st[0]) + "</li>").join("") + '</ul></details>' + (s.why ? '<span class="why">' + esc(s.why) + '</span>' : "")).join("")
      : '<span class="chip rest">Rest</span>') + '</div></div>').join("") + '</div>';
}
// the same week as one plain table (Dec 23): the tap-to-open cards hide the work from anyone, or any search engine, that only reads the page
const strengthFocus = t => esc(t.replace(/^Strength · /, "")).replace(/^./, c => c.toUpperCase());
function weekTable(w){
  const mi = w.days.reduce((a, d) => a + d.sessions.reduce((x, s) => x + (s.type === "lift" ? 0 : s.mi || 0), 0), 0), title = s => esc(s.title);
  return {mi, html: '<table><thead><tr><th>Day</th><th>Run</th><th>Lift</th></tr></thead><tbody>\n' + w.days.map((d, i) => { const r = d.sessions.filter(s => s.type !== "lift"), l = d.sessions.filter(s => s.type === "lift");
    return "  <tr><td><b>" + DAYS[i] + "</b></td><td>" + (r.map(title).join(", ") || (l.length ? "No run" : "Rest")) + "</td><td>" + (l.map(s => strengthFocus(s.title)).join(", ") || (r.length ? "No lift" : "Rest")) + "</td></tr>"; }).join("\n") + "\n</tbody></table>"};
}
const longDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", {timeZone: "UTC", year: "numeric", month: "long", day: "numeric"});
// a day's food targets at maintenance, with the calorie calculator's math (home/calorie-calculator-for-runners.html targets(), same as plan.js fuel)
function food(who, mi, lift){
  const train = HP.burnOf({type: "run", mi}, who.weight) + HP.burnOf({type: "lift", minutes: lift}, who.weight);
  const cal = Math.round((HP.bmrOf(who, who.weight) * 1.35 + train) / 10) * 10, r5 = x => Math.round(x / 5) * 5;
  const pro = r5(who.weight * .9), fat = r5(Math.max(55, who.weight * .3));
  return {cal, pro, fat, carb: r5(Math.max(100, (cal - pro * 4 - fat * 9) / 4))};
}
const phases = ws => ws.reduce((a, w) => { const ph = w.phase.split(" · ")[0]; const last = a[a.length - 1];
  if (last && last[0] === ph) last[1]++; else a.push([ph, 1]); return a; }, []).map(([ph, n]) => n + " " + (ph === "Race week" ? "race week" : ph.toLowerCase()) + (ph === "Race week" ? "" : n > 1 ? " weeks" : " week")).join(", ");

function page(o){
  const cta = o.app("Start free");
  const faqLd = {"@type": "FAQPage", "mainEntity": o.faq.map(([q, a]) => ({"@type": "Question", "name": strip(q), "acceptedAnswer": {"@type": "Answer", "text": strip(a)}}))};
  const crumbs = {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "Mileset", "item": "https://milesetapp.com/"},
    {"@type": "ListItem", "position": 2, "name": o.crumb, "item": "https://milesetapp.com/" + o.slug}]};
  // who wrote it and when (Dec 21): the same dates people see under the headline. Change `updated` only when the words change.
  const article = {"@type": "Article", "headline": strip(o.h1), "description": strip(o.desc), "image": "https://milesetapp.com/" + o.og, "datePublished": o.published, "dateModified": o.updated,
    "mainEntityOfPage": "https://milesetapp.com/" + o.slug, "author": {"@type": "Organization", "name": "The Mileset Team", "url": "https://milesetapp.com/"},
    "publisher": {"@type": "Organization", "@id": "https://milesetapp.com/#organization", "name": "Mileset", "url": "https://milesetapp.com/"}};
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<script>!function(d,t){try{t=localStorage.getItem("hy-theme")}catch(e){}d.dataset.theme=(t=="light"||t=="dark"?t:matchMedia("(prefers-color-scheme: light)").matches?"light":"dark")}(document.documentElement)</script>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.desc)}">
<meta property="og:title" content="${esc(o.ogTitle)} · Mileset">
<meta property="og:description" content="${esc(o.ogDesc)}">
<meta property="og:image" content="https://milesetapp.com/${o.og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://milesetapp.com/${o.og}">
<meta property="og:type" content="article">
<link rel="canonical" href="https://milesetapp.com/${o.slug}">
<script type="application/ld+json">${JSON.stringify({"@context": "https://schema.org", "@graph": [article, faqLd, crumbs]})}</script>
${headAssets}
<body>
${header.replace(/\?src=5k[a-z0-9-]*/, "?src=" + o.src)}
<main class="wrap">
<span class="tag">${o.tag}</span>
<h1>${o.h1}</h1>
<p class="lead">${o.lead}</p>
<p class="ms1">Mileset is one app for your ${/hyrox/.test(o.slug) ? "HYROX" : "running and lifting"} plan, your food and your recovery.</p>
<p class="go">${o.app("Build my free plan").replace('<a href', '<a class="btn go-btn" href').replace("?src=" + o.src, "?src=" + o.src + (o.goal ? "&amp;goal=" + o.goal : ""))}</p>
<script src="/offer.js" data-offer="${o.src.replace(/^seo-/, "")}"></script>
<p class="note">By the Mileset team · Updated <time datetime="${o.updated}">${longDate(o.updated)}</time></p>
${o.body}
<section class="card cta">
  <h2 style="margin:0">${o.ctaTitle}</h2>
  <p>${o.ctaText} Garmin, Apple Health (native in the iPhone app, iPhone Shortcut on the website), WHOOP and Oura connect right away; Strava spots are limited right now. ${o.offer || "Everyone who joins before January 1, 2027 gets Mileset free for life, including paid features."}</p>
  ${cta.replace('<a href', '<a class="btn" href')}
</section>

<h2>FAQ</h2>
${o.faq.map(([q, a]) => `<h3>${q}</h3>\n<p class="note">${a}</p>`).join("\n")}

<h2>Sources</h2>
<ul class="src">
${o.sources.map(s => "  <li>" + s + "</li>").join("\n")}
</ul>
<p class="note">${o.related} This page is general training information, not medical advice.</p>
</main>
<footer class="wrap">© Mileset · <a href="/">Home</a> · ${FOOT.filter(([u]) => u !== o.slug).map(([u, l]) => `<a href="/${u}">${l}</a>`).join(" · ")} · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></footer>
${firstTouch}
${afterLaunch}
</body>
</html>
`;
}
const FOOT = [["5k-plan-for-beginners", "5K plan for beginners"], ["half-marathon-plan-for-lifters", "Half marathon plan for lifters"], ["marathon-plan-with-lifting", "Marathon plan with lifting"],
  ["running-and-strength-training-plan", "Running and strength training plan"], ["hyrox-training-plan", "HYROX training plan"], ["triathlon-training-plan", "Triathlon training plan"],
  ["hybrid-training-plan", "Hybrid training plan"], ["strength-training-for-runners", "Strength training for runners"], ["run-or-lift-first", "Run or lift first?"],
  ["how-long-to-train-for-hyrox", "How long to train for HYROX"], ["lose-weight-marathon-training", "Losing weight while marathon training"],
  ["running-and-lifting-app", "App for running and lifting"],
  ["race-pace-calculator", "Race pace calculator"], ["hyrox-pace-calculator", "HYROX pace calculator"], ["fueling-calculator", "Fueling calculator"],
  ["calorie-calculator-for-runners", "Calorie calculator for runners"], ["carb-loading-calculator", "Carb loading calculator"], ["training-load-check", "Training load check"]];
const appLink = src => text => `<a href="https://app.milesetapp.com/?src=${src}">${text}</a>`;

const SRC = {
  thomas: "Thomas DT, Erdman KA, Burke LM. Nutrition and athletic performance (ACSM, Academy of Nutrition and Dietetics, Dietitians of Canada joint position). <i>Med Sci Sports Exerc</i> 2016;48(3):543–568.",
  jager: "Jäger R, et al. International Society of Sports Nutrition position stand: protein and exercise. <i>J Int Soc Sports Nutr</i> 2017;14:20.",
  mifflin: "Mifflin MD, St Jeor ST, et al. A new predictive equation for resting energy expenditure in healthy individuals. <i>Am J Clin Nutr</i> 1990;51(2):241–247.",
  margaria: "Margaria R, Cerretelli P, Aghemo P, Sassi G. Energy cost of running. <i>J Appl Physiol</i> 1963;18:367–370.",
  wilson: "Wilson JM, Marin PJ, Rhea MR, et al. Concurrent training: a meta-analysis examining interference of aerobic and resistance exercises. <i>J Strength Cond Res</i> 2012;26(8):2293–2307.",
  murlasits: "Murlasits Z, Kneffel Z, Thalib L. The physiological effects of concurrent strength and endurance training sequence: a systematic review and meta-analysis. <i>J Sports Sci</i> 2018;36(11):1212–1219.",
  balsalobre: "Balsalobre-Fernández C, Santos-Concejero J, Grivas GV. Effects of strength training on running economy in highly trained runners: a systematic review with meta-analysis of controlled trials. <i>J Strength Cond Res</i> 2016;30(8):2361–2368.",
};

const pages = [];

// 1. Hybrid training plan: running + lifting in one week (half marathon, 4 runs, 3 lifts)
{
  const src = "seo-hybrid-plan", app = appLink(src);
  const w = build(plan({goal: "half", raceDate: "2027-04-11", weekly: 22, longest: 8, days: [1, 2, 4, 6], longDay: 6, lifts: 3}));
  pages.push({slug: "hybrid-training-plan", src, app, published: "2026-12-18", updated: "2026-12-23", crumb: "Hybrid training plan", og: "og-plan.jpg",
    title: "Hybrid Training Plan: Running and Lifting in One Week",
    desc: "A free hybrid training plan week: 4 runs and 3 strength sessions placed so they don't clash, with what each session is for. Built by the Mileset plan builder.",
    ogTitle: "Hybrid training plan: run and lift in one week", ogDesc: "4 runs, 3 lifts, no clashes. See the whole week.",
    tag: "Hybrid training · sample week", h1: "A <em>hybrid</em> training week that runs and lifts.",
    lead: "Hybrid training means training for endurance and strength at the same time: running miles and lifting weights in the same week. The hard part isn't either one. It's fitting them together so neither wrecks the other. Here's a real week from the Mileset plan builder, and the rules it follows.",
    body: `<section class="card" aria-live="polite">
  <h2 style="margin:0 0 6px">A build week: half marathon, 4 runs, 3 lifts</h2>
  <p class="note" style="margin:0 0 14px">For a runner doing about 22 miles a week, longest run 8 miles, training for a half marathon on Sundays. Tap a session to see the work.</p>
  ${weekHtml(w)}
</section>

<h2>What does a hybrid training week look like?</h2>
<p class="note">Four runs and three lifts in five training days, with two full rest days. The two hard runs share a day with a lift, run first, and the long run gets a day to itself. This is the week above in one table, about ${Math.round(weekTable(w).mi)} miles of running.</p>
${weekTable(w).html}

<h2>How the week fits together</h2>
<ul class="note">
  <li><b>Leg-heavy lifts go on hard-run days, after the run.</b> The threshold and interval days also carry the lower-body and full-body lifts, so the easy days stay easy. The upper-body lift can take a day of its own.</li>
  <li><b>No heavy leg lift the day before a hard run.</b> A hard run never lands the day after a heavy leg session.</li>
  <li><b>The long run stands alone.</b> No lifting on long-run day, and race day and the day before stay free of strength work.</li>
  <li><b>About 80% of the running is easy.</b> Easy miles build the base without adding fatigue you'd carry into the gym.</li>
  <li><b>Lighter weeks are lighter everywhere.</b> Every third or fourth week the miles drop about 20% and the lifts get lighter too.</li>
</ul>

<h2>Does lifting slow your running down?</h2>
<p class="note">Not when it's placed well. A meta-analysis of concurrent training found the "interference" with strength and muscle gains was linked mostly to how often and how long people did endurance work, and was larger for running than for cycling (Wilson et al., 2012). In the other direction, strength training improved running economy in highly trained runners (Balsalobre-Fernández et al., 2016). That's why the plan keeps lifts short, on the days that are already hard, and away from the long run.</p>

<h2>Choose your own mix</h2>
<p class="note">3 to 5 runs and 1 to 4 lifts, any race from 5K to marathon: the <a href="/running-and-strength-training-plan">running and strength training plan builder</a> shows a week for each mix. Training for a full marathon? See the <a href="/marathon-plan-with-lifting">marathon plan with lifting</a>. For HYROX, which is a hybrid race on its own, see the <a href="/hyrox-training-plan">HYROX training plan</a>.</p>`,
    ctaTitle: "Get your own hybrid plan", ctaText: "Mileset builds runs and lifts into one week around your race and the days you have, sets calorie and macro targets that move with your training, and suggests an easier session when your sleep and recovery say you're run down.",
    faq: [
      ["What is a hybrid training plan?", "A plan that trains endurance and strength together, usually running plus lifting weights, in the same weeks. The goal is to get fitter at both without one getting in the way of the other."],
      ["How many days a week should a hybrid athlete lift?", "Mileset plans take 1 to 4 lifts a week alongside 3 to 5 runs. The sample week here has 3. More lifting days fit when they share days with hard runs, so easy days stay easy."],
      ["Can I run and lift on the same day?", "Yes. Mileset puts lifts on the same day as hard runs, run first, then lift. See <a href=\"/run-or-lift-first\">run or lift first</a> for why, and when you'd flip the order."],
      ["Do I need to eat more on a hybrid plan?", "Usually, yes, and mostly on the big days. Mileset's targets add what each run and lift burns, so they rise on long-run and double days and drop on rest days. The <a href=\"/calorie-calculator-for-runners\">calorie calculator for runners</a> uses the same math."],
    ],
    sources: [SRC.wilson, SRC.balsalobre],
    related: "Looking for an app that plans both? See <a href=\"/running-and-lifting-app\">what to check in an app for running and lifting</a>. Got a goal time? Get your splits from the <a href=\"/race-pace-calculator\">race pace calculator</a>."});
}

// 2. Strength training for runners: which lifts, how often, where they go (10K, 4 runs, 2 lifts)
{
  const src = "seo-strength-runners", app = appLink(src);
  const ws = plan({goal: "10k", raceDate: "2027-03-21", weekly: 18, longest: 6, days: [1, 3, 4, 6], longDay: 6, lifts: 2});
  const w = build(ws);
  const lifts = [], seen = new Set();
  for (const wk of [w, ...ws]) for (const d of wk.days) for (const s of d.sessions)
    if (s.type === "lift" && !/light/i.test(s.title) && !seen.has(s.title)){ seen.add(s.title); lifts.push(s); }
  if (lifts.length < 2) throw new Error("strength page: expected at least two lift sessions");
  pages.push({slug: "strength-training-for-runners", src, app, published: "2026-12-18", updated: "2026-12-29", crumb: "Strength training for runners", og: "og-plan.jpg",
    title: "Strength Training for Runners: The Lifts and Where They Go",
    desc: "Strength training for runners: the lifts in a Mileset plan, how many sessions a week, and which days they go on so your runs don't suffer. Free sample week.",
    ogTitle: "Strength training for runners", ogDesc: "The lifts, how often, and which days, so your runs don't suffer.",
    tag: "Runners · strength", h1: "<em>Strength training</em> for runners, placed around your runs.",
    lead: "Most runners know they should lift. The questions are which lifts, how often, and which days, so the gym helps your running instead of leaving your legs flat for the next hard run. Here's what the Mileset plan builder gives a runner, session by session.",
    body: `<h2>The lifts</h2>
${lifts.map(s => `<section class="card">
  <h3 style="margin:0 0 6px">${esc(s.title)}</h3>
  <ul class="plan">${(s.steps || []).map(st => "<li>" + esc(st[0]) + "</li>").join("")}</ul>
</section>`).join("\n")}
<p class="note">Sets × reps. Pick weights that leave 1 to 2 reps in the tank: the goal is strength you can recover from by the next run, not soreness. In lighter weeks and race week the lifts turn light.</p>

<section class="card" aria-live="polite">
  <h2 style="margin:0 0 6px">Where they go: a 10K build week</h2>
  <p class="note" style="margin:0 0 14px">For a runner doing about 18 miles a week, longest run 6 miles, 4 runs and 2 lifts a week, Sunday long run.</p>
  ${weekHtml(w)}
</section>

<h2>The placement rules</h2>
<ul class="note">
  <li><b>Lift on hard-run days, after the run.</b> The tempo and interval days carry the lifts, so easy days stay easy.</li>
  <li><b>No heavy leg lift the day before a hard run</b>, and none the day before the long run when another day works.</li>
  <li><b>Never on long-run day, race day or the day before the race.</b></li>
  <li><b>Light in lighter weeks and race week.</b> Strength holds, fatigue drops.</li>
</ul>

<h2>Why bother lifting?</h2>
<p class="note">In a meta-analysis of controlled trials, strength training improved running economy in highly trained middle- and long-distance runners: they used less energy at the same pace (Balsalobre-Fernández et al., 2016). Lifting also holds on to muscle while running volume climbs, which is why the plan keeps it in every phase rather than dropping it when the miles go up.</p>
<p class="note">Want more lifting days? The <a href="/running-and-strength-training-plan">running and strength plan builder</a> shows weeks with 1 to 4 lifts and 3 to 5 runs.</p>`,
    ctaTitle: "Get lifts that fit your running", ctaText: "Mileset places your lifts around your runs, race date and the days you have, and moves them when your week changes.",
    faq: [
      ["How should distance runners lift weights?", "Lift on the same day as a hard run, after it, so your easy days stay easy. Use squats, deadlifts, lunges and calf raises for your legs, and presses, rows and pull-ups for your upper body. Pick a weight that leaves 1 to 2 reps in the tank, and go light in easier weeks and race week."],
      ["How many times a week should runners lift?", "Mileset running plans take 1 to 4 lifts a week. Two is a common starting point: one lower-body and one upper-body or full-body session, each on a hard-run day."],
      ["Should runners lift heavy?", "Heavy enough to be a real effort for 5 to 8 reps on the main lifts, while leaving 1 to 2 reps in the tank. That builds strength without the soreness that ruins your next run."],
      ["Should I lift before or after running?", "On a running plan, after: the run is the priority, so it gets fresh legs. See <a href=\"/run-or-lift-first\">run or lift first</a> for when you'd flip it."],
      ["Should I stop lifting before a race?", "No, but go light. In Mileset plans the lifts turn light in lighter weeks and race week, and nothing goes on race day or the day before."],
    ],
    sources: [SRC.balsalobre, SRC.wilson],
    related: "Racing soon? Get your splits from the <a href=\"/race-pace-calculator\">race pace calculator</a>."});
}

// 3. Run or lift first: the same-day order
{
  const src = "seo-run-or-lift", app = appLink(src);
  pages.push({slug: "run-or-lift-first", src, app, published: "2026-12-18", updated: "2026-12-27", crumb: "Run or lift first", og: "og-plan.jpg",
    title: "Should You Run Before or After Lifting? Which Goes First",
    desc: "Run first if you're training for a race. Lift first if strength is the goal. What the research says, and how to order a run and a lift on the same day.",
    ogTitle: "Run or lift first?", ogDesc: "It depends on which one matters more. Here's how to decide.",
    tag: "Hybrid training · same-day order", h1: "Run or lift <em>first</em>?",
    lead: "Short answer: do first whatever you care about more that day. If you're training for a race, that's usually the run. Here's what the research says, and how the Mileset plan builder orders a run and a lift on the same day.",
    body: `<section class="card">
  <h2 style="margin:0 0 10px">The quick rule</h2>
  <ul class="plan">
    <li><b>Training for a race:</b> run first, then lift.</li>
    <li><b>Strength is the main goal right now:</b> lift first, then run easy.</li>
    <li><b>A hard run and heavy legs on the same day:</b> hard run first, legs after, then an easy day next.</li>
  </ul>
</section>

<h2>Is it better to run before or after lifting?</h2>
<p class="note">For leg strength, yes. For aerobic fitness, not clearly. A systematic review and meta-analysis of studies comparing the two orders found that lifting before endurance work led to bigger gains in lower-body strength, while the order made no clear difference to aerobic fitness (Murlasits et al., 2018). So if strength is your priority, lift first. If your race is the priority, running first protects the session that matters more for it, and costs you little aerobic fitness either way.</p>
<p class="note">A separate meta-analysis of concurrent training found that interference with strength and muscle gains was linked to how often and how long people did endurance work, and was larger for running than for cycling (Wilson et al., 2012). How much you run, and where, matters as much as the order.</p>

<h2>Which goes first on each kind of day?</h2>
<p class="note">This is the order the Mileset plan builder uses for someone training for a race.</p>
<table><thead><tr><th>Day</th><th>What goes first</th><th>Why</th></tr></thead><tbody>
  <tr><td><b>Hard run + lift</b></td><td>Run, then lift the same day</td><td>Your easy days stay easy</td></tr>
  <tr><td><b>Easy run + lift</b></td><td>Run, then lift</td><td>Easy days pair best with strength</td></tr>
  <tr><td><b>Day after heavy legs</b></td><td>Easy run or rest, never a hard run</td><td>Your legs are still tired</td></tr>
  <tr><td><b>Long run, race day, day before a race</b></td><td>No lifting</td><td>Fresh legs for the run</td></tr>
</tbody></table>
<p class="note">See it in a full week: the <a href="/hybrid-training-plan">hybrid training plan</a> and the <a href="/running-and-strength-training-plan">running and strength plan builder</a>.</p>`,
    ctaTitle: "Let the plan do the ordering", ctaText: "Mileset places runs and lifts in your week, puts them in the right order on shared days, and moves them when your week changes.",
    faq: [
      ["Should you do cardio or weights first?", "Do the one that matters most to you first. Weights first led to bigger lower-body strength gains in studies comparing the two orders, with no clear difference in aerobic fitness (Murlasits et al., 2018). If you're training for a race, do the run first."],
      ["Is it OK to run and lift on the same day?", "Yes. Pairing a lift with a hard run keeps your easy days easy and gives you real rest days. Mileset plans do this on purpose."],
      ["How long should I wait between running and lifting?", "Any gap helps you start the second session fresher, but a run followed straight by a lift is a normal, workable day. If you can split them morning and evening, do."],
      ["Should I run before or after leg day?", "Before, on the same day, if it's a hard run. Avoid a hard run the day after heavy legs. Mileset keeps them apart wherever your days allow."],
      ["What if strength is my main goal?", "Lift first. Studies comparing the two orders found more lower-body strength gain when lifting came first, with no clear difference in aerobic fitness (Murlasits et al., 2018)."],
    ],
    sources: [SRC.murlasits, SRC.wilson],
    related: "More on lifting as a runner: <a href=\"/strength-training-for-runners\">strength training for runners</a>."});
}

// 4. How long to train for HYROX: what 8, 12 and 16 weeks look like in the plan builder
{
  const src = "seo-hyrox-weeks", app = appLink(src);
  const race = n => { const d = new Date(START + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n * 7 - 1); return d.toISOString().slice(0, 10); };
  const base = {goal: "hyrox", weekly: 15, longest: 5, days: [1, 3, 5, 6], longDay: 6, lifts: 2, hours: 5};
  const lens = [8, 12, 16].map(n => { const ws = plan({...base, raceDate: race(n)}); return [n, ws]; });
  const w = build(lens[1][1]);
  pages.push({slug: "how-long-to-train-for-hyrox", src, goal: "hyrox", app, published: "2026-12-18", updated: "2026-12-27", crumb: "How long to train for HYROX", og: "og-plan.jpg",
    title: "How Long to Train for HYROX: 8, 12 and 16 Week Plans",
    desc: "How long to train for HYROX: what an 8, 12 or 16 week HYROX plan looks like, phase by phase, and a real build week. Built by the Mileset plan builder.",
    ogTitle: "How long to train for HYROX", ogDesc: "8, 12 or 16 weeks, phase by phase, with a real week.",
    tag: "HYROX · how long", h1: "How long to train for <em>HYROX</em>.",
    lead: "Short answer: 8 weeks if you already run and lift a bit, 12 to 16 weeks if running is your weak spot. A HYROX race is 8 × 1 km runs, each followed by a station: SkiErg, sled push, sled pull, burpee broad jumps, row, farmers carry, sandbag lunges, wall balls. Here's what the Mileset plan builder does with 8, 12 or 16 weeks, so you can see what each one buys you.",
    body: `<section class="card">
  <h2 style="margin:0 0 10px">What each length looks like</h2>
  <table><thead><tr><th>Weeks to race</th><th>How the plan splits them</th></tr></thead><tbody>
${lens.map(([n, ws]) => `    <tr><td><b>${n} weeks</b></td><td>${esc(phases(ws))}</td></tr>`).join("\n")}
  </tbody></table>
  <p class="note" style="margin:12px 0 0">For an athlete running about 15 miles a week, longest run 5 miles, 4 training days and 2 lifts a week. Lighter weeks are counted with their phase.</p>
</section>

<h2>What the phases are for</h2>
<ul class="note">
  <li><b>Base:</b> running volume and strength, with HYROX intervals of a few rounds. The engine for the 8 km of running.</li>
  <li><b>Build:</b> more rounds of run + station, 1 km repeats at race effort, and a longer long run.</li>
  <li><b>Peak:</b> the most race-like sessions: longer HYROX intervals at race effort.</li>
  <li><b>Race week:</b> a light station practice and short runs, so you start fresh.</li>
</ul>

<section class="card" aria-live="polite">
  <h2 style="margin:0 0 6px">A build week from the 12-week plan</h2>
  <p class="note" style="margin:0 0 14px">Tap a session to see the work.</p>
  ${weekHtml(w)}
</section>

<h2>How many weeks do you need for HYROX?</h2>
<p class="note">8 weeks is enough for a plan with every phase if you already run and lift a bit. 12 to 16 weeks gives you more base and build weeks before the plan sharpens up. That helps most if running is your weak spot, because running is about half the race. With less time, the plan still builds toward race day: it shortens the early phases rather than skipping the race-specific work. Whatever the date, the 1 km runs after each station are the skill to train. The <a href="/hyrox-training-plan">HYROX training plan</a> page shows a week for each number of training days, and the <a href="/hyrox-pace-calculator">HYROX pace calculator</a> turns a goal time into run and station splits.</p>`,
    ctaTitle: "Get a HYROX plan to your race date", ctaText: "Mileset builds the weeks from today to your HYROX race around the days you have, with run, station and strength sessions, food targets that move with training, and an easier version to pick when your recovery is low.",
    faq: [
      ["How long does a beginner need to train for HYROX?", "Give yourself 12 to 16 weeks if you're new to running. The longer plans above add base and build weeks, so your running and the HYROX intervals grow more gradually before the race-like sessions."],
      ["Is 8 weeks enough to train for HYROX?", "It's enough for a plan with every phase, if you already run and lift a bit: the 8-week plan above still has base, build and peak weeks before race week. More weeks give you more base, which helps most if running is your weak spot."],
      ["What does a 16-week HYROX plan add?", "More base and build weeks before the race-specific peak, so the running volume and the HYROX intervals grow more gradually."],
      ["How many days a week should I train for HYROX?", "Mileset HYROX plans work around the days you pick. The sample above uses 4 training days with 2 lifts. With 6 days a week, the plan adds a station skills session."],
      ["Is there a free HYROX plan PDF?", "Yes: the <a href=\"/plans/mileset-hyrox-8-week-plan.pdf\">8-week HYROX plan PDF</a>, made with the same plan builder."],
    ],
    sources: ["HYROX race format: 8 × 1 km runs, each followed by one of 8 stations, as listed above (the race-day session in Mileset plans)."],
    related: "Racing soon? Plan your splits with the <a href=\"/hyrox-pace-calculator\">HYROX pace calculator</a>."});
}

// 5. Losing weight while marathon training: the app's deficit rules
{
  const src = "seo-lose-marathon", app = appLink(src);
  pages.push({slug: "lose-weight-marathon-training", src, goal: "marathon", app, published: "2026-12-18", updated: "2026-12-22", crumb: "Losing weight while marathon training", og: "og-fuel.jpg",
    title: "Losing Weight While Marathon Training: How to Eat",
    desc: "How to lose weight while training for a marathon without running on empty: a smaller deficit on hard days, eating back most of your runs, and enough protein.",
    ogTitle: "Losing weight while marathon training", ogDesc: "A small deficit, smaller on hard days. Enough protein. How Mileset sets it.",
    tag: "Food · marathon training", h1: "Losing weight while <em>marathon training</em>.",
    lead: "You can lose weight while training for a marathon. The trick is a small deficit that gets smaller on hard days, so your long runs and workouts still have fuel. Here's how Mileset sets calorie targets when your goal is to lose weight, with the same math as the free calorie calculator.",
    body: `<h2>How Mileset sets your targets when you're losing</h2>
<ul class="note">
  <li><b>Start from your body.</b> Resting burn comes from height, weight, age and sex (the Mifflin-St Jeor equation), times how active your day is outside training.</li>
  <li><b>A small deficit: 400 calories a day, 250 on hard training days.</b> Big deficits and hard sessions don't mix, so the plan eases off when the work is hard.</li>
  <li><b>Never below your resting burn.</b> However much you want to lose, your base target doesn't drop under it.</li>
  <li><b>Eat back most of your training.</b> Each run adds what it burns (about 0.72 calories per pound per mile), and when you're losing you eat back 75% of it, so long-run days get noticeably more food.</li>
  <li><b>Protein stays up.</b> About 0.9 g per pound of body weight a day. Losing a lot, with a goal more than 15% below your current weight? 1 g per pound of goal weight instead.</li>
  <li><b>Fat at least 0.3 g per pound</b> (55 g minimum), and the rest from carbs (100 g minimum), which is what fuels the running.</li>
</ul>
<p class="note">Try your own numbers in the <a href="/calorie-calculator-for-runners">calorie calculator for runners</a>: pick "lose", your run and lift for the day, and see today next to a rest day.</p>

<h2>Why not a bigger deficit?</h2>
<p class="note">Sports-nutrition guidelines put carbohydrate needs at about 5–7 g per kg of body weight a day for moderate training (about an hour a day) and more on heavier days (Thomas et al., 2016). Marathon weeks with long runs land at the top of that. A deficit big enough to cut deep into carbs shows up as flat long runs and missed workouts. That's why the deficit shrinks on hard days and most of your training burn is eaten back.</p>

<h2>On long-run days</h2>
<p class="note">Eat more, not less, mostly from carbs, and fuel during runs longer than about an hour: the <a href="/fueling-calculator">fueling calculator</a> gives carbs per hour, gels and fluids. Race week is not the time to lose weight: the <a href="/carb-loading-calculator">carb loading calculator</a> shows what to eat in the days before.</p>`,
    ctaTitle: "Targets that move with your training", ctaText: "Mileset sets calorie, protein, carb and fat targets from your body, adds what each run and lift burns, and keeps the deficit small on hard days. Log a meal with a photo, a barcode or a few words.",
    faq: [
      ["Can you lose weight while training for a marathon?", "Yes, with a small deficit. Mileset uses 400 calories a day under your needs, 250 on hard training days, and never goes below your resting burn."],
      ["Should I eat back the calories from my runs?", "Most of them. When your goal is to lose, Mileset adds back 75% of what each run and lift burns, so long-run days get more food than rest days."],
      ["How much protein do I need while losing weight as a runner?", "About 0.9 g per pound of body weight a day, or 1 g per pound of goal weight if your goal is more than 15% below your current weight."],
      ["Should I cut carbs to lose weight while marathon training?", "No. Carbs fuel the running. Guidelines suggest about 5–7 g per kg a day for moderate training and more on heavier days. Mileset keeps at least 100 g a day and takes the rest from your calorie target after protein and fat."],
    ],
    sources: [SRC.mifflin, SRC.margaria, SRC.thomas, SRC.jager],
    related: "Running and lifting? See the <a href=\"/marathon-plan-with-lifting\">marathon plan with lifting</a>."});
}

// 6. App for running and lifting (Dec 21): the question people ask Google and AI assistants, answered without naming other apps.
// Its own words don't mention the lifetime offer (offer.js adds the line until Jan 1), so it needs no change then.
{
  const src = "seo-run-lift-app", app = appLink(src), LIFT_MIN = 50, who = {sex: "m", age: 30, heightIn: 70, weight: 175};   // the calorie calculator's example athlete
  const w = build(plan({goal: "marathon", raceDate: "2027-05-09", weekly: 25, longest: 10, days: [1, 2, 4, 6], longDay: 6, lifts: 2}));
  const rows = w.days.map((d, i) => { const mi = d.sessions.reduce((t, s) => t + (s.mi || 0), 0), lifts = d.sessions.filter(s => s.type === "lift").length, f = food(who, mi, lifts * LIFT_MIN);
    return {day: DAYS[i], what: d.sessions.map(s => esc(s.title)).join("<br>") || "Rest", ...f}; });
  const cals = rows.map(r => r.cal), n = x => x.toLocaleString("en-US");
  pages.push({slug: "running-and-lifting-app", src, app, published: "2026-12-21", updated: "2026-12-23", crumb: "App for running and lifting", og: "og-plan.jpg",
    offer: "It's free to start.",
    title: "App for Running and Lifting: One Plan, One Food Log",
    desc: "What to look for in an app for running and lifting: both in one week, hard days that don't clash, and food targets to match. See a real week with its calories.",
    ogTitle: "One app for running and lifting", ogDesc: "What to check before you pick one, and a real week with its food targets.",
    tag: "Hybrid training · choosing an app", h1: "One app for <em>running and lifting</em>.",
    lead: "The app to look for plans your runs and your lifts in the same week, so heavy legs never land the day before a hard run, and sets your food to match. That's what Mileset does: one plan for running and strength, food tracking by photo, barcode or text, and an easier session to pick when your sleep and recovery are off.",
    body: `<section class="card">
  <h2 style="margin:0 0 10px">What to check before you pick one</h2>
  <table><thead><tr><th>Check</th><th>In Mileset</th></tr></thead><tbody>
    <tr><td><b>Does it plan both, or only log one?</b><br>A lifting log doesn't know you ran 13 miles on Sunday.</td><td>Builds runs and 1 to 4 lifts into the same week, around your race and the days you have.</td></tr>
    <tr><td><b>Does it keep hard days apart?</b><br>Heavy legs the night before intervals ruins both.</td><td>A hard run never lands the day after a heavy leg session, and nothing heavy goes on long-run day.</td></tr>
    <tr><td><b>Does food follow the training?</b><br>A long-run day and a rest day need different amounts.</td><td>Calorie, protein, carb and fat targets that add what each run and lift burns. Log with a photo, a barcode or a few words.</td></tr>
    <tr><td><b>Does it react to a bad night?</b><br>A plan that ignores sleep pushes you when you're worn out.</td><td>A readiness score from sleep, resting heart rate and HRV. On low days it suggests a shorter or easier session, one tap away.</td></tr>
    <tr><td><b>Does it work with your watch?</b><br>Typing in every run gets old fast.</td><td>Garmin, WHOOP and Oura connect directly, and Apple Watch data comes in through Apple Health. WHOOP and Oura spots are limited right now. No watch is fine too.</td></tr>
    <tr><td><b>Can life get in the way?</b><br>Everyone misses a Tuesday.</td><td>Move or skip any session, mark busy days, or take time off, and the week adjusts.</td></tr>
  </tbody></table>
</section>

<h2>What one week looks like, with the food</h2>
<p class="note">A build week from the Mileset plan builder for a runner training for a marathon: 4 runs, 2 lifts, about ${Math.round(w.miles)} miles. The food is for a 175 lb, 5'10", 30-year-old man holding his weight, counting ${LIFT_MIN} minutes for each lift. Calories go from ${n(Math.min(...cals))} on a rest day to ${n(Math.max(...cals))} on long-run day. Protein stays at ${rows[0].pro} g and fat at ${rows[0].fat} g; carbs do the moving.</p>
<section class="card">
  <table><thead><tr><th>Day</th><th>Training</th><th>Calories</th><th>Carbs</th></tr></thead><tbody>
${rows.map(r => `    <tr><td><b>${r.day}</b></td><td>${r.what}</td><td>${n(r.cal)}</td><td>${r.carb} g</td></tr>`).join("\n")}
  </tbody></table>
</section>
<p class="note">Get your own numbers from the free <a href="/calorie-calculator-for-runners">calorie calculator for runners</a>, or try other mixes of runs and lifts in the <a href="/running-and-strength-training-plan">running and strength plan builder</a>.</p>

<h2>One app or separate apps?</h2>
<ul class="note">
  <li><b>One app makes sense</b> if you run and lift most weeks and you're tired of being the one who fits a running plan, a lifting plan and a food log together.</li>
  <li><b>Separate apps are fine</b> if you mostly do one of the two, already have a coach planning your week, or only want a record of what you did.</li>
</ul>
<p class="note">The reason to plan them together is timing. A meta-analysis found that how often and how long people do endurance work is what mostly drives the clash with strength gains, and that running clashes more than cycling (Wilson et al., 2012). In the other direction, strength training improved running economy in trained runners (Balsalobre-Fernández et al., 2016). You want both, spaced well: see <a href="/run-or-lift-first">whether to run or lift first</a> and a full <a href="/hybrid-training-plan">hybrid training week</a>.</p>

<h2>What Mileset doesn't do</h2>
<ul class="note">
  <li>There's no human coach on the other end. Plans come from set training rules, and the AI coach is optional.</li>
  <li>Calories from a photo are an estimate. Check them when the exact number matters to you.</li>
  <li>There's no app in the Google Play store. On Android it runs in your browser.</li>
</ul>`,
    ctaTitle: "See your own week", ctaText: "Pick a race or a goal, the days you can train and how many lifts you want. Mileset builds the week, with food targets for each day.",
    faq: [
      ["What is the best app for running and lifting?", "The one that plans both in the same week instead of tracking them side by side. Mileset is built for that: it places runs and lifts so hard days don't clash, sets food targets for each day and suggests an easier session when recovery is low. If you only run or only lift, an app made for that one thing may suit you better."],
      ["Is there one app for running, lifting and food tracking?", "Yes. Mileset puts a running plan, strength sessions and a food log in one app. Your calorie and macro targets come from the same plan, so they go up on long-run days and down on rest days."],
      ["Which watches does Mileset work with?", "Garmin, WHOOP and Oura connect directly, and Apple Watch data comes in through Apple Health. WHOOP, Oura and Strava spots are limited right now, and Strava has a waitlist. With any other watch, or none, you can log workouts by hand."],
      ["Does it work on iPhone and Android?", "It runs in the browser on any phone, and you can add it to your Home Screen. The iPhone app also connects to Apple Health."],
      ["Is it only for marathon runners?", "No. Plans cover 5K to marathon and 50K trail, HYROX, triathlon, swimming and cycling events, and general fitness. It's fine for beginners too: early weeks can use run-walk intervals."],
    ],
    sources: [SRC.wilson, SRC.balsalobre, SRC.mifflin],
    related: "Mostly here for the food side? See the <a href=\"/training-app-with-food-tracking\">training app with food tracking</a>."});
}

for (const o of pages){
  const html = page(o);
  if (/undefined|NaN/.test(strip(html.replace(/<script[\s\S]*?<\/script>/g, "")))) throw new Error(o.slug + ": undefined or NaN in the page");
  fs.writeFileSync(path.join(root, "home", o.slug + ".html"), html);
  console.log(o.slug + ".html: " + (html.length / 1024).toFixed(1) + " KB");
}
export const GUIDES = pages.map(o => [o.slug, o.src]);
