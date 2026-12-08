/* Starting in January? (Dec 3, Matthew: "Build it"): until Jan 1, 2027 a line under the Founding note lets a visitor who
   wants a new-year start claim a spot now; the app's plan builder then opens with Jan 1 as Day 1. Its link keeps its own
   ?src=start-jan (this script runs after the first-touch one) so sign-ups from it can be counted. */
(function(){ try {
  if (Date.now() >= Date.parse("2027-01-01T05:00:00Z")) return;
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
