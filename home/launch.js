/* The Jan 1 App Store launch swap (wording approved Dec 10, 2026). SWITCHED OFF.
   To switch it on once Apple has approved the app: put the real App Store address in APP_STORE and set ON to true, in one PR.
   Nothing changes until all three are true: ON, a real apps.apple.com/.../id123 address, and Jan 1, 2027 00:00 New York time.
   Before Jan 1 the pages don't even download this file. A preview works on localhost only: ?launch=1 (tests/launch_swap.mjs).
   Used by the homepage and /get-the-app, just before the page is first shown, so nobody sees the old words flash by.
   Prices and the free plan's list are the app's own (index.html, terms): change them there and here together. */
(function(){
  var ON = false;
  var APP_STORE = "";                                     // e.g. https://apps.apple.com/us/app/mileset/id0000000000
  var START = Date.parse("2027-01-01T05:00:00Z");
  var preview = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]launch=1\b/.test(location.search);
  var real = /^https:\/\/apps\.apple\.com\/[a-z]{2}\/app\/[^\/]+\/id\d{6,}$/.test(APP_STORE);
  if (!preview && !(ON && real && Date.now() >= START)) return;
  var STORE = real ? APP_STORE : "https://apps.apple.com/";
  var FREE = "Training plans, manual workouts, one connected device, 1 daily meal photo estimate and 3 coach questions a week.";
  var d = document, $ = function(q, r){ return (r || d).querySelector(q); };
  var text = function(q, t){ var x = $(q); if (x) x.textContent = t; return x; };
  var make = function(html){ var t = d.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };
  var badge = function(src){ return '<a class="asb" href="' + STORE + '" data-src="' + src + '"><img src="/app-store-badge.svg" alt="Download on the App Store" width="162" height="54"></a>'; };

  var css = d.createElement("style");
  css.textContent =
    ".asb{display:inline-flex;border-radius:9px}.asb img{height:54px;width:auto}" +
    ".hero .ctas .btn.quiet,.final .ctas .btn.quiet{flex:0 0 auto}" +
    ".how3 .what{max-width:26em;margin:0 auto clamp(40px,7vh,76px);text-align:center;color:var(--muted);font-size:clamp(17px,1.5vw,21px)}.how3 h2.tight{margin-bottom:18px}" +
    ".price{padding:clamp(56px,10vh,120px) var(--g)}.price .in{max-width:900px;margin:0 auto}" +
    ".price h2{font-size:clamp(32px,4.2vw,60px);letter-spacing:-.045em;text-align:center;margin-bottom:clamp(28px,5vh,52px)}" +
    ".price .two{display:grid;grid-template-columns:1fr 1fr;gap:16px}" +
    ".price .pc{padding:clamp(22px,2.8vw,34px);border-radius:26px;background:var(--panel);box-shadow:inset 0 0 0 1px var(--line)}[data-theme=light] .price .pc{background:var(--raise)}" +
    ".price h3{margin-bottom:14px}.price .amt{font:500 clamp(30px,3.2vw,42px)/1.1 var(--num);letter-spacing:-.03em;font-variant-numeric:tabular-nums}.price .amt small{font:400 17px/1.4 var(--sans);letter-spacing:0;color:var(--muted)}" +
    ".price .pc p:not(.amt){margin-top:12px;color:var(--muted);font-size:17px}" +
    ".price .fm{margin:24px auto 0;max-width:34em;text-align:center;color:var(--muted);font-size:15px}" +
    "@media (max-width:700px){.price .two{grid-template-columns:1fr}}";
  d.head.appendChild(css);

  // homepage: first screen
  var hero = $(".page[data-page=home] .hero");
  if (hero){
    text(".ln.a > span", "One plan for running,"); text(".ln.b > span", "lifting and food.");
    text(".hero .lead", "AI coaching for running, HYROX and triathlon, with meal photos turned into macros. Now on iPhone.");
    var web = $(".tryopts a[data-web]", hero), ctas = $(".ctas", hero);
    ctas.textContent = ""; ctas.appendChild(make(badge("hero-appstore")));
    web.className = "btn quiet"; web.textContent = "Try it in your browser"; ctas.appendChild(web);   // the same link, so its tracking tag stays
    [".tryopts", ".spots", ".proof"].forEach(function(q){ var x = $(q, hero); if (x) x.remove(); });
    // one plain sentence that says what Mileset is, right under the first screen
    var h = $("#how3-h"); h.classList.add("tight"); h.insertAdjacentElement("afterend", make('<p class="what">Mileset is one app for your training plan, strength work and food tracking.</p>'));
    $(".final").insertAdjacentElement("beforebegin", make('<section class="price" id="pricing" aria-labelledby="price-h"><div class="in"><h2 id="price-h">Pricing</h2><div class="two">' +
      '<div class="pc"><h3>Free</h3><p class="amt">$0</p><p>' + FREE + '</p></div>' +
      '<div class="pc"><h3>Mileset Pro</h3><p class="amt">$12.99 <small>a month</small></p><p>Or $79.99 a year (save 48%). 7 days free.</p></div></div>' +
      '<p class="fm">Founding members: everything free for life. That\'s the first 100 qualifying members who joined before January 1.</p></div></section>'));
    var fc = $(".final .ctas"); fc.textContent = ""; fc.appendChild(make(badge("final-appstore")));
  }
  var stk = function(){ text("#stk", "Get the app"); };   // the phone button at the bottom comes after this script in the page
  d.addEventListener("DOMContentLoaded", stk);

  // /get-the-app: the iPhone card opens the App Store instead of the TestFlight beta
  var FAQ = "There's a free plan: training plans, manual workouts, one connected device, 1 daily meal photo estimate and 3 coach questions a week. Mileset Pro is $12.99 a month or $79.99 a year, with 7 days free. The first 100 qualifying members who joined before January 1 have everything free for life.";
  var ip = $('.path.main[data-src="app-iphone"]');
  if (ip){
    ip.href = STORE; ip.dataset.src = "app-appstore"; ip.removeAttribute("target");
    text(".path.main p", "Download Mileset from the App Store. Apple Health connects natively in the app."); text(".path.main .go-l", "Open the App Store");
    [].forEach.call(d.querySelectorAll(".faq details"), function(x){ if ($("summary", x).textContent === "Is Mileset free?") $("p", x).textContent = FAQ; });
    d.addEventListener("DOMContentLoaded", function(){   // after the page's own router has set them
      var T = "Get Mileset: iPhone app and web app", D = "Download Mileset on the App Store or use it in your browser. One app for your training plan, strength work and food tracking.";
      d.title = T; ['meta[property="og:title"]', 'meta[name="twitter:title"]'].forEach(function(q){ $(q).content = T; });
      ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]'].forEach(function(q){ $(q).content = D; });
    });
  }

  // what search engines read: iPhone and web, the App Store address and the real prices
  [].forEach.call(d.querySelectorAll('script[type="application/ld+json"]'), function(s){ try {
    var j = JSON.parse(s.textContent);
    (j["@graph"] || [j]).forEach(function(n){
      if (n["@type"] === "SoftwareApplication"){
        n.operatingSystem = "iOS, Web"; n.downloadUrl = STORE; n.sameAs = [STORE];
        n.offers = [["Free", "0"], ["Mileset Pro, monthly", "12.99"], ["Mileset Pro, yearly", "79.99"]].map(function(o){ return {"@type": "Offer", name: o[0], price: o[1], priceCurrency: "USD"}; });
      }
      if (n["@type"] === "WebPage" && ip) n.name = "Get Mileset: iPhone app and web app";
      if (n["@type"] === "FAQPage") n.mainEntity.forEach(function(q){ if (q.name === "Is Mileset free?") q.acceptedAnswer.text = FAQ; });
    });
    s.textContent = JSON.stringify(j);
  } catch(e){} });
  d.documentElement.setAttribute("data-launched", "");
})();
