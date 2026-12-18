// Builds the calm-homepage previews: 4 looks, each a small one-page-at-a-time site (Home, How it works, Ambassadors, Get the app).
// Preview only. Reads home/index.html for the live fonts, colours, header look and the real app screenshots; writes only here.
// Run: node docs/previews/calm-home/build.mjs   (then: node docs/previews/calm-home/shoot.mjs)
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const liveSrc = fs.readFileSync(path.join(here, "../../../home/index.html"), "utf8").replace(/\r\n/g, "\n");
const live = liveSrc.split("\n");
const A = "../../../home/";
const base = live.slice(live.indexOf("<style>") + 1, live.findIndex(l => l.startsWith("@media (max-width:350px)")) + 1).join("\n").replaceAll("url(/fonts/", "url(" + A + "fonts/");
const navJs = (liveSrc.match(/\(function\(\)\{\n  var nav = document[\s\S]*?\n\}\)\(\);/) || [""])[0];
const menuBtn = (liveSrc.match(/<button class="menubtn"[\s\S]*?<\/button>/) || [""])[0];
if (!base || !navJs || !menuBtn) throw new Error("could not read the live styles, menu button or menu script");

const SIGNUP = k => `https://app.milesetapp.com/?src=home-calm-${k}&amp;go=plan`;
const IPHONE = "https://testflight.apple.com/join/yDUYpv7V";
const img = (f, alt, lazy) => `<img src="${A}${f}" alt="${alt}" width="640" height="1385"${lazy ? ' loading="lazy"' : ""} draggable="false">`;
const HOME = [
  {tab: "Today's plan", f: "today.webp", alt: "The Mileset Today tab: today's easy run with distance, time and pace", t: "Today's plan", p: "Your workout with its pace and time, ready when you wake up."},
  {tab: "Food", f: "fuel.webp", alt: "The Mileset Food tab: calories left today, protein, carbs and fat against your targets", t: "Food", p: "Calorie and macro targets that move with every run and lift."},
  {tab: "Recovery", f: "recovery.webp", alt: "The Mileset Recovery screen with readiness, sleep, HRV and resting heart rate", t: "Recovery", p: "Sleep, HRV and readiness from your watch shape the day."},
];
const HOW = [
  {tab: "Train", f: "today.webp", alt: "The Mileset Today tab with today's easy run", t: "A real plan, built for your week.", p: "Tell Mileset your goal, how fit you are now and which days you can train. You get every session laid out, from easy days and long days to strength and race week.", k: ["Search races anywhere and your plan counts down to it", "Strength days that don't wreck your runs", "Paces and targets from your own fitness"]},
  {tab: "Recover", f: "recovery.webp", alt: "The Mileset Recovery screen", t: "Tired? Your plan already knows.", p: "A 20-second morning check-in plus your watch's sleep, resting heart rate and HRV give you a readiness score. On low days, the workout gets shorter or easier.", k: ["Readiness, sleep and soreness at a glance", "Hard sessions move when you need a lighter day"]},
  {tab: "Fuel", f: "fuel.webp", alt: "The Mileset Food tab", t: "Food targets that move with your training.", p: "Your calories start from your height, weight, age and how active your day is, then add what you burn in workouts. Snap a photo or scan a barcode to log a meal.", k: ["Lose, maintain or gain, at a safe pace", "Race fueling plans and meal prep with a grocery list"]},
  {tab: "Plan", f: "plan.webp", alt: "The Mileset Plan tab: the week with runs, lifts and rest", t: "Every session, laid out to race day.", p: "See the whole week at once: runs, lifts and rest, with the miles and minutes for each. Need a different day? Move a workout and it trades places with another day.", k: ["Change a workout when your day falls apart", "Treadmill or outside, picked per run"]},
];
const DIRECT = [["Strava", "Workouts"], ["Garmin", "Workouts, sleep, HRV"], ["WHOOP", "Recovery, sleep"], ["Apple Health", "Sleep, HRV, steps"], ["Oura", "Sleep, readiness"]];

// ---- pieces ---------------------------------------------------------------------------------------------------------
const ctas = k => `<div class="ctas"><a class="btn go" href="${SIGNUP(k)}">Build my free plan</a><a class="btn quiet" href="${IPHONE}" target="_blank" rel="noopener">Get the iPhone app</a></div>`;
const header = k => `<header class="nav" id="nav"><div class="wrap">
 <a class="mark" href="#/" aria-label="Mileset home"><img src="${A}mark-96.png" alt="" width="96" height="96"><span>MILESET</span></a>
 <nav class="links" id="links" aria-label="Pages"><a href="#/how" data-r="how">How it works</a><a href="#/ambassadors" data-r="ambassadors">Ambassadors</a><a href="#/app" data-r="app">Get the app</a></nav>
 <a class="btn go sm" href="${SIGNUP(k)}"><span class="long">Build my free plan</span><span class="short">Build my plan</span></a>
 ${menuBtn}
</div></header>`;
const foot = `<footer class="calmfoot"><span>© 2026 Mileset</span>
 <nav aria-label="Legal and contact"><a href="/privacy.html">Privacy</a><a href="/terms">Terms</a><a href="/support">Support</a><a href="mailto:milesetapp@gmail.com">Contact</a><a href="https://www.instagram.com/hybrdrunning/" target="_blank" rel="noopener">Instagram</a></nav>
 <details class="more"><summary>Guides and calculators</summary><nav aria-label="Guides and calculators"><a href="/fueling-calculator">Fueling calculator</a><a href="/calorie-calculator-for-runners">Calorie calculator for runners</a><a href="/carb-loading-calculator">Carb loading calculator</a><a href="/race-pace-calculator">Race pace calculator</a><a href="/hyrox-pace-calculator">HYROX pace calculator</a><a href="/hyrox-training-plan">HYROX training plan</a><a href="/marathon-plan-with-lifting">Marathon plan with lifting</a><a href="/running-and-strength-training-plan">Running and strength training plan</a><a href="/triathlon-training-plan">Triathlon training plan</a><a href="/5k-plan-for-beginners">5K plan for beginners</a><a href="/half-marathon-plan-for-lifters">Half marathon plan for lifters</a><a href="/training-load-check">Training load check</a><a href="/marathon-plan-that-adapts-to-sleep">Bad sleep? Should you run today</a><a href="/strava-plus-nutrition">Strava plus nutrition</a><a href="/training-app-with-food-tracking">Training app with food tracking</a></nav></details></footer>`;

