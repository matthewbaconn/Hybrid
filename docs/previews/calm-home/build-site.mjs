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
const themeInit = '<script>!function(d){var t;try{t=localStorage.getItem("hy-theme")}catch(e){}d.dataset.theme=t==="light"?"light":"dark"}(document.documentElement)</script>';
const themeJs = `(function(){
  var d = document.documentElement, box = document.querySelector("[data-tsw]"); if (!box) return;
  var SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>', MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
  box.innerHTML = '<div class="seg2" role="radiogroup" aria-label="Theme"><button type="button" role="radio" data-t="light" aria-label="Light">' + SUN + '</button><button type="button" role="radio" data-t="dark" aria-label="Dark">' + MOON + '</button></div>';
  var btns = [].slice.call(box.querySelectorAll("button"));
  function apply(t, save){ d.dataset.theme = t; if (save){ try { localStorage.setItem("hy-theme", t); } catch(e){} }
    btns.forEach(function(b){ b.setAttribute("aria-checked", b.dataset.t === t ? "true" : "false"); });
    [].forEach.call(document.querySelectorAll("picture source"), function(s){ s.media = t === "light" ? "all" : "not all"; }); }
  btns.forEach(function(b){ b.addEventListener("click", function(){ apply(b.dataset.t, true); }); });
  apply(d.dataset.theme === "light" ? "light" : "dark", false);
})();`;
if (!base || !navJs || !menuBtn || !themeJs || !themeInit) throw new Error("could not read the live styles, header or theme script");
const hasPhoto = fs.existsSync(path.join(here, "founder.jpg"));

let SNAP = {left: 36, max: 100, members: 64, asOf: "snapshot"};
try { const r = await fetch("https://hybrid-api.hybridapp.workers.dev/api/founding"); const j = await r.json(); if (Number.isFinite(j.left) && Number.isFinite(j.max)) SNAP = {left: j.left, max: j.max, members: j.members, asOf: new Date().toLocaleString("en-US", {timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}) + " ET"}; } catch (e) { console.log("could not read the live spots number, using the last known one", SNAP.left); }
const QRSVG = fs.readFileSync(path.join(here, "qr-testflight.svg"), "utf8").replace(/<svg [^>]*>/, m => m.replace(/ width="\d+" height="\d+"/, ' viewBox="0 0 31 31" shape-rendering="crispEdges"'));
const WN = JSON.parse(fs.readFileSync(path.join(here, "whats-new.json"), "utf8"));
const LIVE_LD = [...liveSrc.matchAll(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g)].map(m => m[0]).join("\n");
const liveMeta = n => (liveSrc.match(new RegExp('<meta (?:name|property)="' + n + '" content="([^"]*)"')) || [])[1] || "";
const LIVE_FAQ = [...liveSrc.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)].map(m => [m[1], m[2]]);
const SITE_ORIGIN = "https://milesetapp.com";
const SEO = {
  home: {path: "/", title: "Mileset: AI Food Tracking + Running & Lifting Plan", desc: liveMeta("description")},
  how: {path: "/how-it-works", title: "How Mileset works: one plan for running, lifting and food", desc: "See your whole week laid out, get a readiness score each morning, and food targets that move with every run and lift. Mileset adapts to your sleep, HRV and workouts."},
  "new": {path: "/whats-new", title: "What's new in Mileset: new features every Friday", desc: "The newest Mileset features, updated every Friday: one-tap lift logging, changing your training days by asking the coach, weight trends and cardiac drift."},
  founder: {path: "/founder", title: "Meet the founder: built by someone who lifts and runs | Mileset", desc: "Matthew played D1 football, ran the Marine Corps Marathon and is a full-time nursing student. He built Mileset because no app could plan lifting, running and food together."},
  ambassadors: {path: "/ambassadors", title: "Founding ambassadors | Mileset", desc: "Train on Mileset free for life and get a spot on the site. Apply to be one of the first Founding ambassadors."},
  app: {path: "/get-the-app", title: "Get Mileset: iPhone beta and web app, free for the first 100 members", desc: "Try the Mileset iPhone beta or the web app. The first 100 members who join before Jan 1, 2027 are free for life."},
};
const SIGNUP = "https://app.milesetapp.com/?src=home-calm&amp;go=plan";
const IPHONE = "https://testflight.apple.com/join/yDUYpv7V";
const pic = (f, alt, lazy) => `<picture><source media="(prefers-color-scheme: light)" srcset="${f}-light.webp" type="image/webp"><img src="${f}.webp" alt="${alt}" width="640" height="1385"${lazy ? ' loading="lazy"' : ""} draggable="false"></picture>`;
const HOME = [
  {tab: "In motion", video: true, alt: "A short loop of the Mileset app: Today, Food, then Recovery"},
];
const HOME_UNUSED = [
  {tab: "Today's plan", f: "today", alt: "The Mileset Today tab: today's easy run with distance, time and pace", p: "Your workout with its pace and time, ready when you wake up."},
  {tab: "Food", f: "fuel", alt: "The Mileset Food tab: calories left today, protein, carbs and fat against your targets", p: "Calorie and macro targets that move with every run and lift."},
  {tab: "Recovery", f: "recovery", alt: "The Mileset Recovery screen with readiness, sleep, HRV and resting heart rate", p: "Sleep, HRV and readiness from your watch shape the day."},
];
const HOW = [
  {tab: "Plan", f: "plan", alt: "The Mileset Plan tab: the week with runs, lifts and rest", t: "Your whole week, laid out to race day.", p: "Runs, lifts and rest with the miles and minutes for each. Move a workout and it trades places with another day."},
  {tab: "Recover", f: "recovery", alt: "The Mileset Recovery screen", t: "Tired? Your plan already knows.", p: "A 20-second check-in sets your readiness each morning. On low days the workout gets shorter or easier."},
  {tab: "Fuel", f: "fuel", alt: "The Mileset Food tab", t: "Food targets that move with your training.", p: "Calories start from your body and your day, then add what you burn. Snap a photo or scan a barcode to log a meal."},
];
const APPS = [["Strava", "Workouts"], ["Garmin", "Workouts, sleep, HRV"], ["WHOOP", "Recovery, sleep"], ["Apple Health", "Sleep, HRV, steps"], ["Oura", "Sleep, readiness"]];
const WEEK = [["easy", 31], ["lift", 45], ["other", 40], ["other", 60], [null, 10], ["long", 58], ["lift", 35]];

