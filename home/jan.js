/* Starting in January? (Dec 3, Matthew: "Build it"): until Jan 1, 2027 a line under the Founding note lets a visitor who
   wants a new-year start claim a spot now; the app's plan builder then opens with Jan 1 as Day 1. Its link keeps its own
   ?src=start-jan (this script runs after the first-touch one) so sign-ups from it can be counted. */
(function(){ try {
  if (Date.now() >= Date.parse("2027-01-01T05:00:00Z")) return;
  var f = document.getElementById("founding"); if (!f || document.getElementById("janline")) return;
  var st = document.createElement("style");
  st.textContent = "#founding:has(+ .jan){padding:14px 16px 2px;border-left:2px solid var(--red);border-radius:10px 10px 0 0;background:var(--raise)}.jan{margin-top:0;max-width:32em;padding:2px 16px 14px;border-left:2px solid var(--red);border-radius:0 0 10px 10px;background:var(--raise);font-size:15px;line-height:1.55;color:var(--muted)}" +
    ".jan b{color:var(--ink);font-weight:700}.jan a{color:var(--ink);font-weight:700;text-decoration:underline;text-decoration-color:var(--red);text-underline-offset:3px;white-space:nowrap}.jan a:hover{color:#fff}";
  document.head.appendChild(st);
  var p = document.createElement("p"), b = document.createElement("b"), a = document.createElement("a");
  p.className = "jan"; p.id = "janline"; b.textContent = "Starting in January?";
  a.href = "https://app.milesetapp.com/?src=start-jan&go=plan&start=jan1"; a.textContent = "Claim my spot \u2192";
  p.appendChild(b); p.appendChild(document.createTextNode(" Your plan starts Jan 1. ")); p.appendChild(a);
  f.parentNode.insertBefore(p, f.nextSibling);
} catch(e){} })();