// A showcase: tapping a tab, swiping the phone (or the rail) switches the real app screen. mode: stage | split | rail
function showcase(id, items, mode, opts = {}) {
  const n = items.length;
  const phone = mode === "rail"
    ? `<div class="sc-phone rail" role="group" aria-label="App screens. Swipe sideways.">${items.map((s, i) => `<button type="button" class="item${i ? "" : " on"}" data-i="${i}" aria-label="${s.tab}"><div class="phone"><div class="vp">${img(s.f, s.alt, i)}</div></div></button>`).join("")}</div>`
    : `<div class="sc-phone"><div class="phone"><div class="vp" tabindex="0" aria-label="Mileset app screens. Swipe or use the arrow keys."><div class="track">${items.map((s, i) => img(s.f, s.alt, i)).join("")}</div></div></div></div>`;
  const list = `<ul class="sc-list" role="tablist" aria-label="${opts.label || "App screens"}">${items.map((s, i) => `<li><button type="button" role="tab" class="sc-tab" id="${id}-t${i}" aria-selected="${i == 0}" aria-controls="${id}-p${i}" data-i="${i}">${s.tab}</button>` +
    `<div class="pane${i ? "" : " on"}" role="tabpanel" id="${id}-p${i}" aria-labelledby="${id}-t${i}">${s.t === s.tab ? "" : `<h3>${s.t}</h3>`}<p>${s.p}</p>${s.k ? `<ul class="ticks">${s.k.map(x => `<li>${x}</li>`).join("")}</ul>` : ""}</div></li>`).join("")}</ul>`;
  return `<div class="sc sc--${mode}${opts.cls ? " " + opts.cls : ""}" data-sc style="--n:${n}">${phone}${list}</div>`;
}
const connects = (k, withWhat) => `<section class="sync" aria-labelledby="sync-h-${k}"><div class="in">
 <h2 id="sync-h-${k}">Your workouts come in on their own.</h2>
 <p class="sub">Link once and your plan adapts to your workouts, sleep and HRV. No watch? Your phone is enough.</p>
 <ul class="apps" aria-label="Apps and devices Mileset connects to">${DIRECT.map(([nm, w]) => `<li><b>${nm}</b>${withWhat ? `<span>${w}</span>` : ""}</li>`).join("")}</ul>
 <p class="via">COROS, Wahoo, Zwift, Polar and Suunto come in through Strava.</p></div></section>`;
const closing = k => `<section class="final" aria-labelledby="final-h-${k}"><div class="in"><h2 id="final-h-${k}">Your next block starts Monday.</h2>
 <p>Half marathon, 5K, marathon, HYROX, triathlon or just getting fitter. Your plan starts from your goal.</p>${ctas(k)}</div></section>`;
const heroCopy = k => `<div class="copy"><h1><span>Train for anything.</span> <span>Eat for it too.</span></h1><p class="lead">Running, lifting and food in one plan that adapts to your sleep, HRV and workouts.</p>${ctas(k)}<p class="spots">Free for life for our first 100 members. Ends Jan 1, 2027.</p></div>`;
const pageHead = (eyebrow, h, lead) => `<div class="phead"><p class="eyebrow">${eyebrow}</p><h1>${h}</h1>${lead ? `<p class="lead">${lead}</p>` : ""}</div>`;

const terms = (style) => {
  const get = ["Mileset free for life", "Your name and story on this site", "Early access to new features", "Your own invite link"], ask = ["Use your plan for at least 4 weeks", "Post 2-3 times a week, or share one story a week, to keep your spot"];
  const ul = a => `<ul class="ticks">${a.map(x => `<li>${x}</li>`).join("")}</ul>`;
  if (style === "seg") return `<div class="seg" data-seg><div class="segbar" role="tablist" aria-label="Ambassador terms"><button type="button" role="tab" aria-selected="true" data-i="0">You get</button><button type="button" role="tab" aria-selected="false" data-i="1">We ask</button></div><div class="segp on">${ul(get)}</div><div class="segp">${ul(ask)}</div></div>`;
  if (style === "details") return `<div class="dets"><details open name="t"><summary>You get</summary>${ul(get)}</details><details name="t"><summary>We ask</summary>${ul(ask)}</details></div>`;
  return `<div class="terms"><div><h3>You get</h3>${ul(get)}</div><div><h3>We ask</h3>${ul(ask)}</div></div>`;
};
const wall = `<div class="wall">${Array(6).fill('<a class="slot" href="/ambassadors#apply">Open spot</a>').join("")}<p class="wall-note">Founding ambassadors are coming soon.</p></div>`;
const ambPage = (k, termStyle) => `${pageHead("Founding ambassadors", "Founding ambassadors", "We're building Mileset with a small group of athletes. Ambassadors train on Mileset free for life and get a spot on this page.")}
 <div class="two"><div class="l">${terms(termStyle)}<a class="btn go" href="/ambassadors#apply">Apply to be an ambassador</a></div><div class="r">${wall}</div></div>`;
const appPage = k => `${pageHead("Get the app", "Two ways to start.", "Free for life for our first 100 members. Ends Jan 1, 2027.")}
 <div class="paths"><a class="path" href="${IPHONE}" target="_blank" rel="noopener"><span class="pn">01</span><h2>Get the iPhone app</h2><p>Join the iPhone beta on TestFlight. Apple Health connects natively in the app.</p><span class="go-l">Open TestFlight <i aria-hidden="true">→</i></span></a>
 <a class="path" href="${SIGNUP(k)}"><span class="pn">02</span><h2>Build my free plan</h2><p>Answer a few questions and your plan is ready in about two minutes. Works on any phone or computer.</p><span class="go-l">Start on the web <i aria-hidden="true">→</i></span></a></div>`;

