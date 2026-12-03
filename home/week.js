/* Homepage sample week (Dec 3, 2026). Draws the week in the maroon hero panel and swaps it when a goal is tapped; the
   main button then opens a plan for that goal. The plain list in the page stays as the fallback without JavaScript.
   Matthew asked for charts that are "aesthetic and smooth"; the look is set by data-style on figure.week:
   flow (a smooth effort curve), caps (rounded capsules) or ring (a ring of the 7 days). Text only, nothing typed. */
(function(){
  var fig = document.querySelector("figure.week"), list = document.getElementById("days");
  if (!fig || !list) return;
  var STYLE = fig.getAttribute("data-style") || "flow";
  // [session, amount, how big it draws (minutes, 60 = full), kind]; 0 = rest
  var W = {
    half: ["A sample week from a half marathon plan with two lifts and pickleball on Thursday.", [["Easy run","3 mi",31,"easy"],["Lower body","45 min",45,"lift"],["6×400 m","40 min",40,"work"],["Pickleball","counts",60,"other"],0,["Long run","5 mi",58,"long"],["Upper body","35 min",35,"lift"]]],
    "5k": ["A sample week from a first 5K plan with one lift and yoga on Sunday.", [["Easy run","2 mi",25,"easy"],["Full body","40 min",40,"lift"],["8×200 m","30 min",30,"work"],0,["Easy run","2 mi",25,"easy"],["Long run","4 mi",45,"long"],["Yoga","counts",50,"other"]]],
    marathon: ["A sample week from the middle of a marathon plan with one leg day.", [0,["5×1 mi","60 min",55,"work"],["Easy run","5 mi",48,"easy"],["Lower body","40 min",40,"lift"],["Easy run","4 mi",40,"easy"],["Long run","14 mi",60,"long"],["Recovery run","3 mi",30,"easy"]]],
    hyrox: ["A sample HYROX week: running, stations and two lifts.", [["Run + sleds","50 min",50,"work"],["Lower body","45 min",45,"lift"],["Easy run","4 mi",40,"easy"],["Rows + wall balls","40 min",40,"other"],0,["HYROX sim","60 min",60,"long"],["Upper body","35 min",35,"lift"]]],
    tri_sprint: ["A sample Olympic triathlon week with a brick run on Sunday.", [["Swim","1,500 yd",35,"other"],["Bike intervals","60 min",55,"work"],["Easy run","4 mi",40,"easy"],["Strength","35 min",35,"lift"],0,["Long ride","2 hr",60,"long"],["Brick run","3 mi",30,"easy"]]],
    "fit-maintain": ["A sample week for getting fitter with no race: lifts, easy runs and a weekend hike.", [["Full body","40 min",40,"lift"],["Walk-run","25 min",25,"easy"],0,["Upper body","35 min",35,"lift"],["Easy run","2 mi",25,"easy"],["Hike","counts",60,"other"],0]]
  };
  var DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], NS = "http://www.w3.org/2000/svg";
  var cap = document.getElementById("week-cap"), go = document.getElementById("herogo"), btns = fig.querySelectorAll("#pick button");
  var css = ".wk{flex:1;display:flex;flex-direction:column;min-height:0;--t:.7s cubic-bezier(.22,.9,.24,1)}" +
    ".wk b{font-weight:800;font-stretch:62%;letter-spacing:-.005em;word-spacing:.12em}" +
    ".wk .dot{width:10px;height:10px;border-radius:50%;background:var(--c);flex:none}.wk .rest .dot{background:none;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.5)}" +
    ".wk-rows{list-style:none;margin:0;padding:0;display:grid;gap:2px}" +
    ".wk-rows li{display:grid;grid-template-columns:38px 12px 1fr auto;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid rgba(255,255,255,.12);font-size:15px}" +
    ".wk-sr{position:absolute!important;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.wk-rows .bar{display:none}" +
    ".wk-rows li:last-child{border-bottom:0}.wk-rows .dn{color:var(--pink);font-weight:700;font-size:13px}.wk-rows b{font-size:18px}.wk-rows i{font-style:normal;color:var(--pink);font-size:14px}.wk-rows .rest b{color:var(--pink)}" +
    /* flow */
    ".wk-flow .plot{position:relative;flex:1;min-height:250px}.wk-flow svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}" +
    ".wk-flow .area{fill:rgba(255,255,255,.09);transition:d var(--t)}.wk-flow .line{fill:none;stroke:#fff;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke;transition:d var(--t)}" +
    ".wk-flow .base{stroke:rgba(255,255,255,.18);stroke-width:1;vector-effect:non-scaling-stroke}" +
    ".wk-flow .pt{position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:var(--c);box-shadow:0 0 0 4px var(--maroon);transition:top var(--t),background-color .3s}.wk-flow .pt.rest{background:var(--maroon);box-shadow:0 0 0 4px var(--maroon),inset 0 0 0 2px rgba(255,255,255,.6)}" +
    ".wk-flow .lab{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));margin-top:22px;text-align:center}.wk-flow .lab div{padding:0 3px}.wk-flow .lab b{display:block;font-size:clamp(15px,1.2vw,19px);line-height:1.05}.wk-flow .lab i{display:block;font-style:normal;font-size:13px;color:var(--pink);margin-top:5px}.wk-flow .lab .dn{display:block;margin-top:12px;font-weight:700;font-size:13px;color:#fff;opacity:.75}.wk-flow .lab .rest b{color:var(--pink)}" +
    ".wk-flow .wk-rows{display:none}" +
    /* caps */
    ".wk-caps .cols{flex:1;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:clamp(8px,1.2vw,18px);min-height:300px}" +
    ".wk-caps .col{display:grid;grid-template-rows:1fr auto;gap:16px;text-align:center}" +
    ".wk-caps .trk{position:relative;justify-self:center;width:min(100%,46px);border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden}" +
    ".wk-caps .fill{position:absolute;left:0;right:0;bottom:0;border-radius:999px;background:var(--c);height:calc(var(--m) / 60 * 100%);transition:height var(--t),background-color .3s}" +
    ".wk-caps .rest .fill{height:46px;background:none;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.45)}" +
    ".wk-caps .col b{display:block;font-size:clamp(15px,1.2vw,19px);line-height:1.05}.wk-caps .col i{display:block;font-style:normal;font-size:13px;color:var(--pink);margin-top:5px}.wk-caps .col .dn{display:block;margin-top:10px;font-weight:700;font-size:13px;opacity:.75}.wk-caps .rest b{color:var(--pink)}" +
    /* ring */
    ".wk-ring{flex-direction:row;align-items:center;gap:clamp(24px,3vw,48px)}.wk-ring .dial{position:relative;flex:none;width:min(46%,320px);aspect-ratio:1}" +
    ".wk-ring svg{width:100%;height:100%;transform:rotate(-90deg)}.wk-ring circle{fill:none;stroke-width:15;stroke-linecap:round;transition:stroke-dasharray var(--t),stroke-dashoffset var(--t),stroke .3s,stroke-width .25s}.wk-ring .trk{stroke:rgba(255,255,255,.08)}.wk-ring .seg.dim{stroke-width:8}" +
    ".wk-ring .mid{position:absolute;inset:0;display:grid;place-content:center;text-align:center;padding:22%}.wk-ring .mid span{font-size:13px;font-weight:700;color:var(--pink)}.wk-ring .mid b{display:block;font-size:clamp(26px,2.6vw,40px);line-height:1;margin:6px 0}.wk-ring .mid i{font-style:normal;color:var(--pink);font-size:15px}" +
    ".wk-ring .wk-rows{flex:1}.wk-ring .wk-rows li{cursor:pointer;border-radius:10px;padding-inline:8px;transition:background-color .2s}.wk-ring .wk-rows li.on{background:rgba(255,255,255,.1)}" +
    "@media (max-width:1000px){.wk-flow .plot{min-height:170px}.wk-flow .lab{display:none}.wk-flow .wk-rows{display:grid;margin-top:22px}" +
    ".wk-caps .cols{display:none}.wk-caps .wk-rows{display:grid}.wk-caps .wk-rows li{grid-template-columns:38px 1fr auto;row-gap:8px}.wk-caps .wk-rows .dot{display:none}.wk-caps .wk-rows .bar{display:block;grid-column:2/4;height:8px;border-radius:999px;background:rgba(255,255,255,.08);position:relative;overflow:hidden}.wk-caps .wk-rows .bar::after{content:\"\";position:absolute;inset:0 auto 0 0;width:calc(var(--m) / 60 * 100%);border-radius:999px;background:var(--c);transition:width var(--t)}" +
    ".wk-ring{flex-direction:column;align-items:stretch}.wk-ring .dial{width:min(78%,300px);align-self:center}}" +
    "@media (min-width:1001px){.wk-caps .wk-rows{display:none}}" +
    "@media (prefers-reduced-motion:reduce){.wk *{transition:none!important}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  function el(tag, cls, txt){ var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function svg(tag, attrs){ var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  var box = el("div", "wk wk-" + STYLE); list.className += " wk-sr"; list.parentNode.insertBefore(box, list.nextSibling);
  // shared rows (phone for flow and caps, the legend for ring)
  var rows = el("ol", "wk-rows"); rows.setAttribute("aria-hidden", "true");
  DAYS.forEach(function(d){ var li = el("li"); li.append(el("span", "dn", d), el("span", "dot"), el("b", "nm"), el("i", "amt"), el("span", "bar")); rows.appendChild(li); });
  function fillRows(w, sel){
    w.forEach(function(s, i){ var li = rows.children[i];
      li.className = (s ? "" : "rest") + (i === sel ? " on" : ""); li.style.setProperty("--c", s ? "var(--" + s[3] + ")" : "none"); li.style.setProperty("--m", s ? s[2] : 0);
      li.querySelector(".nm").textContent = s ? s[0] : "Rest"; li.querySelector(".amt").textContent = s ? s[1] : ""; });
  }
  var draw;
  if (STYLE === "flow"){
    var plot = el("div", "plot"), s = svg("svg", {viewBox: "0 0 700 100", preserveAspectRatio: "none", "aria-hidden": "true"});
    var area = svg("path", {"class": "area"}), line = svg("path", {"class": "line"}), base = svg("line", {"class": "base", x1: 0, x2: 700, y1: 100, y2: 100});
    s.append(base, area, line); plot.appendChild(s);
    var pts = DAYS.map(function(_, i){ var p = el("span", "pt"); p.style.left = ((i + .5) / 7 * 100) + "%"; plot.appendChild(p); return p; });
    var lab = el("div", "lab"); lab.setAttribute("aria-hidden", "true");
    DAYS.forEach(function(){ lab.appendChild(el("div")); });
    box.append(plot, lab, rows);
    draw = function(w){
      var P = w.map(function(x, i){ return [(i + .5) / 7 * 700, 100 - (x ? x[2] : 6) / 60 * 88]; });
      // a smooth curve through the 7 points (Catmull-Rom as cubic Béziers), flat at both ends
      var d = "M0," + P[0][1] + " L" + P[0][0] + "," + P[0][1];
      for (var i = 0; i < 6; i++){ var a = P[i - 1] || P[i], b = P[i], c = P[i + 1], e = P[i + 2] || c;
        d += " C" + (b[0] + (c[0] - a[0]) / 6).toFixed(1) + "," + (b[1] + (c[1] - a[1]) / 6).toFixed(1) + " " + (c[0] - (e[0] - b[0]) / 6).toFixed(1) + "," + (c[1] - (e[1] - b[1]) / 6).toFixed(1) + " " + c[0].toFixed(1) + "," + c[1].toFixed(1); }
      d += " L700," + P[6][1];
      line.setAttribute("d", d); area.setAttribute("d", d + " L700,100 L0,100 Z");
      line.style.d = 'path("' + d + '")'; area.style.d = 'path("' + d + ' L700,100 L0,100 Z")';
      w.forEach(function(x, i){ pts[i].style.top = P[i][1] + "%"; pts[i].className = "pt" + (x ? "" : " rest"); pts[i].style.setProperty("--c", x ? "var(--" + x[3] + ")" : "none");
        var c = lab.children[i]; c.textContent = ""; c.className = x ? "" : "rest"; c.append(el("b", "", x ? x[0] : "Rest"), el("i", "", x ? x[1] : " "), el("span", "dn", DAYS[i])); });
      fillRows(w, -1);
    };
  } else if (STYLE === "caps"){
    var cols = el("div", "cols"); cols.setAttribute("aria-hidden", "true");
    DAYS.forEach(function(d){ var c = el("div", "col"), t = el("div", "trk"); t.appendChild(el("span", "fill")); c.append(t, el("div")); cols.appendChild(c); });
    box.append(cols, rows);
    draw = function(w){
      w.forEach(function(x, i){ var c = cols.children[i], t = c.lastChild; c.className = "col" + (x ? "" : " rest");
        c.style.setProperty("--c", x ? "var(--" + x[3] + ")" : "none"); c.style.setProperty("--m", x ? x[2] : 0);
        t.textContent = ""; t.append(el("b", "", x ? x[0] : "Rest"), el("i", "", x ? x[1] : " "), el("span", "dn", DAYS[i])); });
      fillRows(w, -1);
    };
  } else {
    var dial = el("div", "dial"), r = svg("svg", {viewBox: "0 0 200 200", "aria-hidden": "true"}), mid = el("div", "mid");
    var segs = DAYS.map(function(_, i){ var slot = 360 / 7, start = i * slot + 6;
      r.appendChild(svg("circle", {"class": "trk", cx: 100, cy: 100, r: 84, pathLength: 360, "stroke-dasharray": (slot - 12) + " " + (360 - slot + 12), "stroke-dashoffset": -start}));
      return svg("circle", {"class": "seg", cx: 100, cy: 100, r: 84, pathLength: 360, "stroke-dashoffset": -start}); });
    segs.forEach(function(c){ r.appendChild(c); }); dial.append(r, mid); box.append(dial, rows);
    var cur, sel = 0;
    function pickDay(i){ sel = i; var x = cur[i]; mid.textContent = ""; mid.append(el("span", "", DAYS[i]), el("b", "", x ? x[0] : "Rest"), el("i", "", x ? x[1] : "Recover"));
      segs.forEach(function(c, k){ c.classList.toggle("dim", k !== i); }); [].forEach.call(rows.children, function(li, k){ li.classList.toggle("on", k === i); }); }
    [].forEach.call(rows.children, function(li, i){ li.addEventListener("click", function(){ pickDay(i); }); li.addEventListener("mouseenter", function(){ pickDay(i); }); });
    draw = function(w){ cur = w; var slot = 360 / 7 - 12;
      w.forEach(function(x, i){ var L = x ? Math.max(4, slot * x[2] / 60) : 0.01; segs[i].setAttribute("stroke-dasharray", L + " " + (360 - L)); segs[i].style.stroke = x ? "var(--" + x[3] + ")" : "transparent"; });
      fillRows(w, sel); pickDay(sel); };
  }
  function show(g){
    var w = W[g]; if (!w) return;
    draw(w[1]); cap.textContent = w[0];
    // keep the plain list current too, for screen readers
    w[1].forEach(function(x, i){ var li = list.children[i], b = li && li.querySelector(".bar"); if (!b) return; b.textContent = "";
      b.appendChild(el("b", "", x ? x[0] : "Rest")); if (x) b.appendChild(el("span", "", x[1])); });
    try { var u = new URL(go.href); u.searchParams.set("goal", g); go.href = u.toString(); } catch(e){}
    btns.forEach(function(x){ x.setAttribute("aria-pressed", x.dataset.g === g ? "true" : "false"); });
  }
  btns.forEach(function(x){ x.addEventListener("click", function(){ show(x.dataset.g); }); });
  show("half");
})();
