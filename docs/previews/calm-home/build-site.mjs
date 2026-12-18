// Look 1, finished: the full calm site (Home, How it works, Ambassadors, Meet the founder, Get the app) with light and dark.
// Preview only. Reads home/index.html for the live fonts, colours and header; writes look-5.html (and look-5-standalone.html with
// everything inlined) next to this file. Run: node docs/previews/calm-home/build-site.mjs
// The founder photo slot is founder.jpg next to this file: when it exists it is used (and inlined in the standalone copy).
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const home = path.join(here, "../../../home/");
const liveSrc = fs.readFileSync(path.join(home, "index.html"), "utf8").replace(/\r\n/g, "\n");
const live = liveSrc.split("\n");
const base = live.slice(live.indexOf("<style>") + 1, live.findIndex(l => l.startsWith("@media (max-width:350px)")) + 1).join("\n");
const navJs = (liveSrc.match(/\(function\(\)\{\n  var nav = document[\s\S]*?\n\}\)\(\);/) || [""])[0];
const menuBtn = (liveSrc.match(/<button class="menubtn"[\s\S]*?<\/button>/) || [""])[0];
const themeJs = fs.readFileSync(path.join(home, "theme.js"), "utf8");
const themeInit = (liveSrc.match(/<script>!function\(d,t\)\{try\{t=localStorage[\s\S]*?<\/script>/) || [""])[0];
if (!base || !navJs || !menuBtn || !themeJs || !themeInit) throw new Error("could not read the live styles, header or theme script");
const hasPhoto = fs.existsSync(path.join(here, "founder.jpg"));

const SIGNUP = "https://app.milesetapp.com/?src=home-calm-5&amp;go=plan";
const IPHONE = "https://testflight.apple.com/join/yDUYpv7V";
const pic = (f, alt, lazy) => `<picture><source media="(prefers-color-scheme: light)" srcset="${f}-light.webp" type="image/webp"><img src="${f}.webp" alt="${alt}" width="640" height="1385"${lazy ? ' loading="lazy"' : ""} draggable="false"></picture>`;
const HOME = [
  {tab: "Today's plan", f: "today", alt: "The Mileset Today tab: today's easy run with distance, time and pace", p: "Your workout with its pace and time, ready when you wake up."},
  {tab: "Food", f: "fuel", alt: "The Mileset Food tab: calories left today, protein, carbs and fat against your targets", p: "Calorie and macro targets that move with every run and lift."},
  {tab: "Recovery", f: "recovery", alt: "The Mileset Recovery screen with readiness, sleep, HRV and resting heart rate", p: "Sleep, HRV and readiness from your watch shape the day."},
];
const HOW = [
  {tab: "Train", f: "today", alt: "The Mileset Today tab with today's easy run", t: "A real plan, built for your week.", p: "Tell Mileset your goal, how fit you are now and which days you can train. You get every session laid out, from easy days and long days to strength and race week.", k: ["Search races anywhere and your plan counts down to it", "Strength days that don't wreck your runs", "Paces and targets from your own fitness"]},
  {tab: "Recover", f: "recovery", alt: "The Mileset Recovery screen", t: "Tired? Your plan already knows.", p: "A 20-second morning check-in plus your watch's sleep, resting heart rate and HRV give you a readiness score. On low days, the workout gets shorter or easier.", k: ["Readiness, sleep and soreness at a glance", "Hard sessions move when you need a lighter day"]},
  {tab: "Fuel", f: "fuel", alt: "The Mileset Food tab", t: "Food targets that move with your training.", p: "Your calories start from your height, weight, age and how active your day is, then add what you burn in workouts. Snap a photo or scan a barcode to log a meal.", k: ["Lose, maintain or gain, at a safe pace", "Race fueling plans and meal prep with a grocery list"]},
  {tab: "Plan", f: "plan", alt: "The Mileset Plan tab: the week with runs, lifts and rest", t: "Every session, laid out to race day.", p: "See the whole week at once: runs, lifts and rest, with the miles and minutes for each. Need a different day? Move a workout and it trades places with another day.", k: ["Change a workout when your day falls apart", "Treadmill or outside, picked per run"]},
];
const APPS = [["Strava", "Workouts"], ["Garmin", "Workouts, sleep, HRV"], ["WHOOP", "Recovery, sleep"], ["Apple Health", "Sleep, HRV, steps"], ["Oura", "Sleep, readiness"]];
const WEEK = [["easy", 31], ["lift", 45], ["work", 40], ["other", 60], [null, 10], ["long", 58], ["lift", 35]];

const ctas = `<div class="ctas"><a class="btn go" href="${SIGNUP}">Build my free plan</a><a class="btn quiet" href="${IPHONE}" target="_blank" rel="noopener">Get the iPhone app</a></div>`;
const header = `<header class="nav" id="nav"><div class="wrap">
 <a class="mark" href="#/" aria-label="Mileset home"><img src="mark-96.png" alt="" width="96" height="96"><span>MILESET</span></a>
 <nav class="links" id="links" aria-label="Pages"><a href="#/how" data-r="how">How it works</a><a href="#/ambassadors" data-r="ambassadors">Ambassadors</a><a href="#/founder" data-r="founder">Meet the founder</a><a href="#/app" data-r="app">Get the app</a><div class="tsw" data-tsw></div></nav>
 <a class="btn go sm" href="${SIGNUP}"><span class="long">Build my free plan</span><span class="short">Build my plan</span></a>
 ${menuBtn}
</div></header>`;
const foot = `<footer class="calmfoot"><span>© 2026 Mileset</span>
 <nav aria-label="Legal and contact"><a href="/privacy.html">Privacy</a><a href="/terms">Terms</a><a href="/support">Support</a><a href="mailto:milesetapp@gmail.com">Contact</a><a href="https://www.instagram.com/hybrdrunning/" target="_blank" rel="noopener">Instagram</a></nav>
 <details class="more"><summary>Guides and calculators</summary><nav aria-label="Guides and calculators"><a href="/fueling-calculator">Fueling calculator</a><a href="/calorie-calculator-for-runners">Calorie calculator for runners</a><a href="/carb-loading-calculator">Carb loading calculator</a><a href="/race-pace-calculator">Race pace calculator</a><a href="/hyrox-pace-calculator">HYROX pace calculator</a><a href="/hyrox-training-plan">HYROX training plan</a><a href="/marathon-plan-with-lifting">Marathon plan with lifting</a><a href="/running-and-strength-training-plan">Running and strength training plan</a><a href="/triathlon-training-plan">Triathlon training plan</a><a href="/5k-plan-for-beginners">5K plan for beginners</a><a href="/half-marathon-plan-for-lifters">Half marathon plan for lifters</a><a href="/training-load-check">Training load check</a><a href="/marathon-plan-that-adapts-to-sleep">Bad sleep? Should you run today</a><a href="/strava-plus-nutrition">Strava plus nutrition</a><a href="/training-app-with-food-tracking">Training app with food tracking</a></nav></details></footer>`;

function showcase(id, items, behind = "") {
  const phone = `<div class="sc-phone">${behind}<div class="phone"><div class="vp" tabindex="0" aria-label="Mileset app screens. Swipe or use the arrow keys."><div class="track">${items.map((s, i) => pic(s.f, s.alt, i)).join("")}</div></div></div></div>`;
  const list = `<ul class="sc-list" role="tablist" aria-label="App screens">${items.map((s, i) => `<li><button type="button" role="tab" class="sc-tab" id="${id}-t${i}" aria-selected="${i == 0}" aria-controls="${id}-p${i}" data-i="${i}">${s.tab}</button>` +
    `<div class="pane${i ? "" : " on"}" role="tabpanel" id="${id}-p${i}" aria-labelledby="${id}-t${i}">${s.t ? `<h3>${s.t}</h3>` : ""}<p>${s.p}</p>${s.k ? `<ul class="ticks">${s.k.map(x => `<li>${x}</li>`).join("")}</ul>` : ""}</div></li>`).join("")}</ul>`;
  return `<div class="sc" data-sc style="--n:${items.length}">${phone}${list}</div>`;
}
const week = `<div class="wk" aria-hidden="true">${WEEK.map(([c, m], i) => `<span style="--i:${i};--m:${m}${c ? `;--c:var(--${c})` : ""}"${c ? "" : ' class="rest"'}><i></i></span>`).join("")}</div>`;
const founderImg = hasPhoto
  ? `<img src="founder.jpg" alt="Matthew, the founder of Mileset, in a black quarter-zip with a half-marathon medal, against a brick wall" width="1200" height="1500">`
  : `<div class="ph" role="img" aria-label="Photo of the founder goes here"><span>founder.jpg</span></div>`;

const pages = {
  home: `<section class="hero"><h1>Train for anything.<br>Eat for it too.</h1>
 <p class="lead">Running, lifting and food in one plan that adapts to your sleep, HRV and workouts.</p>${ctas}
 <p class="spots">Free for life for our first 100 members. Ends Jan 1, 2027.</p></section>
 <section class="stage" aria-label="The Mileset app">${showcase("h", HOME, week)}</section>
 <section class="sync" aria-labelledby="sync-h"><div class="in"><h2 id="sync-h">Your workouts come in on their own.</h2>
 <p class="sub">Link once and your plan adapts to your workouts, sleep and HRV. No watch? Your phone is enough.</p>
 <ul class="apps" aria-label="Apps and devices Mileset connects to">${APPS.map(([n, w]) => `<li><b>${n}</b><span>${w}</span></li>`).join("")}</ul>
 <p class="via">COROS, Wahoo, Zwift, Polar and Suunto come in through Strava.</p></div></section>
 <section class="final" aria-labelledby="final-h"><div class="in"><h2 id="final-h">Your next block starts Monday.</h2>
 <p>Half marathon, 5K, marathon, HYROX, triathlon or just getting fitter. Your plan starts from your goal.</p>${ctas}</div></section>`,
  how: `<section class="inner c"><h1>One plan for running, lifting and food.</h1>${showcase("w", HOW)}</section>`,
  ambassadors: `<section class="inner"><div class="amb"><div class="l"><h1>Founding ambassadors</h1>
 <p class="lead">We're building Mileset with a small group of athletes. Ambassadors train on Mileset free for life and get a spot on this page.</p>
 <div class="terms"><div><h3>You get</h3><ul class="ticks"><li>Mileset free for life</li><li>Your name and story on this site</li><li>Early access to new features</li><li>Your own invite link</li></ul></div>
 <div><h3>We ask</h3><ul class="ticks"><li>Use your plan for at least 4 weeks</li><li>Post 2-3 times a week, or share one story a week, to keep your spot</li></ul></div></div>
 <a class="btn go" href="/ambassadors#apply">Apply to be an ambassador</a></div>
 <div class="r" aria-label="Six open ambassador spots"><div class="spots6">${Array(6).fill('<a href="/ambassadors#apply" aria-label="Open spot, apply"><span>+</span></a>').join("")}</div><p>Six spots are open. Founding ambassadors are coming soon.</p></div></div></section>`,
  founder: `<section class="inner"><div class="fnd"><figure class="ph-wrap">${founderImg}</figure>
 <div class="story"><h1>Built by someone who lifts and runs.</h1>
 <p>Matthew went from D1 football to marathons. Then the problem showed up: heavy leg days wrecked his tempo runs, and no plan knew about both.</p>
 <p>He tried four apps and was still guessing. So he built one plan for training, fuel and recovery that adapts to any goal.</p>
 <dl class="facts"><div><dt>D1</dt><dd>Football</dd></div><div><dt>26.2</dt><dd>Marathon finisher</dd></div><div><dt>1</dt><dd>App</dd></div></dl>${ctas}</div></div></section>`,
  app: `<section class="inner"><h1>Two ways to start.</h1>
 <div class="paths"><a class="path main" href="${IPHONE}" target="_blank" rel="noopener"><div class="t"><h2>Get the iPhone app</h2><p>Join the iPhone beta on TestFlight. Apple Health connects natively in the app.</p><span class="go-l">Open TestFlight</span></div><div class="shot" aria-hidden="true">${pic("today", "")}</div></a>
 <a class="path web" href="${SIGNUP}"><h2>Build my free plan</h2><p>Answer a few questions and your plan is ready in about two minutes. Works on any phone or computer.</p><span class="go-l">Start on the web</span></a></div>
 <p class="spots">Free for life for our first 100 members. Ends Jan 1, 2027.</p></section>`,
};

const css = `
/* Look 1, finished. One memorable thing: the week of bars that rises behind the phone. Everything else stays quiet. */
:root{--easy:#7F93B2;--work:#C9A45C;--lift:#8F9BAD;--other:#B2BAC6;--long:#A596C9}
html{scroll-behavior:auto}
body{min-height:100svh;display:flex;flex-direction:column;transition:background-color .3s,color .3s}
main{flex:1}
section{border:0}
.btn.go{box-shadow:none}
.btn.quiet{box-shadow:inset 0 0 0 1.5px var(--line2)}
.links a[aria-current=page]{color:var(--ink)}
.page{display:none}
.page.on{display:block;animation:pg .5s cubic-bezier(.2,.8,.2,1)}
@keyframes pg{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
h1,h2,h3{font-weight:600}
.ctas{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.lead{color:var(--muted);font-size:clamp(18px,1.5vw,21px);line-height:1.5;max-width:27em}
.spots{margin-top:26px;font-size:14px;color:var(--muted)}
/* hero */
.hero{text-align:center;display:flex;flex-direction:column;align-items:center;padding:clamp(64px,13vh,150px) var(--g) clamp(28px,5vh,56px)}
.hero h1{font-size:clamp(44px,7.4vw,118px);line-height:.95;letter-spacing:-.05em;margin-bottom:26px}
.hero .lead{margin:0 auto 36px}
.hero .ctas{justify-content:center}
/* the week behind the phone */
.stage{padding:0 var(--g) clamp(72px,12vh,140px);display:flex;flex-direction:column;align-items:center}
.wk{position:absolute;bottom:0;left:50%;width:min(1180px,calc(100vw - 2 * var(--g)));transform:translateX(-50%);height:80%;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));justify-items:center;align-items:end;pointer-events:none}
.wk span{width:clamp(22px,3.6vw,54px);height:calc(var(--m) / 60 * 100%);display:flex}
.wk i{display:block;width:100%;height:100%;border-radius:999px 999px 10px 10px;background:var(--c);opacity:.34;transform:scaleY(0);transform-origin:bottom}
.wk .rest i{display:none}
[data-theme=light] .wk i{opacity:.5}
.wk.go i{animation:rise 1s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i) * 80ms + 150ms)}
.wk.done i{transform:none;animation:none}
@keyframes rise{from{transform:scaleY(0)}to{transform:none}}
/* the phone */
.phone{--w:var(--pw,300px);width:var(--w);border-radius:calc(var(--w) * .15);padding:calc(var(--w) * .026);background:#0b0c0f;box-shadow:inset 0 0 0 1.5px #3b3c42,0 40px 90px -40px rgba(0,0,0,.55);flex:none}
[data-theme=light] .phone{box-shadow:inset 0 0 0 1.5px #55565c,0 40px 80px -40px rgba(27,27,31,.45)}
.vp{border-radius:calc(var(--w) * .125);overflow:hidden;touch-action:pan-y;background:var(--raise);aspect-ratio:640/1385;position:relative;cursor:grab}
.vp:focus-visible{outline-offset:6px}
.track{display:flex;height:100%;transition:transform .55s cubic-bezier(.2,.8,.2,1);will-change:transform}
.track.drag{transition:none}
.track picture{flex:none;width:100%;height:100%;display:block}
.track img{width:100%;height:100%;object-fit:cover;display:block;user-select:none;-webkit-user-drag:none}
/* tabs as a pill with a marker that slides */
.sc{--pw:min(290px,72vw);display:flex;flex-direction:column;align-items:center}
.sc-phone{order:1;margin-bottom:30px;position:relative}
.sc-phone .phone{position:relative;z-index:1}
.sc-list{order:2;list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));width:100%;max-width:440px;isolation:isolate}
.sc-list li{display:contents}
.sc-list::before{content:"";grid-area:1/1;z-index:1;border-radius:999px;background:var(--ink);transform:translateX(calc(var(--i,0) * 100%));transition:transform .5s cubic-bezier(.2,.9,.25,1.05)}
.sc-list::after{content:"";grid-area:1/1/2/-1;z-index:0;border-radius:999px;background:var(--raise);box-shadow:var(--ring)}
.sc-tab{grid-row:1;z-index:2;font:500 15px/1.2 var(--sans);color:var(--muted);background:none;border:0;padding:12px 8px;min-height:46px;cursor:pointer;border-radius:999px;transition:color .35s;-webkit-tap-highlight-color:transparent}
.sc-list li:nth-child(1) .sc-tab{grid-column:1}.sc-list li:nth-child(2) .sc-tab{grid-column:2}.sc-list li:nth-child(3) .sc-tab{grid-column:3}.sc-list li:nth-child(4) .sc-tab{grid-column:4}
.sc-tab:hover{color:var(--ink)}
.sc-tab[aria-selected=true]{color:var(--bg)}
.pane{display:none;grid-row:2;grid-column:1/-1;text-align:center;margin:22px auto 0;min-height:7.5em}
.pane.on{display:block;animation:pn .5s cubic-bezier(.2,.8,.2,1)}
@keyframes pn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.pane h3{font-size:clamp(20px,1.8vw,25px);letter-spacing:-.03em;margin-bottom:8px}
.pane p{color:var(--muted);font-size:17px;max-width:30em;margin-inline:auto}
.ticks{list-style:none;margin:16px 0 0;padding:0;display:grid;gap:9px;color:var(--muted);font-size:16px}
.ticks li{padding-left:22px;position:relative}
.ticks li::before{content:"";position:absolute;left:0;top:.72em;width:10px;height:1.5px;background:var(--tint)}
.pane .ticks{justify-items:start;text-align:left;width:fit-content;margin-inline:auto}
/* connections: one clean row */
.sync{padding:clamp(64px,13vh,160px) var(--g)}
.in{max-width:1100px;margin:0 auto}
.sync .in{text-align:center}
.sync h2{font-size:clamp(32px,4.2vw,60px);letter-spacing:-.045em;margin-bottom:14px}
.sync .sub{color:var(--muted);font-size:18px;max-width:30em;margin:0 auto clamp(32px,6vh,60px)}
.apps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border-block:1px solid var(--line)}
.apps li{padding:26px 10px;border-left:1px solid var(--line)}.apps li:first-child{border-left:0}
.apps b{display:block;font-size:clamp(17px,1.6vw,22px);font-weight:600;letter-spacing:-.025em}
.apps span{display:block;margin-top:6px;font-size:14px;color:var(--muted)}
.via{margin-top:20px;font-size:14px;color:var(--muted)}
/* closing */
.final{padding:clamp(56px,12vh,150px) var(--g) clamp(72px,14vh,170px)}
.final .in{display:flex;flex-direction:column;align-items:center;text-align:center}
.final h2{font-size:clamp(40px,6.2vw,96px);line-height:.96;letter-spacing:-.05em;margin-bottom:20px;max-width:10em}
.final p{color:var(--muted);font-size:18px;max-width:27em;margin-bottom:32px}
/* inner pages */
.inner{padding:clamp(44px,9vh,110px) var(--g) clamp(72px,12vh,150px);max-width:1280px;margin:0 auto}
.inner h1{font-size:clamp(38px,5.6vw,88px);line-height:.98;letter-spacing:-.05em;max-width:12em;margin-bottom:clamp(28px,5vh,52px)}
.inner.c{display:flex;flex-direction:column;align-items:center;text-align:center}
.inner.c .sc{width:100%}
/* ambassadors */
.amb{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:clamp(36px,7vw,120px);align-items:start}
.amb h1{margin-bottom:22px}
.amb .terms{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin:34px 0}
.amb h3{font-size:20px;letter-spacing:-.02em;margin-bottom:4px}
.spots6{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(12px,2vw,24px);max-width:380px}
.spots6 a{aspect-ratio:1;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--line2);display:grid;place-items:center;color:var(--muted);font-size:28px;font-weight:300;text-decoration:none;transition:background .3s,color .3s,box-shadow .3s,transform .4s cubic-bezier(.2,.8,.2,1)}
.spots6 a:hover,.spots6 a:focus-visible{background:var(--tint);color:var(--bg);box-shadow:none;transform:scale(1.06)}
.amb .r p{margin-top:22px;color:var(--muted);font-size:15px}
/* founder */
.fnd{display:grid;grid-template-columns:minmax(0,.95fr) minmax(0,1.05fr);gap:clamp(32px,6vw,110px);align-items:center}
.ph-wrap{margin:0;position:relative;border-radius:22px;overflow:hidden;aspect-ratio:4/5;background:var(--raise);box-shadow:var(--ring)}
.ph-wrap img{width:100%;height:100%;object-fit:cover;object-position:50% 20%;filter:grayscale(.3) saturate(.75) contrast(.94);display:block}
[data-theme=dark] .ph-wrap img{filter:grayscale(.3) saturate(.75) contrast(.92) brightness(.82)}
.ph-wrap::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,var(--bg) 0%,transparent 38%),linear-gradient(to bottom,rgba(190,56,62,.10),transparent 45%);pointer-events:none}
.ph{width:100%;height:100%;display:grid;place-items:center;background:repeating-linear-gradient(135deg,transparent 0 14px,var(--line) 14px 15px)}
.ph span{font:500 14px/1 var(--num);color:var(--muted);padding:8px 12px;border-radius:8px;background:var(--bg)}
.story h1{font-size:clamp(36px,4.6vw,72px);max-width:10em;margin-bottom:24px}
.story p{color:var(--muted);font-size:clamp(17px,1.35vw,19px);max-width:30em;margin-bottom:16px}
.facts{display:grid;grid-template-columns:repeat(3,auto);justify-content:start;gap:clamp(20px,4vw,56px);margin:34px 0;padding:24px 0;border-block:1px solid var(--line)}
.facts dt{font:600 clamp(34px,3.8vw,56px)/1 var(--num);font-stretch:112%;letter-spacing:-.04em}
.facts dd{margin:8px 0 0;color:var(--muted);font-size:14px}
/* get the app */
.paths{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:16px;align-items:stretch}
.path{display:flex;flex-direction:column;gap:12px;padding:clamp(24px,3.2vw,44px);border-radius:26px;background:var(--panel);box-shadow:inset 0 0 0 1px var(--line);text-decoration:none;overflow:hidden;position:relative;transition:box-shadow .35s,background .35s}
[data-theme=light] .path{background:var(--raise)}
.path:hover,.path:focus-visible{box-shadow:inset 0 0 0 1.5px var(--tint)}
.path h2{font-size:clamp(28px,3vw,44px);letter-spacing:-.04em}
.path p{color:var(--muted);font-size:17px;max-width:22em}
.go-l{margin-top:auto;padding-top:16px;font-weight:600;color:var(--ink);display:inline-flex;gap:10px;align-items:center}
.go-l::after{content:"";width:22px;height:1.5px;background:var(--tint);transition:width .35s cubic-bezier(.2,.8,.2,1)}
.path:hover .go-l::after{width:40px}
.path.main{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.7fr);gap:20px;padding-bottom:0}
.path.main .t{display:flex;flex-direction:column;gap:12px;padding-bottom:clamp(24px,3.2vw,44px)}
.path .shot{align-self:end;margin-bottom:-6%}
.path .shot img{width:100%;height:auto;border-radius:22px 22px 0 0;box-shadow:0 0 0 1.5px #3b3c42}
.paths + .spots{text-align:center}
/* footer */
footer{padding:44px var(--g) calc(44px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--line);color:var(--muted);font-size:14px}
footer a{text-decoration:none}footer a:hover{color:var(--ink)}
.calmfoot{display:flex;flex-wrap:wrap;gap:14px 28px;align-items:center}
.calmfoot nav{display:flex;flex-wrap:wrap;gap:4px 22px}
.calmfoot a{display:inline-block;padding:6px 0}
.more{flex-basis:100%;font-size:14px}.more summary{cursor:pointer;color:var(--muted);padding:10px 0;width:fit-content}.more nav{margin-top:8px}
@media (max-width:900px){
.amb,.fnd,.paths{grid-template-columns:1fr}
.path.main{grid-template-columns:1fr}.path .shot{max-width:240px;margin:6px auto 0}
.fnd .ph-wrap{aspect-ratio:1/1.05}
.apps{grid-template-columns:repeat(2,minmax(0,1fr))}.apps li{border-left:0;border-top:1px solid var(--line)}.apps li:nth-child(-n+2){border-top:0}.apps li:nth-child(even){border-left:1px solid var(--line)}.apps li:last-child{grid-column:1/-1;border-left:0}
}
@media (max-width:480px){.ctas .btn{flex:1 1 100%}.amb .terms{grid-template-columns:1fr;gap:20px}.facts{gap:20px}.sc-tab{font-size:14.5px;padding:12px 4px}}
@media (prefers-reduced-motion:reduce){.track,.page.on,.pane.on,.sc-list::before{transition:none;animation:none}.wk i{transform:none;animation:none}}
`;

const js = `
(function(){
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function SC(el){
    var tabs = [].slice.call(el.querySelectorAll(".sc-tab")), panes = [].slice.call(el.querySelectorAll(".pane")), list = el.querySelector(".sc-list"), track = el.querySelector(".track"), vp = el.querySelector(".vp"), n = tabs.length, cur = 0;
    function go(i){ i = Math.max(0, Math.min(n - 1, i)); cur = i; track.style.transform = "translateX(" + (-i * 100) + "%)"; list.style.setProperty("--i", i);
      tabs.forEach(function(t, j){ t.setAttribute("aria-selected", j === i ? "true" : "false"); t.tabIndex = j === i ? 0 : -1; }); panes.forEach(function(p, j){ p.classList.toggle("on", j === i); }); }
    tabs.forEach(function(t, j){ t.addEventListener("click", function(){ go(j); });
      t.addEventListener("keydown", function(e){ var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d){ e.preventDefault(); go(cur + d); tabs[cur].focus(); } }); });
    var sx = null, dx = 0, w = 1, moved = false;
    vp.addEventListener("pointerdown", function(e){ sx = e.clientX; dx = 0; moved = false; w = vp.clientWidth; track.classList.add("drag"); try { vp.setPointerCapture(e.pointerId); } catch(_){} });
    vp.addEventListener("pointermove", function(e){ if (sx === null) return; dx = e.clientX - sx; if (Math.abs(dx) > 4) moved = true;
      var edge = (cur === 0 && dx > 0) || (cur === n - 1 && dx < 0) ? .3 : 1; track.style.transform = "translateX(" + (-cur * 100 + dx / w * 100 * edge) + "%)"; });
    function end(){ if (sx === null) return; track.classList.remove("drag"); var d = dx; sx = null;
      if (d < -w * .18) go(cur + 1); else if (d > w * .18) go(cur - 1); else if (!moved) go(cur + 1 >= n ? 0 : cur + 1); else go(cur); }
    vp.addEventListener("pointerup", end); vp.addEventListener("pointercancel", end);
    vp.addEventListener("keydown", function(e){ if (e.key === "ArrowRight") go(cur + 1); if (e.key === "ArrowLeft") go(cur - 1); });
    go(0);
  }
  [].forEach.call(document.querySelectorAll("[data-sc]"), SC);
  var TITLES = {home: "Mileset", how: "How it works", ambassadors: "Ambassadors", founder: "Meet the founder", app: "Get the app"}, played = false;
  function route(){ var r = (location.hash.replace(/^#\\/?/, "") || "home"); if (!TITLES[r]) r = "home";
    [].forEach.call(document.querySelectorAll(".page"), function(p){ p.classList.toggle("on", p.dataset.page === r); });
    [].forEach.call(document.querySelectorAll("#links a"), function(a){ if (a.dataset.r === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    if (r === "home" && !played){ played = true; var wk = document.querySelector(".wk"); if (reduce) wk.classList.add("done"); else { wk.classList.add("go"); setTimeout(function(){ wk.classList.add("done"); }, 2200); } }
    document.title = "PREVIEW " + TITLES[r] + " | Mileset (not live)"; scrollTo(0, 0); }
  addEventListener("hashchange", route); route();
})();`;

const html = (assetPrefix) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
${themeInit}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>PREVIEW Look 1 finished | Mileset (not live)</title>
<style>
${base.replaceAll("url(/fonts/", "url(" + assetPrefix + "fonts/")}
${css}
</style>
</head>
<body>
${header.replace('src="mark-96.png"', 'src="' + assetPrefix + 'mark-96.png"')}
<main id="top">
${Object.entries(pages).map(([k, v]) => `<div class="page" data-page="${k}">${v}</div>`).join("\n")}
</main>
${foot}
<script>
${themeJs}
</script>
<script>
${js}
${navJs}
</script>
</body>
</html>
`;
// repo copy: assets by relative path. standalone copy: every asset inlined.
const rel = "../../../home/";
let repo = html(rel).replace(/(src=")((?!https?:|data:)[^"]+\.(?:webp|png))"/g, (m, a, f) => a + (f.startsWith("..") ? f : rel + f) + '"').replace(/srcset="([^"]+\.webp)"/g, (m, f) => `srcset="${rel}${f}"`);
fs.writeFileSync(path.join(here, "look-5.html"), repo);
const mime = {".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2"};
const inl = f => `data:${mime[path.extname(f)]};base64,${fs.readFileSync(f).toString("base64")}`;
let sa = repo.replace(/(src="|srcset="|url\()((?:\.\.\/)+home\/[^")]+)/g, (m, a, r) => a + inl(path.resolve(here, r)));
if (hasPhoto) sa = sa.replace('src="founder.jpg"', 'src="' + inl(path.join(here, "founder.jpg")) + '"');
if (/(?:\.\.\/)+home\//.test(sa)) throw new Error("a relative asset is left in the standalone copy");
fs.writeFileSync(path.join(here, "look-5-standalone.html"), sa);
console.log("wrote look-5.html and look-5-standalone.html", (sa.length / 1e6).toFixed(2) + " MB", hasPhoto ? "(with founder photo)" : "(founder.jpg missing: placeholder)");