// ---- looks ----------------------------------------------------------------------------------------------------------
const L = {};
L[1] = {name: "Stage", k: "1", pages: {
  home: `<section class="hero c">${heroCopy("1")}</section><section class="blk stage-glow" aria-label="The Mileset app">${showcase("h1", HOME, "stage")}</section>${connects("1", false)}${closing("1")}`,
  how: `<section class="blk c">${pageHead("How it works", "One plan for running, lifting and food.", "")}${showcase("w1", HOW, "stage", {label: "How it works"})}</section>`,
  ambassadors: `<section class="blk c">${ambPage("1", "cols")}</section>`,
  app: `<section class="blk c">${appPage("1")}</section>`}};
L[2] = {name: "Split", k: "2", pages: {
  home: `<section class="hero s">${heroCopy("2")}<div class="pcol">${showcase("h2", HOME, "stage", {cls: "compact"})}</div></section>${connects("2", false)}${closing("2")}`,
  how: `<section class="blk">${pageHead("How it works", "One plan for running, lifting and food.", "")}${showcase("w2", HOW, "split", {label: "How it works"})}</section>`,
  ambassadors: `<section class="blk">${ambPage("2", "cols")}</section>`,
  app: `<section class="blk">${appPage("2")}</section>`}};
L[3] = {name: "Rail", k: "3", pages: {
  home: `<section class="hero c">${heroCopy("3")}</section><section class="blk wide" aria-label="The Mileset app">${showcase("h3", HOME, "rail")}</section>${connects("3", true)}${closing("3")}`,
  how: `<section class="blk c">${pageHead("How it works", "One plan for running, lifting and food.", "")}</section><section class="blk wide">${showcase("w3", HOW, "rail", {label: "How it works"})}</section>`,
  ambassadors: `<section class="blk c">${ambPage("3", "seg")}</section>`,
  app: `<section class="blk c">${appPage("3")}</section>`}};
L[4] = {name: "Index", k: "4", pages: {
  home: `<section class="hero i">${heroCopy("4")}</section><section class="blk" aria-label="The Mileset app">${showcase("h4", HOME, "split", {cls: "index"})}</section>${connects("4", false)}${closing("4")}`,
  how: `<section class="blk">${pageHead("How it works", "One plan for running, lifting and food.", "")}${showcase("w4", HOW, "split", {cls: "index", label: "How it works"})}</section>`,
  ambassadors: `<section class="blk">${ambPage("4", "details")}</section>`,
  app: `<section class="blk">${appPage("4")}</section>`}};

