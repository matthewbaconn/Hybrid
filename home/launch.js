/* What the website says from launch day on. Nothing here runs, or is even downloaded, before Jan 1, 2027 (New York time). Three parts:
   1. BY DATE, on its own: from Jan 1, 2027 00:00 New York time, when the offer closes, no page shows the lifetime offer any more
      (Matthew, Dec 21, 2026). Only the advertising goes: members who have a spot keep it, and the terms and support pages still say so.
   2. ALSO BY DATE: the homepage says what Mileset is in one sentence and shows Free and Pro prices (Boss, Dec 24: "switch it anyway", with
      or without Apple's approval). Its buttons keep going to the web app and the iPhone beta; nothing points to the App Store.
   3. THE APP STORE SWAP of the homepage and /get-the-app, from Jan 1. The headline stays "Start anywhere. Train for
      anything." (Dec 30, 2026: Boss's Dec 21 headline is newer than the App Store wording approved Dec 10). It needs three
      things: the real address in APP_STORE, ON set to true, and the date. To switch it off, set ON to false and APP_STORE to "" (and
      APP_STORE_URL in index.html to "").
   Preview on localhost only: ?launch=jan1 (parts 1 and 2) or ?launch=1 (all three).
   Tests: tests/launch_swap.mjs.
   The homepage and /get-the-app load this just before they are first shown, so nobody sees the old words flash by; other pages load it last.
   Prices and the free plan's list are the app's own (index.html, terms, support): change them there and here together. */
