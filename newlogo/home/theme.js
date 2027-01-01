/* Light, dark or system look for every page on milesetapp.com (Matthew, Dec 6, 2026: Option A, a three-way pill with a sun,
   a moon and a half circle; on the homepage it sits right after the top tabs, and on a phone it is the last row of the menu,
   "Theme  Light | Dark | System").
   - Each page's <head> starts with a tiny inline script that sets html[data-theme] to light or dark before the first paint,
     so the page never flashes the other look. The page colours are keyed on html[data-theme] (site.css and the pages that
     carry their own colours).
   - This file draws the switch into every <div class="tsw" data-tsw>, keeps the choice on this device under "hy-theme"
     (system, light or dark; the same key the app uses), follows the phone or laptop live while on System, and makes the
     light screenshot twins (<source media="(prefers-color-scheme: light)">) and the browser bar colour follow the choice.
   - Its styles live here too, not in site.css: the homepage doesn't load site.css (its first view needs no extra request),
     and a visitor without JavaScript keeps today's header with no switch that can't work. Colours are the site's own:
     dark #0A0B0F / #1A1A1C / #F5F6FA, light #F6F2EB / #FFFFFF / #1B1B1F. */
(function(){
  var K = "hy-theme", d = document.documentElement, mq = window.matchMedia ? matchMedia("(prefers-color-scheme: light)") : null;
  var NAME = {light: "Light", dark: "Dark", system: "System"}, ORDER = ["light", "dark", "system"];
  var SVG = '<svg viewBox="0 0 24 24" aria-hidden="true">';
  var ICON = {
    light: SVG + '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>',
    dark: SVG + '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    system: SVG + '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5z" fill="currentColor" stroke="none"/></svg>'
  };
  var VH = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap";
  var css =
    ".tsw{--tb:#1A1A1C;--tl:rgba(255,255,255,.12);--tm:#8E8E93;--ti:#F5F6FA;--tg:#0A0B0F;display:flex;align-items:center;position:relative;font:500 15px/1 \"Instrument Sans\",system-ui,-apple-system,\"Segoe UI\",sans-serif}" +
    "[data-theme=light] .tsw{--tb:#FFFFFF;--tl:rgba(0,0,0,.12);--tm:#5E5E63;--ti:#1B1B1F;--tg:#F6F2EB}" +
    ".tsw svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}" +
    ".tsw-h{display:none;color:var(--tm)}" +
    ".tsw .seg3{display:flex;gap:2px;padding:3px;border-radius:999px;background:var(--tb);box-shadow:inset 0 0 0 1px var(--tl)}" +
    ".tsw .seg3 button{display:grid;place-items:center;width:34px;height:30px;margin:0;padding:0;border:0;border-radius:999px;background:none;color:var(--tm);font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background-color .15s,color .15s}" +
    ".tsw .seg3 button:hover{color:var(--ti)}" +
    ".tsw .seg3 button[aria-checked=true]{background-color:var(--ti);color:var(--tg)}" +
    ".tsw .seg3 button:focus-visible{outline:2px solid #F04E53;outline-offset:2px}" +
    ".tsw .seg3 span{" + VH + "}" +
    /* phones: every choice is a 44px target; the filled circle sits inside it */
    "@media (max-width:560px),(pointer:coarse){.tsw .seg3{gap:0;padding:0}.tsw .seg3 button{width:44px;height:44px;padding:5px;background-clip:content-box}}" +
    /* homepage: right after the section tabs, a thin rule before it; on a phone, the last row of the open menu */
    ".links .tsw{margin-left:16px}.links .tsw::before{content:\"\";position:absolute;left:-10px;top:50%;width:1px;height:22px;margin-top:-11px;background:var(--tl)}" +
    "@media (max-width:860px){.links .tsw{flex-wrap:wrap;justify-content:space-between;gap:10px 12px;margin:12px 0 0}.links .tsw::before{display:none}" +
    ".links .tsw-h{display:block;font-size:16px}.links .tsw .seg3{gap:2px;padding:3px}" +
    ".links .tsw .seg3 button{display:flex;align-items:center;gap:6px;width:auto;height:44px;padding:0 11px;background-clip:border-box}" +
    ".links .tsw .seg3 span{position:static;width:auto;height:auto;clip:auto;font-size:15px}}" +
    /* the other pages: next to "Open the app" (a phone draws MILESET a little smaller and says "Open app", so all three fit at 320px) */
    ".nav .wrap>.tsw{margin:0 12px 0 auto}" +
    "@media (max-width:560px){.nav .wrap>.tsw{margin-right:8px}.nav .brand svg{height:13px!important}.tsw-the{display:none}}" +
    "@media (max-width:360px){.nav .wrap>.tsw{margin-right:6px}.nav .btn.sm{padding:0 11px}.nav .brand svg{height:11px!important}.nav .wrap>.tsw .seg3 button{width:35px}}@media (max-width:340px){.nav .brand svg{height:10px!important}.nav .wrap>.tsw .seg3 button{width:33px}}" +
    /* pages with the logo on its own row (Ambassadors, Terms, Train together, Links): the switch sits at the row's end */
    ".tsw-row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:40px}.tsw-row .brand{margin-bottom:0}" +
    "a.brand{min-height:30px}" +   // the word is only 15px high: keep the tap area the old picture gave it
    ".tsw-top{display:flex;justify-content:flex-end;margin:-26px 0 6px}";
  var st = document.createElement("style"); st.id = "tsw-css"; st.textContent = css; document.head.appendChild(st);

  // the light/dark screenshot twins and the browser bar colour: forced, their media becomes "all" or "not all"
  var media = [].slice.call(document.querySelectorAll('source[media*="prefers-color-scheme"],meta[name="theme-color"][media]'));
  media.forEach(function(el){ el.setAttribute("data-media", el.getAttribute("media")); });

  function pref(){ try { var t = localStorage.getItem(K); return t === "light" || t === "dark" ? t : "system"; } catch(e){ return "system"; } }
  var radios = [];
  function apply(){
    var t = pref(), light = t === "light" || (t === "system" && !!(mq && mq.matches)), want = light ? "light" : "dark";
    if (d.getAttribute("data-theme") !== want) d.setAttribute("data-theme", want);
    d.setAttribute("data-pref", t);
    media.forEach(function(el){
      var m = el.getAttribute("data-media"), v = t === "system" ? m : (/light/.test(m) === light ? "all" : "not all");
      if (el.getAttribute("media") !== v) el.setAttribute("media", v);
    });
    radios.forEach(function(b){ var on = b.getAttribute("data-t") === t; b.setAttribute("aria-checked", on ? "true" : "false"); b.tabIndex = on ? 0 : -1; });
  }
  function set(t){ try { localStorage.setItem(K, t); } catch(e){} apply(); }

  [].forEach.call(document.querySelectorAll("[data-tsw]"), function(box, n){
    var id = "tsw-h" + n;
    box.innerHTML = '<span class="tsw-h" id="' + id + '">Theme</span><div class="seg3" role="radiogroup" aria-labelledby="' + id + '">' +
      ORDER.map(function(t){ return '<button type="button" role="radio" data-t="' + t + '" title="' + (t === "system" ? "System: follows your device" : NAME[t]) +
        '" aria-checked="false">' + ICON[t] + '<span>' + NAME[t] + '</span></button>'; }).join("") + '</div>';
    var group = [].slice.call(box.querySelectorAll('[role="radio"]'));
    group.forEach(function(b, i){
      radios.push(b);
      b.addEventListener("click", function(){ set(b.getAttribute("data-t")); });
      // a radio group: the arrow keys move and choose, Tab enters on the chosen one
      b.addEventListener("keydown", function(e){
        var k = e.key, j = k === "ArrowRight" || k === "ArrowDown" ? i + 1 : k === "ArrowLeft" || k === "ArrowUp" ? i - 1 : null;
        if (j === null) return; e.preventDefault();
        var nb = group[(j + group.length) % group.length]; set(nb.getAttribute("data-t")); nb.focus();
      });
    });
  });

  if (mq){ try { mq.addEventListener("change", apply); } catch(e){ try { mq.addListener(apply); } catch(e2){} } }
  addEventListener("storage", function(e){ if (e.key === K || e.key === null) apply(); });
  // a page restored from the back/forward cache picks up a choice made on another page meanwhile
  addEventListener("pageshow", function(e){ if (e.persisted) apply(); });
  apply();
})();
/* On an iPhone, the box for in-app browsers that ignore App Store links (store-help.js, one file for the whole site; the home pages load it themselves). */
if (/iPhone/.test(navigator.userAgent) && !document.querySelector('script[src^="/store-help.js"]')) document.head.appendChild(Object.assign(document.createElement("script"), {src: "/store-help.js"}));
