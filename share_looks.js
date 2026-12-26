/* Share overlays (Dec 26, 2026; Build 13, held as features.overlays). Boss picked Name, Side and Logo, then "Lighter and don't bold part of
   mileset and not the other part of it. Also make a route overlay too" (so MILESET is one light weight in each design), "people only use the
   overlay options, so we can get rid of the picture option", "aesthetic, not cheesy", and "people should know oh that's mileset app".
   One color, nothing behind it, no outline. Each design is one function in LOOKS below: change a look there and the screen, Copy and Share follow.
   - Sizes are in points on a 393-wide phone photo. The picture is drawn 4 times that, the preview at the screen's own sharpness.
   - share.js still reads the workout (facts, copy, share). Off, its older screen opens. Drawn on the phone: nothing is uploaded.
   - Garmin's brand rules: a picture made from a Garmin workout names Garmin and the watch, so that line has no switch. Others are off until switched on.
   Fonts: Archivo (OFL), cut to fixed weights and widths because Safari's canvas can't stretch a font. Tests: tests/share_looks.mjs */
window.MSLooks = function(app, S){
"use strict";
const {esc, haptic, closeMenu, niceSport} = app;
const INK = {white: "#F8F7F4", black: "#1C1C1E"}, SHADOW = "rgba(0,0,0,.28)", W = 317, BIG = 4;
const FONT = {name: "400", side: "300", body: "450"};
let fontsP = null;
const fonts = () => fontsP || (fontsP = Promise.all(Object.entries(FONT).map(([n, w]) => new FontFace("MsLook-" + n, "url(vendor/share/look-" + n + ".woff2)", {weight: w}).load().then(f => document.fonts.add(f)))).catch(() => { fontsP = null; }));
const font = (f, px) => FONT[f] + " " + px + "px MsLook-" + f + ", Archivo, system-ui, sans-serif";

/* ---- what goes on it ---- */
const UNIT = {hr: "bpm", cal: "cal", sets: "sets", runs: "running", stations: "stations"};
const ON = {run: ["dist", "time", "pace"], bike: ["dist", "time", "pace"], walk: ["dist", "time", "pace"], swim: ["dist", "time", "pace"], hyrox: ["time", "runs", "stations"], lift: ["time"], other: ["time"]};
const WORD = {run: "Run", bike: "Ride", swim: "Swim", lift: "Strength", hyrox: "HYROX", walk: "Walk"};
const FULL = {fenix: "fēnix", vivoactive: "vívoactive", vivosmart: "vívosmart", vivofit: "vívofit", vivomove: "vívomove", vivosport: "vívosport", epix: "epix", marq: "MARQ"};
const devOf = a => { try { const s = typeof a.stats === "string" ? JSON.parse(a.stats) : a.stats; return s && typeof s.dev === "string" ? s.dev.trim() : ""; } catch(e){ return ""; } };
// "forerunner265" or "Garmin fenix 8 - 47mm" becomes "Garmin Forerunner 265", "Garmin fēnix 8". No model known: just "Garmin", as its rules say
function garminName(dev){
  let m = String(dev || "").replace(/^garmin\b\s*/i, "").replace(/\s*[-,(]\s*\d+\s?mm\)?.*$/i, "").trim();
  if (!m || /^(unknown|device|connect|null)\b/i.test(m)) return "Garmin";
  m = m.replace(/^([a-zA-Zēí]{4,})(\d)/, "$1 $2").split(/\s+/).map((w, i) => FULL[w.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")] || (i === 0 || /^(solar|pro|music|plus|sport|trail)$/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(" ");
  return "Garmin " + m;
}
function read(a){
  const D = S.facts(a), dev = devOf(a), sport = D.kind === "other" ? (niceSport(a) || HP.sportOf(a).label) : WORD[D.kind];
  D.word = sport === "Activity" ? "Workout" : sport === "Yoga & mobility" ? "Yoga" : sport;
  D.from = D.garmin ? garminName(dev) : dev || D.src;
  D.F = D.F.map(f => ({...f, u: f.k === "climb" ? f.u + " up" : f.k === "vol" ? f.u + " lifted" : f.k === "best" ? f.w : f.k === "pace" && D.kind === "swim" ? "/" + f.l.replace(/^Per /, "") : UNIT[f.k] || f.u}));
  return D;
}
function on(D, k){
  const c = (S.saved().looks || {})[D.kind] || {}; if (typeof c[k] === "boolean") return c[k];
  if (k === "lifts") return true;
  if (D.lifts.length) return false;
  const d = ON[D.kind]; return d.includes(k) || (k === "cal" || k === "sets") && !D.F.some(f => d.includes(f.k));   // nothing else to show: a strength workout with calories only
}
const switches = D => [...(D.lifts.length ? [["lifts", "Top lifts", D.lifts.slice(0, 3).map(l => l.ex).join(", ")]] : []), ...D.F.map(f => [f.k, f.l, full(f)]), ["name", "Workout name", D.name], ...(D.from && !D.garmin ? [["src", "App or watch", D.from]] : [])];
const full = f => f.v + (f.u ? (/^\//.test(f.u) && f.u.length < 5 ? "" : " ") + f.u : "");
// what one picture shows: up to three lifts, the other figures, the kind of workout when the figures don't say it, and where it came from
function pick(D){
  const lifts = D.lifts.length && on(D, "lifts") ? D.lifts.slice(0, 3).map(l => ({v: (+app.uWn(l.w, 1)).toLocaleString("en-US", {maximumFractionDigits: 1}), u: "x " + l.reps, n: l.ex})) : [], F = D.F.filter(f => on(D, f.k)), title = on(D, "name") ? D.name : "";
  return {kind: D.kind, pts: D.pts, lifts, F, title, word: title || (lifts.length > 1 || F.length > 2 && D.kind !== "hyrox" ? "" : lifts.length ? "" : D.word), from: D.garmin || on(D, "src") && switches(D).some(x => x[0] === "src") ? D.from : ""};
}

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
function sheet(){
  const ops = [], B = [1e9, 1e9, -1e9, -1e9], box = (x0, y0, x1, y1) => { B[0] = Math.min(B[0], x0); B[1] = Math.min(B[1], y0); B[2] = Math.max(B[2], x1); B[3] = Math.max(B[3], y1); };
  const P = {ops, B,
    text(x, y, px, s, f = "body", align = "left"){ const w = width(s, f, px), l = align === "right" ? x - w : align === "center" ? x - w / 2 : x; box(l, y - px * .74, l + w, y + (f === "body" ? px * .2 : px * .02)); ops.push(c => { c.font = font(f, px); c.fillText(s, l, y); }); return w; },
    fig(x, y, px, v, u){ const w = P.text(x, y, px, v); if (u) P.text(x + w + px * (/^\/\w+$/.test(u) ? .08 : .2), y, px * .62, u); },
    up(px, s){ const w = width(s, "side", px); box(-px * .7, -w, 0, 0); ops.push(c => { c.save(); c.rotate(-Math.PI / 2); c.font = font("side", px); c.fillText(s, 0, 0); c.restore(); }); return w; },
    mark(y, h){ const k = h / 332; box(0, y, 82 * k, y + h); ops.push(c => { c.save(); c.translate(0, y); c.scale(k, k); c.translate(12, 21); c.lineWidth = 11; c.lineCap = c.lineJoin = "round"; c.stroke(new Path2D(S.mark[0])); c.stroke(new Path2D(S.mark[1])); c.restore(); }); return 92 * k; },
    // the route as one line inside w by h, small GPS wobbles taken out; returns its height
    path(pts, w, h){
      const k = Math.cos(pts[0][0] * Math.PI / 180), q = pts.map(([y, x]) => [x * k, -y]), X = q.map(a => a[0]), Y = q.map(a => a[1]), x0 = Math.min(...X), y0 = Math.min(...Y), s = Math.min(w / Math.max(Math.max(...X) - x0, 1e-9), h / Math.max(Math.max(...Y) - y0, 1e-9));
      const T = thin(q.map(([x, y]) => [(x - x0) * s, (y - y0) * s]), .8), R = Math.max(...T.map(a => a[0])), H = Math.max(...T.map(a => a[1])), dx = (w - R) / 2; box(dx - 1.6, -1.6, dx + R + 1.6, H + 1.6);
      ops.push(c => { c.beginPath(); c.moveTo(T[0][0] + dx, T[0][1]); for (let i = 1; i < T.length - 1; i++) c.quadraticCurveTo(T[i][0] + dx, T[i][1], (T[i][0] + T[i + 1][0]) / 2 + dx, (T[i][1] + T[i + 1][1]) / 2); c.lineTo(T[T.length - 1][0] + dx, T[T.length - 1][1]); c.lineWidth = 3; c.lineCap = c.lineJoin = "round"; c.stroke(); }); return H; }};
  return P;
}
// figures in rows of up to three: the first at the left edge, the last at the right, even gaps between. Returns where the next line goes
const col = (L, i, x) => L.length < 2 || !i ? [1, "left"] : i === L.length - 1 ? [x, "right"] : [x / 2, "center"];
function table(p, L, x, y, px = 15){
  L = L.slice(); while (L.length){ let n = L.length === 4 ? 2 : Math.min(3, L.length); while (n > 1 && L.slice(0, n).reduce((t, s) => t + width(s, "body", px) + 14, -14) > x) n--; const r = L.splice(0, n), gap = n > 1 ? (x - 1 - r.reduce((t, s) => t + width(s, "body", px), 0)) / (n - 1) : 0; let q = 1; r.forEach((s, i) => { if (!i) q = 1; else if (i === r.length - 1) return p.text(x, y, px, s, "body", "right"); q += p.text(q, y, px, cut(s, "body", px, x)) + gap; }); y += px + 5; } return y;
}
/* ---- the designs ---- */
const LOOKS = {
  // the logo, solid, as tall as the words beside it
  logo(p, o){
    const n = o.lifts.length, R = o.lifts.map(l => [l]), two = n + o.F.length > 4; for (let i = 0; i < o.F.length; i += two ? 2 : 1) R.push(o.F.slice(i, i + (two ? 2 : 1)));   // more than four: two to a line
    if (o.word) R[o.kind === "hyrox" || o.title ? "unshift" : "push"]([{v: o.word, t: 1}]);
    const src = o.from ? wrap(o.from, "body", 10.5, 210) : [], y0 = 27.5; let y = y0 + 29; const at = R.map(r => { const q = y; y += r[0].n ? 41 : 31; return q; });
    const lastRow = at.length ? at[at.length - 1] + (R[R.length - 1][0].n ? 15 : 0) : 24, sy = lastRow + (R.length && R[R.length - 1][0].n ? 19 : 22), last = src.length ? sy + (src.length - 1) * 13 : lastRow, x = p.mark(.8, last - .8) + 16;
    p.text(x - 2, 24, 33, "MILESET", "name");
    R.forEach((r, i) => { if (r[0].t) return p.text(x, at[i], 20, cut(r[0].v, "body", 20, 210)); let q = x; r.forEach(f => { p.fig(q, at[i], 22, f.v, f.u); q += width(f.v, "body", 22) + width(f.u || "", "body", 13.6) + 22; }); if (r[0].n) p.text(x, at[i] + 15, 11, cut(r[0].n, "body", 11, 210)); });
    src.forEach((s, i) => p.text(x, sy + i * 13, 10.5, s));
  },
  // the distance runs into the name: 7.85 MILESET. No miles, just the name
  name(p, o){
    const F = o.F.slice(), mi = F[0] && F[0].k === "dist" && F[0].u === "mi" ? F.shift() : null, title = (mi ? mi.v + " " : "") + "MILESET";
    const px = Math.min(mi ? 60 : 58, W / width(title, "name", 1)); let x = mi ? -2 : -px * .07; x += p.text(x, 0, px, title, "name");
    let y = 25; const rows = L => { y = table(p, L, x, y); };
    if (o.lifts.length > 1){ let h = 0; o.lifts.forEach((l, i) => { const [cx, al] = col(o.lifts, i, x), n = wrap(l.n, "body", 10.5, x / o.lifts.length - 8); p.text(cx, y, 15, l.v + " " + l.u, "body", al); n.forEach((s, j) => p.text(cx, y + 15 + j * 13, 10.5, s, "body", al)); h = Math.max(h, n.length); }); y += 16 + h * 13 + 6; }
    else if (o.lifts.length) rows([o.lifts[0].v + " " + o.lifts[0].u, o.lifts[0].n]);
    if (o.title) rows([o.title]);
    if (mi || o.lifts.length || F.length > 3) rows(F.map(full).concat(o.word && !o.title && !o.lifts.length ? [o.word] : []));
    else { // one quiet line under the whole name
      const L = o.kind === "hyrox" && !o.title ? [o.word, ...F.map(full)] : [...F.map(full), ...(o.word && !o.title ? [o.word] : [])], one = L.length === 2 && F.length === 1 ? L.join(" ") : L.join("     ");
      if (o.kind === "hyrox" && L.length > 3){ rows(L.slice(0, 2)); rows(L.slice(2)); } else if (L.length){ p.text(1, y + 2, Math.min(17, 17 * x / width(one, "body", 17)), one); y += 22; } }
    if (o.from) wrap(o.from, "body", 10, x).forEach((s, i) => p.text(1, y + i * 12.5, 10, s));
  },
  // the name up the side, the workout beside its foot
  side(p, o){
    const len = p.up(96, "MILESET"), x = 20, src = o.from ? wrap(o.from, "body", 10, 210) : []; src.slice().reverse().forEach((s, i) => p.text(x + 1, -6 - i * 12.5, 10, s));
    let y = src.length ? -28 - (src.length - 1) * 12.5 : -3; const L = [...(o.word && !o.title && o.kind !== "hyrox" ? [{t: o.word}] : []), ...o.F.slice().reverse(), ...o.lifts.slice().reverse(), ...(o.title || o.word && o.kind === "hyrox" ? [{t: o.word}] : [])], n = L.reduce((t, r) => t + (r.n ? 46 : 34), 0), k = Math.min(1, (len + y) / n);
    L.forEach(r => { if (r.n){ y -= 15 * k; p.text(x, y + 14 * k, 11 * k, cut(r.n, "body", 11, 210)); } if (r.t) p.text(x, y, 22 * k, cut(r.t, "body", 22, 210)); else p.fig(x, y, 24 * k, r.v, r.u); y -= (r.n ? 31 : 34) * k; });
  },
  // the workout's own route, over the name; only for a workout that has one. Its first and last 200 m never show (points() in share.js)
  route(p, o){
    const w = 212, h = p.path(o.pts, w, 172), px = w / width("MILESET", "name", 1); let y = h + 24 + px * .7; p.text(-px * .07, y, px, "MILESET", "name"); y += 23; const edge = w - px * .11;
    y = table(p, [...(o.title ? [o.title] : []), ...o.lifts.map(l => l.v + " " + l.u), ...o.F.map(full), ...(o.word && !o.title ? [o.word] : [])], edge, y, 14);
    if (o.from) wrap(o.from, "body", 10.5, w).forEach((s, i) => p.text(1, y + i * 13, 10.5, s));
  }};
const NAMES = {logo: "Logo", name: "Name", side: "Side", route: "Route"}, looksOf = D => ["logo", "name", ...(D.pts ? ["route"] : []), "side"];
// one canvas, clear behind. fit: [width, height] in points for the preview; left out, the full picture
function draw(D, key, ink, scale, fit){
  const p = sheet(); LOOKS[key](p, pick(D)); const pad = ink === "white" ? 16 : 4, [x0, y0, x1, y1] = p.B, w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad;
  const css = fit ? Math.min(1, fit[0] / w, fit[1] / h) : 1, k = scale * css, c = document.createElement("canvas"), t = document.createElement("canvas"); c.width = t.width = Math.ceil(w * k); c.height = t.height = Math.ceil(h * k);
  const q = t.getContext("2d"); q.scale(k, k); q.translate(pad - x0, pad - y0); q.fillStyle = q.strokeStyle = INK[ink]; q.textBaseline = "alphabetic"; q.textAlign = "left"; p.ops.forEach(f => f(q));
  const g = c.getContext("2d"); if (ink === "white" && !fit){ g.shadowColor = SHADOW; g.shadowBlur = 14 * k; } g.drawImage(t, 0, 0);   // drawn once as a whole, so the shadow never darkens a letter; the plain cards need none
  c.style.width = c.width / scale + "px"; c.style.height = c.height / scale + "px"; return c;
}

/* ---- the screen: the pictures, tap one to copy it, hold it to save or share ---- */
let st = null;   // {a, D, b, ink, opts}
const ico = d => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
const make = async key => { await fonts(); return S.blob(draw(st.D, key, st.ink, BIG)); };
async function open(a){
  if (document.querySelector(".slk")) return;
  const b = document.createElement("div"); st = {a, D: read(a), b, ink: S.saved().ink === "black" ? "black" : "white", opts: false};
  b.className = "back slk-back"; b.dataset.close = "1"; b.innerHTML = '<div class="sheet slk" role="dialog" aria-modal="true" aria-labelledby="slk-h"></div>'; document.body.appendChild(b);
  b.addEventListener("click", click); b.addEventListener("change", change); b.addEventListener("pointerdown", down); ["pointerup", "pointercancel", "pointermove"].forEach(e => b.addEventListener(e, move)); b.addEventListener("contextmenu", e => { if (e.target.closest(".slk-c")) e.preventDefault(); });
  const size = () => { if (!b.isConnected) return removeEventListener("resize", size); paintAll(); }; addEventListener("resize", size); paint();
  if (!st.D.pts){ const me = st; app.trackLoad(a); for (let i = 0; i < 20 && me === st && b.isConnected; i++){ await new Promise(r => setTimeout(r, 400)); if (S.points(a)){ me.D = read(a); if (!me.opts) paint(); return; } } }   // some routes arrive a moment later
}
function paint(){
  const s = st, keys = s.opts ? ["logo"] : looksOf(s.D), sh = s.b.querySelector(".slk"); sh.classList.toggle("opts", s.opts); sh.classList.toggle("blk", s.ink === "black"); sh.classList.toggle("rt", !s.opts && keys.includes("route"));
  const card = k => '<div class="slk-c" data-k="' + k + '"><button type="button" data-lk="copy" data-v="' + k + '" aria-label="Copy ' + NAMES[k] + '"><span></span><em role="status"></em></button><button type="button" class="slk-s" data-lk="share" data-v="' + k + '">Save or share ' + NAMES[k] + '</button></div>';
  const dot = (v, t) => '<button type="button" role="radio" class="slk-i ' + v + '" data-lk="ink" data-v="' + v + '" aria-checked="' + (s.ink === v) + '" aria-label="' + t + '"><i></i></button>';
  sh.innerHTML = '<div class="slk-h"><div><h2 id="slk-h">' + (s.opts ? 'Stats' : 'Share') + '</h2><p>' + (s.opts ? 'Pick what shows on this kind of workout' : 'Tap to copy, hold to save') + '</p></div>' + (s.opts ? '<button type="button" class="t" data-lk="done">Done</button>' : '<button type="button" data-lk="close" aria-label="Close">' + ico('<path d="M6 6l12 12M18 6 6 18"/>') + '</button>') + '</div>' +
    '<div class="slk-g">' + keys.map(card).join("") + '</div>' +
    (s.opts ? '<div class="slk-l">' + switches(s.D).map(([k, l, v]) => '<label><b>' + esc(l) + '</b><small>' + esc(v) + '</small><span class="np-sw"><input type="checkbox" role="switch" data-lks="' + k + '"' + (on(s.D, k) ? ' checked' : '') + ' aria-label="' + esc(l) + '"><i></i></span></label>').join("") + (s.D.garmin ? '<p>Garmin\'s name always shows on its workouts. Garmin requires it.</p>' : '') + '</div>'
      : '<div class="slk-f"><div role="radiogroup" aria-label="Color">' + dot("white", "White") + dot("black", "Black") + '</div><span>Black for bright photos</span><button type="button" class="slk-o" data-lk="opts">Stats</button></div>');
  return paintAll();
}
async function paintAll(){
  const s = st; await fonts(); if (s !== st || !s.b.isConnected) return; const dpr = Math.max(2, Math.min(4, window.devicePixelRatio || 2));
  s.b.querySelectorAll(".slk-c").forEach(e => { const r = e.querySelector("span"), c = draw(s.D, e.dataset.k, s.ink, dpr, [r.clientWidth, r.clientHeight]); c.setAttribute("aria-hidden", "true"); r.replaceChildren(c); });
}
async function copy(key){
  const s = st, ok = await S.copy(() => make(key)); if (!ok) return send(key);   // this browser can't copy pictures: offer it another way
  const e = s.b.querySelector('.slk-c[data-k="' + key + '"]'), m = e && e.querySelector("em"); haptic("success"); if (!m) return; m.textContent = "Copied"; e.classList.add("ok"); clearTimeout(e._t); e._t = setTimeout(() => { e.classList.remove("ok"); m.textContent = ""; }, 1800);
}
const send = key => S.send(st.a, () => make(key), key);
// hold: the card dips, and letting go opens the share sheet (browsers only open it from the end of a touch)
let hold = null;
function down(e){ const c = e.target.closest(".slk-c"); if (!c || e.button > 0) return; stop(); hold = {c, x: e.clientX, y: e.clientY, on: false, t: setTimeout(() => { if (!hold) return; hold.on = true; c.classList.add("held"); haptic("medium"); }, 420)}; }
function stop(){ if (hold){ clearTimeout(hold.t); hold.c.classList.remove("held"); } hold = null; }
let heldAt = 0;
function move(e){ if (!hold) return; if (e.type === "pointermove"){ if (!hold.on && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) stop(); return; } const h = hold; stop(); if (h.on && e.type === "pointerup"){ heldAt = Date.now(); send(h.c.dataset.k); } }
function click(e){
  const t = e.target.closest("[data-lk]"); if (!t) return; const k = t.dataset.lk, v = t.dataset.v, s = st; e.stopPropagation();
  if (k === "close") return closeMenu();
  if (k === "ink"){ if (s.ink === v) return; s.ink = v; S.save(j => { j.ink = v; }); haptic("light"); s.b.querySelector(".slk").classList.toggle("blk", v === "black"); s.b.querySelectorAll(".slk-i").forEach(x => x.setAttribute("aria-checked", String(x.dataset.v === v))); return paintAll(); }
  if (k === "opts" || k === "done"){ s.opts = k === "opts"; paint(); const f = s.b.querySelector(s.opts ? ".slk-h .t" : ".slk-o"); if (f) f.focus({preventScroll: true}); return; }
  if (k === "share") return send(v);
  if (k === "copy" && Date.now() - heldAt > 700) copy(v);
}
function change(e){ const k = e.target.dataset.lks; if (!k) return; haptic("light"); S.save(j => { j.looks = j.looks || {}; (j.looks[st.D.kind] = j.looks[st.D.kind] || {})[k] = e.target.checked; }); paintAll(); }
return {open, read, draw, pick, fonts, garminName, looksOf};   // the rest is for the tests
};