(function(){
  var ON = true;
  var APP_STORE = "https://apps.apple.com/us/app/mileset-training-nutrition/id6845660114";                                     // e.g. https://apps.apple.com/us/app/mileset/id0000000000
  var START = Date.parse("2027-01-01T05:00:00Z");
  var pv = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? (/[?&]launch=(1|jan1)\b/.exec(location.search) || [])[1] : "";
  if (!pv && Date.now() < START) return;
  var real = /^https:\/\/apps\.apple\.com\/[a-z]{2}\/app\/[^\/]+\/id\d{6,}$/.test(APP_STORE), swap = pv === "1" || (!pv && ON && real);
  var d = document, $ = function(q, r){ return (r || d).querySelector(q); };
  var ready = function(f){ if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", f); else f(); };
  var FREE = "Training plans, food targets that rise on training days, manual workouts, Strava, one more connected device, 1 daily meal photo estimate and 3 coach questions a week.";
  var FAQ = "There's a free plan: training plans, food targets that rise on training days, manual workouts, Strava, one more connected device, 1 daily meal photo estimate and 3 coach questions a week. Mileset Pro is $12.99 a month or $79.99 a year, with 7 days free.";

  /* ---- 1. by date ---- */
  var WORDS = [
    ["Join before January 1 and it's free for life.", "Free to start."],   // homepage and /get-the-app
    [", free for life if you join before January 1", ", free to start"],
    ["Yes. Join before January 1, 2027 and it's free for life, including anything paid we add later.", FAQ],
    ["Everyone who joins before January 1, 2027 gets Mileset free for life, including paid features.", "Mileset has a free plan. Mileset Pro is $12.99 a month or $79.99 a year with 7 days free."],
    ["Join by December 31", "Your plan"],
    ["Free for life", "Free to start"],
    ["Join now, never pay", "Free to start"], ["Try the beta", "Get the app"],
    // WHOOP and Oura let only a few members connect until they approve Mileset for more: homepage step 1 and the /get-the-app answer
    ["Apple Watch, Garmin, WHOOP, Oura and more sync your workouts, sleep and recovery.", "Apple Watch and Garmin sync your workouts, sleep and recovery. WHOOP, Oura and Strava connect too, but their spots are limited right now."],
    ["Garmin, Apple Health, WHOOP and Oura connect right away", "Garmin and Apple Health connect right away"],
    ["Strava spots are limited right now (join the waitlist in one tap).", "WHOOP, Oura and Strava spots are limited right now, and Strava has a waitlist you join in one tap."]
  ];
  var say = function(t){ WORDS.forEach(function(w){ if (t.indexOf(w[0]) >= 0) t = t.split(w[0]).join(w[1]); }); return t; };
  function dropOffer(){
    var w = d.createTreeWalker(d.documentElement, NodeFilter.SHOW_TEXT), n, t;
    while ((n = w.nextNode())){ var tag = n.parentNode.nodeName; if (tag === "STYLE" || (tag === "SCRIPT" && n.parentNode.type !== "application/ld+json")) continue;
      t = say(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t; }
    [].forEach.call(d.querySelectorAll("meta[content]"), function(m){ t = say(m.content); if (t !== m.content) m.content = t; });
    var cd = $(".hero .cd1"); if (cd) cd.remove();   // homepage: the countdown to Jan 1 is over
  }
  /* From the same moment: a small "Pro" label after what only Mileset Pro has (Boss, Dec 22, 2026: "Yes, add the labels"). Nothing that is
     free gets one: plans, readiness, food logging, food targets that rise on training days (Boss, Dec 24: "Free for everyone"), race
     fueling, clubs and the safety rules stay bare. Tests: tests/launch_swap.mjs. */
  var PRO = [/Meal prep plans with a grocery list/i, /next 7 days of workouts go to your watch/i];
  function proLabels(){
    if (!d.body) return;
    if (!$("#ptag-css")){ var c = d.createElement("style"); c.id = "ptag-css";
      c.textContent = ".ptag{display:inline-block;margin-left:.5em;padding:0 8px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--line);font:600 12px/20px var(--sans,var(--f-body,sans-serif));font-style:normal;letter-spacing:0;color:var(--muted);vertical-align:middle;white-space:nowrap}"; d.head.appendChild(c); }
    var w = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT), n, hits = [];
    while ((n = w.nextNode())){ var e = n.parentNode; if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|A|BUTTON|SUMMARY)$/.test(e.nodeName) || e.closest(".ptag,nav,footer,svg") || (e.closest("h1"))) continue;
      for (var i = 0; i < PRO.length; i++){ var m = PRO[i].exec(n.nodeValue); if (!m) continue;
        var at = m.index + m[0].length; if (/^[.](\s|$)/.test(n.nodeValue.slice(at))) at++;   // after the full stop, not before it
        hits.push([n, at]); break; } }
    hits.forEach(function(h){ if (h[0].nextSibling && h[0].nextSibling.className === "ptag") return;
      var t = d.createElement("i"); t.className = "ptag"; t.textContent = " Pro"; var rest = h[0].splitText(h[1]), box = rest.parentNode;
      if (/flex|grid/.test(getComputedStyle(box).display)){ var g = d.createElement("span"); box.insertBefore(g, h[0]); g.appendChild(h[0]); g.appendChild(rest); box = g; }   // a list row lays its parts side by side: keep the sentence in one piece
      box.insertBefore(t, rest);
      var k = /\S+$/.exec(h[0].nodeValue), q = /^[,.;:]/.exec(rest.nodeValue), keep = d.createElement("span"); keep.style.whiteSpace = "nowrap";   // the last word, the label and its comma stay on one line
      if (k){ box.insertBefore(keep, t); keep.appendChild(h[0].splitText(k.index)); keep.appendChild(t); if (q){ var after = rest.splitText(1); keep.appendChild(rest); box.insertBefore(after, keep.nextSibling); } } });
  }
  dropOffer(); ready(function(){ dropOffer(); proLabels(); });
  /* ---- 2. by date: what Mileset is and what it costs ---- */
  var make = function(html){ var t = d.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };
  if ($(".page[data-page=home] .hero")){
    var st = d.createElement("style");
    st.textContent =
      ".how3 .what{max-width:26em;margin:0 auto clamp(40px,7vh,76px);text-align:center;color:var(--muted);font-size:clamp(17px,1.5vw,21px)}.how3 h2.tight{margin-bottom:18px}" +
      ".price{padding:clamp(56px,10vh,120px) var(--g)}.price .in{max-width:900px;margin:0 auto}" +
      ".price h2{font-size:clamp(32px,4.2vw,60px);letter-spacing:-.045em;text-align:center;margin-bottom:clamp(28px,5vh,52px)}" +
      ".price .two{display:grid;grid-template-columns:1fr 1fr;gap:16px}" +
      ".price .pc{padding:clamp(22px,2.8vw,34px);border-radius:26px;background:var(--panel);box-shadow:inset 0 0 0 1px var(--line)}[data-theme=light] .price .pc{background:var(--raise)}" +
      ".price h3{margin-bottom:14px}.price .amt{font:500 clamp(30px,3.2vw,42px)/1.1 var(--num);letter-spacing:-.03em;font-variant-numeric:tabular-nums}.price .amt small{font:400 17px/1.4 var(--sans);letter-spacing:0;color:var(--muted)}" +
      ".price .pc p:not(.amt){margin-top:12px;color:var(--muted);font-size:17px}" +
      "@media (max-width:700px){.price .two{grid-template-columns:1fr}}";
    d.head.appendChild(st);
    // one plain sentence that says what Mileset is, right under the first screen
    var h = $("#how3-h"); h.classList.add("tight"); h.insertAdjacentElement("afterend", make('<p class="what">Mileset is one app for your training plan, strength work and food tracking.</p>'));
    $(".final").insertAdjacentElement("beforebegin", make('<section class="price" id="pricing" aria-labelledby="price-h"><div class="in"><h2 id="price-h">Pricing</h2><div class="two">' +
      '<div class="pc"><h3>Free</h3><p class="amt">$0</p><p>' + FREE + '</p></div>' +
      '<div class="pc"><h3>Mileset Pro</h3><p class="amt">$12.99 <small>a month</small></p><p>Or $79.99 a year (save 48%). 7 days free.</p><p>Eases your workout when recovery is low, moves missed days, and sends workouts to your watch.</p></div></div></div></section>'));
  }
  // what search engines read: the real prices
  var graph = function(f){ [].forEach.call(d.querySelectorAll('script[type="application/ld+json"]'), function(s){ try {
    var j = JSON.parse(s.textContent); (j["@graph"] || [j]).forEach(f); s.textContent = JSON.stringify(j); } catch(e){} }); };
  graph(function(n){ if (n["@type"] === "SoftwareApplication") n.offers = [["Free", "0"], ["Mileset Pro, monthly", "12.99"], ["Mileset Pro, yearly", "79.99"]].map(function(o){ return {"@type": "Offer", name: o[0], price: o[1], priceCurrency: "USD"}; }); });
  /* Launch night (Dec 31, 2026), by date too. The free plan holds every week up to race day (changing sets and reps and HYROX simulations are
     Pro, plan.js PRO_PLAN), so this never says "the full plan". tests/launch_night.mjs */
  var PLAN_FREE = "Your plan is free, every week to race day. Pro is optional.", home = $(".page[data-page=home]"), app = $(".page[data-page=app]");
  var ls = d.createElement("style");
  ls.textContent = ".lfree,.lnote{max-width:27em;margin:18px auto 0;color:var(--muted);font-size:15px;line-height:1.45;text-align:center;text-wrap:balance}.lfree + .lnote{margin-top:8px}.lold{display:none}html.oldapp .lold{display:block}.lnote b{color:var(--ink);font-weight:600}" +
    ".page[data-page=app] .inner>.lfree{max-width:none;margin:-12px 0 clamp(24px,4vh,40px);text-align:left;font-size:17px}.path .lnote{margin:0;text-align:left;font-size:15px}.how3-press{margin-top:26px;text-align:center}.how3-press a{color:var(--ink);display:inline-block;padding:10px 0}";
  d.head.appendChild(ls);
  if (home){
    [].forEach.call(d.querySelectorAll(".how3-apps li"), function(li){ if (/^(WHOOP|Oura)$/.test($("b", li).textContent)){ var sp = $("span", li); sp.textContent += ". Spots are limited right now"; } });
    $(".how3-apps").insertAdjacentElement("afterend", make('<p class="how3-press"><a href="https://sustainhealth.fit/lifestyle/mileset-app/" target="_blank" rel="noopener">Read about us in Sustain Health Magazine</a></p>'));
    $(".how3-item h3").textContent = "Connect your watch, if you have one";
    $(".hero .ctas").insertAdjacentElement("afterend", make('<p class="lfree">' + PLAN_FREE + '</p>'));
  }
  if (app){
    $("h1", app).insertAdjacentElement("afterend", make('<p class="lfree">' + PLAN_FREE + '</p>'));
    // the first three questions, the same words on the page and for search engines. Facts: terms, support and index.html
    var QA = [["Is Mileset free?", "Yes. The free plan has every week of your plan to race day, food targets that rise on training days, food and workout logging by hand, barcode scanning, Strava, one more connected device, 1 meal photo estimate a day, 3 coach questions a week and your last 30 days of history. Mileset Pro is optional: $12.99 a month or $79.99 a year."],
      ["What does Pro add?", "Up to 30 meal photo estimates and 40 coach questions a day, every connected device, workouts sent to your watch, a plan that adjusts itself, sets and reps that change through your plan, HYROX race simulations, race-week carb targets, meal prep plans, race search and a longer history. New subscribers get 7 days free."],
      ["How do I cancel?", "If you subscribed in the iPhone app, open iPhone Settings, tap your name, then Subscriptions, then Mileset. If you subscribed on the web, open Settings in Mileset and tap Manage subscription. Cancel at least 24 hours before your trial or period ends and you won't be charged again. You keep Pro until then, and the free plan after."]];
    var first = $(".faq details", app); $("p", first).textContent = QA[0][1];
    first.insertAdjacentElement("afterend", make("<details><summary>" + QA[2][0] + "</summary><p>" + QA[2][1] + "</p></details>")); first.insertAdjacentElement("afterend", make("<details><summary>" + QA[1][0] + "</summary><p>" + QA[1][1] + "</p></details>"));
    [].forEach.call(d.querySelectorAll('script[type="application/ld+json"]'), function(s){ try { var j = JSON.parse(s.textContent); if (j["@type"] !== "FAQPage") return;
      j.mainEntity.splice.apply(j.mainEntity, [0, 1].concat(QA.map(function(q){ return {"@type": "Question", name: q[0], acceptedAnswer: {"@type": "Answer", text: q[1]}}; }))); s.textContent = JSON.stringify(j); } catch(e){} });
  }
  if (!swap) return;

  /* ---- 3. the App Store swap ---- */
  var STORE = real ? APP_STORE : "https://apps.apple.com/";
  var text = function(q, t){ var x = $(q); if (x) x.textContent = t; return x; };
  var badge = function(src){ return '<a class="asb" href="' + STORE + '" data-src="' + src + '"><img src="/app-store-badge.svg" alt="Download on the App Store" width="162" height="54"></a>'; };

  var css = d.createElement("style");
  css.textContent =
    ".asb{display:inline-flex;border-radius:9px}.asb img{height:54px;width:auto}" +
    ".hero .ctas .btn.quiet,.final .ctas .btn.quiet{flex:0 0 auto}";

  // any page that still talks about the beta (the HYROX plan page's answer and what search engines read of it)
  WORDS.push(["there's an iPhone beta", "there's an iPhone app"]); dropOffer(); ready(dropOffer);

  // homepage: first screen
  var hero = $(".page[data-page=home] .hero");
  if (hero){
    d.head.appendChild(css);
    var lead = $(".lead", hero); lead.textContent = lead.textContent.trim() + " Now on iPhone.";   // the headline and the line under it stay as they are
    var web = $(".tryopts a[data-web]", hero), ctas = $(".ctas", hero);
    ctas.textContent = ""; ctas.appendChild(make(badge("hero-appstore")));
    web.className = "btn quiet"; web.textContent = "Try it in your browser"; ctas.appendChild(web);   // the same link, so its tracking tag stays
    [".tryopts", ".spots", ".proof"].forEach(function(q){ var x = $(q, hero); if (x) x.remove(); });
    var fc = $(".final .ctas"); fc.textContent = ""; fc.appendChild(make(badge("final-appstore")));
  }
  ready(function(){ text("#stk", "Get the app"); });   // the phone button at the bottom comes after this script in the page

  // /get-the-app: the iPhone card opens the App Store instead of the TestFlight beta
  var ip = $('.path.main[data-src="app-iphone"]');
  if (ip){
    ip.href = STORE; ip.dataset.src = "app-appstore"; ip.removeAttribute("target");
    text(".path.main p", "Download Mileset from the App Store. Apple Health connects natively in the app."); text(".path.main .go-l", "Open the App Store");
    ready(function(){   // after the page's own router has set them
      var T = "Get Mileset: iPhone app and web app", D = "Download Mileset on the App Store or use it in your browser. One app for your training plan, strength work and food tracking.";
      d.title = T; ['meta[property="og:title"]', 'meta[name="twitter:title"]'].forEach(function(q){ $(q).content = T; });
      ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]'].forEach(function(q){ $(q).content = D; });
    });
  }

  // what search engines read: iPhone and web, and the App Store address
  graph(function(n){
    if (n["@type"] === "SoftwareApplication"){ n.operatingSystem = "iOS, Web"; n.downloadUrl = STORE; n.sameAs = [STORE]; }
    if (n["@type"] === "WebPage" && ip) n.name = "Get Mileset: iPhone app and web app";
  });
  /* While the App Store still has 1.0, it shows the old icon beside this site's new one: say what to look for. The line shows only when our
     server, which asks Apple, answers so (class "oldapp", /api/founding?store=1). It goes by itself once 1.1 is out (Boss, Dec 31, 2026). */
  var LOOK = '<p class="lnote lold">Look for <b>Mileset Training &amp; Nutrition</b>. Its new icon and look arrive as a free update.</p>';
  if (hero) $(".ctas", hero).nextElementSibling.insertAdjacentElement("afterend", make(LOOK));
  if (ip) $(".t", ip).appendChild(make(LOOK));
  d.documentElement.setAttribute("data-launched", "");
})();
