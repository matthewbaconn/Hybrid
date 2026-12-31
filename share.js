/* Share pictures (Dec 21, 2026). Boss: "more/different and better looking options for the sharing options when sharing an activity",
   "people love the trasnparent ones they can put over anything that go on clipboard", "you should be able to switch on and off of
   what you want one them". Loaded before index.html's own script; everything here runs only once the share screen opens, and uses
   the app's helpers (units, routes, lifts, haptics). Drawn on the phone: nothing is uploaded.
   - Two sets: see-through (first) and full pictures (Story or Square). Each kind of workout gets only the ones it has data for.
   - Garmin's API brand guidelines (v 6.30.2025): "The Garmin attribution must be visible in every image." So a picture made from a
     Garmin workout always carries the word Garmin and it has no switch. Any other source is off until the member turns it on.
   - The map is drawn from OpenFreeMap street data with its credit; the first and last 200 m of a route never show.
   Tests: tests/share_image.mjs */
window.MSShare = function(app){
"use strict";
// the app's own helpers, handed over by shareSheet() in index.html; lifts() and calm() are read each time because they change
const {ptsOf, a6hms, a6vu, a6lifts, liftVol, feedActs, uM, uPn, uPU, uDn, uDU, uDW, uWn, uWU, uW, adxSwimD, adxSwimP, adxSwimT, uS, uE, comma, esc, haptic, toast, closeMenu, capPlugin, isNativeIOS, DEV_NAME} = app;
const shC = {red: "#A81F23", bone: "#F6F2EB", night: "#090A0D", stone: "#B9B3AA", ash: "#6F6A64", rose: "#FF9AA5", good: "#30D158", goodInk: "#1E9E47", watch: "#FFD60A", route: "#FF2D2D", grey: "#5E5952", white: "#FFFFFF", mark: "#A81F23"};
const shT = {dark: {bg: shC.night, ink: shC.bone, sub: shC.stone, good: shC.good}, light: {bg: shC.bone, ink: shC.night, sub: shC.grey, good: shC.goodInk}, red: {bg: shC.red, ink: shC.bone, sub: shC.bone, good: shC.bone}};
const SH_W = 1080, SH_HIDE = 200, shMI = 1609.344;
const shFont = (f, px) => (f === "num" ? "700 " : "600 ") + px + "px MsShare-" + f + ", Archivo, system-ui, sans-serif";
let shFontsP = null;
function shFonts(){
  if (!shFontsP) shFontsP = Promise.all(["num", "mid", "text"].map(n => { const f = new FontFace("MsShare-" + n, "url(vendor/share/archivo-" + n + ".woff2)", {weight: n === "num" ? "700" : "600"}); return f.load().then(x => document.fonts.add(x)); })).catch(() => { shFontsP = null; });
  return shFontsP;
}

/* ---- what this workout has ---- */
const shLaps = a => { let l = null; try { l = a.laps ? (typeof a.laps === "string" ? JSON.parse(a.laps) : a.laps) : null; } catch(e){} return Array.isArray(l) ? l.filter(x => Array.isArray(x) && x[1] > 0) : []; };
const shTrack = a => { const r = app.track(a); return r && r.s === "ok" ? r : null; };   // the colored-route data, when the app has it
function shKind(a){
  const s = (a.name || "") + " " + (a.tag || "") + " " + (a.sport || "");
  if (/hyrox/i.test(s)) return "hyrox";
  if (["run", "bike", "swim", "lift"].includes(a.type)) return a.type;
  return /walk|hik/i.test((HP.sportOf(a).label || "") + " " + s) ? "walk" : "other";
}
// the route without its first and last 200 m, so a shared picture never shows where someone lives. null when too little is left.
function shPts(a){
  const tr = shTrack(a), raw = tr ? tr.pts : ptsOf(a); if (!raw || raw.length < 3) return null;
  const d = [0]; for (let i = 1; i < raw.length; i++){ const [y0, x0] = raw[i - 1], [y1, x1] = raw[i], k = Math.cos(y0 * Math.PI / 180); d.push(d[i - 1] + Math.hypot(y1 - y0, (x1 - x0) * k) * 111320); }
  const L = d[d.length - 1]; if (L < 3 * SH_HIDE) return null;
  const at = m => { let i = 1; while (d[i] < m) i++; const t = (m - d[i - 1]) / (d[i] - d[i - 1] || 1); return [raw[i - 1][0] + (raw[i][0] - raw[i - 1][0]) * t, raw[i - 1][1] + (raw[i][1] - raw[i - 1][1]) * t]; };
  const a0 = SH_HIDE, b0 = L - SH_HIDE, P = [at(a0)], ix = [-1]; raw.forEach((p, i) => { if (d[i] > a0 && d[i] < b0){ P.push(p); ix.push(i); } }); P.push(at(b0)); ix.push(-1);
  if (P.length < 3) return null;
  P.ix = ix; return P;   // ix: each point's place in the full route, for the pace colours
}
const SH_ST = ["Ski", "Sled push", "Sled pull", "Burpee jumps", "Row", "Farmers carry", "Lunges", "Wall balls"];
// lap bars: {t, rows: [{l, s, v, alt}], mode}. Miles or km on a run, 100s in a pool, the 8 runs and 8 stations of a HYROX.
function shBars(a, kind){
  const L = shLaps(a);
  if (kind === "hyrox"){
    if (L.length !== 16 || !L.every((l, i) => i % 2 ? l[0] < 700 : l[0] > 700 && l[0] < 1400)) return null;   // only a clean run, station, run, station recording
    return {t: "HYROX, " + a6hms(L.reduce((t, l) => t + l[1], 0)), mode: "time", rows: L.map((l, i) => ({l: i % 2 ? SH_ST[(i - 1) / 2] : "Run " + (i / 2 + 1), s: l[1], v: a6hms(l[1]), alt: i % 2 === 1}))};
  }
  const R = L.filter(l => l[0] > 50); if (R.length < 2) return null;
  if (kind === "run"){
    const near = m => R.slice(0, -1).every(l => Math.abs(l[0] - m) < m * .05) && R[R.length - 1][0] < m * 1.05, u = near(shMI) && !uM() ? "Every mile" : near(1000) && uM() ? "Every kilometer" : "Every lap", unit = u === "Every mile" ? shMI : 1000;
    if (R.length > 26) return null;
    return {t: u, rows: R.map((l, i) => ({l: u !== "Every lap" && i === R.length - 1 && l[0] < unit * .95 ? (l[0] / unit).toFixed(2).replace(/^0/, "") : String(i + 1), s: l[1] / (l[0] / shMI), v: uPn(l[1] / (l[0] / shMI))}))};
  }
  if (kind === "swim"){
    if (!adxSwimP(a)) return null;   // no pace without knowing the rest, so no pace bars either
    const U = uM() ? 100 : 91.44, rows = []; let m = 0, s = 0;
    for (const l of R){ m += l[0]; s += l[1]; if (m >= U * .97){ rows.push([m, s]); m = 0; s = 0; } }   // a watch's 50s or 25s add up to 100s
    if (rows.length < 2 || rows.length > 20 || !rows.every(r => Math.abs(r[0] - U) < U * .06)) return null;
    return {t: "Every 100", rose: true, rows: rows.map((r, i) => ({l: String((i + 1) * 100), s: r[1] / r[0] * U, v: HU.mss(r[1] / r[0] * U)}))};
  }
  return null;
}
// height along the way, from the same data as the hill colours
function shElev(a){
  const t = shTrack(a), e = t && t.t && t.t.e; if (!e || e.length < 20) return null;
  const v = e.map((x, i) => x == null ? (e[i - 1] == null ? null : e[i - 1]) : x).filter(x => x != null), o = []; for (let i = 0; i < 200; i++) o.push(v[Math.round(i / 199 * (v.length - 1))]);
  return Math.max(...o) - Math.min(...o) >= 8 ? o : null;
}
function shLifts(a){
  const rows = a6lifts(a, feedActs()).filter(r => r.weight > 0 && r.reps > 0), by = {};
  rows.forEach(r => { const k = r.ex.toLowerCase(); if (!by[k] || r.weight > by[k].weight) by[k] = r; });
  return Object.values(by).map(r => { const k = r.ex.toLowerCase(), was = Math.max(0, ...app.lifts().filter(x => x.ex && x.ex.toLowerCase() === k && x.date < r.date && x.weight > 0).map(x => x.weight)); return {ex: r.ex, w: r.weight, reps: r.reps, up: was && r.weight > was ? r.weight - was : 0}; })
    .sort((x, y) => (y.up > 0) - (x.up > 0) || y.w - x.w);
}
const SH_SRC = {garmin: "Garmin", strava: "Strava", apple: "Apple Health"};
// everything that can go on a picture: k key, l label, v value, u unit, w the word under a huge number
function shFacts(a){
  const kind = shKind(a), F = [], add = (k, l, v, u, w) => { if (v != null && v !== "") F.push({k, l, v: String(v), u: u || "", w: w || l.toLowerCase()}); };
  const pts = shPts(a), sec = kind === "swim" ? Math.round(adxSwimT(a).sec) : kind === "run" && a.mi > 0 ? HP.runSecs(a) : (a.minutes || 0) * 60, bars = shBars(a, kind), lifts = kind === "lift" ? shLifts(a) : [];
  if (kind === "hyrox"){
    if (sec) add("time", "Time", bars ? a6hms(bars.rows.reduce((t, r) => t + r.s, 0)) : a6hms(sec), "", "finish time");
    if (bars){ const s = o => bars.rows.filter(r => !!r.alt === o).reduce((t, r) => t + r.s, 0); add("runs", "Runs", a6hms(s(false)), "", "on the runs"); add("stations", "Stations", a6hms(s(true)), "", "on the stations"); }
    if (a.mi > 0) add("dist", "Distance", (+uDn(a.mi, 1)).toFixed(1), uDU(), uDW());
  } else if (kind === "lift"){
    const rows = a6lifts(a, feedActs()), vol = rows.reduce((t, r) => t + liftVol(r), 0), sets = rows.reduce((t, r) => t + (r.sets || 0), 0);
    if (vol > 0) add("vol", "Lifted", comma(Math.round(uWn(vol))), uWU(), uWU() + " lifted");
    if (sets > 0) add("sets", "Sets", sets, "", "sets");
    if (a.minutes > 0) add("time", "Time", Math.round(a.minutes), "min", "minutes");
    const n = lifts.filter(x => x.up).length; if (n) add("best", n > 1 ? "New bests" : "New best", n, "", n > 1 ? "new bests" : "new best");
  } else {
    if (a.mi > 0){
      if (kind === "swim") add("dist", "Distance", adxSwimD(a).replace(/ .*/, ""), uM() ? "m" : "yd", uM() ? "meters" : "yards");
      else { const d = +uDn(a.mi, 2); add("dist", "Distance", kind === "run" ? d.toFixed(2).replace(/\.00$/, ".0") : d >= 100 ? String(Math.round(d)) : d.toFixed(1), uDU(), uDW()); }
    }
    if (sec) kind === "other" ? add("time", "Time", Math.round(sec / 60), "min", "minutes") : add("time", "Time", a6hms(sec), "", kind === "swim" && !adxSwimP(a) ? "total time" : "of moving");
    if (a.mi > 0 && sec){
      if (kind === "run" || kind === "walk") add("pace", "Pace", uPn(sec / a.mi), uPU(), "pace");
      else if (kind === "bike"){ const [v, u] = a6vu(uS(a.mi / sec * 3600)); add("pace", "Speed", v, u, u); }
      else if (kind === "swim" && adxSwimP(a)) add("pace", "Per 100 " + (uM() ? "m" : "yd"), adxSwimP(a).split("/")[0], "", "per 100 " + (uM() ? "m" : "yd"));
    }
    if (a.elev_ft > 0){ const [v, u] = a6vu(uE(a.elev_ft)); add("climb", "Climb", v, u, u + " up"); }
  }
  if (a.avg_hr) add("hr", "Avg heart rate", a.avg_hr, "bpm", "bpm");
  if (a.cal) add("cal", "Calories", comma(a.cal), "", "calories");
  const md = app.medal ? app.medal(a) : null; if (md) add("medal", md.t, md.n, md.u);   // off until switched on
  const src = SH_SRC[a.source] || DEV_NAME[a.source] || "";
  return {kind, F, pts, bars, lifts, elev: shElev(a), best: lifts.find(x => x.up) || null, name: a.name || "Workout", src, garmin: a.source === "garmin"};
}
// the pictures this workout gets: [key, name]
function shStyles(D, see){
  const L = [];
  if (see){
    if (D.pts) L.push(["route", "Route"]);
    if (D.best) L.push(["best", "New best"]);
    if (D.lifts.length) L.push(["lifts", "Top lifts"]);
    if (D.bars) L.push(["bars", D.kind === "hyrox" ? "Runs and stations" : D.bars.t]);
    if (D.elev) L.push(["climb", "The climb"]);
    if (D.F.filter(f => SH_BASE.includes(f.k)).length > 1) L.push(["stack", "Stacked"], ["line", "One line"]);
    L.push(["number", "Big number"]);
  } else {
    L.push(["photo", "Photo"]);
    if (D.pts) L.push(["map", "Map"]);
    if (D.lifts.length) L.push(["bar", "The bar"]);
    if (D.best) L.push(["best", "New best"]);
    if (D.bars) L.push(["bars", D.kind === "hyrox" ? "Runs and stations" : D.bars.t]);
    if (D.elev) L.push(["climb", "The climb"]);
    L.push(["number", "Big number"]);
  }
  return L;
}
/* ---- what shows: each style has its own quiet start; a switch the member has touched wins on every style, for that kind of workout ---- */
const SH_BASE = ["dist", "vol", "time", "pace", "sets", "runs", "stations", "climb", "best"];
const SH_ON = {"s.route": ["dist"], "s.number": ["head"], "s.climb": ["climb"], "s.best": [], "s.lifts": [], "s.bars": [], "s.stack": ["dist", "vol", "pace", "time", "sets", "runs", "stations"], "s.line": ["dist", "vol", "pace", "time", "sets", "runs", "stations"],
  "f.bars": ["dist", "time"], "f.bar": ["name", "time", "sets"], "f.best": [], "f.climb": ["name", "climb", "dist", "time"], "f.number": ["name", ...SH_BASE], "f.photo": ["route", ...SH_BASE], "f.map": ["tint", ...SH_BASE]};
let shSt = null;   // the open share screen: {a, D, see, i, size, ink, photo, opts}
function shSaved(){ try { const j = JSON.parse(localStorage.getItem("hy-share") || "{}"); return j && typeof j === "object" ? j : {}; } catch(e){ return {}; } }
function shSave(fn){ const j = shSaved(); fn(j); try { localStorage.setItem("hy-share", JSON.stringify(j)); } catch(e){} }
function shOn(D, key, k){
  const c = (shSaved().on || {})[D.kind] || {}; if (typeof c[k] === "boolean") return c[k];
  if (D.kind === "hyrox" && k === "dist") return false;
  const def = SH_ON[key] || []; return def.includes(k) || (def.includes("head") && D.F[0] && D.F[0].k === k);
}
// the switches for one style, in order
function shSwitches(D, key){
  const L = D.F.map(f => [f.k, f.l, f.v + (f.u ? (/^\//.test(f.u) ? "" : " ") + f.u : "")]);
  if (key === "f.photo" && D.pts) L.push(["route", "Route", ""]);
  if (key === "f.map" && D.kind === "run" && shSt && shTrack(shSt.a)) L.push(["tint", "Pace colors", ""]);
  L.push(["name", "Workout name", D.name]);
  if (D.src && !D.garmin) L.push(["src", "App or watch", D.src]);
  return L;
}

/* ---- drawing: small blocks {w, h, d(g, x, y)} laid out top to bottom ---- */
const shG = (() => { let g = null; return () => g || (g = document.createElement("canvas").getContext("2d")); })();
function shText(s, f, px, ink, max){
  const g = shG(); s = String(s); g.font = shFont(f, px);
  if (max && g.measureText(s).width > max){ while (s.length > 2 && g.measureText(s + "…").width > max) s = s.slice(0, -1).trimEnd(); s += "…"; }
  const m = g.measureText(s), up = px * .7;
  return {w: m.width, h: up, d(c, x, y){ c.font = shFont(f, px); c.fillStyle = ink; c.textAlign = "left"; c.textBaseline = "alphabetic"; c.fillText(s, x, y + up); }};
}
// a huge figure with its small unit; shrinks to fit
function shNum(v, u, px, ink, max, small){
  let a, b, gap; const k = small || .25, mk = () => { a = shText(v, "num", px, ink); b = u ? shText(u, "mid", px * k, ink) : null; gap = b ? px * .05 : 0; };
  mk(); const w = a.w + gap + (b ? b.w : 0); if (max && w > max){ px *= max / w; mk(); }
  return {w: a.w + gap + (b ? b.w : 0), h: a.h, tail: /,/.test(v) ? px * .16 : 0, d(c, x, y){ a.d(c, x, y); if (b) b.d(c, x + a.w + gap, y + a.h - b.h); }};
}
const shVU = f => f.v + (f.u ? (/^\//.test(f.u) ? "" : " ") + f.u : "");
// figures side by side with small labels; more than three go on a second line
function shRow(F, px, ink, sub, max, mid){
  const rows = []; if (F.length === 4) rows.push(F.slice(0, 2), F.slice(2)); else for (let i = 0; i < F.length; i += 3) rows.push(F.slice(i, i + 3));
  const make = p => rows.map(r => { const c = r.map(f => [shText(shVU(f), "mid", p, ink), shText(f.l, "text", p * .47, sub)]), w = c.map(x => Math.max(x[0].w, x[1].w)); return {c, w, W: w.reduce((t, x) => t + x, 0) + (c.length - 1) * p * .85}; });
  let R = make(px); const W0 = Math.max(0, ...R.map(r => r.W)); if (W0 > max){ px *= max / W0; R = make(px); }
  const rh = px * .7 + px * .3 + px * .33, gap = px * .62, W = Math.max(0, ...R.map(r => r.W));
  return {w: W, h: R.length ? R.length * rh + (R.length - 1) * gap : 0, d(c, x, y){ R.forEach((r, i) => { let q = x + (mid ? (W - r.W) / 2 : 0); const yy = y + i * (rh + gap); r.c.forEach(([v, l], j) => { v.d(c, q, yy); l.d(c, q, yy + px); q += r.w[j] + px * .85; }); }); }};
}
// the logo: Daniel's M and MILESET, the same shapes as tools/logo.mjs. The M in one colour, always the medal's too
const SH_MARK = "M334.66 0L278.17 0C267.97 0 258.16 3.91 250.77 10.93L177.38 75.47L104.75 11.05C97.34 3.96 87.48 0 77.23 0L20.27 0L0 266.04L43.03 266.04C63.41 266.04 80.52 250.7 82.73 230.44L95.95 109.45L59.13 59.49L151.36 140.36C137.29 149.05 127.91 164.61 127.91 182.36C127.91 209.61 150 231.7 177.25 231.7C204.5 231.7 226.59 209.61 226.59 182.36C226.59 164.66 217.27 149.14 203.27 140.44L295.64 59.33L258.65 109.52L272.01 230.49C274.24 250.72 291.34 266.04 311.7 266.04L354.77 266.04Z", SH_WORD = "M74.28 1.9L49.81 25.75L24.38 1.9L0 1.9L0 77.24L24.38 77.24L24.38 40.52L49.72 65.55L59.66 55.4L74.29 40.52L74.29 77.24L99.19 77.24L99.19 1.9ZM119.42 1.9L146.65 1.9L146.65 77.24L119.42 77.24ZM168.02 1.9L195.25 1.9L195.25 55.4L235.77 55.4L235.77 77.24L168.02 77.24ZM320.35 75.13C317.41 70.37 315.28 64.63 313.93 57.93L280.43 57.93L280.43 48.86L312.63 48.86C312.35 45.67 312.2 42.31 312.2 38.76C312.2 36.49 312.27 34.3 312.39 32.19L280.43 32.19L280.43 23.74L313.27 23.74C314.71 14.54 317.62 7.26 321.99 1.9L253.83 1.9L253.83 77.24L321.76 77.24C321.28 76.57 320.8 75.87 320.35 75.13ZM405.84 38.2C401.45 34.54 394.15 31.87 383.95 30.18L366.85 27.33C364.39 26.91 362.73 26.42 361.89 25.85C361.05 25.29 360.62 24.45 360.62 23.32C360.62 21.78 361.59 20.6 363.53 19.79C365.46 18.98 368.22 18.57 371.81 18.57C375.4 18.57 378.16 19.14 380.09 20.26C380.91 20.73 381.63 21.35 382.26 21.93C382.99 22.6 383.94 22.98 384.93 22.98L410.22 22.98C408.18 7.91 395.73 0 372.87 0C360.77 0 351.27 2.13 344.37 6.38C337.48 10.64 334.03 16.53 334.03 24.06C334.03 30.67 336.53 35.98 341.53 39.99C346.52 44 354.22 46.82 364.63 48.44L378.25 50.55C380.92 50.97 382.8 51.53 383.89 52.23C384.98 52.94 385.53 53.85 385.53 54.98C385.53 58.71 381.2 60.57 372.55 60.57C365.66 60.57 361.29 58.46 359.46 54.22C358.83 52.77 357.42 51.81 355.84 51.81L332.03 51.81C333.64 70.04 347.12 79.14 372.44 79.14C399.11 79.14 412.44 70.77 412.44 54.03C412.44 47.13 410.24 41.86 405.84 38.2ZM432.39 1.9L500.56 1.9L500.56 23.74L458.98 23.74L458.98 32.19L498.45 32.19L498.45 48.86L458.98 48.86L458.98 57.93L500.56 57.93L500.56 77.24L432.39 77.24ZM544.21 23.74L517.51 23.74L517.51 1.9L598.13 1.9L598.13 23.74L571.43 23.74L571.43 77.24L544.21 77.24Z";
// One red (Boss, Dec 31): #A81F23. On dark and over photos it is too deep to stand alone, so everything red there wears a thin light edge (e wide)
const shEdge = ink => ink === shC.night ? null : shC.bone;
function shShape(c, d, x, y, k, fill, edge, e){ const p = new Path2D(d); c.save(); c.translate(x, y); c.scale(k, k); if (edge){ c.strokeStyle = edge; c.lineWidth = 2 * e / k; c.lineJoin = "round"; c.stroke(p); } c.fillStyle = fill; c.fill(p); c.restore(); }
// the M always sits above the word (Boss, Dec 28), centered and sized as in Daniel's stacked file. w: how wide the word is
function shLogo(w, ink, mark){
  const wk = w / 598.13, k = w * .33 / 354.77, top = 266.04 * k + 54.6 * wk;
  return {w, h: top + 79.14 * wk, d(c, x, y){ shShape(c, SH_MARK, x + w * .335, y, k, mark, mark === shC.mark ? shEdge(ink) : null, w * .012); shShape(c, SH_WORD, x, y + top, wk, ink); }};
}
const shMerc = ([y, x]) => { const s = Math.sin(y * Math.PI / 180); return [(x + 180) / 360, .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; };
function shFit(pts, w, h, pad){
  const q = pts.map(shMerc); let x0 = 1, x1 = 0, y0 = 1, y1 = 0; q.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
  const s = Math.min((w - 2 * pad) / Math.max(x1 - x0, 1e-9), (h - 2 * pad) / Math.max(y1 - y0, 1e-9));
  return {q, s, tx: w / 2 - (x0 + x1) / 2 * s, ty: h / 2 - (y0 + y1) / 2 * s, w: (x1 - x0) * s, h: (y1 - y0) * s};
}
const shLine = (c, P, w, col, dash) => { c.beginPath(); P.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.lineJoin = "round"; c.lineCap = dash ? "butt" : "round"; c.lineWidth = w; c.strokeStyle = col; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); };
function shRoute(pts, w, h, sw, col, edge){
  const f = shFit(pts, w, h, sw), W = Math.max(f.w + 2 * sw, 60), H = Math.max(f.h + 2 * sw, 60);   // hug the line
  const g = shFit(pts, W, H, sw), P = g.q.map(([x, y]) => [x * g.s + g.tx, y * g.s + g.ty]);
  return {w: W, h: H, d(c, x, y){ const Q = P.map(p => [p[0] + x, p[1] + y]); if (edge) shLine(c, Q, sw * 1.35, edge); shLine(c, Q, sw, col); }};
}
const shBox = (c, x, y, w, h, r, col, edge, e = 3) => { if (edge){ shBox(c, x, y, w, h, r, edge); x += e; y += e; w -= 2 * e; h -= 2 * e; r = [].concat(r).map(v => Math.max(0, v - e)); } c.fillStyle = col; c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); c.fill(); };
// the loaded bar, plates worked out from the weight (45 lb / 20 kg bar)
function shBarbell(lb, w, h, plate, alt, edge){
  const kg = uM(), P = kg ? [[25, 1, 62], [20, .92, 54], [15, .8, 46], [10, .64, 38], [5, .46, 28], [2.5, .36, 20], [1.25, .3, 14]] : [[45, 1, 62], [35, .84, 50], [25, .7, 42], [10, .52, 30], [5, .4, 22], [2.5, .3, 16]];
  let s = ((kg ? lb * .45359237 : lb) - (kg ? 20 : 45)) / 2 + .2; const on = []; for (const p of P) while (s >= p[0] && on.length < 9){ on.push(p); s -= p[0]; }
  const k = w / 960, cy = h / 2, tot = on.reduce((t, p) => t + p[2] + 5, 0), q = Math.min(1, 230 / Math.max(tot, 1)), col = Math.max(170, tot * q + 20);
  return {w, h, d(c, x, y){ c.save(); c.translate(x, y); c.scale(k, 1); shBox(c, 0, cy - 9, 960, 18, 4, shC.ash);
    let e = col; shBox(c, e, cy - 24, 16, 48, 4, shC.stone); shBox(c, 960 - e - 16, cy - 24, 16, 48, 4, shC.stone);
    on.forEach((p, i) => { const pw = p[2] * q, ph = p[1] * h, f = i === 0 || p[0] === on[0][0] ? plate : p[1] >= .6 ? alt : shC.stone; e -= pw + 5; const ed = f === plate ? edge : null; shBox(c, e, cy - ph / 2, pw, ph, 10, f, ed); shBox(c, 960 - e - pw, cy - ph / 2, pw, ph, 10, f, ed); }); c.restore(); }};
}
function shHills(E, w, h, base, col, edge){
  const lo = Math.min(...E), hi = Math.max(...E);
  return {w, h: h + base, d(c, x, y){ c.fillStyle = col; c.beginPath(); c.moveTo(x, y + h + base); E.forEach((e, i) => c.lineTo(x + i / (E.length - 1) * w, y + h - (e - lo) / (hi - lo) * h * .96)); c.lineTo(x + w, y + h + base); c.closePath(); c.fill(); if (edge) shLine(c, E.map((e, i) => [x + i / (E.length - 1) * w, y + h - (e - lo) / (hi - lo) * h * .96]), 5, edge); }};
}
const shFlow = (B, gap) => { B = B.filter(b => b && b.h > 0); B.forEach((b, i) => { if (i && B[i - 1].tail) b.gap = Math.max(b.gap != null ? b.gap : gap, B[i - 1].tail + 22); });   // a comma hangs below the line
  return {w: Math.max(0, ...B.map(b => b.w)), h: B.reduce((t, b, i) => t + b.h + (i ? (b.gap != null ? b.gap : gap) : 0), 0), B, gap}; };
function shPut(c, fl, x, y, mid){ fl.B.forEach((b, i) => { if (i) y += b.gap != null ? b.gap : fl.gap; b.d(c, mid ? x + (fl.w - b.w) / 2 : x, y); y += b.h; }); }
const shGap = (b, gap) => { if (b) b.gap = gap; return b; };

/* ---- see-through pictures: cropped tight, nothing behind them ---- */
function shSee(D, st, ink, S){
  const key = "s." + st, on = k => shOn(D, key, k), F = D.F.filter(f => on(f.k)), red = shC.red, ed = shEdge(ink), M = 820;
  let mid = true, B = [];
  const title = on("name") ? shText(D.name, "text", 54, ink, M) : null;
  const row = L => L.length ? shGap(shRow(L, 60, ink, ink, M, mid), 46) : null;
  if (st === "route"){ const [h, ...r] = F; B = [shRoute(D.pts, 620, 620, 20, red, ed), title, h && shNum(h.v, h.u, 190, ink, M, .32), row(r)]; }
  else if (st === "number"){
    const [h, ...r] = F.length ? F : [null]; B = [title, h && shNum(h.v, "", h.v.length > 5 ? 380 : 520, ink, M), h && shGap(shText(h.w, "text", 78, ink, M), 40), row(r)];
  } else if (st === "line") B = [title, shGap(shRow(F, 78, ink, ink, 980, true), 40)];
  else if (st === "stack"){ mid = false; B = [title, ...F.slice(0, 6).map(f => shNum(f.v, f.k === "dist" || f.k === "pace" && f.u || f.k === "vol" || f.k === "hr" ? f.u : f.k === "time" ? f.u : f.k === "climb" ? f.u + " up" : f.w, 185, ink, M, .32))]; }
  else if (st === "climb"){ mid = false; const [h, ...r] = [...F].sort((x, y) => (y.k === "climb") - (x.k === "climb")); B = [title, shHills(D.elev, M, 250, 30, red, ed), h && shNum(h.v, h.k === "climb" ? h.u + " up" : h.u, 190, ink, M, .32), row(r)]; }
  else if (st === "best"){ mid = false; const b = D.best; B = [title, shBarbell(b.w, 780, 190, red, ink, ed), shNum(comma(uWn(b.w)), uWU() + " x " + b.reps, 190, ink, 780, .32), shText(b.ex, "text", 56, ink, 780), row(F)]; }
  else if (st === "lifts"){ mid = false; B = [title, ...D.lifts.slice(0, 4).map(l => { const v = shNum(comma(uWn(l.w)), "x " + l.reps, 120, ink, 400, .46), n = shText(l.ex, "mid", 58, ink, 780 - v.w - 40); return {w: 780, h: v.h, gap: 40, d(c, x, y){ n.d(c, x, y + v.h - n.h); v.d(c, x + 780 - v.w, y); }}; }), row(F)]; }
  else if (st === "bars"){
    mid = false; const R = D.bars.rows, n = R.length, h = n > 20 ? 24 : n > 13 ? 34 : n > 8 ? 44 : 54, V = R.map(r => r.s), hi = Math.max(...V), lo = Math.min(...V), time = D.bars.mode === "time";
    B = [shText(D.bars.t, "text", 56, ink, M), title, {w: 760, h: n * (h + 8) - 8, d(c, x, y){ R.forEach((r, i) => { const w = 760 * (time ? .12 + .5 * r.s / hi : .4 + .4 * (hi > lo ? (hi - r.s) / (hi - lo) : 1)), yy = y + i * (h + 8);
      shBox(c, x, yy, w, h, [0, 10, 10, 0], time && r.alt ? ink : D.bars.rose ? shC.rose : red, time && r.alt || D.bars.rose ? null : ed); const v = shText(r.v, "mid", h * .86, ink); v.d(c, x + w + 18, yy + (h - v.h) / 2); if (time){ const l = shText(r.l, "text", h * .7, ink); l.d(c, x + w + 18 + h * 2.5, yy + (h - l.h) / 2); } }); }}, row(F)];
  }
  // the small sign-off: the mark, then Garmin on a Garmin workout (its rules) or the source the member switched on
  B.push(shGap(shLogo(196, ink, shC.mark), 44)); const src = D.garmin ? "Garmin" : D.src && on("src") ? D.src : ""; if (src) B.push(shGap(shText(src, "text", 30, ink), 18));
  const fl = shFlow(B, 40), pad = 28, W = Math.ceil(fl.w + 2 * pad), H = Math.ceil(fl.h + 2 * pad), c = document.createElement("canvas"); c.width = Math.round(W * S); c.height = Math.round(H * S);
  const g = c.getContext("2d"); g.scale(S, S); shPut(g, fl, pad, pad, mid); return c;   // never filled: see-through
}

/* ---- full pictures ---- */
async function shFull(D, st, size, S, photo){
  const key = "f." + st, on = k => shOn(D, key, k), F = D.F.filter(f => on(f.k)), tall = size !== "sq", W = SH_W, H = tall ? 1920 : 1080, X = 60, M = W - 2 * X;
  const T = shT[st === "number" ? (D.kind === "other" ? "dark" : "red") : st === "climb" || st === "best" || D.kind === "swim" && st === "bars" || D.kind === "walk" && st === "map" ? "light" : "dark"];
  const c = document.createElement("canvas"); c.width = Math.round(W * S); c.height = Math.round(H * S); const g = c.getContext("2d"); g.scale(S, S); g.fillStyle = T.bg; g.fillRect(0, 0, W, H);
  const footY = tall ? H - 313 : H - 160, src = D.garmin ? "Garmin" : D.src && on("src") ? D.src : "";   // Stories keep the bottom clear for the reply bar
  const foot = (ink, sub, mark) => { const lg = shLogo(204, ink, mark || shC.mark); lg.d(g, X, footY); if (src){ const s = shText(src, "text", 28, sub); s.d(g, W - X - s.w, footY + lg.h - 13.5 - s.h / 2); } };
  const title = on("name") ? D.name : "";
  // headline and figures, sitting just above the sign-off; returns where they start
  const low = (ink, sub, px, o = {}) => { const [h, ...r] = F, B = [o.title && title ? shText(title, "text", 46, ink, M) : null, h && shNum(h.v, h.u, px, ink, o.max || M), r.length ? shGap(shRow(r, tall ? 62 : 54, ink, sub, M), tall ? 56 : 44) : null], fl = shFlow(B, 40), y = footY - (tall ? 62 : 46) - fl.h; shPut(g, fl, X, y); return y; };
  const head = (t, sub, col) => { const y = tall ? 250 : 64; shText(t, "mid", 82, T.ink, M).d(g, X, y); if (sub) shText(sub, "text", 40, col || T.sub, M).d(g, X, y + 92); return y + (sub ? 160 : 90); };
  const line = F.map(f => f.k === "dist" || f.k === "time" || f.k === "pace" ? shVU(f) : f.k === "climb" ? shVU(f) + " up" : f.k === "hr" ? shVU(f) : shVU(f) + " " + f.w.replace(/^\S+ (?=lifted)/, "")).join(", ");
  if (st === "photo"){
    if (photo){ const k = Math.max(W / photo.width, H / photo.height), w = photo.width * k, h = photo.height * k; g.drawImage(photo, (W - w) / 2, (H - h) * .35, w, h); }
    else { g.fillStyle = "#3A3B42"; g.fillRect(0, 0, W, H); }
    const y0 = H * (tall ? .5 : .32), gr = g.createLinearGradient(0, y0, 0, H); gr.addColorStop(0, "rgba(9,10,13,0)"); gr.addColorStop(.45, "rgba(9,10,13,.62)"); gr.addColorStop(1, "rgba(9,10,13,.82)"); g.fillStyle = gr; g.fillRect(0, y0, W, H - y0);   // only so the words read on any photo
    const rt = D.pts && on("route") ? shRoute(D.pts, 230, tall ? 300 : 230, 11, shC.red, shC.bone) : null, y = low(shC.bone, shC.bone, tall ? 320 : 240, {title: true, max: rt ? M - 270 : M});
    if (rt) rt.d(g, W - X - rt.w, Math.max(60, y + (tall ? 224 : 168) - rt.h)); foot(shC.bone, shC.bone);
  } else if (st === "map"){
    const rows = Math.ceil(Math.max(0, F.length - 1) / 3), ph = tall ? 736 + (F.length === 5 || F.length === 4 || F.length > 5 ? 110 : 0) : 486 + (rows > 1 || F.length === 5 ? 100 : 0), mh = H - ph;
    const m = await shMap(D, W, mh, T === shT.light); g.save(); g.beginPath(); g.rect(0, 0, W, mh); g.clip(); g.drawImage(m.c, 0, 0, W, mh); g.restore();
    if (m.ok){ const t = shText("OpenFreeMap © OpenMapTiles © OpenStreetMap", "text", 21, T.ink); g.globalAlpha = .82; shBox(g, W - t.w - 32, mh - 38, t.w + 32, 38, [12, 0, 0, 0], T.bg); g.globalAlpha = 1; t.d(g, W - t.w - 16, mh - 26); }
    const y = low(T.ink, T.sub, tall ? 230 : 165, {title: true, max: m.key ? 640 : M});
    if (m.key){ const K = [[shC.good, "Easy pace"], [shC.watch, "A bit fast"], [shC.route, "Too fast"]].filter((_, i) => m.key[i]), off = (tall ? 161 : 115) - (K.length - 1) * 44 - 22; K.forEach(([col, l], i) => { const yy = y + (title ? 72 : 0) + off + i * 44; shBox(g, 800, yy + 4, 54, 14, 7, col); if (col === shC.route) for (let q = 808; q < 850; q += 12) { g.fillStyle = shC.night; g.fillRect(q, yy + 4, 3, 14); } shText(l, "text", 28, T.ink).d(g, 870, yy + 1); }); }
    foot(T.ink, T.sub);
  } else if (st === "number"){
    if (title) shText(title, "text", 60, T.ink, M).d(g, X, tall ? 270 : 70);
    const [h, ...r] = F, B = [h && shNum(h.v, "", tall ? 760 : 560, T.ink, M), h && shText(h.w, "text", tall ? 104 : 74, T.ink, M), r.length ? shGap(shRow(r, tall ? 68 : 56, T.ink, T.ink, M), tall ? 120 : 60) : null], fl = shFlow(B, tall ? 60 : 38);
    shPut(g, fl, X, footY - (tall ? 90 : 56) - fl.h); foot(T.ink, T.ink, T === shT.red ? T.ink : shC.mark);
  } else if (st === "bars"){
    const y = head(D.bars.t, [title, D.kind === "hyrox" && !F.some(f => f.k === "hr" || f.k === "cal") ? "8 runs in red, 8 stations" : line].filter(Boolean).join(", ")), R = D.bars.rows, n = R.length, y1 = footY - (tall ? 60 : 40), rh = Math.min(tall ? 150 : 110, (y1 - y) / n), V = R.map(r => r.s), hi = Math.max(...V), lo = Math.min(...V), best = V.indexOf(lo), px = Math.min(62, rh * .6);
    R.forEach((r, i) => { const time = D.bars.mode === "time", w = W * (time ? .3 + .68 * r.s / hi : .52 + .46 * (hi > lo ? (hi - r.s) / (hi - lo) : 1)), yy = y + i * rh, alt = time ? r.alt : i === best;
      shBox(g, 0, yy + 3, w, rh - 6, [0, 14, 14, 0], alt ? T.ink : D.bars.rose ? shC.rose : shC.red, alt || D.bars.rose ? null : shEdge(T.ink)); const ink = alt ? T.bg : D.bars.rose ? shC.night : shC.bone, l = shText(r.l, "text", px * (time ? .86 : .9), ink), v = shText(r.v, "mid", px, ink); l.d(g, X, yy + (rh - l.h) / 2); v.d(g, w - 28 - v.w, yy + (rh - v.h) / 2); });
    foot(T.ink, T.sub);
  } else if (st === "bar"){
    const y = head(title || "Strength", line), L = D.lifts.slice(0, 3), y1 = footY - (tall ? 70 : 40), rh = Math.min(tall ? 380 : 230, (y1 - y) / L.length), bh = rh * (tall ? .58 : .5);
    L.forEach((l, i) => { const yy = y + i * rh; shBarbell(l.w, M, bh, shC.red, T.ink, shEdge(T.ink)).d(g, X, yy); const v = shNum(comma(uWn(l.w)), uWU() + " x " + l.reps, tall ? 112 : 78, T.ink, 460, .4), ty = yy + bh + rh * .08, e = l.up ? shText("New best", "text", tall ? 38 : 32, T.good) : null, nm = shText(l.ex, "text", tall ? 46 : 38, T.ink, M - v.w - 50 - (e ? e.w + 24 : 0));
      v.d(g, W - X - v.w, ty); nm.d(g, X, ty + v.h - nm.h); if (e) e.d(g, X + nm.w + 24, ty + v.h - e.h); });
    foot(T.ink, T.sub);
  } else if (st === "best"){
    const b = D.best; head(b.ex, "New best, up " + uW(b.up), T.good); const y = tall ? 560 : 260, bh = tall ? 420 : 260; shBarbell(b.w, M, bh, shC.red, T.ink, shEdge(T.ink)).d(g, X, y);
    const fl = shFlow([shNum(comma(uWn(b.w)), uWU() + " x " + b.reps, tall ? 440 : 280, T.ink, M), title ? shText(title, "text", 46, T.ink, M) : null, F.length ? shRow(F, tall ? 62 : 52, T.ink, T.sub, M) : null], tall ? 60 : 40); shPut(g, fl, X, y + bh + (tall ? 130 : 60)); foot(T.ink, T.sub);
  } else if (st === "climb"){
    const F2 = F.filter(f => f.k !== "climb"), cl = F.find(f => f.k === "climb"), ln = F2.map(shVU).join(", "), y = head(title || "The climb", ln), n = cl && shNum(cl.v, cl.u + " up", tall ? 330 : 190, T.ink, M); if (n) n.d(g, X, y + 20);
    const top = y + (n ? n.h : 0) + (tall ? 130 : 60), base = H - footY + 80; shHills(D.elev, W, Math.max(120, H - base - top), base, shC.red).d(g, 0, top); foot(shC.bone, shC.bone, shC.bone);
  }
  return c;
}

/* ---- streets for the Map picture: OpenFreeMap vector tiles (free, no key), read here so the map wears Mileset's colours ---- */
const SH_TILES = "https://tiles.openfreemap.org/planet/latest/", shTiles = new Map(), shMaps = new Map();
function shPbf(b, fn){   // walks one protobuf message: fn(field, number or bytes)
  let p = 0; const vi = () => { let r = 0, m = 1, x; do { x = b[p++]; r += (x & 127) * m; m *= 128; } while (x & 128 && p < b.length); return r; };
  while (p < b.length){ const t = vi(), w = t & 7, f = Math.floor(t / 8); if (w === 0) fn(f, vi()); else if (w === 2){ const n = vi(); fn(f, b.subarray(p, p + n)); p += n; } else if (w === 5) p += 4; else if (w === 1) p += 8; else return; }
}
const shInts = b => { const o = []; let r = 0, m = 1; for (const x of b){ r += (x & 127) * m; if (x & 128) m *= 128; else { o.push(r); r = 0; m = 1; } } return o; }, shUtf = new TextDecoder();
function shTileRead(buf){   // -> {ext, water: [rings], roads: [[class, line]]} for the two layers we draw
  const out = {water: [], roads: []};
  shPbf(new Uint8Array(buf), (f, L) => { if (f !== 3 || typeof L === "number") return; let name = "", ext = 4096; const feats = [], keys = [], vals = [];
    shPbf(L, (k, v) => { if (k === 1) name = shUtf.decode(v); else if (k === 2) feats.push(v); else if (k === 3) keys.push(shUtf.decode(v)); else if (k === 4){ let s = null; shPbf(v, (q, x) => { if (q === 1) s = shUtf.decode(x); }); vals.push(s); } else if (k === 5) ext = v; });
    if (name !== "water" && name !== "transportation") return;
    for (const ft of feats){ let type = 0, geo = [], tags = []; shPbf(ft, (k, v) => { if (k === 3) type = v; else if (k === 4) geo = shInts(v); else if (k === 2) tags = shInts(v); });
      const lines = []; let x = 0, y = 0, i = 0, cur = null; const zz = n => n % 2 ? -(n + 1) / 2 : n / 2;
      while (i < geo.length){ const cmd = geo[i] & 7, n = geo[i] >> 3; i++; if (cmd === 7){ if (cur && cur.length) cur.push(cur[0]); continue; } for (let k = 0; k < n; k++){ x += zz(geo[i++]); y += zz(geo[i++]); if (cmd === 1) lines.push(cur = []); if (cur) cur.push([x / ext, y / ext]); } }
      if (name === "water"){ if (type === 3) out.water.push(lines); }
      else if (type === 2){ let cls = ""; for (let k = 0; k + 1 < tags.length; k += 2) if (keys[tags[k]] === "class") cls = vals[tags[k + 1]] || ""; lines.forEach(l => out.roads.push([cls, l])); } } });
  return out;
}
function shTile(z, x, y){
  const k = z + "/" + x + "/" + y; if (shTiles.has(k)) return shTiles.get(k); if (shTiles.size > 60) shTiles.clear();
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 8000);
  const p = fetch(SH_TILES + k + ".pbf", {signal: ac.signal, credentials: "omit", referrerPolicy: "no-referrer"}).then(r => { if (!r.ok) throw new Error("tile " + r.status); return r.arrayBuffer(); }).then(shTileRead).finally(() => clearTimeout(t));
  shTiles.set(k, p); p.catch(() => shTiles.delete(k)); return p;
}
const SH_ROAD = [[/^(path|track|pedestrian)$/, 2.5, "#25262C", "#E3DCD1"], [/^service$/, 4, "#26272D", "#F7F4EE"], [/^(minor|busway|raceway)$/, 7, "#2E2F36", "#FFFFFF"], [/^tertiary$/, 10, "#3A3B43", "#FFFFFF"], [/^(secondary|primary)$/, 13, "#474851", "#FFFFFF"], [/^(trunk|motorway)$/, 16, "#55565F", "#DCD3C6"]];
// {c: canvas, ok: streets drawn, key: [green, yellow, red] shown}. Without a signal it is the route alone, still a finished picture.
async function shMap(D, W, H, light){
  const id = shSt && shSt.a.id, tr = shSt && shTrack(shSt.a), tint = !!tr && D.kind === "run" && shOn(D, "f.map", "tint"), ck = [id, W, H, light, !!tr, tint].join("|"); if (shMaps.has(ck)) return shMaps.get(ck);
  const top = H > 900 ? 150 : 30, f = shFit(D.pts, W, H - top - 40, 90); f.ty += top; f.s = Math.min(f.s, 512 * 2 ** 16);
  const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); g.fillStyle = light ? "#EFEAE2" : "#1A1B20"; g.fillRect(0, 0, W, H);
  { const xs = f.q.map(p => p[0]), ys = f.q.map(p => p[1]); f.tx = W / 2 - (Math.min(...xs) + Math.max(...xs)) / 2 * f.s; f.ty = top + (H - top - 40) / 2 - (Math.min(...ys) + Math.max(...ys)) / 2 * f.s; }
  const z = Math.max(2, Math.min(14, Math.round(Math.log2(f.s / 512)))), n = 2 ** z, ts = f.s / n, jobs = [];
  for (let x = Math.floor(-f.tx / ts); x * ts + f.tx < W; x++) for (let y = Math.max(0, Math.floor(-f.ty / ts)); y * ts + f.ty < H && y < n; y++) jobs.push(shTile(z, (x % n + n) % n, y).then(t => [t, x * ts + f.tx, y * ts + f.ty]));
  let tiles = [], ok = false; try { tiles = await Promise.all(jobs); ok = tiles.length > 0; } catch(e){}
  if (ok){
    const path = (l, x, y) => l.forEach((p, i) => i ? g.lineTo(x + p[0] * ts, y + p[1] * ts) : g.moveTo(x + p[0] * ts, y + p[1] * ts)), clip = (x, y) => { g.save(); g.beginPath(); g.rect(x, y, ts + .6, ts + .6); g.clip(); };
    for (const [t, x, y] of tiles){ clip(x, y); g.fillStyle = light ? "#D3DDE0" : "#0B1016"; t.water.forEach(r => { g.beginPath(); r.forEach(l => path(l, x, y)); g.fill("evenodd"); }); g.restore(); }
    g.lineCap = g.lineJoin = "round"; const k = Math.max(.45, Math.min(1.5, f.s / (512 * 2 ** 14.6)));   // thinner streets on a long ride's wide view
    for (const [re, w, dk, lt] of SH_ROAD) for (const [t, x, y] of tiles){ clip(x, y); g.beginPath(); t.roads.forEach(([cls, l]) => { if (re.test(cls)) path(l, x, y); }); g.lineWidth = w * k; g.strokeStyle = light ? lt : dk; g.stroke(); g.restore(); }
  }
  const P = f.q.map(([x, y]) => [x * f.s + f.tx, y * f.s + f.ty]); if (light || tint) shLine(g, P, 25, shC.night); else shLine(g, P, 20, shC.bone); shLine(g, P, 15, shC.red);
  let key = null;
  if (tint){   // the same green, yellow and red as the workout's own map
    try { const V = HP.trackView(tr.t, "pace", app.trackOpt(shSt.a)); if (V){ key = [0, 0, 0]; const at = D.pts.ix, cls = V.cls; for (let i = 0; i < P.length - 1; ){ const q = Math.max(at[i], 0) || (i === 0 ? at[1] - 1 : 0), k = cls[q] == null ? 0 : cls[q]; let j = i + 1; while (j < P.length - 1 && (cls[at[j]] == null ? 0 : cls[at[j]]) === k) j++; const seg = P.slice(i, j + 1); key[k] = 1; shLine(g, seg, 15, [shC.good, shC.watch, shC.route][k]); if (k === 2) shLine(g, seg, 15, shC.night, [4, 15]); i = j; } } } catch(e){ key = null; }
  }
  const r = {c, ok, key}; if (ok) shMaps.set(ck, r); return r;
}

/* ---- the share screen ---- */
const shIco = {x: '<path d="M6 6l12 12M18 6 6 18"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15h-.5A1.500 1.500 0 0 1 3 13.500v-9A1.500 1.500 0 0 1 4.500 3h9A1.500 1.500 0 0 1 15 4.500V5"/>', check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', share: '<path d="M12 15V4M8 7.500 12 3.500l4 4M6 11H5v9h14v-9h-1"/>', chev: '<path d="m9 5 7 7-7 7"/>', img: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8.500" cy="10" r="1.600"/><path d="m4 17 5-4 3 2.500 4-4 4.500 4.500"/>'};
const shSvg = k => '<svg viewBox="0 0 24 24" aria-hidden="true">' + shIco[k] + '</svg>';
const shKey = () => (shSt.see ? "s." : "f.") + shSt.L[shSt.i][0];
const shDraw = (st, S) => shSt.see ? shSee(shSt.D, st, shSt.ink === "black" ? shC.night : shC.white, S) : shFull(shSt.D, st, shSt.size, S, shSt.photo);
function shSeg(k, L, v, label){ return '<div class="shs-seg" role="group" aria-label="' + label + '">' + L.map(([x, t]) => '<button type="button" data-sh="' + k + '" data-v="' + x + '" aria-pressed="' + (x === v) + '">' + t + '</button>').join("") + '</div>'; }
async function shareSheet(a){
  if (document.querySelector(".shs")) return;
  const D = shFacts(a), s = shSaved(); shSt = {a, D, see: true, i: 0, size: s.size === "sq" ? "sq" : "story", ink: s.ink === "black" ? "black" : "white", photo: null, opts: false, n: 0}; shSt.L = shStyles(D, true);
  const b = document.createElement("div"); b.className = "back shs-back"; b.dataset.close = "1"; b.innerHTML = '<div class="sheet shs" role="dialog" aria-modal="true" aria-labelledby="shs-h"></div>'; document.body.appendChild(b); shSt.b = b;
  b.addEventListener("click", shClick); b.addEventListener("change", shChange);
  shPaint(); app.trackLoad(a);
  // Pool stats can arrive without a GPS track.
  const ready = () => shTrack(a) || (a.type === "swim" && app.track(a)?.s === "none");
  if (!ready()) (async () => { const me = shSt; for (let i = 0; i < 20 && me === shSt && me.b.isConnected; i++){ await new Promise(r => setTimeout(r, 400)); if (ready()){ const st = me.L[me.i][0]; me.D = shFacts(a); me.L = shStyles(me.D, me.see); me.i = Math.max(0, me.L.findIndex(x => x[0] === st)); shPaint(); return; } } })();   // pace colours and hills arrive a moment later
}
const shList = (D, key) => shSwitches(D, key).map(([k, l, v]) => '<label><b>' + esc(l) + '</b><small>' + esc(v) + '</small><span class="np-sw"><input type="checkbox" role="switch" data-shk="' + k + '"' + (shOn(D, key, k) ? ' checked' : '') + ' aria-label="' + esc(l) + '"><i></i></span></label>').join("") +
      (D.garmin ? '<p>Garmin\'s name always shows on its workouts. Garmin requires it.</p>' : '');
function shPaint(){
  const s = shSt, sh = s.b.querySelector(".shs"), key = shKey(), D = s.D, on = shSwitches(D, key).filter(x => shOn(D, key, x[0])).map(x => x[1]);
  sh.classList.toggle("opts", s.opts); sh.classList.toggle("see", s.see); sh.classList.toggle("sq", s.size === "sq");
  const car = '<div class="shs-cw"><div class="shs-car">' + s.L.map(([k, l], i) => '<button type="button" class="shs-p" data-sh="pick" data-i="' + i + '" aria-label="' + esc(l) + '"><span data-k="' + k + '"></span>' + (k === "photo" ? '<em>' + shSvg("img") + (s.photo ? 'Change photo' : 'Choose photo') + '</em>' : '') + '</button>').join("") + '</div></div>';
  sh.innerHTML = '<div class="shs-nav">' + (s.opts ? '<span></span>' : '<button type="button" data-sh="close" aria-label="Close">' + shSvg("x") + '</button>') + '<h2 id="shs-h">' + (s.opts ? 'Stats' : 'Share') + '</h2>' + (s.opts ? '<button type="button" class="t" data-sh="done">Done</button>' : '<span></span>') + '</div>' +
    (s.opts ? '' : '<div class="shs-tabs" role="group" aria-label="Kind of picture"><button type="button" data-sh="tab" data-v="1" aria-pressed="' + s.see + '">See-through</button><button type="button" data-sh="tab" data-v="" aria-pressed="' + !s.see + '">Full picture</button></div>') + car +
    (s.opts ? '<div class="shs-list">' + shList(D, key) + '</div>'
    : '<div class="shs-cap"><b aria-live="polite">' + esc(s.L[s.i][1]) + '</b><div aria-hidden="true">' + s.L.map((_, i) => '<i' + (i === s.i ? ' class="on"' : '') + '></i>').join("") + '</div></div>' +
      '<div class="shs-rows"><div><span>' + (s.see ? 'Text' : 'Size') + '</span>' + (s.see ? shSeg("ink", [["white", "White"], ["black", "Black"]], s.ink, "Text color") : shSeg("size", [["story", "Story"], ["sq", "Square"]], s.size, "Picture size")) + '</div><button type="button" data-sh="opts"><span>Stats</span><em>' + esc(on.join(", ") || "None") + '</em>' + shSvg("chev") + '</button></div>' +
      '<div class="shs-go"><button type="button" class="btn" data-sh="' + (s.see ? 'share' : 'copy') + '">' + shSvg(s.see ? "share" : "copy") + '<span>' + (s.see ? 'Share' : 'Copy') + '</span></button><button type="button" class="btn primary" data-sh="' + (s.see ? 'copy' : 'share') + '">' + shSvg(s.see ? "copy" : "share") + '<span>' + (s.see ? 'Copy' : 'Share') + '</span></button></div><input type="file" accept="image/*" hidden>');
  const c = sh.querySelector(".shs-car"), p = c.children[s.i]; if (p) c.scrollLeft = p.offsetLeft - (c.clientWidth - p.offsetWidth) / 2;
  let t = 0; c.addEventListener("scroll", () => { cancelAnimationFrame(t); t = requestAnimationFrame(shSnap); }, {passive: true});
  shAll();
}
// the picture nearest the middle is the one Copy and Share use
function shSnap(){
  const s = shSt, c = s.b.querySelector(".shs-car"); if (!c || s.b.classList.contains("out")) return; const m = c.scrollLeft + c.clientWidth / 2; let best = 0, d = 1e9;
  [...c.children].forEach((e, i) => { const x = Math.abs(e.offsetLeft + e.offsetWidth / 2 - m); if (x < d){ d = x; best = i; } }); if (best === s.i) return;
  s.i = best; haptic("light"); shLabel();
}
function shLabel(){
  const s = shSt, q = x => s.b.querySelector(x), key = shKey(), b = q(".shs-cap b"), ls = q(".shs-list"); if (ls) ls.innerHTML = shList(s.D, key); if (b) b.textContent = s.L[s.i][1];
  s.b.querySelectorAll(".shs-cap i").forEach((e, i) => e.classList.toggle("on", i === s.i)); const em = q(".shs-rows em"); if (em) em.textContent = shSwitches(s.D, key).filter(x => shOn(s.D, key, x[0])).map(x => x[1]).join(", ") || "None";
}
async function shAll(){   // the one in the middle first, then its neighbours; a newer paint stops an older one
  const s = shSt, n = ++s.n; await shFonts(); const order = s.L.map((x, i) => [x[0], i]).sort((x, y) => Math.abs(x[1] - s.i) - Math.abs(y[1] - s.i));
  for (const [k, i] of order){ if (n !== s.n || s !== shSt || !s.b.isConnected) return; try { const c = await shDraw(k, .5); if (n !== s.n) return; const el = s.b.querySelectorAll(".shs-p > span")[i]; if (el){ c.setAttribute("aria-hidden", "true"); el.replaceChildren(c); el.parentNode.dataset.ok = "1"; } } catch(e){ console.warn("share picture", k, e); } }
}
const shBlob = c => new Promise((r, j) => c.toBlob(x => x ? r(x) : j(new Error("no picture")), "image/png"));
const shMake = async () => { await shFonts(); return shBlob(await shDraw(shSt.L[shSt.i][0], 1)); };
const shB64 = blob => new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result || "").split(",")[1] || ""); rd.onerror = rej; rd.readAsDataURL(blob); });
const shNeedPhoto = () => !shSt.see && shSt.L[shSt.i][0] === "photo" && !shSt.photo;
/* One tap: the picture itself goes on the clipboard, see-through parts and all. The iPhone app uses its own small plugin (a PNG on
   the pasteboard). On the web the write has to start inside the tap, with the picture as a promise: Safari refuses it after a wait. */