const LBL = `<span class="l-free">Try Mileset free</span><span class="l-get">Get the app</span>`;
const LBLH = `<span class="l-free">Try the beta</span><span class="l-get">Get the app</span>`;
const mkCta = tag => `<div class="ctas"><a class="btn go" href="#/app" data-src="${tag}">${LBL}</a></div>`;
const ctaClaim = `<div class="ctas two"><a class="btn go" href="${IPHONE}" target="_blank" rel="noopener" data-src="hero-iphone">iPhone beta</a><a class="btn quiet" href="${SIGNUP}" data-src="hero-web" data-web="1">Web app</a></div><p class="proof"><b data-members>${SNAP.members}</b> members have joined</p><!-- MEMBER QUOTE SLOT: put one real quote here (with the member's OK) as <figure class="mquote"><blockquote>...</blockquote><figcaption>First name</figcaption></figure> -->`;
const T = (id, a, b) => `<div class="tc"><b data-${id}>${a}</b><span>${b}</span></div>`;
const cdHero = `<div class="cd1" role="timer" aria-label="App Store launch countdown, January 1"><p class="lbl"><i class="pd" aria-hidden="true"></i>App Store launch</p><div class="cells">${T("d", "13", "days")}<span class="cl" aria-hidden="true">:</span>${T("h", "00", "hrs")}<span class="cl" aria-hidden="true">:</span>${T("m", "00", "min")}<span class="cl" aria-hidden="true">:</span>${T("s", "00", "sec")}</div><p class="spotline"><i class="pd" aria-hidden="true"></i><b data-left>${SNAP.left}</b> free spots left<span aria-hidden="true">·</span>ends Jan 1</p><div class="liveword">We're live</div></div>`;
const vsw = `<div class="vsw" id="vsw" role="group" aria-label="Background video, preview only"><span>Video</span><button type="button" data-v="A">A</button><button type="button" data-v="B">B</button><button type="button" data-v="C">C</button></div>`;
const gt = `<span class="gwrap"><small class="gnote l-free">Join now, never pay</small><a class="btn go sm gt" href="#/app" data-r="app" data-src="top">${LBLH}</a></span>`;
const header = `<header class="nav" id="nav"><div class="wrap">
 <a class="mark" href="#/" aria-label="Mileset home"><img src="mark-96.png" alt="" width="96" height="96"><span>MILESET</span></a>
 <nav class="links" id="links" aria-label="Pages"><a href="#/how" data-r="how">How it works</a><a href="#/new" data-r="new">What's new</a><a href="#/founder" data-r="founder">Founder</a><div class="tsw" data-tsw></div></nav>
 ${gt}
 ${menuBtn}
</div></header>`;
const SITE = "https://milesetapp.com";
const TOOLS = [["Fueling calculator", "fueling-calculator"], ["Calorie calculator", "calorie-calculator-for-runners"], ["Carb loading calculator", "carb-loading-calculator"], ["Race pace calculator", "race-pace-calculator"], ["HYROX pace calculator", "hyrox-pace-calculator"], ["Training load check", "training-load-check"]];
const GUIDES = [["HYROX training plan", "hyrox-training-plan"], ["Marathon plan with lifting", "marathon-plan-with-lifting"], ["Running and strength training plan", "running-and-strength-training-plan"], ["Triathlon training plan", "triathlon-training-plan"], ["5K plan for beginners", "5k-plan-for-beginners"], ["Half marathon plan for lifters", "half-marathon-plan-for-lifters"], ["Bad sleep? Should you run today", "marathon-plan-that-adapts-to-sleep"], ["Strava plus nutrition", "strava-plus-nutrition"], ["Training app with food tracking", "training-app-with-food-tracking"]];
const lk = ([t, p]) => `<a href="${SITE}/${p}">${t}</a>`;
const foot = `<footer class="calmfoot"><nav class="tools" aria-label="Free tools"><span>Free tools</span>${TOOLS.map(lk).join("")}</nav>
 <div class="frow"><span>© 2026 Mileset</span><a class="ftry" href="#/app" data-src="footer">Try Mileset free</a><nav aria-label="Legal and contact"><a href="#/ambassadors">Ambassadors</a><a href="${SITE}/privacy.html">Privacy</a><a href="${SITE}/terms">Terms</a><a href="${SITE}/support">Support</a><a href="mailto:milesetapp@gmail.com">Contact</a><a href="https://www.instagram.com/hybrdrunning/" target="_blank" rel="noopener">Instagram</a></nav></div>
 <details class="more"><summary>Training plans and guides</summary><nav aria-label="Training plans and guides">${GUIDES.map(lk).join("")}</nav></details></footer>`;

function showcase(id, items, behind = "", bare = false) {
  const phone = `<div class="sc-phone">${behind}<div class="phone"><div class="vp" tabindex="0" aria-label="Mileset app screens. Swipe or use the arrow keys."><div class="track">${items.map((s, i) => s.video ? `<video class="apploop" muted loop playsinline preload="none" poster="app-loop-poster.webp" data-src="app-loop.webm" aria-label="${s.alt}"></video>` : pic(s.f, s.alt, i + 1)).join("")}</div></div></div></div>`;
  const list = `<ul class="sc-list" role="tablist" aria-label="App screens">${items.map((s, i) => `<li><button type="button" role="tab" class="sc-tab" id="${id}-t${i}" aria-selected="${i == 0}" aria-controls="${id}-p${i}" data-i="${i}">${s.tab}</button>` +
    (bare ? "" : `<div class="pane${i ? "" : " on"}" role="tabpanel" id="${id}-p${i}" aria-labelledby="${id}-t${i}">${s.t ? `<h3>${s.t}</h3>` : ""}<p>${s.p}</p></div>`) + `</li>`).join("")}</ul>`;
  return `<div class="sc" data-sc style="--n:${items.length}">${phone}${items.length > 1 ? list : ""}</div>`;
}
const week = `<div class="wk" aria-hidden="true">${WEEK.map(([c, m], i) => `<span style="--i:${i};--m:${m}${c ? `;--c:var(--${c})` : ""}"${c ? "" : ' class="rest"'}><i></i></span>`).join("")}</div>`;
const founderImg = hasPhoto
  ? `<img src="founder.jpg" alt="Matthew, the founder of Mileset, in a black quarter-zip with a half-marathon medal, against a brick wall" width="1200" height="1500">`
  : `<div class="ph" role="img" aria-label="Matthew, founder of Mileset"><span>founder.jpg</span></div>`;