// ---- css ------------------------------------------------------------------------------------------------------------
const common = `
html{scroll-behavior:auto}
body{background:var(--bg);min-height:100svh;display:flex;flex-direction:column}
main{flex:1}
section{border:0}
.btn.go{box-shadow:none}
.links a[aria-current=page]{color:var(--ink)}
.page{display:none}
.page.on{display:block;animation:pg .55s cubic-bezier(.2,.8,.2,1)}
@keyframes pg{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
.ctas{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.eyebrow{font:500 14px/1 var(--sans);color:var(--muted);margin:0 0 18px;letter-spacing:.01em}
h1{font-weight:600}
.lead{color:var(--muted);font-size:clamp(18px,1.5vw,22px);line-height:1.5;max-width:28em}
.spots{margin-top:26px;font-size:14px;color:var(--muted)}
.blk{padding:clamp(40px,9vh,112px) var(--g) clamp(48px,12vh,150px)}
.phead{margin-bottom:clamp(28px,5vh,56px)}
.phead h1{font-size:clamp(38px,5.6vw,88px);line-height:.98;letter-spacing:-.045em;max-width:12em}
.phead .lead{margin-top:20px}
/* the phone */
.phone{--w:var(--pw,300px);width:var(--w);border-radius:calc(var(--w) * .15);padding:calc(var(--w) * .026);background:#0b0c0f;box-shadow:inset 0 0 0 1.5px #3b3c42,0 50px 120px -50px rgba(190,56,62,.45);flex:none}
.vp{border-radius:calc(var(--w) * .125);overflow:hidden;touch-action:pan-y;background:var(--raise);aspect-ratio:640/1385;position:relative}
.sc-phone:not(.rail) .vp{cursor:grab}
.vp:focus-visible{outline-offset:6px}
.track{display:flex;height:100%;transition:transform .55s cubic-bezier(.2,.8,.2,1);will-change:transform}
.track.drag{transition:none}
.vp img{width:100%;height:100%;flex:none;object-fit:cover;display:block;user-select:none;-webkit-user-drag:none}
/* showcase */
.sc{--pw:min(300px,72vw)}
.sc-list{list-style:none;margin:0;padding:0}
.sc-tab{font:500 15px/1.2 var(--sans);color:var(--muted);background:none;border:0;padding:12px 14px;min-height:44px;cursor:pointer;border-radius:10px;position:relative;transition:color .25s;-webkit-tap-highlight-color:transparent}
.sc-tab:hover,.sc-tab[aria-selected=true]{color:var(--ink)}
.pane{display:none}
.pane.on{display:block;animation:pn .55s cubic-bezier(.2,.8,.2,1)}
@keyframes pn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.pane h3{font-size:clamp(20px,1.8vw,26px);letter-spacing:-.03em;margin-bottom:8px}
.pane p{color:var(--muted);font-size:17px;max-width:30em}
.ticks{list-style:none;margin:16px 0 0;padding:0;display:grid;gap:9px;color:var(--muted);font-size:16px}
.ticks li{padding-left:22px;position:relative}
.ticks li::before{content:"";position:absolute;left:0;top:.72em;width:10px;height:1.5px;background:var(--red)}
/* stage: phone, then tabs, then the text under the active tab */
.sc--stage{display:flex;flex-direction:column;align-items:center}
.sc--stage .sc-phone{order:1;margin-bottom:30px}
.sc--stage .sc-list{order:2;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));width:100%;max-width:560px}
.sc--stage li{display:contents}
.sc--stage .sc-tab{grid-row:1;text-align:center}
.sc--stage .sc-tab::after{content:"";position:absolute;left:14px;right:14px;bottom:5px;height:2px;border-radius:2px;background:var(--red);transform:scaleX(0);transition:transform .35s}
.sc--stage .sc-tab[aria-selected=true]::after{transform:none}
.sc--stage .pane{grid-row:2;grid-column:1/-1;text-align:center;margin:14px auto 0;min-height:7.5em}
.sc--stage .pane p{margin-inline:auto}
.sc--stage .ticks{justify-items:start;text-align:left;width:fit-content;margin-inline:auto}
@media (max-width:520px){.sc-tab{padding:12px 9px;font-size:14.5px}}
/* split: a list of rows, the active one open, the phone beside it */
.sc--split{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:clamp(32px,7vw,140px);align-items:center}
.sc--split .sc-list{counter-reset:r}
.sc--split .sc-phone{order:2}
.sc--split li{display:block;border-top:1px solid var(--line)}
.sc--split li:last-child{border-bottom:1px solid var(--line)}
.sc--split .sc-tab{display:block;width:100%;text-align:left;padding:18px 0;font-size:clamp(22px,2.4vw,36px);font-weight:600;letter-spacing:-.035em;border-radius:0}
.sc--split .pane{padding:0 0 24px}
@media (max-width:860px){.sc--split{grid-template-columns:1fr;justify-items:center}.sc--split .sc-list{width:100%}.sc--split .sc-phone{order:-1;margin-bottom:12px}}
/* rail: phones side by side, swipe the strip or tap one */
.sc--rail{display:flex;flex-direction:column;--pw:clamp(200px,22vw,280px)}@media (max-width:720px){.sc--rail{--pw:min(64vw,280px)}}
.rail{position:relative;display:flex;gap:clamp(20px,4vw,56px);overflow-x:auto;scroll-snap-type:x mandatory;padding:20px calc(50vw - var(--pw) / 2) 34px;scrollbar-width:none;-webkit-overflow-scrolling:touch;margin-inline:calc(var(--g) * -1)}
.rail::-webkit-scrollbar{display:none}
.rail .item{scroll-snap-align:center;flex:none;background:none;border:0;padding:0;opacity:.32;transform:scale(.88);transition:opacity .4s,transform .4s;cursor:pointer;-webkit-tap-highlight-color:transparent}
.rail .item.on{opacity:1;transform:none;cursor:default}
.rail .vp{cursor:inherit}
.sc--rail .sc-list{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));width:100%;max-width:560px;margin:6px auto 0}
.sc--rail li{display:contents}
.sc--rail .sc-tab{grid-row:1;text-align:center}
.sc--rail .sc-tab::after{content:"";position:absolute;left:14px;right:14px;bottom:5px;height:2px;border-radius:2px;background:var(--red);transform:scaleX(0);transition:transform .35s}
.sc--rail .sc-tab[aria-selected=true]::after{transform:none}
.sc--rail .pane{grid-row:2;grid-column:1/-1;text-align:center;margin:14px auto 0;min-height:7.5em}
.sc--rail .pane p{margin-inline:auto}
.sc--rail .ticks{justify-items:start;text-align:left;width:fit-content;margin-inline:auto}
/* connections */
.sync .in,.final .in{max-width:1180px;margin:0 auto}
.sync{padding:clamp(56px,12vh,170px) var(--g)}
.sync h2{font-size:clamp(32px,4.2vw,62px);font-weight:600;margin-bottom:16px}
.sync .sub{color:var(--muted);font-size:18px;max-width:30em;margin-bottom:clamp(36px,6vh,64px)}
.apps{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap}
.apps b{font-weight:600;letter-spacing:-.02em}
.apps span{display:block;margin-top:6px;font-size:14px;color:var(--muted);font-weight:400;letter-spacing:0}
.via{margin-top:22px;font-size:14px;color:var(--muted)}
.final{padding:clamp(56px,12vh,170px) var(--g)}
.final h2{font-size:clamp(42px,6.6vw,104px);font-weight:600;line-height:.96;letter-spacing:-.045em;margin-bottom:22px;max-width:10em}
.final p{color:var(--muted);font-size:18px;max-width:28em;margin-bottom:34px}
/* ambassadors */
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(32px,6vw,110px);align-items:start}
.terms{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-bottom:34px}
.terms h3{font-size:20px;margin-bottom:6px}
.wall{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.slot{aspect-ratio:4/5;border-radius:16px;background:var(--raise);box-shadow:var(--ring);display:flex;align-items:center;justify-content:center;font-weight:600;font-size:14px;color:var(--muted);text-decoration:none;transition:transform .3s cubic-bezier(.2,.8,.2,1),background .3s,color .3s}
.slot:hover,.slot:focus-visible{transform:translateY(-4px);background:var(--raise2);color:var(--ink)}
.wall-note{grid-column:1/-1;color:var(--muted);font-size:15px}
.segbar{display:inline-flex;gap:4px;padding:4px;border-radius:999px;background:var(--raise);box-shadow:var(--ring);margin-bottom:18px}
.segbar button{font:500 15px/1 var(--sans);color:var(--muted);background:none;border:0;border-radius:999px;padding:12px 20px;min-height:44px;cursor:pointer;transition:background .3s,color .3s}
.segbar button[aria-selected=true]{background:var(--ink);color:var(--bg)}
.segp{display:none;margin-bottom:30px}.segp.on{display:block;animation:pn .5s both}
.dets{margin-bottom:34px;border-top:1px solid var(--line)}
.dets details{border-bottom:1px solid var(--line)}
.dets summary{list-style:none;cursor:pointer;padding:20px 0;font-size:clamp(22px,2.2vw,32px);font-weight:600;letter-spacing:-.03em;display:flex;justify-content:space-between;align-items:center;min-height:44px}
.dets summary::-webkit-details-marker{display:none}
.dets summary::after{content:"+";color:var(--red);font-weight:400;transition:transform .3s}
.dets details[open] summary::after{transform:rotate(45deg)}
.dets .ticks{margin:0 0 22px}
/* get the app */
.paths{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.path{display:flex;flex-direction:column;gap:12px;padding:clamp(24px,3vw,40px);border-radius:24px;background:var(--panel);box-shadow:inset 0 0 0 1px var(--line);text-decoration:none;transition:transform .35s cubic-bezier(.2,.8,.2,1),box-shadow .35s,background .35s;min-height:260px}
.path:hover,.path:focus-visible{transform:translateY(-4px);box-shadow:inset 0 0 0 1px rgba(190,56,62,.6);background:var(--raise)}
.path .pn{font:500 14px/1 var(--num);color:var(--muted)}
.path h2{font-size:clamp(28px,3vw,44px);font-weight:600;letter-spacing:-.04em}
.path p{color:var(--muted);font-size:17px;max-width:24em}
.path .go-l{margin-top:auto;padding-top:18px;font-weight:600;color:var(--ink)}
.path .go-l i{font-style:normal;display:inline-block;color:var(--red);transition:transform .3s}
.path:hover .go-l i{transform:translateX(6px)}
/* footer */
footer{padding:44px var(--g) calc(44px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--line);color:var(--muted);font-size:14px}
footer a{text-decoration:none}footer a:hover{color:var(--ink)}
.calmfoot a{display:inline-block;padding:6px 0}
.calmfoot{display:flex;flex-wrap:wrap;gap:14px 28px;align-items:center}
.calmfoot nav{display:flex;flex-wrap:wrap;gap:4px 22px}
.more{flex-basis:100%;font-size:14px}.more summary{cursor:pointer;color:var(--muted);padding:10px 0;width:fit-content}.more nav{margin-top:8px}
@media (max-width:860px){.two{grid-template-columns:1fr}.paths{grid-template-columns:1fr}.path{min-height:0}}
@media (max-width:480px){.terms{grid-template-columns:1fr;gap:20px}.ctas .btn{flex:1 1 100%}}
@media (prefers-reduced-motion:reduce){.track,.rail .item,.page.on,.pane.on{transition:none;animation:none}}
`;
const skin = {
1: `/* Stage: centered, one glow, pill buttons */
.c{text-align:center}.c .phead{display:flex;flex-direction:column;align-items:center}.c .phead h1,.c .lead{margin-inline:auto}
.hero.c{padding:clamp(72px,14vh,170px) var(--g) clamp(24px,5vh,56px)}
.hero.c .copy{display:flex;flex-direction:column;align-items:center}
.hero h1{font-size:clamp(44px,7.4vw,120px);line-height:.95;letter-spacing:-.05em;margin-bottom:26px}
.hero .lead{margin:0 auto 38px}.hero .ctas{justify-content:center}
.stage-glow{background:radial-gradient(46% 38% at 50% 36%,rgba(190,56,62,.17),transparent 72%)}
.apps{justify-content:center;border-block:1px solid var(--line);max-width:1000px;margin-inline:auto}
.apps li{flex:1 1 150px;padding:26px 12px;text-align:center;border-left:1px solid var(--line)}.apps li:first-child{border-left:0}
.apps b{font-size:clamp(18px,1.5vw,22px)}
.sync .in,.final .in{text-align:center}.sync .sub,.final p{margin-inline:auto}.final .in{display:flex;flex-direction:column;align-items:center}.final .ctas{justify-content:center}
.c .two,.c .paths{text-align:left}
@media (max-width:720px){.apps li{flex-basis:50%;border-left:0;border-top:1px solid var(--line)}.apps li:nth-child(-n+2){border-top:0}.apps li:nth-child(even){border-left:1px solid var(--line)}}`,
2: `/* Split: left-aligned, a quiet panel on the right */
.hero.s{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);min-height:calc(100svh - var(--navh));align-items:stretch}
.hero.s .copy{display:flex;flex-direction:column;justify-content:center;padding:clamp(40px,8vh,96px) var(--g)}
.hero h1{font-size:clamp(44px,6.2vw,108px);line-height:.96;letter-spacing:-.045em;margin-bottom:26px}.hero h1 span{display:block}
.hero .lead{margin:0 0 38px}
.pcol{display:flex;flex-direction:column;justify-content:center;align-items:center;padding:clamp(32px,5vh,64px) var(--g);background:radial-gradient(70% 55% at 50% 40%,rgba(190,56,62,.18),transparent 72%),var(--panel)}
.sc.compact{--pw:clamp(210px,calc((100svh - var(--navh) - 260px) / 2.1),290px)}
.sc.compact .sc-phone{margin-bottom:20px}.sc.compact .pane{min-height:4.5em}
.apps li{flex:1 1 150px;padding:22px 22px 22px 0;border-top:1px solid var(--line)}
.apps b{font-size:clamp(18px,1.5vw,22px)}
.sync{border-top:1px solid var(--line)}
@media (max-width:1000px){.hero.s{grid-template-columns:1fr;min-height:0}.hero.s .copy{padding-top:44px;padding-bottom:36px}.sc.compact{--pw:min(280px,70vw)}}`,
3: `/* Rail: soft rounded cards, chips for the apps */
.c{text-align:center}.c .phead{display:flex;flex-direction:column;align-items:center}.c .phead h1,.c .lead{margin-inline:auto}
.hero.c{padding:clamp(72px,13vh,160px) var(--g) clamp(16px,3vh,32px)}
.hero.c .copy{display:flex;flex-direction:column;align-items:center}
.hero h1{font-size:clamp(42px,6.6vw,108px);line-height:.96;letter-spacing:-.045em;margin-bottom:24px}
.hero .lead{margin:0 auto 34px}.hero .ctas{justify-content:center}
.blk.wide{padding-top:clamp(16px,4vh,48px);padding-bottom:clamp(64px,10vh,120px);background:radial-gradient(50% 38% at 50% 40%,rgba(190,56,62,.15),transparent 72%)}
.sync .in{background:var(--panel);border-radius:32px;padding:clamp(36px,6vw,88px) clamp(20px,5vw,72px);text-align:center;box-shadow:inset 0 0 0 1px var(--line)}
.sync .sub{margin-inline:auto}
.apps{justify-content:center;gap:10px}
.apps li{padding:14px 20px;border-radius:999px;background:var(--raise);box-shadow:var(--ring);text-align:left;display:flex;flex-direction:column}
.apps b{font-size:17px}.apps span{margin-top:3px;font-size:13px}
.final .in{text-align:center;display:flex;flex-direction:column;align-items:center}.final p{margin-inline:auto}.final .ctas{justify-content:center}
.c .two,.c .paths{text-align:left}
.slot{border-radius:22px}.path{border-radius:32px}`,
4: `/* Index: big type, numbered rows, thin rules, almost no colour */
.hero.i{padding:clamp(56px,12vh,150px) var(--g) clamp(24px,5vh,56px)}
.hero h1{font-size:clamp(46px,9.4vw,164px);line-height:.9;letter-spacing:-.055em;margin-bottom:30px;max-width:9em}.hero h1 span{display:block}
.hero .lead{margin:0 0 36px}
.sc--split.index{grid-template-columns:auto minmax(0,1fr)}
.sc--split.index .sc-phone{order:-1}
.sc--split.index .sc-tab{display:flex;gap:18px;align-items:baseline;font-size:clamp(28px,4.4vw,68px);letter-spacing:-.05em;padding:22px 0;line-height:1}
.sc--split.index .sc-tab::before{counter-increment:r;content:counter(r,decimal-leading-zero);font:500 14px/1 var(--num);letter-spacing:0;color:var(--muted);min-width:2ch;transition:color .3s}
.sc--split.index .sc-tab[aria-selected=true]::before{color:var(--red)}
.sc--split.index .pane{padding-left:calc(2ch + 18px)}
.apps{display:block;font-size:clamp(28px,5vw,76px);line-height:1.12;letter-spacing:-.045em}
.apps li{display:inline}.apps li::after{content:" / ";color:var(--red);font-weight:400}.apps li:last-child::after{content:""}
.apps b{font-weight:600}
.apps span{display:none}
.sync h2,.final h2{letter-spacing:-.05em}
.final .in{border-top:1px solid var(--line);padding-top:clamp(40px,7vh,80px)}
.phead h1{font-size:clamp(42px,8vw,132px);line-height:.92;letter-spacing:-.055em}
.path{background:none;border-radius:0;box-shadow:none;border-top:1px solid var(--line);padding-inline:0}.path:hover,.path:focus-visible{background:none;box-shadow:none;border-top-color:var(--red);transform:none}
.paths{gap:clamp(24px,4vw,72px)}
.slot{border-radius:0;background:none;box-shadow:inset 0 0 0 1px var(--line)}
@media (max-width:860px){.sc--split.index{grid-template-columns:1fr}.sc--split.index .sc-tab{font-size:clamp(28px,9vw,44px)}}`,
};