async function shClip(mk){   // true once it's on the clipboard, false where pictures can't be copied
  let job; const make = mk(); make.catch(() => {});
  try {
    const P = capPlugin("MilesetClipboard");
    if (P && typeof P.image === "function") job = make.then(shB64).then(data => P.image({data}));
    else if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) job = navigator.clipboard.write([new ClipboardItem({"image/png": make})]);
    else throw new Error("no clipboard");
    await job;
    return true;
  } catch(e){ return false; }
}
async function shCopy(btn){
  if (!(await shClip(shMake))){ toast("This browser can't copy pictures. Tap Share instead."); return; }
  haptic("success"); const sp = btn.querySelector("span"), sv = btn.querySelector("svg"); if (!sp) return; sp.textContent = "Copied"; sv.innerHTML = shIco.check; btn.classList.add("ok"); sp.setAttribute("role", "status");
  setTimeout(() => { if (btn.isConnected){ sp.textContent = "Copy"; sv.innerHTML = shIco.copy; btn.classList.remove("ok"); } }, 2200);
}
async function shSend(a = shSt.a, make = shMake, key = shSt.L[shSt.i][0]){
  const name = "mileset-" + (a.date || "workout") + "-" + key + ".png"; let blob; try { blob = await make(); } catch(e){ return toast("Couldn't make the picture. Try again."); }
  if (isNativeIOS){
    const Share = capPlugin("Share"), Filesystem = capPlugin("Filesystem");
    if (Share && typeof Share.share === "function" && Filesystem && typeof Filesystem.writeFile === "function"){
      try { const wr = await Filesystem.writeFile({path: name, data: await shB64(blob), directory: "CACHE"}); await Share.share({title: a.name || "Mileset workout", files: [wr.uri], dialogTitle: "Share your workout"}); return; }
      catch(e){ if (e && /cancel/i.test(String(e.message || e))) return; }
    }
  }
  const file = new File([blob], name, {type: "image/png"});
  try { if (navigator.canShare && navigator.canShare({files: [file]})){ await navigator.share({files: [file]}); return; } } catch(e){ if (e && e.name === "AbortError") return; }
  const u = URL.createObjectURL(blob), l = document.createElement("a"); l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); toast("Picture saved");
}
function shClick(ev){
  const t = ev.target.closest("[data-sh]"); if (!t || !shSt) return; const k = t.dataset.sh, v = t.dataset.v, s = shSt; ev.stopPropagation();
  if (k === "close") return closeMenu();
  if (k === "tab"){ if (s.see === !!v) return; s.see = !!v; s.i = 0; s.L = shStyles(s.D, s.see); haptic("light"); return shPaint(); }
  if (k === "ink" || k === "size"){ if (s[k] === v) return; s[k] = v; shSave(j => { j[k] = v; }); haptic("light"); return shPaint(); }
  if (k === "opts" || k === "done"){ s.opts = k === "opts"; shPaint(); const f = s.b.querySelector(s.opts ? ".shs-nav .t" : '[data-sh="opts"]'); if (f) f.focus({preventScroll: true}); return; }
  if (k === "pick"){ const i = +t.dataset.i; if (i !== s.i) return t.scrollIntoView({behavior: app.calm() ? "auto" : "smooth", inline: "center", block: "nearest"}); if (s.L[i][0] === "photo" && !s.opts) s.b.querySelector("input[type=file]").click(); return; }
  if (shNeedPhoto()){ s.b.querySelector("input[type=file]").click(); return; }
  if (k === "copy") shCopy(t); else if (k === "share") shSend();
}
async function shChange(ev){
  const s = shSt, x = ev.target; if (!s) return;
  if (x.dataset.shk){ const k = x.dataset.shk; haptic("light"); shSave(j => { j.on = j.on || {}; (j.on[s.D.kind] = j.on[s.D.kind] || {})[k] = x.checked; }); return shAll(); }
  if (x.type === "file" && x.files && x.files[0]){
    const u = URL.createObjectURL(x.files[0]), im = new Image(); im.src = u;
    try { await im.decode(); const k = Math.min(1, 2160 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); s.photo = c; shPaint(); }
    catch(e){ toast("Couldn't open that photo. Try another one."); } finally { URL.revokeObjectURL(u); }
  }
}
return {shareSheet, facts: shFacts, styles: shStyles, see: shSee, full: shFull, fonts: shFonts, points: shPts, saved: shSaved, save: shSave, blob: shBlob, copy: shClip, send: shSend, mark: SH_MARK, word: SH_WORD, shape: shShape, open: a => { shSt = {a, D: shFacts(a), b: document.body}; return shSt.D; }};   // the rest is for the tests
};
