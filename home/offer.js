/* Show the same offer to everyone until midnight in New York. Keep the
   offer source tag so first-touch attribution can override it as usual. */
(function(){ try {
  if (Date.now() >= Date.parse("2027-01-01T05:00:00Z")) return;
  var me = document.currentScript, pg = me && me.getAttribute("data-offer"), go = me && me.previousElementSibling, a = go && go.querySelector("a.go-btn");
  if (!a || !/^[a-z0-9-]{1,24}$/.test(pg || "")) return;
  var tag = "offer-" + pg, u = new URL(a.href);
  u.searchParams.set("src", tag); u.searchParams.set("go", "plan"); a.href = u.toString();
  var p = document.createElement("p");
  p.className = "offer"; p.textContent = "Everyone who joins before January 1, 2027 gets Mileset free for life, including paid features.";
  me.parentNode.insertBefore(p, me);
} catch(e){} })();