const js = `
(function(){
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function SC(el){
    var tabs = [].slice.call(el.querySelectorAll(".sc-tab")), panes = [].slice.call(el.querySelectorAll(".pane")), track = el.querySelector(".track"), rail = el.querySelector(".rail"),
      items = rail ? [].slice.call(rail.children) : [], vp = el.querySelector(".vp"), n = tabs.length, cur = 0, lock = 0;
    function mark(i){ cur = i; tabs.forEach(function(t, j){ t.setAttribute("aria-selected", j === i ? "true" : "false"); t.tabIndex = j === i ? 0 : -1; });
      panes.forEach(function(p, j){ p.classList.toggle("on", j === i); }); items.forEach(function(e, j){ e.classList.toggle("on", j === i); }); }
    function go(i, instant){ i = Math.max(0, Math.min(n - 1, i)); mark(i);
      if (track) track.style.transform = "translateX(" + (-i * 100) + "%)";
      if (rail){ lock = Date.now(); var e = items[i]; rail.scrollTo({left: e.offsetLeft + e.offsetWidth / 2 - rail.clientWidth / 2, behavior: instant || reduce ? "auto" : "smooth"}); } }
    tabs.forEach(function(t, j){ t.addEventListener("click", function(){ go(j); });
      t.addEventListener("keydown", function(e){ var d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0; if (d){ e.preventDefault(); go(cur + d); tabs[cur].focus(); } }); });
    items.forEach(function(e, j){ e.addEventListener("click", function(){ go(j); }); });
    if (rail) rail.addEventListener("scroll", function(){ if (Date.now() - lock < 800) return; var mid = rail.scrollLeft + rail.clientWidth / 2, best = 0, bd = 1e9;
      items.forEach(function(e, j){ var d = Math.abs(e.offsetLeft + e.offsetWidth / 2 - mid); if (d < bd){ bd = d; best = j; } }); if (best !== cur) mark(best); }, {passive: true});
    if (vp && track){ var sx = null, dx = 0, w = 1, moved = false;
      vp.addEventListener("pointerdown", function(e){ sx = e.clientX; dx = 0; moved = false; w = vp.clientWidth; track.classList.add("drag"); try { vp.setPointerCapture(e.pointerId); } catch(_){} });
      vp.addEventListener("pointermove", function(e){ if (sx === null) return; dx = e.clientX - sx; if (Math.abs(dx) > 4) moved = true;
        var edge = (cur === 0 && dx > 0) || (cur === n - 1 && dx < 0) ? .3 : 1; track.style.transform = "translateX(" + (-cur * 100 + dx / w * 100 * edge) + "%)"; });
      var end = function(){ if (sx === null) return; track.classList.remove("drag"); var d = dx; sx = null;
        if (d < -w * .18) go(cur + 1); else if (d > w * .18) go(cur - 1); else if (!moved) go(cur + 1 >= n ? 0 : cur + 1); else go(cur); };
      vp.addEventListener("pointerup", end); vp.addEventListener("pointercancel", end);
      vp.addEventListener("keydown", function(e){ if (e.key === "ArrowRight") go(cur + 1); if (e.key === "ArrowLeft") go(cur - 1); }); }
    el._sc = {sync: function(){ go(cur, true); }}; go(0, true);
  }
  [].forEach.call(document.querySelectorAll("[data-sc]"), SC);
  [].forEach.call(document.querySelectorAll("[data-seg]"), function(s){ var b = s.querySelectorAll(".segbar button"), p = s.querySelectorAll(".segp");
    [].forEach.call(b, function(x, i){ x.addEventListener("click", function(){ [].forEach.call(b, function(y, j){ y.setAttribute("aria-selected", i === j ? "true" : "false"); p[j].classList.toggle("on", i === j); }); }); }); });
  // one page at a time: #/ , #/how , #/ambassadors , #/app
  var TITLES = {home: "Mileset", how: "How it works", ambassadors: "Ambassadors", app: "Get the app"};
  function route(){ var r = (location.hash.replace(/^#\\/?/, "") || "home"); if (!TITLES[r]) r = "home";
    [].forEach.call(document.querySelectorAll(".page"), function(p){ p.classList.toggle("on", p.dataset.page === r); });
    [].forEach.call(document.querySelectorAll("#links a"), function(a){ if (a.dataset.r === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    [].forEach.call(document.querySelectorAll(".page.on [data-sc]"), function(e){ e._sc.sync(); });
    document.title = "PREVIEW " + TITLES[r] + " | Mileset (not live)"; scrollTo(0, 0); }
  addEventListener("hashchange", route); route();
})();
${navJs}`;

