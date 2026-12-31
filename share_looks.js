/* Share overlays (Dec 26, 2026; Build 13, held as features.overlays). Boss: "similar to Strava, Endorphins, and Share Aura ... aesthetic, clean,
   and minimal ... you should be able to know, oh, that's Mileset", then "those are pretty good but can we make the Garmin text a lot smaller".
   So: plain numbers in white (or black for bright photos), Mileset red on one thing only (the route and the bars; on white pictures the x in 225 x 5 is white with the figures), and the
   same small sign-off on every one: the red mark, MILESET in one weight, and Garmin's line under it when the workout came from a Garmin.
   Dec 29, he picked the bars picture as the one to keep ("let's just make sure it doesn't say new mile at the top ... make sure they have the vibe"):
   so no headings, tall bold figures, thick bars from the left edge, everything close together and lined up on the left.
   Each layout is one function in LOOKS below: change it there and the screen, Copy, Share and the photo page follow.
   - Sizes are in points on a 393-wide phone photo. The picture is drawn 4 times that, the preview at the screen's own sharpness.
   - share.js still reads the workout (facts, copy, share). Off, its older screen opens. Drawn on the phone: nothing is uploaded.
   - Garmin's brand rules: a picture made with Garmin data names Garmin and the watch, so that line has no switch. That includes a Garmin workout
     that came through Strava or Apple Health. SRC is its size: small, but full strength and readable on a phone. Don't hide or fade it.
   Fonts: Archivo (OFL), cut to fixed weights and widths because Safari's canvas can't stretch a font. Tests: tests/share_looks.mjs */
