/* Visit-to-sign-up test (Dec 22, 2026, Matthew: "The visit-to-sign-up test ... including the Founding offer line and button on
   pages that get traffic"). Until Jan 1, 2027 00:00 New York time, the plan, calculator and guide pages say under their top button
   that Mileset is free for life for the first 100, with the live number of spots left (the count is never written in a page: if it
   can't be read, no number shows). While the offer shows, the button carries ?src=offer-<page>, so its sign-ups are counted apart
   from each page's other links; a visitor who came in with a tag of their own keeps it (the first-touch script runs later and wins).
   From Jan 1, or once the spots are gone, nothing is added and the button is the page's own.
     <p class="go"><a class="btn go-btn" ...></a></p><script src="/offer.js" data-offer="hyrox"></script>
   Tests: tests/seo_overnight.mjs. */
(function(){ try {
  if (Date.now() >= Date.parse("2027-01-01T05:00:00Z")) return;
  var me = document.currentScript, pg = me && me.getAttribute("data-offer"), go = me && me.previousElementSibling, a = go && go.querySelector("a.go-btn");
  if (!a || !/^[a-z0-9-]{1,24}$/.test(pg || "")) return;
  var own = new URL(a.href).searchParams.get("src"), tag = "offer-" + pg, u = new URL(a.href);
  u.searchParams.set("src", tag); u.searchParams.set("go", "plan"); a.href = u.toString();
  var p = document.createElement("p"), n = document.createElement("b");
  p.className = "offer"; p.textContent = "Free for life if you sign up before Jan 1. "; n.textContent = "Only for the first 100 members."; p.appendChild(n);
  me.parentNode.insertBefore(p, me);
  fetch("https://hybrid-api.hybridapp.workers.dev/api/founding").then(function(r){ return r.json(); }).then(function(j){
    if (!j || typeof j.left !== "number") return;
    if (j.left > 0){ n.textContent = j.left + " of 100 Founding spots left."; return; }
    p.remove(); var w = new URL(a.href); if (w.searchParams.get("src") === tag && own){ w.searchParams.set("src", own); a.href = w.toString(); }
  }).catch(function(){});
} catch(e){} })();