const pages = {
  home: `<section class="hero"><div class="bgv" aria-hidden="true"><video class="lo" muted loop playsinline webkit-playsinline autoplay preload="none" poster="hero-poster.webp" data-src="hero-loop.mp4" data-alt="hero-loop.webm" data-safe="hero-marathon.mp4"></video></div><button type="button" class="bgpause" aria-pressed="false" aria-label="Pause background video"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="ic-pause" d="M8 6v12M16 6v12"/><path class="ic-play" d="M8 5.5v13l10-6.5z"/></svg></button><h1><span class="ln a"><span>Start anywhere.</span></span><span class="ln b"><span>Train for anything.</span></span></h1>
 <div class="trace" aria-hidden="true"><i></i><b></b></div>
 <p class="lead">Strength, endurance, fuel and recovery, beautifully in sync.</p>${cdHero}${ctaClaim}
</section>
 <section class="stage" aria-label="The Mileset app">${showcase("h", HOME, week, true)}</section>
 <section class="sync" aria-labelledby="sync-h"><div class="in"><h2 id="sync-h">Your workouts come in on their own.</h2>
 <p class="sub">Link once and your plan adapts to your workouts, sleep and HRV. No watch? Your phone is enough.</p>
 <ul class="apps" aria-label="Apps and devices Mileset connects to">${APPS.map(([n, w]) => `<li><b>${n}</b><span>${w}</span></li>`).join("")}</ul>
 <p class="via">COROS, Wahoo, Zwift, Polar and Suunto come in through Strava.</p></div></section>
 <section class="final" aria-labelledby="final-h"><div class="in"><h2 id="final-h">Your next block starts Monday.</h2>
 <p>Half marathon, 5K, marathon, HYROX, triathlon or just getting fitter. Your plan starts from your goal.</p>${mkCta("final")}</div></section>`,
  how: `<section class="inner how"><h1>Your plan moves when you do.</h1>
 <div class="steps" id="steps"><div class="spine" aria-hidden="true"><i></i></div>
 ${HOW.map((x, i) => `<article class="step${i % 2 ? " flip" : ""}"><div class="txt"><div class="num" aria-hidden="true">${i + 1}</div><h2>${x.t}</h2><p>${x.p}</p></div><div class="shot"><div class="phone"><div class="vp">${pic(x.f, x.alt, i)}</div></div></div></article>`).join("")}</div></section>`,
  new: `<section class="inner wn"><div class="wnh"><h1>New in Mileset.</h1><p class="wnsub"><i class="pd" aria-hidden="true"></i>New features, every Friday. This week: ${WN.week}</p></div>
 <ul class="wnl">${WN.items.map((x, i) => `<li class="wnc${i === 0 ? " big" : ""}"><div class="wni"><img src="assets/${x.img}" alt="${x.alt}" width="800" height="640"${i ? ' loading="lazy"' : ""}></div><div class="wnt"><h2>${x.title}</h2><p>${x.line}</p></div></li>`).join("")}</ul><div class="wncta"><a class="btn go" href="#/app" data-src="new">${LBL}</a></div></section>`,
  ambassadors: `<section class="inner"><div class="amb"><div class="l"><h1>Founding ambassadors</h1>
 <p class="lead">We're building Mileset with a small group of athletes. Ambassadors train on Mileset free for life and get a spot on this page.</p>
 <div class="terms"><div><h2>You get</h2><ul class="ticks"><li>Mileset free for life</li><li>Your name and story on this site</li><li>Early access to new features</li><li>Your own invite link</li></ul></div>
 <div><h2>We ask</h2><ul class="ticks"><li>Use your plan for at least 4 weeks</li><li>Post 2-3 times a week, or share one story a week, to keep your spot</li></ul></div></div>
 <a class="btn go" href="/ambassadors#apply">Apply to be an ambassador</a></div>
 <div class="r" aria-label="Six open ambassador spots"><div class="spots6">${Array(6).fill('<a href="/ambassadors#apply" aria-label="Open spot, apply"><span>+</span></a>').join("")}</div><p>Six spots are open. Founding ambassadors are coming soon.</p></div></div></section>`,
  founder: `<section class="inner fnd"><div class="fhero"><figure class="ph-wrap">${founderImg}</figure>
 <div class="ftext"><h1>Built by someone who lifts and runs.</h1><p class="intro">I'm Matthew, and I'm building Mileset.</p>
 <dl class="facts"><div><dt>D1</dt><dd>Football</dd></div><div><dt>26.2</dt><dd>Marine Corps Marathon</dd></div></dl></div></div>
 <ol class="tl">
 <li><h2>Football</h2><p>I played D1 football.</p></li>
 <li><h2>Lifting and running</h2><p>Then I moved into lifting and running, and ran the Marine Corps Marathon.</p></li>
 <li><h2>Nursing school</h2><p>I'm a full-time nursing student at Indian River State College in Vero Beach, Florida, and I work an early-morning shift.</p></li>
 <li><h2>Strong at 180</h2><p>I couldn't find one app that planned my lifting, running and food together, so I built my own hybrid plan.</p></li>
 <li class="q"><blockquote>I wanted lifting, running and food in one plan. So I built it.</blockquote></li>
 <li><h2>Mileset</h2><p>That plan became Mileset. It covers training, fuel and recovery, and it adapts to any goal, from HYROX to a first 5K. It's built for beginners too.</p></li>
 </ol>
 <div class="fclose"><blockquote>Training, fuel and recovery in one plan, for any goal.</blockquote>${mkCta("founder")}</div></section>`,
  app: `<section class="inner"><h1>Two ways to start.</h1>
 <div class="paths"><a class="path main" href="${IPHONE}" target="_blank" rel="noopener" data-src="app-iphone"><div class="t"><h2>On your iPhone</h2><p>Join the beta on TestFlight. Apple Health connects natively in the app.</p><span class="go-l">Open TestFlight</span></div><div class="shot" aria-hidden="true">${pic("today", "")}</div></a>
 <a class="path web" href="${SIGNUP}" data-src="app-web" data-web="1"><h2>In your browser</h2><p>Answer a few questions and your plan is ready in about two minutes. Works on any phone or computer.</p><span class="go-l">Start on the web</span></a></div>
 <section class="faq" aria-labelledby="faq-h"><h2 id="faq-h">Questions, answered.</h2>${LIVE_FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</section></section>`,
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
.tsw{display:flex;align-items:center;margin-left:14px}
.seg2{display:flex;gap:2px;padding:3px;border-radius:999px;background:var(--raise);box-shadow:inset 0 0 0 1px var(--line)}
.seg2 button{width:34px;height:30px;margin:0;padding:0;border:0;border-radius:999px;background:none;color:var(--muted);display:grid;place-items:center;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background-color .2s,color .2s}
.seg2 button:hover{color:var(--ink)}
.seg2 button[aria-checked=true]{background:var(--ink);color:var(--bg)}
.seg2 svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
@media (max-width:860px){.tsw{margin:12px 0 0}}
@media (pointer:coarse){.seg2 button{width:44px;height:40px}}
.page{display:none}
.page.on{display:block;animation:pg .5s cubic-bezier(.2,.8,.2,1)}
@keyframes pg{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
h1,h2,h3{font-weight:600}
.ctas{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.lead{color:var(--muted);font-size:clamp(18px,1.5vw,21px);line-height:1.5;max-width:27em}
.spots{margin-top:26px;font-size:14px;color:var(--muted)}
/* hero: big type, quiet first line, one red line that draws itself like a finish line, one reveal on load */
.hero{text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:calc(78svh - var(--navh));padding:clamp(72px,14vh,170px) var(--g) clamp(40px,8vh,96px)}
.hero{position:relative;isolation:isolate}
.bgv{position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none}
.bgv{--py:0}
.bgv{--vo:.4}[data-theme=light] .bgv{--vo:.26}
.bgv .hi{opacity:0;transition:opacity 1.4s ease}.bgv.hiready .hi{opacity:var(--vo)}.bgv.hiready .lo{opacity:0;transition:opacity 1.4s ease}
.bgv video{position:absolute;left:0;top:-6%;width:100%;height:112%;object-fit:cover;filter:grayscale(1) contrast(1.08) brightness(.95);opacity:var(--vo);transform:translate3d(0,calc(var(--py,0) * 1px),0) scale(1.04);will-change:transform}
[data-theme=light] .bgv video{filter:grayscale(1) contrast(.9) brightness(1.45)}
.bgv::after{content:"";position:absolute;inset:0;background:radial-gradient(55% 50% at 50% 46%,color-mix(in srgb,var(--bg) 62%,transparent),transparent 78%),linear-gradient(to bottom,var(--bg) 0%,transparent 22%,transparent 58%,var(--bg) 100%)}
.bgpause{position:absolute;left:var(--g);bottom:clamp(14px,2.6vh,26px);z-index:2;width:30px;height:30px;border-radius:50%;border:0;background:none;color:var(--muted);opacity:.5;display:grid;place-items:center;cursor:pointer;transition:opacity .25s,color .25s}
.bgpause::before{content:"";position:absolute;inset:-7px}
.bgpause:hover,.bgpause:focus-visible{opacity:1;color:var(--ink)}
.bgpause svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.bgpause .ic-play{display:none;fill:currentColor}
.bgpause[aria-pressed=true] .ic-pause{display:none}.bgpause[aria-pressed=true] .ic-play{display:inline}
.hero h1{font-size:clamp(44px,9.2vw,170px);line-height:.94;letter-spacing:-.055em;font-weight:600}
.ln{display:block;overflow:hidden;padding-bottom:.08em;margin-bottom:-.08em}
.ln>span{display:block}
.ln.a>span{color:var(--muted)}
.trace{position:relative;width:min(520px,62vw);height:2px;margin:clamp(26px,4.4vh,44px) auto clamp(22px,3.6vh,34px)}
.trace i{position:absolute;inset:0;background:var(--tint);border-radius:2px;transform-origin:left}
.trace b{position:absolute;top:-4px;right:-5px;width:10px;height:10px;border-radius:50%;background:var(--tint)}
.hero .lead{margin:0 auto 34px;font-size:clamp(17px,1.35vw,20px);max-width:24em}
.hero .ctas{justify-content:center}
.js .ln>span{transform:translateY(108%)}
.js .trace i{transform:scaleX(0)}
.js .trace b{opacity:0;right:calc(100% - 5px)}
.js .hero .lead,.js .hero .ctas,.js .hero .spots{opacity:0;transform:translateY(8px)}
.hero.go .ln>span{animation:up 1s cubic-bezier(.2,.8,.2,1) forwards}
.hero.go .ln.b>span{animation-delay:.14s}
.hero.go .trace i{animation:draw 1.2s cubic-bezier(.65,0,.2,1) .55s forwards}
.hero.go .trace b{animation:run 1.2s cubic-bezier(.65,0,.2,1) .55s forwards}
.hero.go .lead,.hero.go .ctas,.hero.go .spots{animation:fade .8s ease forwards}
.hero.go .lead{animation-delay:1.25s}.hero.go .ctas{animation-delay:1.4s}.hero.go .spots{animation-delay:1.55s}
@keyframes up{to{transform:none}}
@keyframes draw{to{transform:none}}
@keyframes run{0%{opacity:1;right:calc(100% - 5px)}100%{opacity:1;right:-5px}}
@keyframes fade{to{opacity:1;transform:none}}
.hero.still .ln>span,.hero.still .trace i,.hero.still .lead,.hero.still .ctas,.hero.still .spots{transform:none;opacity:1;animation:none}
.hero.still .trace b{opacity:1;right:-5px;animation:none}
/* the week behind the phone */
.stage{padding:0 var(--g) clamp(72px,12vh,140px);display:flex;flex-direction:column;align-items:center}
.wk{position:absolute;bottom:0;left:50%;width:min(1180px,calc(100vw - 2 * var(--g)));transform:translateX(-50%);height:80%;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));justify-items:center;align-items:end;pointer-events:none}
.wk span{width:clamp(22px,3.6vw,54px);height:calc(var(--m) / 60 * 100%);display:flex}
.wk i{display:block;width:100%;height:100%;border-radius:999px 999px 10px 10px;background:var(--c);opacity:.34;transform:scaleY(0);transform-origin:bottom}
.wk span:nth-child(n+3):nth-child(-n+5){visibility:hidden}
.wk .rest i{display:none}
[data-theme=light] .wk i{opacity:.5}
.wk.go i{animation:rise 1s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i) * 80ms + 1300ms)}
.wk.done i{transform:none;animation:none}
@keyframes rise{from{transform:scaleY(0)}to{transform:none}}
/* the phone */
.phone{--w:var(--pw,300px);width:var(--w);border-radius:calc(var(--w) * .15);padding:calc(var(--w) * .026);background:#0b0c0f;box-shadow:inset 0 0 0 1.5px #3b3c42,0 40px 90px -40px rgba(0,0,0,.55);flex:none}
[data-theme=light] .phone{box-shadow:inset 0 0 0 1.5px #55565c,0 40px 80px -40px rgba(27,27,31,.45)}
.vp{border-radius:calc(var(--w) * .125);overflow:hidden;touch-action:pan-y;background:var(--raise);aspect-ratio:640/1385;position:relative;cursor:grab}
.vp:focus-visible{outline-offset:6px}
.track{display:flex;height:100%;transition:transform .55s cubic-bezier(.2,.8,.2,1);will-change:transform}
.track.drag{transition:none}
.track>video{flex:none;width:100%;height:100%;object-fit:cover;display:block;background:var(--raise)}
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
.amb h2{font-size:20px;letter-spacing:-.02em;margin-bottom:4px}
.spots6{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(12px,2vw,24px);max-width:380px}
.spots6 a{aspect-ratio:1;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--line2);display:grid;place-items:center;color:var(--muted);font-size:28px;font-weight:300;text-decoration:none;transition:background .3s,color .3s,box-shadow .3s,transform .4s cubic-bezier(.2,.8,.2,1)}
.spots6 a:hover,.spots6 a:focus-visible{background:var(--tint);color:var(--bg);box-shadow:none;transform:scale(1.06)}
.amb .r p{margin-top:22px;color:var(--muted);font-size:15px}
/* founder: an editorial page. A big photo with a quiet treatment, one red line that grows down a short timeline, three pull quotes. */
.fnd{max-width:1320px}
.fhero{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:clamp(32px,6vw,120px);align-items:end}
.ph-wrap{margin:0;position:relative;overflow:hidden;aspect-ratio:4/5;background:var(--raise);border-radius:4px 4px 4px 120px}
.ph-wrap img{width:100%;height:100%;object-fit:cover;object-position:50% 18%;filter:grayscale(.55) contrast(.95) saturate(.7);display:block}
[data-theme=dark] .ph-wrap img{filter:grayscale(.55) contrast(.92) saturate(.7) brightness(.8)}
.ph-wrap::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,var(--bg) 0%,transparent 34%),linear-gradient(135deg,rgba(190,56,62,.22),transparent 55%);mix-blend-mode:normal;pointer-events:none}
[data-theme=light] .ph-wrap::after{background:linear-gradient(to top,var(--bg) 0%,transparent 30%),linear-gradient(135deg,rgba(190,56,62,.16),transparent 55%)}
.ph{width:100%;height:100%;display:grid;place-items:center;background:repeating-linear-gradient(135deg,transparent 0 14px,var(--line) 14px 15px)}
.ph span{display:none}
.ftext{padding-bottom:clamp(8px,3vw,48px)}
.ftext h1{font-size:clamp(40px,6.4vw,112px);line-height:.94;letter-spacing:-.055em;max-width:8.5em;margin-bottom:clamp(20px,3vw,36px)}
.intro{font-size:clamp(20px,2vw,28px);letter-spacing:-.02em;color:var(--muted);margin:0 0 clamp(24px,4vw,48px)}
.facts{display:flex;gap:clamp(28px,5vw,72px);margin:0}
.facts dt{font:600 clamp(40px,5vw,80px)/1 var(--num);font-stretch:112%;letter-spacing:-.045em}
.facts dd{margin:8px 0 0;color:var(--muted);font-size:14px}
.tl{list-style:none;margin:clamp(64px,12vh,150px) 0 0;padding:0 0 0 clamp(26px,4vw,64px);position:relative;max-width:820px;margin-inline:auto}
.tl::before{content:"";position:absolute;left:0;top:6px;bottom:6px;width:2px;background:var(--line2)}
.tl::after{content:"";position:absolute;left:0;top:6px;bottom:6px;width:2px;background:var(--tint);transform:scaleY(var(--grow,0));transform-origin:top}
.tl li{position:relative;padding:0 0 clamp(36px,6vh,64px)}
.tl li::before{content:"";position:absolute;left:calc(-1 * clamp(26px,4vw,64px) - 4px);top:.55em;width:10px;height:10px;border-radius:50%;background:var(--bg);box-shadow:0 0 0 2px var(--line2);transition:box-shadow .4s,background .4s}
.tl li.on::before{background:var(--tint);box-shadow:0 0 0 2px var(--tint)}
.tl h2{font-size:clamp(26px,3vw,42px);letter-spacing:-.04em;margin-bottom:8px}
.tl p{color:var(--muted);font-size:clamp(17px,1.4vw,20px);max-width:30em}
.tl li.q::before{display:none}
blockquote{margin:0;font-size:clamp(26px,3.4vw,52px);line-height:1.08;letter-spacing:-.045em;font-weight:600;max-width:15em}
.tl .q blockquote{color:var(--ink);padding-left:0}
.fclose{max-width:820px;margin:clamp(24px,5vh,64px) auto 0;padding-left:clamp(26px,4vw,64px)}
.fclose blockquote{margin-bottom:clamp(24px,4vh,40px);color:var(--muted)}
/* countdown to launch: one big timer in the hero, one small prompt beside Get the app */
.hbtn{display:flex;align-items:center;gap:14px}
.spotline{display:flex;align-items:center;justify-content:center;gap:9px;margin:16px 0 0;font-size:14px;color:var(--muted)}.spotline b{color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums;margin-right:-4px}.spotline span{opacity:.6}
.gtag{display:flex;flex-direction:column;align-items:flex-end;font-size:12px;line-height:1.3;color:var(--muted);white-space:nowrap}
.gtag b{display:inline-flex;align-items:center;gap:7px;color:var(--ink);font-weight:600;font-size:13.5px;letter-spacing:-.01em}
.gtag em,.gt2 em{font-style:normal;font-variant-numeric:tabular-nums}
.pd{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--tint);animation:livedot 2.4s ease-out infinite;flex:none}
@keyframes livedot{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--tint) 55%,transparent)}70%,100%{box-shadow:0 0 0 8px transparent}}
.gt{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:0;line-height:1.1}
.gwrap{display:inline-flex;align-items:center;gap:10px;margin-left:auto}
.gnote{font-size:11.5px;line-height:1.2;font-weight:450;color:var(--muted);opacity:.9;text-align:right;white-space:nowrap}
.gt{min-height:44px;padding:5px 18px;white-space:nowrap}
@media (max-width:760px){.wk{display:none}}
html[data-live] .gnote{display:none}
@media (max-width:520px){.gnote{font-size:9.5px;white-space:normal;max-width:60px}.gwrap{gap:6px}.nav .wrap{gap:8px}}
@media (max-width:1000px){.gtag{display:none}}
@media (max-width:860px){.gt{min-height:40px;padding:5px 14px;font-size:15px}}
.cd1{display:flex;flex-direction:column;align-items:center;margin:clamp(26px,5vh,46px) auto clamp(18px,3vh,30px)}
.cd1 .lbl{display:inline-flex;align-items:center;gap:10px;margin:0 0 clamp(10px,2vh,18px);font-size:13px;color:var(--muted)}
.cd1 .cells{display:flex;align-items:flex-start;justify-content:center;gap:clamp(6px,2vw,22px)}
.tc{display:flex;flex-direction:column;align-items:center}
.tc b{font:600 clamp(46px,14.4vw,120px)/.92 var(--num);font-stretch:108%;letter-spacing:-.055em;font-variant-numeric:tabular-nums;min-width:2ch;text-align:center}
.tc span{margin-top:8px;font-size:12px;color:var(--muted)}
.cl{font:300 clamp(40px,12vw,100px)/.92 var(--num);color:var(--line2);align-self:flex-start;letter-spacing:-.05em}
.vsw{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:60;display:flex;align-items:center;gap:4px;padding:4px 4px 4px 14px;border-radius:999px;background:var(--raise);box-shadow:var(--ring),0 8px 24px -8px rgba(0,0,0,.5);font-size:12px;color:var(--muted)}
.vsw span{margin-right:4px}.vsw button{width:32px;height:32px;border:0;border-radius:50%;background:var(--raise2);color:var(--ink);font:600 13px/1 var(--sans);cursor:pointer}.vsw button[aria-pressed=true]{background:var(--tint);color:#fff}
.proof{margin:18px 0 0;font-size:13px;color:var(--muted);text-align:center}.proof b{color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums}
.mquote[hidden]{display:none}
.faq{margin-top:clamp(56px,10vh,110px);max-width:760px}
.faq h2{font-size:clamp(28px,3.4vw,48px);letter-spacing:-.045em;margin-bottom:18px}
.faq details{border-top:1px solid var(--line)}.faq details:last-child{border-bottom:1px solid var(--line)}
.faq summary{list-style:none;cursor:pointer;padding:18px 0;font-weight:600;font-size:17px;letter-spacing:-.02em;display:flex;justify-content:space-between;gap:16px;align-items:center;min-height:44px}
.faq summary::-webkit-details-marker{display:none}.faq summary::after{content:"+";color:var(--tint);font-weight:400;font-size:24px;transition:transform .3s}
.faq details[open] summary::after{transform:rotate(45deg)}
.faq details p{color:var(--muted);padding:0 0 20px;max-width:34em}.faq details a{color:var(--ink)}
.calmfoot .ftry{color:var(--ink);font-weight:600}
.wncta{display:flex;justify-content:center;margin-top:clamp(36px,6vh,64px)}
.ctas.two{flex-wrap:nowrap;width:min(420px,100%);gap:10px}.ctas.two .btn{flex:1 1 0;padding:0 14px;white-space:nowrap}
.tryopts{display:flex;justify-content:center;align-items:center;gap:12px;margin:14px 0 0;font-size:14px}.tryopts a{color:var(--muted);text-decoration:none;padding:8px 4px;transition:color .25s}.tryopts a:hover,.tryopts a:focus-visible{color:var(--ink)}.tryopts span{color:var(--line2)}
.stk{display:none}
@media (max-width:760px){.stk{position:fixed;left:14px;right:14px;bottom:max(14px,env(safe-area-inset-bottom));z-index:40;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:56px;border-radius:999px;background:linear-gradient(180deg,#d8444a,#a8282e);color:#fff;font-weight:650;font-size:16px;text-decoration:none;box-shadow:0 10px 30px rgba(0,0,0,.45);transform:translateY(140%);transition:transform .3s ease;pointer-events:none}.stk small{font-size:11px;font-weight:500;opacity:.9}.stk.show{transform:none;pointer-events:auto}}
.l-get{display:none}html[data-live] .l-free{display:none}html[data-live] .l-get{display:inline}
html[data-live] .spotline{display:none}
.cd1 .spotline{margin:clamp(14px,2.4vh,22px) 0 0}
.liveword{display:none;font:600 clamp(48px,14vw,120px)/.94 var(--sans);letter-spacing:-.055em;color:var(--tint)}
html[data-live] .cd1 .cells,html[data-live] .cd1 .lbl{display:none}html[data-live] .liveword{display:block}
/* what's new: a calm feed, newest first */
.wn{max-width:1180px}
.wnh{margin-bottom:clamp(28px,6vh,64px)}
.wnh h1{margin-bottom:14px}
.wnsub{display:flex;align-items:center;gap:10px;margin:0;color:var(--muted);font-size:15px}
.wnsub .pd{width:7px;height:7px;border-radius:50%;background:var(--tint);animation:livedot 2.4s ease-out infinite;flex:none}
.wnl{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(16px,2.4vw,28px)}
.wnc{display:flex;flex-direction:column;border-radius:26px;background:var(--panel);box-shadow:inset 0 0 0 1px var(--line);overflow:hidden;transition:box-shadow .35s}
[data-theme=light] .wnc{background:var(--raise)}
.wnc:hover{box-shadow:inset 0 0 0 1.5px var(--tint)}
.wnc.big{grid-column:1/-1}
.wni{overflow:hidden;background:var(--raise2)}
.wni img{width:100%;height:auto;aspect-ratio:5/4;object-fit:cover;display:block;transition:transform .9s cubic-bezier(.2,.8,.2,1)}
.wnc:hover .wni img{transform:scale(1.03)}
.wnc.big{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr)}
.wnc.big .wni img{height:100%;aspect-ratio:auto;min-height:100%}
.wnt{padding:clamp(20px,3vw,36px)}
.wnt h2{font-size:clamp(24px,2.6vw,38px);line-height:1.02;letter-spacing:-.04em;margin-bottom:10px}
.wnc.big .wnt{display:flex;flex-direction:column;justify-content:center}
.wnc.big .wnt h2{font-size:clamp(28px,3.6vw,52px)}
.wnt p{color:var(--muted);font-size:clamp(16px,1.3vw,18px);max-width:28em}
.js .wnc{opacity:0;transform:translateY(22px);transition:opacity .8s ease,transform .8s cubic-bezier(.2,.8,.2,1),box-shadow .35s}
.js .wnc.in{opacity:1;transform:none}
@media (max-width:760px){.wnl{grid-template-columns:1fr}.wnc.big{display:flex}.wnc.big .wni img{aspect-ratio:5/4;height:auto}}
@media (prefers-reduced-motion:reduce){.js .wnc{opacity:1;transform:none}.wnsub .pd{animation:none}}
/* how it works: its own feel. A numbered path down the page, phones alternate sides, one slim red line fills as you scroll. */
.page[data-page=how]{position:relative;isolation:isolate}
.page[data-page=how]::before{content:"";position:absolute;inset:0;z-index:-1;background-image:radial-gradient(circle,var(--line2) 1px,transparent 1.4px);background-size:34px 34px;-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 14%,#000 86%,transparent 100%);mask-image:linear-gradient(to bottom,transparent 0,#000 14%,#000 86%,transparent 100%);opacity:.55}
.how h1{text-align:center;margin-inline:auto;max-width:11em}
.steps{position:relative;display:grid;gap:clamp(80px,16vh,190px);margin-top:clamp(56px,10vh,120px)}
.spine{position:absolute;left:50%;top:0;bottom:0;width:2px;transform:translateX(-50%);background:var(--line2);border-radius:2px}
.spine i{position:absolute;inset:0;background:var(--tint);border-radius:2px;transform:scaleY(var(--p,0));transform-origin:top}
.step{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:clamp(56px,10vw,170px);align-items:center}
.step.flip .txt{order:2}
.step::after{content:"";position:absolute;left:50%;top:50%;width:14px;height:14px;border-radius:50%;background:var(--bg);box-shadow:0 0 0 2px var(--line2);transform:translate(-50%,-50%);transition:background .5s,box-shadow .5s}
.step.on::after{background:var(--tint);box-shadow:0 0 0 2px var(--tint),0 0 0 8px color-mix(in srgb,var(--tint) 18%,transparent)}
.num{font:700 clamp(110px,15vw,230px)/.82 var(--num);font-stretch:118%;letter-spacing:-.06em;color:transparent;-webkit-text-stroke:1.5px var(--line2);margin:0 0 -.04em -.04em;transition:-webkit-text-stroke-color .6s}
.step.on .num{-webkit-text-stroke-color:var(--tint)}
.how .txt h2{font-size:clamp(28px,3.4vw,52px);line-height:1;letter-spacing:-.045em;max-width:9em;margin-bottom:14px}
.how .txt p{color:var(--muted);font-size:clamp(17px,1.4vw,20px);max-width:24em}
.how .shot{justify-self:center;--pw:min(270px,70vw);transition:opacity .9s ease,transform .9s cubic-bezier(.2,.8,.2,1)}
.how .vp{cursor:default}
.how .vp picture{position:absolute;inset:0;display:block}
.how .vp img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.js .how .shot{opacity:0;transform:translateY(34px)}
.js .how .step.on .shot{opacity:1;transform:none}
@media (max-width:900px){
.spine{left:12px;transform:none}
.step{grid-template-columns:1fr;row-gap:30px;padding-left:44px}
.step::after{left:12px;top:14px;transform:translate(-50%,0)}
.step.flip .txt{order:0}
.how h1{text-align:left;margin-inline:0}
.num{font-size:clamp(96px,28vw,150px)}
.how .shot{justify-self:start}
}
@media (prefers-reduced-motion:reduce){.js .how .shot{opacity:1;transform:none;transition:none}}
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
.calmfoot{display:flex;flex-direction:column;gap:12px}
.calmfoot .tools{display:flex;flex-wrap:wrap;gap:2px 22px;align-items:center}.calmfoot .tools>span{color:var(--ink);font-weight:600;margin-right:4px}
.calmfoot .frow{display:flex;flex-wrap:wrap;gap:6px 28px;align-items:center}
.calmfoot nav{display:flex;flex-wrap:wrap;gap:4px 22px}
.calmfoot a{display:inline-block;padding:6px 0}
.more{flex-basis:100%;font-size:14px}.more summary{cursor:pointer;color:var(--muted);padding:10px 0;width:fit-content}.more nav{margin-top:8px}
@media (max-width:900px){
.amb,.paths{grid-template-columns:1fr}
.path.main{grid-template-columns:1fr}.path .shot{max-width:240px;margin:6px auto 0}
.fhero{grid-template-columns:1fr}.ph-wrap{aspect-ratio:1/1.05;border-radius:4px 4px 4px 80px}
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
    function go(i){ i = Math.max(0, Math.min(n - 1, i)); cur = i; track.style.transform = "translateX(" + (-i * 100) + "%)"; if (list) list.style.setProperty("--i", i);
      tabs.forEach(function(t, j){ t.setAttribute("aria-selected", j === i ? "true" : "false"); t.tabIndex = j === i ? 0 : -1; }); panes.forEach(function(p, j){ p.classList.toggle("on", j === i); });
      [].forEach.call(track.children, function(c, j){ if (c.tagName === "VIDEO" && c.src){ if (j === i && !window.mvHeld) { var q = c.play(); if (q && q.catch) q.catch(function(){}); } else c.pause(); } }); }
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
  var stkUpd = function(){ var stk = document.getElementById("stk"); if (!stk) return; var h = document.querySelector(".page.on .ctas.two"); var appPg = /app/.test(location.hash) || /get-the-app/.test(location.pathname); var gone = h ? h.getBoundingClientRect().bottom < 0 : scrollY > 500; var on = gone && !appPg; stk.classList.toggle("show", on); stk.setAttribute("aria-hidden", on ? "false" : "true"); stk.tabIndex = on ? 0 : -1; };
  addEventListener("scroll", stkUpd, {passive: true}); addEventListener("hashchange", function(){ setTimeout(stkUpd, 50); }); addEventListener("load", stkUpd);
  var lo = document.querySelector(".bgv .lo"), bgv = document.querySelector(".bgv"), tick = false, btn = document.querySelector(".bgpause"), held = false;
  if (lo){
    // The clip always plays (muted, looping). Reduced motion only turns off the scroll drift; the pause button stops it.
    var denied = false, idx = -1, timer = null, d = lo.dataset;
    var play = function(v){ var p = v.play(); if (p && p.catch) p.catch(function(){ denied = true; ["pointerdown", "touchstart", "click", "keydown"].forEach(function(ev){ addEventListener(ev, function(){ if (!held) v.play(); }, {once: true, passive: true}); }); }); };
    // iPhone: start with the plain 360p file (every Safari takes it); other browsers start with the sharp 720p loop. Whatever stalls or errors, move to the next file.
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var list = (ios ? [d.safe, d.src, d.alt] : [d.src, d.alt, d.safe]).filter(function(x){ return x; });
    var viaBlob = function(v, url){ if (!window.fetch || !window.URL) return; fetch(url).then(function(r){ if (!r.ok) throw 0; return r.blob(); }).then(function(b){ v.src = URL.createObjectURL(new Blob([b], {type: /webm/.test(url) ? "video/webm" : "video/mp4"})); play(v); }).catch(function(){}); };
    var tryNext = function(){ clearTimeout(timer); idx++; if (idx >= list.length){ if (idx === list.length) viaBlob(lo, list[0]); return; } lo.src = list[idx]; play(lo); timer = setTimeout(function(){ if (!denied && !held && lo.currentTime < .3) tryNext(); }, 4500); };
    var begin = function(){ lo.muted = true; lo.defaultMuted = true; lo.setAttribute("muted", ""); lo.addEventListener("error", tryNext); lo.addEventListener("playing", function(){ clearTimeout(timer); }); tryNext();
      [].forEach.call(document.querySelectorAll("video.apploop"), function(v){ v.src = v.dataset.src; if (v.parentNode.firstElementChild === v && !window.mvHeld){ var q = v.play(); if (q && q.catch) q.catch(function(){}); } }); };
    if (document.readyState === "complete") setTimeout(begin, 200); else addEventListener("load", function(){ setTimeout(begin, 200); });
    lo.addEventListener("loadeddata", function(){ if (!held) play(lo); });
    document.addEventListener("visibilitychange", function(){ if (!document.hidden && !held && lo.src) play(lo); });
    if (btn) btn.addEventListener("click", function(){ held = !held; window.mvHeld = held; [].forEach.call(document.querySelectorAll("video.apploop"), function(v){ if (held) v.pause(); else if (v.parentNode.firstElementChild === v && v.src) v.play().catch(function(){}); }); if (held) lo.pause(); else if (lo.src) play(lo); btn.setAttribute("aria-pressed", held ? "true" : "false"); btn.setAttribute("aria-label", held ? "Play background video" : "Pause background video"); });
    if (!reduce) addEventListener("scroll", function(){ if (tick) return; tick = true; requestAnimationFrame(function(){ bgv.style.setProperty("--py", Math.min(scrollY, 900) * .2); tick = false; }); }, {passive: true});
  }
  (function(){ var tl = document.querySelector(".tl"); if (!tl) return; var items = [].slice.call(tl.children);
    function upd(){ if (!tl.offsetParent) return; var r = tl.getBoundingClientRect(), vh = innerHeight, p = Math.max(0, Math.min(1, (vh * .72 - r.top) / r.height)); tl.style.setProperty("--grow", reduce ? 1 : p);
      items.forEach(function(li){ var t = li.getBoundingClientRect().top; li.classList.toggle("on", reduce || t < vh * .72); }); }
    addEventListener("scroll", upd, {passive: true}); addEventListener("resize", upd); addEventListener("hashchange", function(){ setTimeout(upd, 60); }); upd(); })();
  (function(){ var st = document.querySelector(".steps"); if (!st) return; var items = [].slice.call(st.querySelectorAll(".step"));
    function upd(){ if (!st.offsetParent) return; var r = st.getBoundingClientRect(), vh = innerHeight, p = Math.max(0, Math.min(1, (vh * .62 - r.top) / r.height)); st.style.setProperty("--p", reduce ? 1 : p);
      items.forEach(function(li){ var b = li.getBoundingClientRect(); li.classList.toggle("on", reduce || b.top < vh * .72); }); }
    addEventListener("scroll", upd, {passive: true}); addEventListener("resize", upd); addEventListener("hashchange", function(){ setTimeout(upd, 60); }); upd(); })();
  // founding countdown, spots number, option switcher
  var TARGET = new Date("2027-01-01T00:00:00-05:00").getTime(), root = document.documentElement;
  var qs = new URLSearchParams(location.search), sim = qs.get("sim");
  function pad(n){ return n < 10 ? "0" + n : "" + n; }
  function cdTick(){ var now = sim === "live" ? TARGET + 1000 : Date.now(), diff = Math.max(0, TARGET - now);
    if (diff <= 0) root.setAttribute("data-live", ""); else root.removeAttribute("data-live");
    var d = Math.floor(diff / 864e5), h = Math.floor(diff % 864e5 / 36e5), m = Math.floor(diff % 36e5 / 6e4), s = Math.floor(diff % 6e4 / 1e3);
    [].forEach.call(document.querySelectorAll("[data-d]"), function(e){ e.textContent = d; }); [].forEach.call(document.querySelectorAll("[data-h]"), function(e){ e.textContent = pad(h); });
    [].forEach.call(document.querySelectorAll("[data-m]"), function(e){ e.textContent = pad(m); }); [].forEach.call(document.querySelectorAll("[data-s]"), function(e){ e.textContent = pad(s); });
    [].forEach.call(document.querySelectorAll("[data-compact]"), function(e){ e.textContent = (window.innerWidth <= 620 ? d + "d " + pad(h) + "h " + pad(m) + "m" : d + "d " + pad(h) + ":" + pad(m) + ":" + pad(s)); }); }
  cdTick(); setInterval(cdTick, 1000);
  function setLeft(n, m){ [].forEach.call(document.querySelectorAll("[data-left]"), function(e){ e.textContent = n; }); if (m) [].forEach.call(document.querySelectorAll("[data-members]"), function(e){ e.textContent = m; }); }
  setLeft(${SNAP.left});
  try { fetch("https://hybrid-api.hybridapp.workers.dev/api/founding").then(function(r){ return r.json(); }).then(function(j){ if (j && typeof j.left === "number") setLeft(j.left, j.members); }).catch(function(){}); } catch(e){}
  (function(){ var cards = [].slice.call(document.querySelectorAll(".wnc")); if (!cards.length) return;
    if (!("IntersectionObserver" in window) || reduce){ cards.forEach(function(c){ c.classList.add("in"); }); return; }
    var io = new IntersectionObserver(function(es){ es.forEach(function(e){ if (e.isIntersecting){ e.target.classList.add("in"); io.unobserve(e.target); } }); }, {rootMargin: "0px 0px -12% 0px"}); cards.forEach(function(c){ io.observe(c); }); })();
  var lastIn = ""; try { lastIn = sessionStorage.getItem("cta_in") || ""; } catch(e){}
  document.addEventListener("click", function(e){ var a = e.target.closest && e.target.closest("a[data-src]"); if (!a) return; var t = a.dataset.src;
    if (/^[#\/]/.test(a.getAttribute("href"))){ lastIn = t; try { sessionStorage.setItem("cta_in", t); } catch(x){} return; }
    if (a.dataset.web){ try { var u = new URL(a.href); u.searchParams.set("src", "home-calm-" + (t === "app-web" ? "app-web-after-" + (lastIn || "direct") : t)); a.href = u.toString(); } catch(x){} } });
  var SEO = ${JSON.stringify(SEO)}, ORIGIN = "${SITE_ORIGIN}";
  function setSeo(r){ var d = SEO[r] || SEO.home, url = ORIGIN + d.path;
    var set = function(sel, attr, val){ var el = document.querySelector(sel); if (el) el.setAttribute(attr, val); };
    set('meta[name="description"]', "content", d.desc); set('link[rel="canonical"]', "href", url); set('meta[property="og:title"]', "content", d.title); set('meta[property="og:description"]', "content", d.desc);
    set('meta[property="og:url"]', "content", url); set('meta[name="twitter:title"]', "content", d.title); set('meta[name="twitter:description"]', "content", d.desc); }
  var TITLES = {home: "Mileset", how: "How it works", "new": "What\u2019s new", ambassadors: "Ambassadors", founder: "Meet the founder", app: "Get the app"}, played = false;
  function route(){ var r = document.documentElement.dataset.route || (location.hash.replace(/^#\\/?/, "") || "home"); if (!TITLES[r]) r = "home";
    [].forEach.call(document.querySelectorAll(".page"), function(p){ p.classList.toggle("on", p.dataset.page === r); });
    [].forEach.call(document.querySelectorAll("#links a"), function(a){ if (a.dataset.r === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    if (r === "home" && !played){ played = true; var wk = document.querySelector(".wk"), hero = document.querySelector(".hero"); if (reduce){ wk.classList.add("done"); hero.classList.add("still"); } else { hero.classList.add("go"); wk.classList.add("go"); setTimeout(function(){ wk.classList.add("done"); }, 3600); } }
    setSeo(r); document.title = (document.documentElement.dataset.route ? "" : "PREVIEW ") + SEO[r].title; scrollTo(0, 0); }
  addEventListener("hashchange", route); route();
})();`;

const html = (assetPrefix, only = null, route = null) => { const SE = SEO[route || "home"]; return `<!DOCTYPE html>
<html lang="en"${route ? ` data-route="${route}"` : ""}>
<head>
<meta charset="utf-8">
<script>document.documentElement.classList.add("js")</script>
${themeInit}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${route ? '<meta name="robots" content="index, follow, max-image-preview:large">' : '<meta name="robots" content="noindex, nofollow">'}
<title>${route ? "" : "PREVIEW "}${SE.title}</title>
<meta name="description" content="${SE.desc}">
<link rel="canonical" href="${SITE_ORIGIN}${SE.path}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Mileset">
<meta property="og:title" content="${SE.title}"><meta property="og:description" content="${SE.desc}"><meta property="og:url" content="${SITE_ORIGIN}${SE.path}">
<meta property="og:image" content="${SITE_ORIGIN}/og-home.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${SE.title}"><meta name="twitter:description" content="${SE.desc}"><meta name="twitter:image" content="${SITE_ORIGIN}/og-home.jpg">
${LIVE_LD}
<link rel="preload" href="${assetPrefix}fonts/instrument-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="hero-poster.webp" as="image" fetchpriority="high">
<style>
${base.replaceAll("url(/fonts/", "url(" + assetPrefix + "fonts/")}
${css}
</style>
</head>
<body>
${header.replace('src="mark-96.png"', 'src="' + assetPrefix + 'mark-96.png"')}
<main id="top">
${Object.entries(pages).filter(([k]) => !only || only.includes(k)).map(([k, v]) => `<div class="page" data-page="${k}">${v}</div>`).join("\n")}
<script>(function(){ var h = location.hash.replace(/^#\\/?/, ""); if (!h || h === "home"){ var pg = document.querySelector(".page[data-page=home]"); if (pg){ pg.classList.add("on"); var hero = pg.querySelector(".hero"); if (hero) hero.classList.add("go"); } } })();</script>
</main>
${foot}
<script>
${themeJs}
</script>
<script>
${js}
${navJs}
</script>
<a class="stk" id="stk" href="#/app" data-src="sticky" aria-hidden="true" tabindex="-1"><span class="l-free">Try Mileset free</span><span class="l-get">Get the app</span><small class="l-free">Join now, never pay</small></a>
</body>
</html>
`; };
// repo copy: assets by relative path. standalone copy: every asset inlined.
const rel = "../../../home/";
let repo = html(rel).replace(/(src=")((?!https?:|data:)[^"]+\.(?:webp|png))"/g, (m, a, f) => a + (f.startsWith("..") || f.startsWith("assets/") ? f : rel + f) + '"').replace(/srcset="([^"]+\.webp)"/g, (m, f) => `srcset="${rel}${f}"`);
fs.writeFileSync(path.join(here, "look-5.html"), repo);
const mime = {".webp": "image/webp", ".webm": "video/webm", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".mp4": "video/mp4"};
const inl = f => `data:${mime[path.extname(f)]};base64,${fs.readFileSync(f).toString("base64")}`;
let sa = repo.replace(/src="(assets\/[^"]+)"/g, (m, r) => 'src="' + inl(path.resolve(here, r)) + '"').replace(/(src="|srcset="|url\()((?:\.\.\/)+home\/[^")]+)/g, (m, a, r) => a + inl(path.resolve(here, r)));
sa = sa.replace(' data-safe="hero-marathon.mp4"', "");
sa = sa.replace('data-src="hero-loop.mp4" data-alt="hero-loop.webm"', 'data-src="' + inl(path.join(here, "hero-loop.mp4")) + '" data-alt="' + inl(path.join(here, "hero-loop.webm")) + '"');
sa = sa.replace(/<link rel="preload" href="[^"]*fonts\/[^"]*"[^>]*>/g, "");
sa = sa.replace('data-src="app-loop.webm"', 'data-src="' + inl(path.join(here, "app-loop.webm")) + '"').replace(/poster="(app-loop-poster|hero-poster)\.webp"/g, (m, n) => 'poster="' + inl(path.join(here, n + ".webp")) + '"').replace('<link rel="preload" href="hero-poster.webp" as="image" fetchpriority="high">', "").replace('data-src="hero-loop.webm"', 'data-src="' + inl(path.join(here, "hero-loop.webm")) + '"');
if (hasPhoto) sa = sa.replace('src="founder.jpg"', 'src="' + inl(path.join(here, "founder.jpg")) + '"');
if (/(?:\.\.\/)+home\//.test(sa)) throw new Error("a relative asset is left in the standalone copy");
fs.writeFileSync(path.join(here, "look-5-standalone.html"), sa);
console.log("wrote look-5.html and look-5-standalone.html", (sa.length / 1e6).toFixed(2) + " MB", hasPhoto ? "(with founder photo)" : "(founder.jpg missing: placeholder)");

// ---- real, indexable pages: one HTML file per address, only that page's content, real links, indexable head
const PATHS = {home: "/", how: "/how-it-works", "new": "/whats-new", founder: "/founder", ambassadors: "/ambassadors", app: "/get-the-app"};
const fixAssets = (h, p) => h.replace(/(src=")((?!https?:|data:|\/)[^"]+\.(?:webp|png))"/g, (m, a, f) => a + p + (f.startsWith("assets/") ? f.slice(7) : f) + '"').replace(/srcset="([^"]+\.webp)"/g, (m, f) => `srcset="${p}${f}"`)
  .replace(/(data-src|poster|href)="(hero-[a-z0-9-]+\.(?:mp4|webp|webm)|app-loop[a-z-]*\.(?:webm|webp))"/g, '$1="/$2"').replace(/src="founder\.jpg"/, 'src="/founder.jpg"');
const outDir = path.join(here, "static"); fs.rmSync(outDir, {recursive: true, force: true});
for (const r of Object.keys(PATHS)) {
  let h = fixAssets(html("/", [r], r), "/").replace(/href="#\/([a-z]*)"/g, (m, k) => `href="${PATHS[k || "home"] || "/"}"`);
  const file = path.join(outDir, PATHS[r] === "/" ? "index.html" : PATHS[r].slice(1) + "/index.html"); fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, h);
}
fs.writeFileSync(path.join(outDir, "sitemap-additions.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.entries(PATHS).filter(([k]) => k !== "home").map(([k, p]) => `  <url><loc>${SITE_ORIGIN}${p}</loc><changefreq>${k === "new" ? "weekly" : "monthly"}</changefreq></url>`).join("\n")}\n</urlset>\n`);
fs.writeFileSync(path.join(outDir, "seo.json"), JSON.stringify(Object.fromEntries(Object.entries(SEO).map(([k, v]) => [k, {url: SITE_ORIGIN + v.path, title: v.title, description: v.desc}])), null, 2));
console.log("wrote static/ (one real page per address):", Object.values(PATHS).join(" "));