for (const n of [1, 2, 3, 4]) {
  const look = L[n];
  const pages = ["home", "how", "ambassadors", "app"].map(p => `<div class="page" data-page="${p}">${look.pages[p]}</div>`).join("\n");
  fs.writeFileSync(path.join(here, `look-${n}.html`), `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>PREVIEW Look ${n} ${look.name} | Mileset (not live)</title>
<style>
${base}
${common}
${skin[n]}
</style>
</head>
<body>
${header(look.k)}
<main id="top">
${pages}
</main>
${foot}
<script>
${js}
</script>
</body>
</html>
`);
}
console.log("wrote look-1..4.html");

// ---- Look 1 variations (1a to 1d): same Stage direction, different type scale, spacing, motion, tab switching and apps row ----
const V = {
a: {name: "Quiet", what: false, css: `
/* 1a Quiet: smaller, lighter type, lots of air, screens crossfade, apps as one quiet line */
.hero h1{font-size:clamp(36px,5.2vw,86px);font-weight:500;letter-spacing:-.04em;line-height:1.02}
.hero .lead{font-size:clamp(17px,1.25vw,19px);max-width:26em}
.hero.c{padding-top:clamp(96px,20vh,230px);padding-bottom:clamp(40px,8vh,96px)}
.blk{padding-top:clamp(56px,12vh,150px);padding-bottom:clamp(96px,18vh,220px)}
.phead h1,.final h2,.sync h2{font-weight:500}
.final h2{font-size:clamp(36px,5.2vw,84px)}
.sync{padding-top:clamp(80px,16vh,200px);padding-bottom:clamp(80px,16vh,200px)}
.track{display:grid}.track img{grid-area:1/1;opacity:0;transition:opacity .9s ease}.track img.cur{opacity:1}
body .track{transform:none!important}
.sc--stage .sc-phone{margin-bottom:44px}
.apps{border:0;display:flex;flex-wrap:wrap;justify-content:center;gap:4px 0;max-width:720px}
.apps li{flex:none;border:0!important;padding:6px 0}
.apps li+li::before{content:"·";margin:0 14px;color:var(--muted)}
.apps li{display:flex;align-items:center}
.apps b{font-weight:500;font-size:clamp(17px,1.6vw,22px);color:var(--muted);transition:color .3s}
.apps li:hover b{color:var(--ink)}
.pane.on{animation-duration:.9s}
`, js: ""},
b: {name: "Tilt", what: false, css: `
/* 1b Tilt: big type, tight spacing, a pill switch with a sliding marker, the phone follows the pointer, apps as chips */
.hero h1{font-size:clamp(46px,9vw,148px);font-weight:600;letter-spacing:-.055em;line-height:.9}
.hero.c{padding-top:clamp(56px,10vh,120px)}
.blk{padding-top:clamp(24px,5vh,64px);padding-bottom:clamp(56px,9vh,110px)}
.sc--stage .sc-list{isolation:isolate;max-width:420px}
.sc--stage .sc-tab{z-index:2;transition:color .35s}
.sc--stage .sc-tab::after{display:none}
.sc--stage .sc-tab[aria-selected=true]{color:var(--bg)}
.sc--stage li:nth-child(1) .sc-tab{grid-column:1}.sc--stage li:nth-child(2) .sc-tab{grid-column:2}.sc--stage li:nth-child(3) .sc-tab{grid-column:3}.sc--stage li:nth-child(4) .sc-tab{grid-column:4}
.sc--stage .sc-list{grid-template-columns:repeat(var(--n),minmax(0,1fr))}
.sc--stage .sc-list::before{content:"";grid-area:1/1;z-index:1;border-radius:999px;background:var(--ink);transform:translateX(calc(var(--i,0) * 100%));transition:transform .55s cubic-bezier(.2,.9,.25,1.05)}
.sc--stage .sc-list::after{content:"";grid-area:1/1/2/-1;z-index:0;border-radius:999px;background:var(--raise);box-shadow:var(--ring)}
.sc--stage .pane{margin-top:22px}
.sc--stage .sc-phone{perspective:1100px}
.sc--stage .phone{transform:rotateY(calc(var(--ry,0) * 1deg)) rotateX(calc(var(--rx,0) * 1deg));transition:transform .25s ease-out;transform-style:preserve-3d}
.apps{border:0;gap:10px;max-width:760px}
.apps li{flex:none;border:0!important;padding:13px 22px;border-radius:999px;background:var(--raise);box-shadow:var(--ring);transition:background .3s,transform .3s}
.apps li:hover{background:var(--raise2);transform:translateY(-2px)}
.apps b{font-size:17px}
`, js: `
(function(){
  var fine = matchMedia("(pointer:fine)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  [].forEach.call(document.querySelectorAll("[data-sc]"), function(sc){
    var list = sc.querySelector(".sc-list"), tabs = [].slice.call(sc.querySelectorAll(".sc-tab"));
    function mark(){ tabs.forEach(function(t, i){ if (t.getAttribute("aria-selected") === "true") list.style.setProperty("--i", i); }); }
    var mo = new MutationObserver(mark); tabs.forEach(function(t){ mo.observe(t, {attributes: true, attributeFilter: ["aria-selected"]}); }); mark();
    if (!fine) return; var ph = sc.querySelector(".phone");
    sc.addEventListener("pointermove", function(e){ var r = sc.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; ph.style.setProperty("--ry", (x * 12).toFixed(2)); ph.style.setProperty("--rx", (-y * 8).toFixed(2)); });
    sc.addEventListener("pointerleave", function(){ ph.style.setProperty("--ry", 0); ph.style.setProperty("--rx", 0); });
  });
})();`},
c: {name: "Deck", what: true, css: `
/* 1c Deck: medium type, screens stacked like a deck (the next one waits behind), page dots, apps as a grid with what each brings */
.hero h1{font-size:clamp(44px,6.6vw,108px);font-weight:700;letter-spacing:-.05em}
.eyebrow{text-transform:uppercase;letter-spacing:.12em;font-size:12px}
.track{display:block;position:relative}
body .track{transform:none!important}
.track img{position:absolute;inset:0;transition:transform .7s cubic-bezier(.2,.8,.2,1),opacity .7s,filter .7s}
.track img.before{transform:translateX(-112%) rotate(-4deg);opacity:0}
.track img.after{transform:translateX(0) scale(.94) translateY(3%);opacity:.0;filter:blur(2px)}
.track img.cur{transform:none;opacity:1;z-index:2}
.vp{overflow:visible}.phone .vp{border-radius:calc(var(--w) * .125)}
.track{border-radius:calc(var(--w) * .125);overflow:hidden}
.sc--stage .sc-tab{font-size:0;padding:0;min-height:44px;min-width:44px;display:grid;place-items:center}
.sc--stage .sc-tab::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--line2);transition:background .3s,transform .3s}
.sc--stage .sc-tab[aria-selected=true]::before{background:var(--red);transform:scale(1.5)}
.sc--stage .sc-tab::after{display:none}
.sc--stage .sc-list{max-width:260px}
.sc--stage .pane{margin-top:6px}.sc--stage .pane h3{font-size:22px}
.apps{max-width:1100px}
.apps li{padding:30px 14px}
.apps span{font-size:13.5px}
`, js: ""},
d: {name: "Pulse", what: false, css: `
/* 1d Pulse: screens change by themselves every few seconds (until you touch it), a thin progress line runs under the tab, slow zoom, apps with an underline sweep */
.hero h1{font-size:clamp(42px,7vw,112px);font-weight:600;letter-spacing:-.05em}
.track{display:grid;overflow:hidden}.track img{grid-area:1/1;opacity:0;transform:scale(1.04);transition:opacity 1.1s ease,transform 6s ease-out}.track img.cur{opacity:1;transform:none}
body .track{transform:none!important}
.sc--stage .sc-tab::after{left:14px;right:14px;height:2px;background:var(--line2);transform:none;opacity:1}
.sc--stage .sc-tab[aria-selected=true]::after{background:var(--red);transform-origin:left;animation:fill 6s linear both}
body.stopped .sc--stage .sc-tab[aria-selected=true]::after{animation:none}
@keyframes fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.apps{border:0;gap:6px 0;max-width:900px}
.apps li{flex:0 1 auto;border:0!important;padding:18px 22px;white-space:nowrap}
.apps b{display:inline-block;font-size:clamp(20px,2vw,30px);letter-spacing:-.035em;background:linear-gradient(var(--red),var(--red)) 0 100%/0 2px no-repeat;padding-bottom:4px;transition:background-size .5s cubic-bezier(.2,.8,.2,1)}
.apps li:hover b,.apps li:focus-within b{background-size:100% 2px}
@media (prefers-reduced-motion:reduce){.sc--stage .sc-tab[aria-selected=true]::after{animation:none;transform:none}}
`, js: `
(function(){
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  [].forEach.call(document.querySelectorAll("[data-sc]"), function(sc){
    var tabs = [].slice.call(sc.querySelectorAll(".sc-tab")), t = null;
    function cur(){ for (var i = 0; i < tabs.length; i++) if (tabs[i].getAttribute("aria-selected") === "true") return i; return 0; }
    function start(){ stop(); t = setTimeout(function(){ if (sc.closest(".page.on") && !document.hidden) tabs[(cur() + 1) % tabs.length].click(); start(); }, 6000); }
    function stop(){ if (t) clearTimeout(t); t = null; }
    sc.addEventListener("pointerdown", function(){ stop(); document.body.classList.add("stopped"); }, true);
    sc.addEventListener("keydown", function(){ stop(); document.body.classList.add("stopped"); }, true);
    start();
  });
})();`},
};
// crossfade and deck need a "cur / before / after" class on each screen; this keeps them in step with the tabs
const syncJs = `
(function(){
  [].forEach.call(document.querySelectorAll("[data-sc]"), function(sc){
    var tabs = [].slice.call(sc.querySelectorAll(".sc-tab")), imgs = [].slice.call(sc.querySelectorAll(".track img"));
    function mark(){ var c = 0; tabs.forEach(function(t, i){ if (t.getAttribute("aria-selected") === "true") c = i; });
      imgs.forEach(function(m, i){ m.className = i === c ? "cur" : i < c ? "before" : "after"; }); }
    var mo = new MutationObserver(mark); tabs.forEach(function(t){ mo.observe(t, {attributes: true, attributeFilter: ["aria-selected"]}); }); mark();
  });
})();`;
for (const [k, v] of Object.entries(V)) {
  const pages = ["home", "how", "ambassadors", "app"].map(p => {
    let h = L[1].pages[p];
    if (v.what && p === "home") h = h.replace(/<section class="sync"[\s\S]*?<\/section>/, connects("1", true));
    return `<div class="page" data-page="${p}">${h}</div>`;
  }).join("\n");
  fs.writeFileSync(path.join(here, `look-1${k}.html`), `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>PREVIEW Look 1${k} ${v.name} | Mileset (not live)</title>
<style>
${base}
${common}
${skin[1]}
${v.css}
</style>
</head>
<body>
${header("1" + k)}
<main id="top">
${pages}
</main>
${foot}
<script>
${js}
${k === "a" || k === "c" || k === "d" ? syncJs : ""}
${v.js}
</script>
</body>
</html>
`);
}
console.log("wrote look-1a..1d.html");

