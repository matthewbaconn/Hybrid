/* A way out when an in-app browser ignores our App Store links (Jan 1, 2027). Instagram's browser on iPhone can drop the tap without a word
   (developers' reports since July 2026), and TikTok's too. If this page is still in front 1.5 seconds after such a tap, a small box offers
   Safari or a copied link, the same as the web app's (jan1/index.html, storeHelp). Never in Safari or Chrome, and never when the App Store
   did open: the page is then hidden, covered or frozen. The home pages load it themselves, the guide pages through theme.js. tests/site_store_help.mjs */
(function(){
  var ua = navigator.userAgent, t = 0; if (!/iPhone/.test(ua) || !/Instagram|FBAN|FBAV|TikTok|musical_ly|Snapchat|Line\/|GSA\//.test(ua)) return;
  var stop = function(){ clearTimeout(t); };
  addEventListener("pagehide", stop); addEventListener("blur", stop); document.addEventListener("visibilitychange", function(){ if (document.hidden) stop(); });
  document.addEventListener("click", function(e){ var a = e.target.closest && e.target.closest('a[href^="https://apps.apple.com/"]'); if (!a || a.closest("#sthelp")) return;
    var at = Date.now(), url = a.href; stop();
    t = setTimeout(function(){ if (!document.hidden && Date.now() - at < 2500) show(url, a); }, 1500); });
  function show(url, from){
    if (document.getElementById("sthelp")) return;
    var b = document.createElement("div"), c = "display:block;width:100%;box-sizing:border-box;margin-top:10px;padding:15px 18px;border:0;border-radius:999px;font-family:inherit;font-size:17px;font-weight:600;line-height:1.2;text-align:center;text-decoration:none;cursor:pointer;";
    var light = document.documentElement.getAttribute("data-theme") === "light", ink = light ? "#1B1B1F" : "#F5F6FA", soft = "background:" + (light ? "#ECE7DE" : "#2A2B31") + ";color:" + ink;
    b.id = "sthelp"; b.style.cssText = "position:fixed;inset:0;z-index:9999;display:flex;align-items:flex-end;background:rgba(0,0,0,.6)";
    b.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="sthelp-h" style="width:100%;box-sizing:border-box;padding:28px 20px calc(24px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;text-align:center;background:' + (light ? "#FFFFFF" : "#1A1A1C") + ";color:" + ink + '">' +
      '<h2 id="sthelp-h" style="margin:0 0 10px;font-size:22px;line-height:1.2;letter-spacing:-.01em">App Store didn\'t open?</h2>' +
      '<p style="margin:0 auto 12px;max-width:22em;font-size:16px;line-height:1.5">Some apps block it. Open it in Safari, or tap <b>\u2022\u2022\u2022</b> at the top and choose to open this page in your browser.</p>' +
      '<a style="' + c + 'background:#A81F23;color:#fff">Open in Safari</a><button type="button" data-copy style="' + c + soft + '">Copy the App Store link</button><button type="button" data-close style="' + c + soft + '">Not now</button></div>';
    b.querySelector("a").href = "x-safari-" + url; document.body.appendChild(b);
    var copy = b.querySelector("[data-copy]"), shut = function(){ b.remove(); document.removeEventListener("keydown", esc); from.focus({preventScroll: true}); }, esc = function(e){ if (e.key === "Escape") shut(); };
    document.addEventListener("keydown", esc);
    b.addEventListener("click", function(e){ if (e.target === b || e.target.hasAttribute("data-close")) shut(); });
    copy.addEventListener("click", function(){ (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function(){ copy.textContent = "Copied. Paste it in Safari."; }, function(){ copy.textContent = "Search Mileset in the App Store"; }); });
    b.querySelector("a").focus({preventScroll: true});
  }
})();