window.MSLooks = function(app, S){
"use strict";
const {esc, haptic, closeMenu, niceSport} = app;
const INK = {white: "#F8F7F4", black: "#1C1C1E"}, RED = "#A81F23", EDGE = .9, SHADOW = "rgba(0,0,0,.32)", W = 300, BIG = 4, SRC = 5;
const FONT = {num: ["700", "archivo-num"], mid: ["600", "archivo-mid"], text: ["550", "look-text"], name: ["700", "look-name"]};   // num: tall and narrow, for figures; mid: units and the times beside bars
let fontsP = null;
const fonts = () => fontsP || (fontsP = Promise.all(Object.entries(FONT).map(([n, [w, file]]) => new FontFace("MsLook-" + n, "url(vendor/share/" + file + ".woff2)", {weight: w}).load().then(f => document.fonts.add(f)))).catch(() => { fontsP = null; }));
const font = (f, px) => FONT[f][0] + " " + px + "px MsLook-" + f + ", Archivo, system-ui, sans-serif";

/* ---- what goes on it ---- */
const UNIT = {hr: "bpm", cal: "cal", sets: "sets", runs: "running", stations: "stations"};
const ORDER = ["dist", "pace", "time", "runs", "stations", "sets", "vol", "climb", "cal", "best", "hr", "medal"];
const ON = {run: ["dist", "pace", "time"], bike: ["dist", "pace", "time"], walk: ["dist", "pace", "time"], swim: ["dist", "pace", "time"], hyrox: ["time", "runs", "stations"], lift: ["time"], other: ["time"]};
const SPARE = ["dist", "pace", "time", "runs", "stations", "sets", "vol", "climb", "cal"];   // what a layout may add when it has room, unless its switch is off
const WORD = {run: "Run", bike: "Ride", swim: "Swim", lift: "Strength", hyrox: "HYROX", walk: "Walk"};
const FULL = {fenix: "fēnix", vivoactive: "vívoactive", vivosmart: "vívosmart", vivofit: "vívofit", vivomove: "vívomove", vivosport: "vívosport", epix: "epix", marq: "MARQ"};
const devOf = a => { const m = app.more(a); return m && typeof m.dev === "string" ? m.dev.trim() : ""; };   // the device, read with the workout's route
// "forerunner265" or "Garmin fenix 8 - 47mm" becomes "Garmin Forerunner 265", "Garmin fēnix 8". No model known: just "Garmin", as its rules say
function garminName(dev){
  let m = String(dev || "").replace(/^garmin\b\s*/i, "").replace(/\s*[-,(]\s*\d+\s?mm\)?.*$/i, "").replace(/(\d.*?)\s+(sapphire|titanium|microled|amoled)\b.*$/i, "$1").trim();   // the model, without its glass and metal
 
  if (!m || /^(unknown|device|connect|null)\b/i.test(m)) return "Garmin";
  m = m.replace(/^([a-zA-Zēí]{4,})(\d)/, "$1 $2").split(/\s+/).map((w, i) => FULL[w.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")] || (i === 0 || /^(solar|pro|music|plus|sport|trail)$/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(" ");
  return "Garmin " + m;
}
function read(a){
  const D = S.facts(a), dev = devOf(a), sport = D.kind === "other" ? (niceSport(a) || HP.sportOf(a).label) : WORD[D.kind];
  D.word = sport === "Activity" ? "Workout" : sport === "Yoga & mobility" ? "Yoga" : sport;
  D.garmin = D.garmin || a.origin === "garmin" || /garmin/i.test(dev);   // straight from Garmin, or recorded on one and sent on by Apple Health or Strava
  D.from = D.garmin ? garminName(/garmin/i.test(dev) || a.source === "garmin" ? dev : "") : dev || D.src;
  // q: the figure under its label; u: the unit when it stands alone
  D.F = D.F.map(f => ({...f, l: f.k === "hr" ? "Avg HR" : D.kind === "swim" && f.k === "pace" ? "Pace" : f.l, q: D.kind === "swim" && f.k === "pace" ? f.v + " /" + f.l.replace(/^Per /, "") : f.v + (!f.u || f.k === "cal" ? "" : " " + f.u),
    u: f.k === "climb" ? f.u + " up" : f.k === "vol" ? f.u + " lifted" : f.k === "best" ? f.w : f.k === "pace" && D.kind === "swim" ? "/" + f.l.replace(/^Per /, "") : UNIT[f.k] || f.u})).sort((x, y) => ORDER.indexOf(x.k) - ORDER.indexOf(y.k));
  return D;
}
function on(D, k){
  const c = (S.saved().looks || {})[D.kind] || {}; if (typeof c[k] === "boolean") return c[k];
  if (k === "lifts") return true;
  if (D.lifts.length) return false;
  const d = ON[D.kind]; return d.includes(k) || (k === "cal" || k === "sets") && !D.F.some(f => d.includes(f.k));   // nothing else to show: a strength workout with calories only
}
const switches = D => [...(D.lifts.length ? [["lifts", "Top lifts", D.lifts.slice(0, 3).map(l => l.ex).join(", ")]] : []), ...D.F.map(f => [f.k, f.l, full(f)]), ["name", "Workout name", D.name], ...(D.from && !D.garmin ? [["src", "App or watch", D.from]] : [])];
const full = f => f.v + (f.u ? " " + f.u : "");
const set = (D, k) => ((S.saved().looks || {})[D.kind] || {})[k];
// what one picture shows: up to three lifts, the figures switched on (F) and the ones a layout may add (more), the kind of workout, and where it came from
function pick(D){
  const lifts = D.lifts.length && on(D, "lifts") ? D.lifts.slice(0, 3).map(l => ({v: (+app.uWn(l.w, 1)).toLocaleString("en-US", {maximumFractionDigits: 1}), r: String(l.reps), n: l.ex, w: l.w})) : [], F = D.F.filter(f => on(D, f.k));
  return {kind: D.kind, pts: D.pts, bars: D.bars, lifts, F, more: D.F.filter(f => !on(D, f.k) && set(D, f.k) !== false && SPARE.includes(f.k)), title: on(D, "name") ? D.name : "", word: D.word, vol: set(D, "vol") === false ? null : D.F.find(f => f.k === "vol"), sets: D.F.find(f => f.k === "sets"), dist: set(D, "dist") === true, du: (D.F.find(f => f.k === "dist") || {u: ""}).u,
    from: D.garmin || on(D, "src") && switches(D).some(x => x[0] === "src") ? D.from : ""};
}
const fill = (o, n) => [...o.F, ...o.more.slice(0, Math.max(0, n - o.F.length))].sort((x, y) => ORDER.indexOf(x.k) - ORDER.indexOf(y.k));

/* ---- drawing: a design writes words and lines at places; the picture is then cut to exactly what it drew ---- */
const g0 = document.createElement("canvas").getContext("2d");
const width = (s, f, px) => { g0.font = font(f, 100); return g0.measureText(s).width * px / 100; };
const cut = (s, f, px, max) => { if (width(s, f, px) <= max) return s; while (s.length > 1 && width(s + "…", f, px) > max) s = s.slice(0, -1).trimEnd(); return s + "…"; };
// at most two lines; a second line that is still too long is cut short
function wrap(s, f, px, max){
  if (width(s, f, px) <= max) return [s]; const w = s.split(" "); let a = w.shift(); while (w.length && width(a + " " + w[0], f, px) <= max) a += " " + w.shift();
  return [cut(a, f, px, max), ...(w.length ? [cut(w.join(" "), f, px, max)] : [])];
}
// keeps only the points that matter to the shape (Douglas-Peucker)
function thin(P, e){
  const keep = new Uint8Array(P.length), S = [[0, P.length - 1]]; keep[0] = keep[P.length - 1] = 1;
  while (S.length){ const [a, b] = S.pop(), [ax, ay] = P[a], dx = P[b][0] - ax, dy = P[b][1] - ay, l = dx * dx + dy * dy; let m = 0, at = 0;
    for (let i = a + 1; i < b; i++){ const t = l ? Math.max(0, Math.min(1, ((P[i][0] - ax) * dx + (P[i][1] - ay) * dy) / l)) : 0, d = Math.hypot(P[i][0] - ax - t * dx, P[i][1] - ay - t * dy); if (d > m){ m = d; at = i; } }
    if (m > e){ keep[at] = 1; S.push([a, at], [at, b]); } }
  return P.filter((_, i) => keep[i]);
}
// Mileset's red is one red (Boss, Dec 31: #A81F23). Over a dark photo it is too deep to stand alone, so on white pictures everything red wears a thin white edge
function sheet(ink){
  const edge = ink === "white" ? EDGE : 0, ops = [], B = [1e9, 1e9, -1e9, -1e9], box = (x0, y0, x1, y1) => { B[0] = Math.min(B[0], x0); B[1] = Math.min(B[1], y0); B[2] = Math.max(B[2], x1); B[3] = Math.max(B[3], y1); };
  const P = {ops, B,
    text(x, y, px, s, f = "text", align = "left", red){ const w = width(s, f, px), l = align === "right" ? x - w : align === "center" ? x - w / 2 : x; box(l, y - px * .76, l + w, y + (f === "name" ? px * .03 : px * .22)); ops.push(c => { c.fillStyle = red && ink === "black" ? RED : INK[ink]; c.font = font(f, px); c.fillText(s, l, y); }); return w; },
    // 225 x 5, the x in red on a bright photo
    set(x, y, px, l, align = "left"){ const g = px * .16, a = width(l.v, "num", px), b = width("x", "num", px), w = a + b + width(l.r, "num", px) + 2 * g, q = align === "center" ? x - w / 2 : align === "right" ? x - w : x; P.text(q, y, px, l.v, "num"); P.text(q + a + g, y, px, "x", "num", "left", 1); P.text(q + a + b + 2 * g, y, px, l.r, "num"); return w; },
    // a thick bar, square where it starts and barely rounded where it ends
    bar(x, y, w, h){ box(x, y, x + w, y + h); ops.push(c => { const b = (e, col) => { c.fillStyle = col; c.beginPath(); if (c.roundRect) c.roundRect(x + e, y + e, w - 2 * e, h - 2 * e, [0, 2.5 - e, 2.5 - e, 0]); else c.rect(x + e, y + e, w - 2 * e, h - 2 * e); c.fill(); }; if (edge) b(0, INK.white); b(edge, RED); }); },
    // a figure with its unit small beside it
    fig(x, y, px, v, u){ const w = P.text(x, y, px, v, "num"); return u ? w + px * .07 + P.text(x + w + px * .07, y, px * .4, u, "mid") : w; },
    // the sign-off: the M above the name, and where the workout came from, centered under the name and never wider than it. x: its left edge, or its middle
    sign(x, y, from, align = "left", h = 22){
      const nw = width("MILESET", "name", h * .6), wk = nw / 598.13, wh = 79.14 * wk, k = nw * .33 / 354.77, mh = 266.04 * k, top = mh + 54.6 * wk, m = align === "center" ? x - nw / 2 : x, b = y + 3 + top + wh;   // the M above the word, as in Daniel's stacked file
      box(m, y + 3, m + nw, b);
      ops.push(c => { S.shape(c, S.mark, m + nw * .335, y + 3, k, RED, edge ? INK.white : null, edge * .8); S.shape(c, S.word, m, b - wh, wk, INK[ink]); });
      if (from) wrap(from, "text", SRC, nw - h * .06).forEach((s, i) => P.text(m + nw / 2, b + 9 + i * 6.5, SRC, s, "text", "center")); },
    // the route as one line inside w by h, small GPS wobbles taken out; returns its height
    path(pts, w, h, x = 0){   // from the left edge, like everything else
      const k = Math.cos(pts[0][0] * Math.PI / 180), q = pts.map(([y, x]) => [x * k, -y]), X = q.map(a => a[0]), Y = q.map(a => a[1]), x0 = Math.min(...X), y0 = Math.min(...Y), s = Math.min(w / Math.max(Math.max(...X) - x0, 1e-9), h / Math.max(Math.max(...Y) - y0, 1e-9));
      const T = thin(q.map(([x, y]) => [(x - x0) * s, (y - y0) * s]), .8), R = Math.max(...T.map(a => a[0])), H = Math.max(...T.map(a => a[1])), dx = x + 2; box(dx - 2.4 - edge, -2.4 - edge, dx + R + 2.4 + edge, H + 2.4 + edge);
      ops.push(c => { c.beginPath(); c.moveTo(T[0][0] + dx, T[0][1]); for (let i = 1; i < T.length - 1; i++) c.quadraticCurveTo(T[i][0] + dx, T[i][1], (T[i][0] + T[i + 1][0]) / 2 + dx, (T[i][1] + T[i + 1][1]) / 2); c.lineTo(T[T.length - 1][0] + dx, T[T.length - 1][1]); c.lineCap = c.lineJoin = "round"; if (edge){ c.strokeStyle = INK.white; c.lineWidth = 4.5 + 2 * edge; c.stroke(); } c.strokeStyle = RED; c.lineWidth = 4.5; c.stroke(); }); return H; }};
  return P;
}
// figures side by side from the left edge, each with a small word under it, up to three to a line. y: the top of the figures. Returns the lowest baseline
const wide = (v, u, px) => width(v, "num", px) + (u ? px * .07 + width(u, "mid", px * .4) : 0);
// the unit beside a figure whose word is already under it
const unit = f => /^(hr|sets|runs|stations|best|cal)$/.test(f.k) ? "" : /^(climb|vol)$/.test(f.k) ? f.u.split(" ")[0] : f.u;
function row(p, L, y, px = 28){
  L = L.slice(); const G = 18, S = 10, W1 = f => Math.max(width(f.l, "text", S), wide(f.v, unit(f), px)); let b = y;
  while (L.length){ let n = L.length === 4 ? 2 : Math.min(3, L.length); while (n > 1 && L.slice(0, n).reduce((t, f) => t + W1(f) + G, -G) > 262) n--;
    let x = 0; L.splice(0, n).forEach(f => { p.fig(x, y + px * .7, px, f.v, unit(f)); p.text(x + .5, b = y + px * .7 + S * 1.3, S, f.l); x += W1(f) + G; }); y = b + 11; } return b;
}
const head = (p, o) => { if (o.title) wrap(o.title, "text", 11, 210).reverse().forEach((s, i) => p.text(0, -11 - i * 14, 11, s)); };   // the workout's name, only when its switch is on
// the one big figure; returns its baseline
const big = (p, v, u, px = 92) => { px *= Math.min(1, 250 / wide(v, u, px)); p.fig(0, px * .7, px, v, u); return px * (/,/.test(v) ? .8 : .7); };
/* ---- the layouts: bold figures, close together, from one left edge. Nothing above them ---- */
const LOOKS = {
  // big figures under each other; a strength workout shows its sets as bars, the heavier the longer
  stack(p, o){
    head(p, o); let y = 0; const hi = Math.max(...o.lifts.map(l => l.w));
    if (o.lifts.length){ o.lifts.forEach(l => { const w = 100 * l.w / hi, s = l.v + " x " + l.r, a = width(s, "mid", 25), N = wrap(l.n, "text", 10.5, Math.max(64, 262 - w - a - 17)); p.bar(0, y, w, 28); p.text(w + 8, y + 22.6, 25, s, "mid"); N.forEach((t, i) => p.text(w + a + 17, y + 18 + (N.length > 1 ? i * 12 - 6 : 0), 10.5, t)); y += 32; }); y = (o.F.length ? row(p, o.F, y + 9) : y - 3) + 12; }
    else { fill(o, 3).forEach(f => { p.fig(0, y + 35, 50, f.v, f.u); y += 42; }); y += 5; }
    p.sign(0, y, o.from);
  },
  // the workout's own route over its figures; its first and last 200 m never show (points() in share.js)
  route(p, o){ head(p, o); const h = p.path(o.pts, 170, 124); p.sign(0, row(p, fill(o, 3), h + 17) + 12, o.from); },
  // one big number
  one(p, o){
    head(p, o); const l = o.lifts[0], f = o.kind === "hyrox" && o.F.find(f => f.k === "time") || o.F[0]; let y;
    if (l){ const px = 92 * Math.min(1, 250 / (width(l.v + "x" + l.r, "num", 92) + 30)); p.set(0, y = px * .7, px, l); wrap(l.n, "text", 17, 250).forEach((s, i) => p.text(1, y += i ? 19 : 22, 17, s)); if (o.F.length) y = row(p, o.F, y + 13); }
    else if (!f) y = big(p, o.word, "", 62);
    else { y = big(p, f.v, f.u); const R = o.F.filter(x => x !== f); if (R.length) y = row(p, R, y + 13); else if (o.kind === "other") p.text(1, y += 22, 17, o.word); }
    p.sign(0, y + 12, o.from);
  },
  // everything lifted, for a strength workout with its sets logged
  total(p, o){ head(p, o); let y = big(p, o.vol.v, o.vol.u.split(" ")[0]); p.text(1, y += 22, 17, "lifted" + (o.sets ? " in " + full(o.sets) : "")); if (o.F.length) y = row(p, o.F, y + 13); p.sign(0, y + 12, o.from); },
  grid(p, o){
    head(p, o); const L = fill(o, 4), c = Math.max(...L.filter((_, i) => !(i % 2)).map(f => Math.max(wide(f.v, unit(f), 38), width(f.l, "text", 10.5)))) + 20; let y = 0;
    for (let i = 0; i < L.length; i += 2){ [L[i], L[i + 1]].forEach((f, j) => { if (!f) return; p.fig(j * c, y + 26.6, 38, f.v, unit(f)); p.text(j * c + .5, y + 39.5, 10.5, f.l); }); y += 53; }
    p.sign(0, y - 3, o.from);
  },
  // miles, 100s or HYROX stations as thick bars close together, each with its time: the faster the longer (HYROX shows its eight stations, named, each as long as it took; the runs are one figure below)
  splits(p, o){
    const R = bars(o), t = o.bars.mode === "time", v = R.map(r => r.s), lo = Math.min(...v), hi = Math.max(...v), g = Math.min(21, 250 / R.length), h = g * .87, px = Math.min(17.5, h);
    head(p, o); R.forEach((r, i) => { const y = i * g, w = t ? 132 * r.s / hi : hi > lo ? 98 + 92 * (hi - r.s) / (hi - lo) : 190, b = y + h / 2 + px * .35; p.bar(0, y, w, h); const a = p.text(w + px * .4, b, px, r.v, "mid"); const l = t ? r.l : o.bars.t !== "Every lap" && /^\.\d/.test(r.l) && i === R.length - 1 ? r.l + " " + o.du : ""; if (l) p.text(w + px * .85 + a, b - px * .05, px * .78, l); });   // a part mile at the end says so
    // the bars already count the miles: the distance joins the figures only when it was switched on by hand
    const F = o.F.filter(f => f.k !== "dist" || t || o.dist).sort((x, y) => (y.k === "time") - (x.k === "time")); p.sign(0, (F.length ? row(p, F, R.length * g + 9) : R.length * g - 3) + 12, o.from);
  },
  // small: a few figures in a line
  row(p, o){ head(p, o); const L = fill(o, 3); p.sign(0, (L.length > 1 ? row(p, L, 0) : big(p, L.length ? L[0].v : o.word, L.length ? L[0].u : "", 42)) + 12, o.from); }};
// a last lap of a few meters says nothing
const bars = o => o.bars.mode === "time" ? o.bars.rows.filter(r => r.alt) : o.bars.rows.filter((r, i, A) => !(i === A.length - 1 && i && /^\./.test(r.l) && +r.l < .1));
const NAMES = {stack: "Stack", route: "Route", one: "One number", grid: "Grid", splits: "Splits", row: "Row", total: "Total lifted"};
const nameOf = (D, k) => D.lifts.length && on(D, "lifts") ? ({stack: "Sets", one: "Top lift"})[k] || NAMES[k] : NAMES[k];
// the layouts this workout can fill
function looksOf(D){
  const o = pick(D); if (o.lifts.length) return [...(o.lifts.length + o.F.length > 1 ? ["stack"] : []), "one", ...(o.vol ? ["total"] : []), ...(fill(o, 3).length > 1 ? ["row"] : [])];
  const n = fill(o, 4).length; return [...(o.bars && bars(o).length > 1 ? ["splits"] : []), ...(n > 1 ? ["stack"] : []), ...(o.pts ? ["route"] : []), "one", ...(n > 3 ? ["grid"] : []), ...(o.pts ? [] : ["row"])];
}
// one canvas, clear behind. fit: [width, height] in points for the preview; left out, the full picture
function draw(D, key, ink, scale, fit){
  const p = sheet(ink); LOOKS[key](p, pick(D)); const pad = ink === "white" && !fit ? 16 : 4, [x0, y0, x1, y1] = p.B, w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad;
  const css = fit ? Math.min(1, fit[0] / w, fit[1] / h) : 1, k = scale * css, c = document.createElement("canvas"), t = document.createElement("canvas"); c.width = t.width = Math.ceil(w * k); c.height = t.height = Math.ceil(h * k);
  const q = t.getContext("2d"); q.scale(k, k); q.translate(pad - x0, pad - y0); q.textBaseline = "alphabetic"; q.textAlign = "left"; p.ops.forEach(f => f(q));
  const g = c.getContext("2d"); if (ink === "white" && !fit){ g.shadowColor = SHADOW; g.shadowBlur = 14 * k; } g.drawImage(t, 0, 0);   // drawn once as a whole, so the shadow never darkens a letter; the plain cards need none
  c.style.width = c.width / scale + "px"; c.style.height = c.height / scale + "px"; return c;
}

/* ---- the screen: the pictures, tap one to copy it, hold it to save or share ---- */
let st = null;   // {a, D, b, ink, opts, ph}
const ico = d => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
// the device's name arrives with the route. A picture waits for it, so a Garmin workout is never copied without Garmin's line
const settle = async s => { for (let i = 0; i < 15 && app.busy(s.a); i++) await new Promise(r => setTimeout(r, 300)); s.D = read(s.a); };
const make = async key => { await fonts(); await settle(st); return S.blob(draw(st.D, key, st.ink, BIG)); };
async function open(a){
  if (document.querySelector(".slk")) return;
  const b = document.createElement("div"); st = {a, D: read(a), b, ink: S.saved().ink === "black" ? "black" : "white", opts: false};
  b.className = "back slk-back"; b.dataset.close = "1"; b.innerHTML = '<div class="sheet slk" role="dialog" aria-modal="true" aria-labelledby="slk-h"></div>'; document.body.appendChild(b);
  b.addEventListener("click", click); b.addEventListener("change", change); b.addEventListener("pointerdown", down); ["pointerup", "pointercancel", "pointermove"].forEach(e => b.addEventListener(e, move)); b.addEventListener("contextmenu", e => { if (e.target.closest(".slk-c")) e.preventDefault(); });
  const size = () => { if (!b.isConnected) return removeEventListener("resize", size); paintAll(); }; addEventListener("resize", size); paint();
  const me = st, was = JSON.stringify([!!me.D.pts, me.D.from, !!me.D.bars]); app.trackLoad(a); for (let i = 0; i < 20 && me === st && b.isConnected && app.busy(a); i++) await new Promise(r => setTimeout(r, 300));   // some routes and watch names arrive a moment later
  if (me !== st || !b.isConnected) return; me.D = read(a); if (!me.ph && !me.opts && JSON.stringify([!!me.D.pts, me.D.from, !!me.D.bars]) !== was) paint();
}
const dots = () => '<div role="radiogroup" aria-label="Color">' + [["white", "White"], ["black", "Black"]].map(([v, t]) => '<button type="button" role="radio" class="slk-i ' + v + '" data-lk="ink" data-v="' + v + '" aria-checked="' + (st.ink === v) + '" aria-label="' + t + '"><i></i></button>').join("") + '</div>';
function paint(){
  const s = st, keys = s.opts ? looksOf(s.D).slice(0, 2) : looksOf(s.D), sh = s.b.querySelector(".slk"), g = sh.querySelector(".slk-g"), top = g && !s.opts ? g.scrollTop : 0; sh.classList.toggle("slk-opts", s.opts); sh.classList.toggle("slk-blk", s.ink === "black"); sh.classList.remove("slk-ph");
  const card = k => { const n = nameOf(s.D, k); return '<div class="slk-c" data-k="' + k + '"><button type="button" data-lk="copy" data-v="' + k + '" aria-label="Copy ' + n + '"><span></span><em role="status"></em></button><p aria-hidden="true">' + n + '</p><button type="button" class="slk-s" data-lk="share" data-v="' + k + '">Save or share ' + n + '</button></div>'; };
  sh.innerHTML = '<div class="slk-h"><div><h2 id="slk-h">' + (s.opts ? 'Stats' : 'Share') + '</h2><p>' + (s.opts ? 'Pick what your pictures show' : 'Tap to copy, hold to save') + '</p></div>' + (s.opts ? '<button type="button" class="t" data-lk="done">Done</button>' : '<button type="button" data-lk="close" aria-label="Close">' + ico('<path d="M6 6l12 12M18 6 6 18"/>') + '</button>') + '</div>' +
    '<div class="slk-g">' + keys.map(card).join("") + '</div>' +
    (s.opts ? '<div class="slk-l">' + switches(s.D).map(([k, l, v]) => '<label><b>' + esc(l) + '</b><small>' + esc(v) + '</small><span class="np-sw"><input type="checkbox" role="switch" data-lks="' + k + '"' + (on(s.D, k) ? ' checked' : '') + ' aria-label="' + esc(l) + '"><i></i></span></label>').join("") + (s.D.garmin ? '<p>Garmin\'s name always shows on its workouts. Garmin requires it.</p>' : '') + '</div>'
      : '<div class="slk-f">' + dots() + '<button type="button" class="slk-o" data-lk="photo">On a photo</button><button type="button" class="slk-o" data-lk="opts">Stats</button><input type="file" accept="image/*" hidden></div>');
  if (top) sh.querySelector(".slk-g").scrollTop = top; return paintAll();
}
/* ---- on your own photo: drag it, pinch it, then save or share the whole picture. The photo stays on the phone ---- */
async function photo(file){
  const s = st, u = URL.createObjectURL(file), im = new Image(); im.src = u;
  try { await im.decode(); const k = Math.min(1, 1920 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); if (s !== st) return; s.ph = {c, key: s.last && looksOf(s.D).includes(s.last) ? s.last : looksOf(s.D)[0], x: .5, y: .75, z: 1}; stage(); }
  catch(e){ app.toast("Couldn't open that photo. Try another one."); } finally { URL.revokeObjectURL(u); }
}
function stage(){
  const s = st, sh = s.b.querySelector(".slk"); sh.classList.remove("slk-opts"); sh.classList.add("slk-ph");
  sh.innerHTML = '<div class="slk-h"><button type="button" data-lk="back" aria-label="Back">' + ico('<path d="M15 5l-7 7 7 7"/>') + '</button><div><h2 id="slk-h">On your photo</h2><p>Drag to move, pinch to resize</p></div></div><div class="slk-st"><div class="slk-p"><div class="slk-d" tabindex="0" role="group" aria-label="Overlay. Arrow keys move it, plus and minus resize it"></div></div></div>' +
    '<div class="slk-k" role="group" aria-label="Overlay">' + looksOf(s.D).map(k => '<button type="button" data-lk="look" data-v="' + k + '" aria-pressed="' + (k === s.ph.key) + '">' + nameOf(s.D, k) + '</button>').join("") + '</div><div class="slk-f">' + dots() + '<button type="button" class="btn primary slk-go" data-lk="save">Save or share</button></div>';
  s.ph.c.setAttribute("aria-hidden", "true"); sh.querySelector(".slk-p").prepend(s.ph.c); const el = sh.querySelector(".slk-st"), d = sh.querySelector(".slk-d");
  ["touchstart", "touchmove"].forEach(t => el.addEventListener(t, e => e.stopPropagation(), {passive: true}));   // the sheet's own swipe stays out of it
  const T = new Map(), gap = () => { const [a, b] = [...T.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
  el.addEventListener("pointerdown", e => { if (T.size > 1) return; try { el.setPointerCapture(e.pointerId); } catch(x){} T.set(e.pointerId, [e.clientX, e.clientY]); d.classList.add("on"); });
  el.addEventListener("pointermove", e => { const o = T.get(e.pointerId), P = s.ph; if (!o) return; const g = T.size > 1 ? gap() : 0; T.set(e.pointerId, [e.clientX, e.clientY]); if (g) P.z *= gap() / g; P.x += (e.clientX - o[0]) / P.w / T.size; P.y += (e.clientY - o[1]) / P.h / T.size; place(); });
  ["pointerup", "pointercancel"].forEach(t => el.addEventListener(t, e => { T.delete(e.pointerId); if (!T.size) d.classList.remove("on"); }));
  d.addEventListener("keydown", e => { const P = s.ph, m = {ArrowLeft: [-.02, 0], ArrowRight: [.02, 0], ArrowUp: [0, -.02], ArrowDown: [0, .02]}[e.key]; if (m){ P.x += m[0]; P.y += m[1]; } else if (/^[+=-]$/.test(e.key)) P.z *= e.key === "-" ? .93 : 1.07; else return; e.preventDefault(); place(); });
  return paintAll();
}
// the overlay stays whole inside the photo, and never so small that its smallest line is lost
function place(){
  const s = st, P = s.ph, d = s.b.querySelector(".slk-d"); if (!P || !d || !P.o) return; const u = Math.min(P.w, P.h * .75) / 393, W0 = P.o.w * u, H0 = P.o.h * u, most = Math.min(P.w / W0, P.h / H0); P.z = Math.min(most, 2.6, Math.max(Math.min(s.D.garmin ? 1 : .8, most), P.z));
  const a = W0 * P.z / 2 / P.w, b = H0 * P.z / 2 / P.h; P.x = Math.min(1 - a, Math.max(a, P.x)); P.y = Math.min(1 - b, Math.max(b, P.y)); d.style.width = W0 * P.z + "px"; d.style.height = H0 * P.z + "px"; d.style.transform = "translate(" + (P.x * P.w - W0 * P.z / 2) + "px," + (P.y * P.h - H0 * P.z / 2) + "px)";
}
function paintPhoto(s){
  const P = s.ph, r = s.b.querySelector(".slk-st"), box = s.b.querySelector(".slk-p"), k = Math.min(r.clientWidth / P.c.width, r.clientHeight / P.c.height); P.w = P.c.width * k; P.h = P.c.height * k; box.style.width = P.w + "px"; box.style.height = P.h + "px";
  const c = draw(s.D, P.key, s.ink, BIG); P.o = {c, w: c.width / BIG, h: c.height / BIG}; c.style.width = c.style.height = "100%"; c.setAttribute("aria-hidden", "true"); s.b.querySelector(".slk-d").replaceChildren(c); place();
}
async function whole(){   // the photo with the overlay on it, at the photo's own size
  const s = st, P = s.ph; await fonts(); await settle(s); const c = document.createElement("canvas"), g = c.getContext("2d"), z = P.z * Math.min(P.c.width, P.c.height * .75) / 393, o = draw(s.D, P.key, s.ink, z), w = o.width, h = o.height; c.width = P.c.width; c.height = P.c.height;
  g.drawImage(P.c, 0, 0); g.drawImage(o, Math.max(0, Math.min(c.width - w, P.x * c.width - w / 2)), Math.max(0, Math.min(c.height - h, P.y * c.height - h / 2))); return S.blob(c);
}
async function paintAll(){
  const s = st; await fonts(); if (s !== st || !s.b.isConnected) return; if (s.ph) return paintPhoto(s); const dpr = Math.max(2, Math.min(4, window.devicePixelRatio || 2));
  s.b.querySelectorAll(".slk-c").forEach(e => { const r = e.querySelector("span"), c = draw(s.D, e.dataset.k, s.ink, dpr, [r.clientWidth, r.clientHeight]); c.setAttribute("aria-hidden", "true"); r.replaceChildren(c); });
}
async function copy(key){
  const s = st; s.last = key; const ok = await S.copy(() => make(key)); if (!ok) return send(key);   // this browser can't copy pictures: offer it another way
  const e = s.b.querySelector('.slk-c[data-k="' + key + '"]'), m = e && e.querySelector("em"); haptic("success"); if (!m) return; m.textContent = "Copied"; e.classList.add("ok"); clearTimeout(e._t); e._t = setTimeout(() => { e.classList.remove("ok"); m.textContent = ""; }, 1800);
}
const send = key => S.send(st.a, () => make(key), key);
// hold: the card dips, and letting go opens the share sheet (browsers only open it from the end of a touch)
let hold = null;
function down(e){ const c = e.target.closest(".slk-c"); letGo = false; if (!c || e.button > 0) return; stop(); hold = {c, x: e.clientX, y: e.clientY, on: false, t: setTimeout(() => { if (!hold) return; hold.on = true; c.classList.add("held"); haptic("medium"); }, 420)}; }
function stop(){ if (hold){ clearTimeout(hold.t); hold.c.classList.remove("held"); } hold = null; }
let letGo = false;   // the click that follows a hold isn't a tap, however long the picture took to draw
function move(e){ if (!hold) return; if (e.type === "pointermove"){ if (!hold.on && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) stop(); return; } const h = hold; stop(); if (h.on && e.type === "pointerup"){ letGo = true; send(h.c.dataset.k); } }
function click(e){
  const t = e.target.closest("[data-lk]"); if (!t) return; const k = t.dataset.lk, v = t.dataset.v, s = st; e.stopPropagation();
  if (k === "close") return closeMenu();
  if (k === "photo") return s.b.querySelector("input[type=file]").click();
  if (k === "back"){ s.ph = null; paint(); const f = s.b.querySelector('[data-lk="photo"]'); if (f) f.focus({preventScroll: true}); return; }
  if (k === "look"){ s.ph.key = v; haptic("light"); s.b.querySelectorAll(".slk-k button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.v === v))); return paintAll(); }
  if (k === "save") return S.send(s.a, whole, "photo");
  if (k === "ink"){ if (s.ink === v) return; s.ink = v; S.save(j => { j.ink = v; }); haptic("light"); s.b.querySelector(".slk").classList.toggle("slk-blk", v === "black"); s.b.querySelectorAll(".slk-i").forEach(x => x.setAttribute("aria-checked", String(x.dataset.v === v))); return paintAll(); }
  if (k === "opts" || k === "done"){ s.opts = k === "opts"; paint(); const f = s.b.querySelector(s.opts ? ".slk-h .t" : ".slk-o"); if (f) f.focus({preventScroll: true}); return; }
  if (k === "share") return send(v);
  if (k === "copy"){ if (letGo && e.detail){ letGo = false; return; } copy(v); }
}
function change(e){ const x = e.target; if (x.type === "file"){ if (x.files && x.files[0]) photo(x.files[0]); return; } const k = x.dataset.lks; if (!k) return; haptic("light"); S.save(j => { j.looks = j.looks || {}; (j.looks[st.D.kind] = j.looks[st.D.kind] || {})[k] = e.target.checked; }); paintAll(); }
return {open, read, draw, pick, fonts, garminName, looksOf, at: () => st && st.ph};   // the rest is for the tests
};
