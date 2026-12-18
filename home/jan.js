/* Starting in January? (Dec 3, Matthew: "Build it"): until Jan 1, 2027 a line under the Founding note lets a visitor who
   wants a new-year start claim a spot now; the app's plan builder then opens with Jan 1 as Day 1. Its link keeps its own
   ?src=start-jan (this script runs after the first-touch one) so sign-ups from it can be counted. */
(function(){ try {
  if (Date.now() >= Date.parse("2027-01-01T05:00:00Z")) return;
  // Dec 9 (Duet growth push, scaling the start-jan winner): until Jan 1 the closing section at the bottom of the page offers
  // the same Jan 1 start instead of "starts Monday". Its own ?src=start-jan-end, so it can be counted apart from the top line.
  var eh = document.getElementById("final-h"), ep = document.getElementById("final-p"), eg = document.getElementById("endgo");
  if (eh && eg && eg.getAttribute && eg.getAttribute("data-jan") !== "1"){
    eh.textContent = "Your next block starts Jan 1.";
    if (ep) ep.textContent = "Claim a free-for-life spot now. Your plan and your food targets start on Jan 1.";
    var to = "https://app.milesetapp.com/?src=start-jan-end&go=plan&start=jan1", rf = /[?&]ref=([a-f0-9]{8})(&|$)/.exec(eg.href || "");
    eg.href = rf ? to + "&ref=" + rf[1] : to; eg.textContent = "Start on Jan 1"; eg.setAttribute("data-jan", "1");
  }
  // Dec 9: the Instagram bio-link page (home/links.html) carries a hidden "Starting in January?" row; show it until Jan 1 and
  // keep its own ?src=links-jan (the first-touch script rewrote it to the visitor's landing tag), keeping an invite ref.
  var lj = document.getElementById("links-jan");
  if (lj && lj.style && lj.style.display === "none"){
    var lr = /[?&]ref=([a-f0-9]{8})(&|$)/.exec(lj.href || ""), lt = "https://app.milesetapp.com/?src=links-jan&go=plan&start=jan1";
    lj.href = lr ? lt + "&ref=" + lr[1] : lt; lj.style.display = "";
  }
  // Dec 10 (Matthew: "Yes add it"): the plan and calculator pages load this script with data-jan="<page>". Until Jan 1 their
  // red "Start free" card gets one more line under the button that opens the plan builder on Jan 1. Each page keeps its own
  // ?src=start-jan-<page> (this script runs after the first-touch one) so sign-ups from every page can be counted apart.
  var me = document.currentScript, pg = me && me.getAttribute && me.getAttribute("data-jan");
  if (pg && /^[a-z0-9-]{1,24}$/.test(pg) && !document.getElementById("janline")){
    var cta = document.querySelector("section.cta");
    if (cta){
      var cs = document.createElement("style");
      cs.textContent = ".cta .jan-cta{margin:14px 0 0;font-size:14.5px;line-height:1.5;color:#ffe3e4}" +
        ".cta .jan-cta a{color:#fff;font-weight:700;text-decoration:underline;text-decoration-color:rgba(255,255,255,.55);text-underline-offset:3px;white-space:nowrap}.cta .jan-cta a:hover{text-decoration-color:#fff}";
      document.head.appendChild(cs);
      var cp = document.createElement("p"), ca = document.createElement("a"), cr = null;
      try { cr = localStorage.getItem("ms-ref"); } catch(e){}
      var cu = "https://app.milesetapp.com/?src=start-jan-" + pg + "&go=plan&start=jan1";
      cp.className = "jan-cta"; cp.id = "janline";
      ca.href = cr && /^[a-f0-9]{8}$/.test(cr) ? cu + "&ref=" + cr : cu; ca.textContent = "Start on Jan 1 \u2192";
      cp.appendChild(document.createTextNode("Starting in January? Your plan and food targets can start on Jan 1. ")); cp.appendChild(ca);
      cta.appendChild(cp);
    }
    return;
  }
  var f = document.getElementById("founding"); if (!f || document.getElementById("janline")) return;
  var st = document.createElement("style");
  st.textContent = ".jan{margin-top:24px;max-width:32em;padding:14px 16px;border-left:2px solid var(--red);border-radius:10px;background:var(--raise);font-size:15px;line-height:1.55;color:var(--muted)}" +
    ".jan strong{color:var(--ink);font-weight:500;font-family:var(--num);font-variant-numeric:tabular-nums;letter-spacing:-.02em}.jan a{color:var(--ink);font-weight:700;text-decoration:underline;text-decoration-color:var(--red);text-underline-offset:3px;white-space:nowrap}.jan a:hover{color:#fff}";
  document.head.appendChild(st);
  // One sentence for both notes: the live "68 spots left" count moves into the card (the page's own script keeps filling it in),
  // so the separate Founding line, which said the same thing, steps aside until Jan 1.
  var p = document.createElement("p"), a = document.createElement("a"), cnt = document.getElementById("fspots");
  p.className = "jan"; p.id = "janline";
  a.href = "https://app.milesetapp.com/?src=start-jan&go=plan&start=jan1"; a.textContent = "Claim my spot \u2192";
  if (cnt && cnt.parentNode === f){ p.appendChild(cnt); f.hidden = true; }
  p.appendChild(document.createTextNode(" to lock in free for life. Start your plan on Jan 1. ")); p.appendChild(a);
  f.parentNode.insertBefore(p, f.nextSibling);
} catch(e){} })();
