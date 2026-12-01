"use strict";
/* HQ live office (Dec 1, Matthew on a call: "I want to be able to see all of it in a really nice layout on the headquarters
   that shows each little agent or whatever as a person, animated obviously, working like a whole office ... like actually
   working, like live", then "a very cool layout on my desktop while it's just chilling", then "maximized, to its highest
   potential ... great. And live. And working.").

   A full-width scene at the top of the Office tab, drawn on a canvas:
   - a room per team (your corner office, front office, growth floor, engineering, strategy, machine room), joined by a
     red running track that the team walks along
   - every agent is a person at a desk (Stark and the Mac are robots): typing while they work, leaning back with a coffee
     when idle, head down when asleep, an empty chair and a closed laptop when paused, a red ring when stuck
   - speech bubbles carry what each one is doing right now (Vesper's live status and the shared activity feed); something
     finished pops a bubble with a tick
   - anything waiting on your yes is a paper stack and a red flag on your desk, and the agent who asked walks over the
     track to your desk with the paper and back
   - tap anyone for their day (the live board's sheet); tap your desk for Approvals
   - "Full screen" (or /hq/?office) turns it into a display for a desk monitor: the office big, a live ticker (members,
     first workouts, Founding spots left, sign-ups), a strip pinned to the top with what waits on your yes, a running
     activity line at the bottom, the clock, and the screen kept awake. It stays signed in the way HQ already does (the key
     on this device); nothing about HQ's key or data changes.
   Data: the same context the live board gets from v2 (desks, approvals, gate, /api/hq-state) plus the board's events.
   Read-only: nothing here sends, approves or changes anything. Hooks in by wrapping HQ.board.draw, so v2.js is untouched.
   Tested in tests/hq_v2.mjs (6d). */
(() => {
if (typeof HQ === "undefined" || !HQ.board) return;
const {S, ago, when} = HQ;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const cut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const toMs = t => t == null || t === "" ? NaN : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
const now = () => Date.now() + (S.telSkew || 0);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const plural = (n, one, many) => n + " " + (n === 1 ? one : many || one + "s");
const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FONT = '-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,system-ui,sans-serif';

// ---------- palette: night slate, track red, screen sky, lamp amber, chalk ----------
const P = {floor: "#161b25", floor2: "#1b2130", wall: "#222a3a", wallTop: "#2c3548", line: "#2f384b", track: "#b8323a", track2: "#9e2a31", lane: "rgba(241,237,230,.55)",
  chalk: "#efece6", ink: "#10141c", sky: "#47b8ff", amber: "#f5b84a", red: "#e5484d", bad: "#ff5a6a", off: "#5f6272", desk: "#2d3446", deskTop: "#3b4459", deskEdge: "#4a5570",
  wood: "#4a3226", woodTop: "#5d4030", leather: "#6b1a20", plant: "#2fae8f"};
const SKIN = ["#f1c9a5", "#e2b08a", "#c98e64", "#a56c47", "#7d4b2f", "#f7dcc6"], HAIR = ["#17181c", "#3a2a20", "#6b4429", "#c99a5b", "#9e3b2f", "#d8d3cb"];
const SHIRT = ["#e5484d", "#47b8ff", "#33d1c1", "#f5b84a", "#ff7aa2", "#3d7bff", "#ff8f73", "#e9e7e1", "#5fe0ff", "#c8323a"], PANTS = ["#2b2f3d", "#3a3f52", "#1f2430", "#463a33"];
const FIXED = {duet: {shirt: "#ff8f73", hair: 1, hc: 2, skin: 0, set: true}, vesper: {shirt: "#20283a", tie: "#e5484d", hair: 0, hc: 0, skin: 2, set: true},
  stark: {robot: "#8fa3c4", eye: "#47b8ff"}, mac: {robot: "#d9dde6", eye: "#33d1c1"}};
function lookOf(id){ const f = FIXED[id] || {}, h = hash(id);
  return {robot: f.robot || "", eye: f.eye || "", skin: SKIN[f.skin != null ? f.skin : h % SKIN.length], hair: f.hair != null ? f.hair : (h >> 3) % 6, hc: HAIR[f.hc != null ? f.hc : (h >> 6) % HAIR.length],
    shirt: f.shirt || SHIRT[(h >> 9) % SHIRT.length], pants: PANTS[(h >> 12) % PANTS.length], tie: f.tie || "", set: !!f.set, cap: SHIRT[(h >> 15) % SHIRT.length], phase: (h % 1000) / 1000 * 6.28}; }

// ---------- teams: one room each ----------
const ROOMS = {boss: "Your office", front: "Front office", growth: "Growth floor", eng: "Engineering", ops: "Strategy", mach: "Machine room"};
const teamOf = k => k.room === "front" ? "front" : k.room === "devices" ? "mach" :
  /worker|dev|audit|product|qa|gate|build|test|fix/i.test(k.id) ? "eng" : /ceo|scorecard|review|brief|finance|plan|strategy/i.test(k.id) ? "ops" : "growth";
// who walks your paper over: app changes come from Claude, Vesper upgrades from its dev lead, everything else from Vesper
const ownerOf = (kind, has) => kind === "ship" || kind === "pr" || kind === "email" || kind === "server" ? "duet" : kind === "install" || kind === "upgrade" ? (has("dev-lead") ? "dev-lead" : "vesper") : "vesper";
const KIND = {install: "Vesper upgrade", ship: "App change", pr: "App change", upgrade: "Vesper upgrade", email: "Email", spend: "Spend", server: "Server change", card: "Vesper is asking"};
const tidy = s => cut(String(s || "").replace(/^[^A-Za-z0-9#$"(]+/u, "").replace(/^Claude Code:\s*/i, "").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "someone").replace(/_/g, " "), 200);

// ---------- state ----------
const A = new Map();          // agents by id
let C = null, W = [], EV = [], seen = 0, booted = false, amb = false, wakeLock = null;
const ST = {waiting: 0, fresh: {h: "off", say: ""}, hs: {}, nextGate: "", locked: true};

function waitingList(){ const out = [], nums = new Set(), has = id => A.has(id);
  if (C.waiting) for (const it of C.waiting){ if (it.n) nums.add(it.kind + ":" + it.n);
    out.push({key: "w" + it.id, kind: it.kind, n: it.n, title: tidy(it.title || it.what), at: toMs(it.at), owner: ownerOf(it.kind, has)}); }
  for (const g of C.gate || []){ if (g.n && (nums.has("ship:" + g.n) || nums.has("install:" + g.n))) continue; if (C.waiting && (g.kind === "pr" || g.kind === "upgrade")) continue;
    out.push({key: "g" + g.key, kind: g.kind, n: g.n, title: tidy(g.title || g.why), at: NaN, owner: ownerOf(g.kind, has)}); }
  return out; }
function freshness(){ const a = C.relayAge;
  if (!HQ.keyStr()) return {h: "off", say: "Locked"};
  if (a == null) return {h: "off", say: "Waiting for Vesper"};
  if (a <= 150) return {h: "ok", say: "Live"};
  if (a <= 900) return {h: "warn", say: "Updated " + Math.round(a / 60) + " min ago"};
  return {h: "bad", say: "Not live · last update " + ago(now() - a * 1000)}; }

/** Pull the latest context into the agents: status, what they're doing, finished-work pops. */
function sync(ctx){ C = ctx; const t = now(), keep = new Set();
  try { EV = HQ.board.events() || []; } catch(e){ EV = []; }
  for (const k of C.desks){ if (k.st === "retired") continue; keep.add(k.id);
    let a = A.get(k.id); if (!a){ a = {id: k.id, look: lookOf(k.id), mode: "seat", pos: null, path: [], flash: null, cool: t + 8e3 + Math.random() * 20e3, coffee: t + 60e3 + Math.random() * 180e3}; A.set(k.id, a); }
    a.name = k.name; a.team = teamOf(k); a.st = k.st; a.label = k.label; a.job = k.job || ""; a.robot = !!a.look.robot;
    let task = "";
    if (k.st === "work"){ task = String(k.line || "").replace(/^Now:\s*/, "").replace(/\s·\sstarted.*$/, "");
      if (k.id === "duet" || k.room === "devices"){ const e = EV.find(x => x.agent === k.id && t - x.at < 3 * 3600e3); task = e ? e.text : k.id === "duet" ? "Working on your requests" : "On a job"; }
      if (k.id === "vesper"){ const r = (S.tel && Array.isArray(S.tel.run) ? S.tel.run : []).map(x => HQ.ROLE[x[0]] || x[0]); task = r.length ? "Running " + r.slice(0, 2).join(" and ") : (k.next || "Watching the team"); } }
    else if (k.st === "stuck") task = k.line || "Stuck on a run";
    else if (k.st === "warn") task = "Last run didn't finish";
    a.task = tidy(task); }
  for (const id of [...A.keys()]) if (!keep.has(id)) A.delete(id);
  // something new finished: a bubble with a tick (or a red mark) for 10 seconds
  for (const e of EV){ if (e.at <= seen) break; const a = A.get(e.agent); if (a && booted && t - e.at < 15 * 60e3) a.flash = {text: e.text, bad: e.bad, until: performance.now() + 10e3}; }
  seen = Math.max(seen, EV.length ? EV[0].at : 0, booted ? 0 : t);
  W = waitingList(); ST.waiting = W.length || (!C.waiting && S.tel && S.tel.apv ? +S.tel.apv.waiting || 0 : 0);
  ST.fresh = freshness(); ST.hs = C.M.hs || {}; ST.locked = !HQ.keyStr();
  const gd = C.M.m && C.M.m.desks && C.M.m.desks.worker; ST.nextGate = gd && toMs(gd.next) > t ? when(toMs(gd.next)) : "";
  const roster = [...A.values()].map(a => a.id + a.team).join();
  if (roster !== ST.roster && relayout()) ST.roster = roster;
  booted = true; }

// ---------- layout (world units; u = CSS px per unit) ----------
const K = 1.3;   // people and desks are drawn this much bigger than the room grid, so they read on a phone
const CELL = {w: 74, h: 96}, ROOMPAD = 8, HEAD = 16, COR = 22, LANE = 14, WIN = 36, BOSS = {w: 168, h: 112};
// draw something for one desk, scaled up around the seat (or wherever a walker stands)
const big = (g, p, fn) => { g.save(); g.translate(p.x, p.y); g.scale(K, K); g.translate(-p.x, -p.y); const r = fn(); g.restore(); return r; };
let L = null;
function packRooms(Wu){ const order = ["growth", "eng", "ops", "mach"], groups = {};
  for (const a of A.values()) (groups[a.team] = groups[a.team] || []).push(a);
  for (const g of Object.values(groups)) g.sort((x, y) => (x.st === "paused") - (y.st === "paused") || x.name.localeCompare(y.name));
  const inner = Wu - 2 * LANE, rows = [];
  // row 0: your office + the front office
  const fr = groups.front || [], boss = {id: "boss", n: 0, cols: 0, minW: BOSS.w, h: BOSS.h};
  if (inner < BOSS.w) return null;
  let fc = Math.max(1, Math.min(fr.length || 1, Math.floor((inner - BOSS.w - 10 - 2 * ROOMPAD) / CELL.w))), split = false;
  if (fc < Math.min(2, fr.length || 1)){ fc = Math.min(fr.length || 1, Math.floor((inner - 2 * ROOMPAD) / CELL.w)); split = true; if (fc < Math.min(2, fr.length || 1)) return null; }
  const front = {id: "front", list: fr, cols: fc, minW: fc * CELL.w + 2 * ROOMPAD, h: HEAD + Math.ceil((fr.length || 1) / fc) * CELL.h + 8};
  if (split) rows.push([boss], [front]); else rows.push([boss, front]);
  let row = [], used = 0;
  for (const id of order){ const list = groups[id]; if (!list || !list.length) continue;
    const room = rem => { const c = Math.min(list.length, Math.floor((rem - 2 * ROOMPAD) / CELL.w)); return c >= Math.min(2, list.length) ? c : 0; };
    let c = room(inner - used - (row.length ? 10 : 0));
    if (!c){ if (row.length){ rows.push(row); row = []; used = 0; } c = room(inner); if (!c) return null; }
    const r = {id, list, cols: c, minW: c * CELL.w + 2 * ROOMPAD, h: HEAD + Math.ceil(list.length / c) * CELL.h + 8};
    used += (row.length ? 10 : 0) + r.minW; row.push(r); }
  if (row.length) rows.push(row);
  return rows; }
function layoutFor(Wcss, Hcss, uMax){ let best = null;
  for (let u = uMax; u >= 0.62; u -= 0.04){ const Wu = Wcss / u, rows = packRooms(Wu); if (!rows) continue;
    const Hu = WIN + rows.reduce((s, r, i) => s + Math.max(...r.map(x => x.h)) + (i < rows.length - 1 ? COR : 10), 0) + 4;
    best = {u, Wu, Hu, rows}; if (!Hcss || Hu * u <= Hcss) break; }
  return best; }
function relayout(){ const host = E.stage; if (!host || !host.isConnected) return false;
  // full screen: the display's stage sets the size; on the tab, the width sets it and the height follows the screen
  const box = amb ? host.parentNode : host, r = {width: box.clientWidth, height: box.clientHeight}, Wcss = Math.max(300, Math.round(r.width)); if (!box.clientWidth) return false;
  const barH = ($("#bar") || {offsetHeight: 0}).offsetHeight || 0;
  const phone = innerWidth < 700, Hfit = amb ? Math.max(200, Math.round(r.height)) : phone ? 0 : Math.max(560, innerHeight - barH - 170);
  const lay = layoutFor(Wcss, Hfit, amb ? 3 : phone ? 1.85 : 2.2); if (!lay) return false;
  const {u, Wu, rows} = lay, inner = Wu - 2 * LANE;
  // spare height goes to the rooms (up to 44 units each), so the office fills the screen instead of leaving a gap
  const spare = Hfit ? Math.max(0, Hfit / u - lay.Hu) : 0, add = Math.min(amb ? 90 : 44, spare / rows.length);
  const rooms = {}, cors = [], doors = {};
  let y = WIN;
  rows.forEach((row, ri) => { const h = Math.max(...row.map(x => x.h)) + add, min = row.reduce((s, x) => s + x.minW, 0) + 10 * (row.length - 1), extra = (inner - min) / row.length;
    let x = LANE;
    for (const rm of row){ const w = rm.minW + extra; rooms[rm.id] = {...rm, x, y, w, hgt: h, row: ri};
      doors[rm.id] = {x: x + w / 2, y: ri === 0 ? y + h : y}; x += w + 10; }
    y += h; if (ri < rows.length - 1){ cors.push({y, h: COR}); y += COR; } });
  const Hu = y + 10, cssH = Math.ceil(Hu * u);
  // desks inside rooms: centered grid
  for (const rm of Object.values(rooms)){ if (!rm.list) continue; const rowsN = Math.ceil(rm.list.length / rm.cols), gw = rm.cols * CELL.w, x0 = rm.x + (rm.w - gw) / 2;
    const y0 = rm.y + HEAD + Math.max(0, (rm.hgt - HEAD - 8 - rowsN * CELL.h) / 2);
    rm.list.forEach((a, i) => { const cx = x0 + (i % rm.cols + 0.5) * CELL.w, cy = y0 + Math.floor(i / rm.cols) * CELL.h;
      a.seat = {x: cx, y: cy + 48}; a.desk = {x: cx - 23, y: a.seat.y - 2, w: 46, d: 12, f: 9}; a.stand = {x: cx, y: a.seat.y + 30 * K}; a.room = rm.id;
      if (a.mode === "seat" || !a.pos) { a.pos = {...a.seat}; a.path = []; a.mode = "seat"; } }); }
  const b = rooms.boss, bd = {x: b.x + b.w / 2 - 44, y: b.y + Math.max(48, b.hgt * 0.46), w: 88, d: 16, f: 11};
  // visitors stand beside your desk (left, right, then a little further left), never over the note under it
  const sy = bd.y + bd.d + bd.f + 2, spots = [bd.x - 16, bd.x + bd.w + 16, bd.x - 38].map(x => ({x: clamp(x, b.x + 12, b.x + b.w - 12), y: Math.min(sy, b.y + b.hgt - 6), who: null}));
  L = {u, Wu, Hu, cssH, rooms, cors, doors, boss: {room: b, desk: bd, spots}, coffee: rooms.front ? {x: rooms.front.x + rooms.front.w - 16, y: rooms.front.y + HEAD + 18} : null};
  // no coffee machine where Vesper's server rack would cover it (narrow front office)
  const vr = A.get("vesper"); if (L.coffee && vr && vr.room === "front" && vr.seat && L.coffee.x - 10 < vr.seat.x + 36 * K) L.coffee = null;
  for (const a of A.values()) if (a.mode !== "seat"){ a.mode = "seat"; a.pos = {...a.seat}; a.path = []; a.visit = null; }
  sizeCanvas(Wcss, amb ? Math.max(cssH, Math.round(r.height)) : cssH); bg = null; wake(); return true; }

// a route along the track: desk > room door > corridor > side lane > corridor 0 > a room's door > target
function route(a, to, toRoom){ const pts = [], d1 = L.doors[a.room], d2 = L.doors[toRoom]; if (!d1 || !d2) return [to];
  const r1 = L.rooms[a.room].row, r2 = L.rooms[toRoom].row, cy = i => L.cors[i] ? L.cors[i].y + COR / 2 : null;
  pts.push({...a.stand}, {x: d1.x, y: d1.y + (r1 === 0 ? 4 : -4)});
  const c1 = r1 === 0 ? 0 : r1 - 1, c2 = r2 === 0 ? 0 : r2 - 1;
  if (cy(c1) == null){ pts.push(to); return pts; }
  pts.push({x: d1.x, y: cy(c1)});
  if (c1 !== c2){ const lx = (d1.x + d2.x) / 2 < L.Wu / 2 ? LANE / 2 : L.Wu - LANE / 2; pts.push({x: lx, y: cy(c1)}, {x: lx, y: cy(c2)}); }
  pts.push({x: d2.x, y: cy(c2)}, {x: d2.x, y: d2.y + (r2 === 0 ? 4 : -4)}, to);
  return pts; }

// ---------- behaviour: visits to your desk, coffee runs ----------
const SPEED = 44;   // units per second
function tick(){ if (!L || calm.matches || ST.locked) return; const t = now();
  for (const s of L.boss.spots) if (s.who && (!A.has(s.who) || A.get(s.who).mode === "seat")) s.who = null;
  // whoever asked for your yes walks the paper over, stays a little, walks back
  const owners = [...new Set(W.map(w => w.owner))].filter(id => A.has(id) && !A.get(id).robot);
  for (const id of owners){ const a = A.get(id); if (a.mode !== "seat" || t < a.cool || a.st === "paused") continue;
    const s = L.boss.spots.find(x => !x.who); if (!s) break; s.who = id; const mine = W.filter(w => w.owner === id);
    a.visit = {say: mine.length > 1 ? plural(mine.length, "thing needs", "things need") + " your yes" : (KIND[mine[0].kind] || "Decision") + (mine[0].n ? " #" + mine[0].n : "") + " needs your yes"};
    go(a, route(a, {x: s.x, y: s.y}, "boss"), "visit"); a.stay = 16e3; a.cool = t + 50e3 + Math.random() * 40e3; }
  // idle people get a coffee now and then (one at a time)
  if (L.coffee && ![...A.values()].some(a => a.mode === "coffee" || a.mode === "back" && a.was === "coffee")){
    const idle = [...A.values()].filter(a => !a.robot && a.st === "idle" && a.mode === "seat" && t > a.coffee);
    if (idle.length){ const a = idle[Math.floor(Math.random() * idle.length)]; go(a, route(a, {x: L.coffee.x - 8, y: L.coffee.y + 22}, "front"), "coffee"); a.stay = 7e3; a.coffee = t + 240e3 + Math.random() * 300e3; } } }
function go(a, path, mode){ a.path = path; a.mode = mode; a.was = mode; a.arrived = 0; }
function step(a, dt){ if (!a.path.length) return;
  const p = a.path[0], dx = p.x - a.pos.x, dy = p.y - a.pos.y, d = Math.hypot(dx, dy), s = SPEED * dt;
  a.dir = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0;
  if (d <= s){ a.pos = {x: p.x, y: p.y}; a.path.shift();
    if (!a.path.length){ if (a.mode === "back"){ a.mode = "seat"; a.pos = {...a.seat}; a.visit = null; }
      else { a.arrived = performance.now(); } } }
  else { a.pos.x += dx / d * s; a.pos.y += dy / d * s; } }
function walkBack(a){ const target = {...a.seat}, from = a.mode === "visit" ? "boss" : "front";
  const fake = {room: from, stand: {...a.pos}};
  const p = route(fake, a.stand, a.room); p.push(target); a.path = p; a.mode = "back"; }

// ---------- canvas ----------
const E = {sec: null, stage: null, cv: null, g: null, home: null, amb: null, sr: null, dpr: 1, w: 0, h: 0};
let bg = null, raf = 0, lastT = 0, lastDraw = 0, visible = true, hover = null;
function sizeCanvas(w, h){ const dpr = Math.min(2, devicePixelRatio || 1); E.dpr = dpr; E.w = w; E.h = h;
  E.cv.width = Math.round(w * dpr); E.cv.height = Math.round(h * dpr); E.cv.style.width = w + "px"; E.cv.style.height = h + "px"; }
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };

function sky(g, t){ const h = new Date().getHours(), top = h < 5 || h >= 20 ? ["#060a15", "#15203a"] : h < 8 ? ["#0f1a33", "#b8506a"] : h < 17 ? ["#245f9c", "#8fc6ea"] : ["#151c38", "#c0353f"];
  const gr = g.createLinearGradient(0, 0, 0, WIN); gr.addColorStop(0, top[0]); gr.addColorStop(1, top[1]); g.fillStyle = gr; g.fillRect(0, 0, L.Wu, WIN);
  const night = h < 7 || h >= 18;
  if (night){ g.fillStyle = "rgba(255,255,255,.8)"; for (let i = 0; i < 40; i++){ const x = (hash("s" + i) % 1000) / 1000 * L.Wu, y = (hash("y" + i) % 100) / 100 * WIN * 0.55, tw = 0.5 + 0.5 * Math.sin(t / 900 + i);
    g.globalAlpha = 0.25 + 0.6 * tw; g.fillRect(x, y, 0.9, 0.9); } g.globalAlpha = 1;
    g.fillStyle = "#f3efe4"; g.beginPath(); g.arc(L.Wu * 0.82, 10, 4.2, 0, 7); g.fill(); g.fillStyle = top[0]; g.beginPath(); g.arc(L.Wu * 0.82 + 1.8, 9, 3.6, 0, 7); g.fill(); }
  else { g.fillStyle = "rgba(255,240,220,.9)"; g.beginPath(); g.arc(L.Wu * 0.78, 11, 4.5, 0, 7); g.fill(); }
  // skyline, with lit windows after dark
  let x = 0, i = 0; while (x < L.Wu){ const bw = 14 + hash("w" + i) % 26, bh = 10 + hash("h" + i) % 20;
    g.fillStyle = i % 3 ? "#0d1220" : "#111829"; g.fillRect(x, WIN - bh, bw, bh);
    if (night){ for (let wy = WIN - bh + 3; wy < WIN - 2; wy += 4) for (let wx = x + 2; wx < x + bw - 2; wx += 4) if (hash(i + ":" + wx + ":" + wy) % 5 === 0){ g.fillStyle = "rgba(245,184,74,.75)"; g.fillRect(wx, wy, 1.4, 1.6); } }
    x += bw + 1; i++; }
  // window frame and mullions
  g.fillStyle = "rgba(255,255,255,.06)"; for (let mx = 0; mx < L.Wu; mx += 56) g.fillRect(mx, 0, 1.4, WIN);
  g.fillStyle = P.wallTop; g.fillRect(0, WIN - 2, L.Wu, 3); }

function drawTrack(g, x, y, w, h, vertical){ g.fillStyle = P.track; g.fillRect(x, y, w, h); g.fillStyle = P.track2;
  if (vertical){ g.fillRect(x, y, 1.2, h); g.fillRect(x + w - 1.2, y, 1.2, h); } else { g.fillRect(x, y, w, 1.2); g.fillRect(x, y + h - 1.2, w, 1.2); }
  g.strokeStyle = P.lane; g.lineWidth = 0.7; g.setLineDash(vertical ? [] : []); g.beginPath();
  if (vertical){ g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); } else { g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); } g.stroke(); }

function drawBg(){ const c = document.createElement("canvas"), u = L.u * E.dpr; c.width = E.cv.width; c.height = E.cv.height; const g = c.getContext("2d"); g.scale(u, u);
  // floor with a soft tile grid
  g.fillStyle = P.floor; g.fillRect(0, 0, L.Wu, L.Hu + 400); g.strokeStyle = "rgba(255,255,255,.025)"; g.lineWidth = 0.6;
  for (let x = 0; x < L.Wu; x += 16){ g.beginPath(); g.moveTo(x, WIN); g.lineTo(x, L.Hu + 400); g.stroke(); }
  for (let y = WIN; y < L.Hu + 400; y += 16){ g.beginPath(); g.moveTo(0, y); g.lineTo(L.Wu, y); g.stroke(); }
  // the track: side lanes and corridors, a start line by your office
  const top = WIN + 2, bot = L.cors.length ? L.cors[L.cors.length - 1].y + COR : L.Hu - 10;
  if (L.cors.length){ drawTrack(g, 3, L.cors[0].y + 4, LANE - 6, bot - L.cors[0].y - 8, true); drawTrack(g, L.Wu - LANE + 3, L.cors[0].y + 4, LANE - 6, bot - L.cors[0].y - 8, true); }
  for (const c of L.cors) drawTrack(g, 2, c.y + 4, L.Wu - 4, COR - 8, false);
  if (L.cors.length){ const sx = L.doors.boss.x + 18, c = L.cors[0]; for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++){ g.fillStyle = (i + j) % 2 ? P.chalk : "#1a1a1a"; g.fillRect(sx + j * 2, c.y + 4 + i * (COR - 8) / 6, 2, (COR - 8) / 6); }
    g.save(); g.fillStyle = "rgba(241,237,230,.18)"; g.font = `800 9px ${FONT}`; g.textBaseline = "middle"; g.fillText("MILESET", sx + 10, c.y + COR / 2 + 0.5); g.restore(); }
  void top;
  // rooms
  const TINT = {boss: "rgba(229,72,77,.10)", front: "rgba(255,143,115,.07)", growth: "rgba(229,72,77,.07)", eng: "rgba(71,184,255,.08)", ops: "rgba(245,184,74,.07)", mach: "rgba(143,163,196,.09)"};
  for (const rm of Object.values(L.rooms)){ const {x, y, w, hgt: h} = rm;
    rr(g, x, y, w, h, 7); g.fillStyle = P.floor2; g.fill(); g.fillStyle = TINT[rm.id] || "transparent"; g.fill();
    g.strokeStyle = P.line; g.lineWidth = 1.2; g.stroke();
    if (rm.id === "boss"){ g.strokeStyle = "rgba(143,208,255,.35)"; g.lineWidth = 0.8; rr(g, x + 2, y + 2, w - 4, h - 4, 6); g.stroke(); }   // glass walls
    // wall strip with the room's name
    g.fillStyle = P.wall; rr(g, x + 1, y + 1, w - 2, 13, [6, 6, 0, 0]); g.fill();
    g.fillStyle = "rgba(239,236,230,.82)"; g.font = `650 7.4px ${FONT}`; g.textBaseline = "middle"; g.fillText(ROOMS[rm.id] || rm.id, x + 7, y + 7.8);
    // a door gap onto the track
    const d = L.doors[rm.id]; g.fillStyle = P.floor2; g.fillRect(d.x - 7, rm.row === 0 ? y + h - 1.5 : y - 0.5, 14, 2.4);
    // plants in the corners
    if (w > 120){ plant(g, x + w - 9, y + h - 9); } }
  // chairs (behind the people)
  for (const a of A.values()){ if (!a.desk) continue; big(g, a.seat, () => chair(g, a.seat.x, a.seat.y, a.robot)); }
  bossRoom(g);
  if (L.coffee) coffee(g, L.coffee.x, L.coffee.y);
  return c; }
function plant(g, x, y){ g.fillStyle = "#3a3346"; rr(g, x - 3.5, y - 1, 7, 6, 1.5); g.fill(); g.fillStyle = P.plant;
  for (const [dx, dy, r] of [[0, -5, 3.6], [-3, -3, 2.6], [3, -3, 2.6], [0, -8, 2.2]]){ g.beginPath(); g.arc(x + dx, y + dy, r, 0, 7); g.fill(); } }
function chair(g, x, y, robot){ if (robot){ g.fillStyle = "#273044"; rr(g, x - 9, y - 6, 18, 6, 2); g.fill(); g.fillStyle = "rgba(71,184,255,.25)"; g.fillRect(x - 6, y - 3, 12, 1); return; }
  g.fillStyle = "#262b3a"; rr(g, x - 8.5, y - 22, 17, 20, 4); g.fill(); g.fillStyle = "#2f3547"; rr(g, x - 8.5, y - 22, 17, 4, [4, 4, 0, 0]); g.fill(); }
function coffee(g, x, y){ g.fillStyle = "#2a3040"; rr(g, x - 7, y - 2, 14, 18, 2); g.fill(); g.fillStyle = "#3a4258"; g.fillRect(x - 7, y - 2, 14, 4);
  g.fillStyle = "#11141c"; g.fillRect(x - 4, y + 5, 8, 6); g.fillStyle = P.red; g.beginPath(); g.arc(x + 4, y + 1, 0.9, 0, 7); g.fill();
  g.fillStyle = "rgba(239,236,230,.5)"; g.font = `600 4.5px ${FONT}`; g.textAlign = "center"; g.fillText("Coffee", x, y + 20); g.textAlign = "start"; }
function bossRoom(g){ const {room: b, desk: d} = L.boss, cx = d.x + d.w / 2;
  // rug under the desk, a shelf of books and a framed Founding 100 poster
  g.fillStyle = "rgba(92,13,18,.55)"; g.beginPath(); g.ellipse(cx, d.y + d.d + 4, d.w * 0.78, 13, 0, 0, 7); g.fill();
  g.strokeStyle = "rgba(229,72,77,.35)"; g.lineWidth = 0.8; g.beginPath(); g.ellipse(cx, d.y + d.d + 4, d.w * 0.7, 10.5, 0, 0, 7); g.stroke();
  if (b.w > 150){ const sx = b.x + 10, sy = b.y + 34; g.fillStyle = "#2a2f3e"; g.fillRect(sx, sy, 30, 2); g.fillRect(sx, sy + 14, 30, 2);
    const BK = ["#e5484d", "#47b8ff", "#f5b84a", "#e9e7e1", "#33d1c1", "#ff8f73"];
    for (let i = 0; i < 6; i++){ g.fillStyle = BK[i]; g.fillRect(sx + 2 + i * 4.4, sy - 9 + (i % 3), 3.4, 9 - (i % 3)); }
    g.fillStyle = "#d9b45a"; g.fillRect(sx + 4, sy + 7, 6, 7); g.fillRect(sx + 3, sy + 13, 8, 1.2); g.fillStyle = "#9aa3b8"; g.fillRect(sx + 16, sy + 8, 10, 6);
    const px = b.x + b.w - 44, py = b.y + 36; g.fillStyle = "#3b2a22"; g.fillRect(px - 1.2, py - 1.2, 26.4, 18.4); g.fillStyle = "#1a1012"; g.fillRect(px, py, 24, 16);
    g.fillStyle = P.red; g.font = `800 5px ${FONT}`; g.textAlign = "center"; g.fillText("100", px + 12, py + 8); g.fillStyle = "rgba(239,236,230,.8)"; g.font = `650 3.2px ${FONT}`; g.fillText("FOUNDING", px + 12, py + 12.6); g.textAlign = "start"; }
  // wall: a marathon medal and the clock face (hands are drawn live)
  g.strokeStyle = P.red; g.lineWidth = 1.2; g.beginPath(); g.moveTo(b.x + 14, b.y + 14); g.lineTo(b.x + 18, b.y + 22); g.lineTo(b.x + 22, b.y + 14); g.stroke();
  g.fillStyle = "#d9b45a"; g.beginPath(); g.arc(b.x + 18, b.y + 25, 3.4, 0, 7); g.fill(); g.fillStyle = "#a8832f"; g.beginPath(); g.arc(b.x + 18, b.y + 25, 1.6, 0, 7); g.fill();
  g.fillStyle = "#f1ede6"; g.beginPath(); g.arc(b.x + b.w - 18, b.y + 24, 7, 0, 7); g.fill(); g.strokeStyle = "#3b4459"; g.lineWidth = 1; g.stroke();
  // your chair, empty: you're out running
  g.fillStyle = P.leather; rr(g, cx - 13, d.y - 30, 26, 30, 6); g.fill(); g.fillStyle = "#86232a"; rr(g, cx - 13, d.y - 30, 26, 6, [6, 6, 0, 0]); g.fill();
  // desk
  g.fillStyle = P.woodTop; rr(g, d.x, d.y, d.w, d.d, 2); g.fill(); g.fillStyle = P.wood; g.fillRect(d.x + 2, d.y + d.d, d.w - 4, d.f);
  g.fillStyle = "#6e4c38"; g.fillRect(d.x, d.y, d.w, 1.4);
  g.fillStyle = "rgba(239,236,230,.85)"; g.font = `700 6px ${FONT}`; g.textAlign = "center"; g.fillText("You", cx, d.y + d.d + d.f / 2 + 2.2); g.textAlign = "start";
  // monitor back
  g.fillStyle = "#30384c"; rr(g, cx - 12, d.y - 6, 24, 10, 1.5); g.fill(); g.fillStyle = "#222838"; g.fillRect(cx - 1.5, d.y + 3, 3, 3); }

// ---------- people ----------
function person(g, a, x, y, t, pose){ const L2 = a.look, ph = L2.phase, s = 1;
  const walk = pose === "walk", seated = pose !== "walk" && pose !== "stand";
  let hipY = y, bob = 0, lean = 0;
  if (walk) bob = -Math.abs(Math.sin(t / 130 + ph)) * 1.1;
  if (pose === "idle") lean = -0.6 + Math.sin(t / 1600 + ph) * 0.3;
  const legH = 8.5 * s, torsoH = 11 * s, tw = 12 * s, headR = 5.3 * s;
  if (!seated) hipY = y - legH + bob; else hipY = y - 3.5;
  const tY = hipY - torsoH + lean, hx = x + (pose === "sleep" ? 1.6 : 0) + (walk ? (a.dir || 0) * 0.4 : 0), hy = tY - headR + (pose === "sleep" ? 3.2 : 0.6);
  if (!seated){ g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(x, y + 0.6, 6.5, 1.8, 0, 0, 7); g.fill(); }
  // legs
  const sw = walk ? Math.sin(t / 130 + ph) * 3 : 0;
  g.fillStyle = L2.robot ? "#596580" : L2.pants;
  rr(g, x - 4.6 + sw * 0.3, hipY, 3.8, legH + (seated ? 0 : 0), 1.4); g.fill(); rr(g, x + 0.8 - sw * 0.3, hipY, 3.8, legH, 1.4); g.fill();
  if (!seated){ g.fillStyle = "#12141a"; rr(g, x - 5 + sw * 0.5, y - 1.6, 4.6, 2, 1); g.fill(); rr(g, x + 0.6 - sw * 0.5, y - 1.6, 4.6, 2, 1); g.fill(); }
  // long hair sits behind the head
  if (!L2.robot && L2.hair === 2){ g.fillStyle = L2.hc; rr(g, hx - headR * 1.08, hy - headR * 0.3, headR * 2.16, headR * 1.6, headR * 0.7); g.fill(); }
  // torso
  if (L2.robot){ g.fillStyle = L2.robot; rr(g, x - tw / 2, tY, tw, torsoH, 2.6); g.fill(); g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(x - tw / 2, tY + torsoH - 3, tw, 3);
    g.fillStyle = L2.eye; g.globalAlpha = 0.55 + 0.45 * Math.sin(t / 500 + ph); g.beginPath(); g.arc(x, tY + 4, 1.3, 0, 7); g.fill(); g.globalAlpha = 1; }
  else { g.fillStyle = L2.shirt; g.beginPath(); g.moveTo(x - tw / 2, tY + torsoH); g.quadraticCurveTo(x - tw / 2, tY + 0.5, x, tY); g.quadraticCurveTo(x + tw / 2, tY + 0.5, x + tw / 2, tY + torsoH); g.closePath(); g.fill();
    g.fillStyle = "rgba(0,0,0,.14)"; g.fillRect(x - tw / 2 + 1, tY + torsoH - 2.4, tw - 2, 2.4);
    if (L2.tie){ g.fillStyle = "#e9e7e1"; g.beginPath(); g.moveTo(x - 2, tY + 0.4); g.lineTo(x, tY + 3); g.lineTo(x + 2, tY + 0.4); g.fill(); g.fillStyle = L2.tie; g.fillRect(x - 0.7, tY + 2, 1.4, 5.5); } }
  // arms
  const sk = L2.robot ? "#6d7a96" : L2.skin, shL = {x: x - tw / 2 + 1, y: tY + 2}, shR = {x: x + tw / 2 - 1, y: tY + 2};
  const armTo = (sh, hx2, hy2) => { g.strokeStyle = L2.robot ? L2.robot : L2.shirt; g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); g.moveTo(sh.x, sh.y); g.lineTo(hx2, hy2); g.stroke();
    g.fillStyle = sk; g.beginPath(); g.arc(hx2, hy2, 1.45, 0, 7); g.fill(); };
  if (pose === "work"){ const k = Math.sin(t / 55 + ph), k2 = Math.sin(t / 55 + ph + 2.4); armTo(shL, x - 4.5, hipY + 1 + k * 0.7); armTo(shR, x + 4.5, hipY + 1 + k2 * 0.7); }
  else if (pose === "idle"){ const sip = (t / 1000 + ph) % 7 < 1.6; armTo(shL, x - 5, hipY + 1); armTo(shR, x + (sip ? 2.5 : 5.5), sip ? tY + 3 : hipY + 0.5);
    if (sip){ g.fillStyle = "#e9e7e1"; rr(g, x + 1, tY + 0.6, 3.4, 3.6, 0.8); g.fill(); } }
  else if (pose === "sleep"){ armTo(shL, x - 3, hipY - 1); armTo(shR, x + 3, hipY - 1); }
  else if (walk){ armTo(shL, x - tw / 2 - 0.5 - sw * 0.25, hipY - 0.5); armTo(shR, x + tw / 2 + 0.5 + sw * 0.25, hipY - 0.5); }
  else if (pose === "stand"){ armTo(shL, x - tw / 2 - 0.5, hipY); armTo(shR, x + 3, tY + 6.5);
    if (a.visit){ g.fillStyle = "#f4f2ec"; rr(g, x + 1.5, tY + 3, 6, 7.5, 0.8); g.fill(); g.fillStyle = P.red; g.fillRect(x + 5.6, tY + 3, 1.9, 2.8); } }
  // neck + head
  if (!L2.robot){ g.fillStyle = sk; g.fillRect(x - 1.6, tY - 1.6, 3.2, 2.4); g.beginPath(); g.arc(hx, hy, headR, 0, 7); g.fill(); hair(g, L2, hx, hy, headR); }
  else { g.fillStyle = L2.robot; rr(g, hx - 6, hy - 4.6, 12, 9.6, 3); g.fill(); g.fillStyle = "#0b1220"; rr(g, hx - 4.6, hy - 2.2, 9.2, 4.6, 2); g.fill();
    g.strokeStyle = L2.robot; g.lineWidth = 0.9; g.beginPath(); g.moveTo(hx, hy - 4.6); g.lineTo(hx, hy - 7.5); g.stroke();
    g.fillStyle = a.st === "work" ? P.red : "#3c4458"; g.beginPath(); g.arc(hx, hy - 8, 1.2, 0, 7); g.fill(); }
  // eyes (they blink)
  const blink = ((t / 1000 + ph * 3) % 4.3) < 0.13 || pose === "sleep", ey = hy + (L2.robot ? 0 : headR * 0.12), ex = headR * 0.4 + (a.dir || 0) * 0.5;
  g.fillStyle = L2.robot ? (L2.eye) : "#15161b";
  if (blink){ g.fillRect(hx - ex - 0.8, ey, 1.6, 0.45); g.fillRect(hx + ex - 0.8 + (a.dir || 0) * 0.5, ey, 1.6, 0.45); }
  else if (L2.robot){ g.globalAlpha = a.st === "asleep" ? 0.3 : 1; g.fillRect(hx - 3.2, ey - 0.6, 2.2, 1.3); g.fillRect(hx + 1, ey - 0.6, 2.2, 1.3); g.globalAlpha = 1; }
  else { g.beginPath(); g.arc(hx - ex + (a.dir || 0) * 0.5, ey, 0.75, 0, 7); g.arc(hx + ex + (a.dir || 0) * 0.5, ey, 0.75, 0, 7); g.fill(); }
  if (L2.set && !L2.robot){ g.strokeStyle = "#1c1f28"; g.lineWidth = 1; g.beginPath(); g.arc(hx, hy, headR + 0.6, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    g.fillStyle = "#1c1f28"; g.fillRect(hx - headR - 1.4, hy - 1, 1.8, 3); g.strokeStyle = "#1c1f28"; g.lineWidth = 0.7; g.beginPath(); g.moveTo(hx - headR - 0.5, hy + 2); g.quadraticCurveTo(hx - headR, hy + 4.4, hx - 2, hy + 4.2); g.stroke(); }
  return {top: hy - headR - (L2.robot ? 9 : 2)}; }
function hair(g, L2, hx, hy, r){ g.fillStyle = L2.hc;
  const cap = () => { g.beginPath(); g.ellipse(hx, hy - r * 0.32, r * 1.06, r * 0.78, 0, Math.PI, Math.PI * 2); g.fill(); g.fillRect(hx - r * 1.06, hy - r * 0.34, r * 0.32, r * 0.55); g.fillRect(hx + r * 0.74, hy - r * 0.34, r * 0.32, r * 0.55); };
  switch (L2.hair){
    case 0: cap(); break;
    case 1: cap(); g.beginPath(); g.arc(hx, hy - r * 1.18, r * 0.46, 0, 7); g.fill(); break;
    case 2: cap(); break;
    case 3: for (const [dx, dy] of [[-0.8, -0.35], [-0.42, -0.82], [0, -0.98], [0.42, -0.82], [0.8, -0.35]]){ g.beginPath(); g.arc(hx + dx * r, hy + dy * r, r * 0.42, 0, 7); g.fill(); } break;
    case 4: g.fillStyle = L2.cap; g.beginPath(); g.ellipse(hx, hy - r * 0.35, r * 1.05, r * 0.82, 0, Math.PI, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(hx, hy - r * 0.32, r * 1.3, r * 0.22, 0, 0, 7); g.fill(); break;
    default: g.globalAlpha = 0.7; cap(); g.globalAlpha = 1; } }

function deskFront(g, a, t){ const d = a.desk, on = a.st === "work", off = a.st === "paused" || a.st === "asleep" && !a.robot;
  // monitor (its back faces us); light spills on the face while they work
  const mx = d.x + d.w / 2;
  if (on){ const gl = g.createRadialGradient(mx, d.y - 10, 1, mx, d.y - 10, 17); gl.addColorStop(0, `rgba(71,184,255,${0.22 + 0.06 * Math.sin(t / 300 + a.look.phase)})`); gl.addColorStop(1, "rgba(71,184,255,0)"); g.fillStyle = gl; g.fillRect(mx - 16, d.y - 24, 32, 30); }
  if (a.st === "paused"){ g.fillStyle = "#30384c"; rr(g, mx - 9, d.y + 2, 18, 3, 1); g.fill(); }
  else { g.fillStyle = "#2a3143"; rr(g, mx - 9, d.y - 3.5, 18, 8, 1.4); g.fill(); g.fillStyle = "#353d52"; g.fillRect(mx - 9, d.y - 3.5, 18, 0.8);
    g.fillStyle = on ? P.red : "#3a4256"; g.beginPath(); g.arc(mx, d.y + 0.6, 1.1, 0, 7); g.fill(); }
  // desk
  g.fillStyle = P.deskTop; rr(g, d.x, d.y + 4, d.w, d.d - 2, 1.6); g.fill(); g.fillStyle = P.deskEdge; g.fillRect(d.x, d.y + 4, d.w, 1);
  g.fillStyle = P.desk; g.fillRect(d.x + 1.5, d.y + d.d + 2, d.w - 3, d.f);
  // mug, with steam while they're idle
  const mgx = d.x + d.w - 8; g.fillStyle = a.look.cap; rr(g, mgx, d.y + 3, 3.6, 4, 0.8); g.fill();
  if (a.st === "idle" && !a.robot && !calm.matches){ g.strokeStyle = "rgba(239,236,230,.35)"; g.lineWidth = 0.6; g.beginPath(); const k = (t / 700) % 1; g.moveTo(mgx + 1.8, d.y + 2 - k * 3); g.quadraticCurveTo(mgx + 3.2, d.y - k * 3, mgx + 1.8, d.y - 2 - k * 3); g.stroke(); }
  // status lamp on the desk front
  const lc = {work: P.red, idle: P.sky, stuck: P.bad, warn: P.amber}[a.st] || P.off, pulse = a.st === "work" || a.st === "stuck" ? 0.6 + 0.4 * Math.sin(t / 260) : 1;
  g.globalAlpha = off ? 0.5 : pulse; g.fillStyle = lc; g.beginPath(); g.arc(d.x + 5, d.y + d.d + 2 + d.f / 2, 1.5, 0, 7); g.fill(); g.globalAlpha = 1;
  if (a.st === "paused"){ g.fillStyle = "#e9e7e1"; g.beginPath(); g.moveTo(d.x + 9, d.y + 9); g.lineTo(d.x + 12, d.y + 3); g.lineTo(d.x + 15, d.y + 9); g.fill(); g.fillStyle = P.ink; g.font = `800 2.6px ${FONT}`; g.fillText("OFF", d.x + 10.3, d.y + 8.2); } }

function nameTag(g, a){ const d = a.desk, x = d.x + d.w / 2, y = d.y + d.d + d.f + 9, txt = a.name, sub = a.label;
  g.textAlign = "center"; g.textBaseline = "alphabetic";
  g.fillStyle = a.st === "paused" || a.st === "asleep" ? "rgba(239,236,230,.55)" : "rgba(239,236,230,.95)"; g.font = `650 ${Math.max(6.6, 11 / (L.u * K))}px ${FONT}`; g.fillText(cut(txt, 18), x, y);
  g.fillStyle = {work: "#ff9aa0", idle: "#8fd0ff", stuck: "#ff8a95", warn: "#f5c76e"}[a.st] || "rgba(163,166,180,.8)"; g.font = `500 ${Math.max(5.4, 10 / (L.u * K))}px ${FONT}`; g.fillText(cut(sub, 22), x, y + Math.max(7, 12 / (L.u * K)));
  g.textAlign = "start"; }

// ---------- bubbles ----------
function wrap(g, text, maxW, lines){ const words = String(text).split(" "), out = []; let cur = "";
  for (const w of words){ const tr = cur ? cur + " " + w : w; if (g.measureText(tr).width <= maxW) cur = tr; else { if (cur) out.push(cur); cur = w; if (out.length === lines) break; } }
  if (out.length < lines && cur) out.push(cur);
  if (out.length === lines && (out.join(" ").length < String(text).length)){ let l = out[lines - 1]; while (l.length > 1 && g.measureText(l + "…").width > maxW) l = l.slice(0, -1); out[lines - 1] = l.trimEnd() + "…"; }
  return out.slice(0, lines); }
function bubble(g, x, y, text, tone, fs, measure, anchorY){ text = String(text).replace(/^\w/, c => c.toUpperCase()); g.font = `600 ${fs}px ${FONT}`;
  const maxW = 96 * Math.max(1, fs / 7.4), lines = wrap(g, text, maxW, 2), w = Math.max(...lines.map(l => g.measureText(l).width)) + 8, lh = fs * 1.28, h = lines.length * lh + 5;
  let bx = clamp(x - w / 2, 3, L.Wu - w - 3); const by = Math.max(WIN + 1, y - h - 4);
  if (measure) return {x: bx, y: by, w, h};
  // a bubble lifted above its owner keeps a thin line down to them
  if (anchorY != null && anchorY - (by + h) > 6){ g.strokeStyle = "rgba(244,242,236,.45)"; g.lineWidth = 0.6; g.beginPath(); g.moveTo(clamp(x, bx + 4, bx + w - 4), by + h + 3); g.lineTo(x, anchorY - 2); g.stroke(); }
  g.fillStyle = "rgba(0,0,0,.35)"; rr(g, bx + 0.6, by + 1, w, h, 4); g.fill();
  g.fillStyle = tone === "bad" ? "#ff5a6a" : tone === "visit" ? "#e5484d" : tone === "done" ? "#dff3ff" : "#f4f2ec"; rr(g, bx, by, w, h, 4); g.fill();
  g.beginPath(); g.moveTo(clamp(x, bx + 4, bx + w - 4) - 2.4, by + h - 0.2); g.lineTo(clamp(x, bx + 4, bx + w - 4), by + h + 3); g.lineTo(clamp(x, bx + 4, bx + w - 4) + 2.4, by + h - 0.2); g.fill();
  g.fillStyle = tone === "bad" || tone === "visit" ? "#fff" : "#12151c"; g.textBaseline = "top";
  lines.forEach((l, i) => g.fillText(l, bx + 4, by + 3 + i * lh)); g.textBaseline = "alphabetic"; return {x: bx, y: by, w, h}; }

// ---------- the frame ----------
function wake(){ if (!raf && E.g) raf = requestAnimationFrame(frame); }
function frame(ts){ raf = 0;
  if (!visible || document.hidden || !L || !E.g || !E.cv.isConnected) return;     // asleep until something wakes it
  raf = requestAnimationFrame(frame);
  if (ts - lastDraw < (calm.matches ? 1000 : 32)) return;           // about 30 frames a second (once a second with reduced motion)                                   // about 30 frames a second: smooth, light on the battery
  const dt = Math.min(0.1, (ts - (lastT || ts)) / 1000); lastT = ts; lastDraw = ts;
  const g = E.g, t = performance.now(), u = L.u * E.dpr;
  if (!bg) bg = drawBg();
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bg, 0, 0); g.setTransform(u, 0, 0, u, 0, 0);
  sky(g, t);
  // walkers move; visits end; returns start
  for (const a of A.values()){ if (a.mode === "seat") continue; step(a, dt);
    if (!a.path.length && a.arrived && (a.mode === "visit" || a.mode === "coffee") && performance.now() - a.arrived > a.stay) walkBack(a); }
  live(g, t);
  const seated = [], walkers = [];
  for (const a of A.values()) (a.mode === "seat" ? seated : walkers).push(a);
  const tops = new Map();
  for (const a of seated){ if (a.st === "paused" || !a.seat) continue;
    const pose = a.st === "work" ? "work" : a.st === "asleep" ? "sleep" : a.st === "stuck" || a.st === "warn" ? "idle" : "idle";
    tops.set(a.id, a.seat.y + (big(g, a.seat, () => person(g, a, a.seat.x, a.seat.y, calm.matches ? 0 : t, pose)).top - a.seat.y) * K); }
  for (const a of A.values()){ if (!a.desk) continue; big(g, a.seat, () => { deskFront(g, a, calm.matches ? 0 : t); nameTag(g, a); });
    if (a.mode === "seat" && (a.st === "stuck" || a.st === "warn")){ g.strokeStyle = a.st === "stuck" ? P.bad : P.amber; g.globalAlpha = 0.35 + 0.35 * Math.sin(t / 300); g.lineWidth = 1.2; g.beginPath(); g.ellipse(a.seat.x, a.seat.y - 8 * K, 15 * K, 19 * K, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
    if (a.mode === "seat" && a.st === "asleep" && !calm.matches){ g.fillStyle = "rgba(239,236,230,.6)"; g.font = `700 5px ${FONT}`; const k = (t / 1400 + a.look.phase) % 1; g.globalAlpha = 1 - k; g.font = `700 ${5 * K}px ${FONT}`; g.fillText("z", a.seat.x + (5 + k * 5) * K, a.seat.y - (22 + k * 8) * K); g.globalAlpha = 1; } }
  walkers.sort((x, y) => x.pos.y - y.pos.y);
  for (const a of walkers) tops.set(a.id, a.pos.y + (big(g, a.pos, () => person(g, a, a.pos.x, a.pos.y, t, a.path.length ? "walk" : "stand")).top - a.pos.y) * K);
  bubbles(g, t, tops);
  if (hover){ const a = A.get(hover); if (a && a.desk){ g.strokeStyle = "rgba(143,208,255,.8)"; g.lineWidth = 0.8; rr(g, a.seat.x - 30 * K, a.seat.y - 36 * K, 60 * K, 66 * K, 6); g.stroke(); } }
  if (ST.locked){ g.fillStyle = "rgba(9,9,12,.55)"; g.fillRect(0, 0, L.Wu, L.Hu); g.fillStyle = "#efece6"; g.font = `650 9px ${FONT}`; g.textAlign = "center";
    g.fillText("Locked. Open HQ from your private link to see the team.", L.Wu / 2, L.Hu / 2); g.textAlign = "start"; } }

// live details: clock hands, Vesper's rack, your inbox and flag, the whiteboard numbers
function live(g, t){ const b = L.boss.room, d = L.boss.desk, cx = d.x + d.w / 2, n = new Date();
  const ccx = b.x + b.w - 18, ccy = b.y + 24, hA = ((n.getHours() % 12) + n.getMinutes() / 60) / 12 * 6.283 - 1.571, mA = n.getMinutes() / 60 * 6.283 - 1.571;
  g.strokeStyle = "#20283a"; g.lineCap = "round"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(ccx, ccy); g.lineTo(ccx + Math.cos(hA) * 3.6, ccy + Math.sin(hA) * 3.6); g.stroke();
  g.lineWidth = 0.7; g.beginPath(); g.moveTo(ccx, ccy); g.lineTo(ccx + Math.cos(mA) * 5.4, ccy + Math.sin(mA) * 5.4); g.stroke();
  // inbox: one sheet per thing waiting (up to 8), and a red flag that waves while anything waits
  const k = Math.min(8, ST.waiting); g.fillStyle = "#3b2a22"; g.fillRect(d.x + 6, d.y + 9, 16, 3);
  for (let i = 0; i < k; i++){ g.fillStyle = i % 2 ? "#e9e6de" : "#f6f4ee"; g.fillRect(d.x + 7 + (i % 2) * 0.6, d.y + 8 - i * 1.1, 14, 1.2); }
  if (ST.waiting){ const fx = d.x + d.w - 10, fy = d.y - 14; g.strokeStyle = "#c9ccd6"; g.lineWidth = 0.9; g.beginPath(); g.moveTo(fx, d.y + 10); g.lineTo(fx, fy); g.stroke();
    const wv = calm.matches ? 0 : Math.sin(t / 200) * 1.4; g.fillStyle = P.red; g.beginPath(); g.moveTo(fx, fy); g.quadraticCurveTo(fx + 6, fy + 1 + wv, fx + 12, fy + wv * 0.6); g.lineTo(fx + 12, fy + 7 + wv * 0.6); g.quadraticCurveTo(fx + 6, fy + 8 + wv, fx, fy + 7); g.fill();
    g.fillStyle = "#fff"; g.font = `800 5.6px ${FONT}`; g.textAlign = "center"; g.fillText(String(ST.waiting), fx + 6, fy + 5.4 + wv * 0.4); g.textAlign = "start";
    g.fillStyle = "#ff9aa0"; g.font = `650 5.6px ${FONT}`; g.textAlign = "center"; g.fillText(plural(ST.waiting, "thing waits", "things wait") + " for your yes", cx, d.y + d.d + d.f + 9); g.textAlign = "start"; }
  else { g.fillStyle = "rgba(143,208,255,.85)"; g.font = `600 5.6px ${FONT}`; g.textAlign = "center"; g.fillText("Nothing waits on you", cx, d.y + d.d + d.f + 9); g.textAlign = "start"; }
  // Vesper's rack: green-blue blink while the relay checks in, amber when slow, red when it stops
  const v = A.get("vesper"); if (v && v.desk){ g.save(); g.translate(v.seat.x, v.seat.y); g.scale(K, K); g.translate(-v.seat.x, -v.seat.y); const rx = v.desk.x + v.desk.w + 3, ry = v.desk.y - 22; g.fillStyle = "#1f2533"; rr(g, rx, ry, 9, 34, 1.5); g.fill();
    const col = ST.fresh.h === "ok" ? P.sky : ST.fresh.h === "warn" ? P.amber : ST.fresh.h === "bad" ? P.bad : P.off;
    for (let i = 0; i < 7; i++){ g.fillStyle = "#2b3346"; g.fillRect(rx + 1.4, ry + 2 + i * 4.6, 6.2, 3.2); g.fillStyle = col; g.globalAlpha = ST.fresh.h === "ok" && !calm.matches ? (Math.sin(t / 140 + i * 1.7) > 0.2 ? 1 : 0.25) : 0.9; g.fillRect(rx + 2.2, ry + 3 + i * 4.6, 1.2, 1.2); g.globalAlpha = 1; } g.restore(); }
  // growth floor whiteboard: Founding 100 and sign-ups this week, live
  const gr = L.rooms.growth; if (gr && gr.w > 150){ const hs = ST.hs, f = hs.founding || {}, wx = gr.x + gr.w - 74, wy = gr.y + 19;
    g.fillStyle = "#3a4256"; g.fillRect(wx - 1, wy - 1, 66, 22); g.fillStyle = "#eceae4"; rr(g, wx, wy, 64, 20, 1.2); g.fill();
    g.fillStyle = "#1b2130"; g.font = `750 6px ${FONT}`; g.textBaseline = "middle";
    g.fillText(f.claimed != null ? `Founding ${f.claimed} of ${f.max || 100}` : "Founding 100", wx + 4, wy + 5.4);
    if (f.claimed != null){ g.fillStyle = "#c8cbd4"; g.fillRect(wx + 4, wy + 9.4, 56, 2.2); g.fillStyle = P.red; g.fillRect(wx + 4, wy + 9.4, 56 * clamp(f.claimed / (f.max || 100), 0, 1), 2.2); }
    g.fillStyle = "#b8323a"; g.font = `650 5.2px ${FONT}`; g.fillText(hs.signups && hs.signups.d7 != null ? plural(+hs.signups.d7, "sign-up") + " this week" : "Sign-ups", wx + 4, wy + 15.4); g.textBaseline = "alphabetic"; }
  // engineering screen: the next ship gate
  const en = L.rooms.eng; if (en && ST.nextGate){ g.font = `650 5.4px ${FONT}`; const txt = "Next ship gate " + ST.nextGate, tw = g.measureText(txt).width + 8;
    if (en.w > tw + 70){ const sx = en.x + en.w - tw - 8, sy = en.y + 2; g.fillStyle = "#0b1220"; rr(g, sx, sy, tw, 11, 1.5); g.fill();
      g.fillStyle = P.sky; g.textBaseline = "middle"; g.fillText(txt, sx + 4, sy + 5.8); g.textBaseline = "alphabetic"; } } }

let rot = 0, rotAt = 0;
function bubbles(g, t, tops){ const fs = Math.max(11 / (L.u || 1), 5.6), cand = [];
  for (const a of A.values()){ const top = tops.get(a.id); if (top == null) continue; const x = a.mode === "seat" ? (a.seat || a.pos).x : a.pos.x;
    if (a.mode === "visit" && !a.path.length && a.visit) cand.push({a, x, y: top, text: a.visit.say, tone: "visit", p: 5});
    else if (a.flash && a.flash.until > performance.now()) cand.push({a, x, y: top, text: (a.flash.bad ? "Problem: " : "Done: ") + a.flash.text, tone: a.flash.bad ? "bad" : "done", p: 4});
    else if (a.mode === "seat" && a.st === "stuck" && a.task) cand.push({a, x, y: top, text: a.task, tone: "bad", p: 3});
    else if (a.mode === "seat" && a.st === "work" && a.task) cand.push({a, x, y: top, text: a.task, tone: "", p: 2});
    else if (a.mode === "seat" && a.st === "warn") cand.push({a, x, y: top, text: a.task, tone: "", p: 1}); }
  const budget = Math.max(3, Math.floor(L.Wu * L.Hu / 16000));
  if (t - rotAt > 7000){ rot++; rotAt = t; }
  cand.sort((x, y) => y.p - x.p);
  const fixed = cand.filter(c => c.p >= 3), rest = cand.filter(c => c.p < 3), show = fixed.slice(0, budget);
  for (let i = 0; i < rest.length && show.length < budget; i++) show.push(rest[(i + rot) % rest.length]);
  // place top priority first; a bubble that would overlap another moves up a step, and is skipped if it still can't fit
  const placed = [], hit = r => placed.some(q => r.x < q.x + q.w + 1 && q.x < r.x + r.w + 1 && r.y < q.y + q.h + 1 && q.y < r.y + r.h + 1);
  for (const c of show){ let y = c.y, m = bubble(g, c.x, y, c.text, c.tone, fs, true), k = 0;
    while (hit(m) && k++ < 3){ const q = placed.filter(q => m.x < q.x + q.w + 1 && q.x < m.x + m.w + 1 && m.y < q.y + q.h + 1 && q.y < m.y + m.h + 1); y = Math.min(...q.map(q => q.y)) + 2; m = bubble(g, c.x, y, c.text, c.tone, fs, true); }
    if (hit(m) || m.y <= WIN + 1 && y < c.y) continue; placed.push(bubble(g, c.x, y, c.text, c.tone, fs, false, c.y)); } }

// ---------- DOM: the card, the full-screen display, keyboard access ----------
const CSS = `
#ao{padding:0;overflow:hidden;position:relative}
#ao .ao-h{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:18px var(--pad) 12px}
#ao .ao-h h2{margin:0;font-size:20px;letter-spacing:-.01em}
#ao .ao-live{display:inline-flex;align-items:center;gap:7px;font-size:13px;color:var(--mut)}
#ao .ao-live.on .dot{animation:aoPulse 1.8s ease-in-out infinite}
@keyframes aoPulse{50%{box-shadow:0 0 0 5px rgba(71,184,255,.0),0 0 0 2px rgba(71,184,255,.35)}}
#ao .ao-sub{flex-basis:100%;margin:0;color:var(--mut);font-size:14px}
#ao .ao-fs{margin-left:auto;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:9px 16px;border-radius:12px;background:var(--card2);border:1px solid var(--line2);font-size:14px;font-weight:650}
#ao .ao-fs:hover{border-color:var(--sky)} #ao .ao-fs svg{width:15px;height:15px}
.ao-stage{position:relative;width:100%;line-height:0;touch-action:manipulation}
.ao-stage canvas{display:block;cursor:default}
.ao-stage canvas.hand{cursor:pointer}
.ao-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ao-sr:focus-within{position:absolute;left:8px;top:8px;width:auto;height:auto;clip:auto;z-index:3;background:var(--card);border:1px solid var(--line2);border-radius:12px;padding:8px;line-height:1.4;max-height:70%;overflow:auto}
.ao-sr button{display:block;text-align:left;padding:4px 6px;font-size:13px;border-radius:6px} .ao-sr button:focus-visible{outline:2px solid var(--sky)}
html.ao-lock{overflow:hidden}
#ao-amb{position:fixed;inset:0;z-index:55;background:#0d1119;display:grid;grid-template-rows:auto auto 1fr auto;color:var(--ink);
  padding:calc(var(--st) + 10px) calc(var(--sr) + 18px) calc(var(--sb) + 0px) calc(var(--sl) + 18px)}
#ao-amb[hidden]{display:none} #ao-amb>*{min-width:0;width:100%;box-sizing:border-box}
.aa-h{display:flex;align-items:center;gap:22px;padding:4px 0 12px}
.aa-brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:18px;white-space:nowrap}
.aa-brand i{width:14px;height:14px;border-radius:5px;background:linear-gradient(135deg,var(--brand),var(--brand2))}
.aa-tick{display:flex;gap:10px;margin:0;flex:1;justify-content:center;flex-wrap:wrap}
.aa-tick div{background:#151b27;border:1px solid #263043;border-radius:14px;padding:8px 16px;min-width:140px}
.aa-tick dt{font-size:12.5px;color:var(--mut);margin:0} .aa-tick dd{margin:0;font-weight:800;font-size:28px;line-height:1.1;font-variant-numeric:tabular-nums}
.aa-tick div.red dd{color:#ff8f95}
.aa-r{display:flex;align-items:center;gap:14px;white-space:nowrap}
.aa-clock{font-weight:750;font-size:30px;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.aa-live{display:inline-flex;align-items:center;gap:7px;font-size:13px;color:var(--mut)}
.aa-x{min-height:44px;padding:9px 16px;border-radius:12px;background:#171d2a;border:1px solid #2a3448;font-size:14px;font-weight:650}
.aa-x:hover{border-color:var(--sky)}
.aa-w{display:flex;align-items:center;gap:12px;padding:9px 14px;border-radius:14px;background:rgba(229,72,77,.12);border:1px solid rgba(229,72,77,.45);margin-bottom:10px;min-width:0}
.aa-w.none{background:rgba(71,184,255,.07);border-color:rgba(71,184,255,.3)}
.aa-w b{white-space:nowrap;font-size:15px} .aa-w ul{display:flex;gap:8px;list-style:none;margin:0;padding:0;overflow-x:auto;scrollbar-width:none;min-width:0;flex:1}
.aa-w ul::-webkit-scrollbar{display:none}
.aa-w li{flex:none;min-height:36px;display:flex;align-items:center;max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:5px 11px;border-radius:999px;background:#1a1216;border:1px solid rgba(229,72,77,.4);font-size:13.5px;cursor:pointer}
.aa-w li em{font-style:normal;color:#ff9aa0;font-weight:700;margin-right:6px}
.aa-w .aa-go{flex:none;min-height:44px;padding:7px 14px;border-radius:10px;background:var(--brand2);font-weight:700;font-size:13.5px}
.aa-stage{position:relative;min-height:0;overflow:auto;scrollbar-gutter:stable;overscroll-behavior:contain;border-radius:16px;border:1px solid #222b3c;background:#161b25}
.aa-f{height:38px;width:100%;max-width:none;overflow:hidden;position:relative;margin:0;padding:0;-webkit-mask-image:linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent);mask-image:linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent)}
.aa-run{position:absolute;white-space:nowrap;top:9px;left:0;font-size:14px;color:var(--ink2);animation:aoRun var(--d,60s) linear infinite;will-change:transform}
.aa-run span{margin-right:42px} .aa-run b{color:#fff;font-weight:650;margin-right:6px} .aa-run time{color:var(--dim);margin-left:6px}
.aa-run span.bad b{color:#ff8f95}
.aa-f:hover .aa-run{animation-play-state:paused}
@keyframes aoRun{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.aa-hint{position:absolute;right:14px;bottom:12px;font-size:12.5px;color:var(--mut);background:rgba(13,17,25,.85);padding:6px 10px;border-radius:10px;line-height:1.4;transition:opacity .6s}
@media (max-width:900px){ .aa-h{flex-wrap:wrap;gap:10px} .aa-tick{order:3;flex-basis:100%;display:grid;grid-template-columns:1fr 1fr;gap:8px} .aa-tick div{min-width:0;padding:7px 12px}
  .aa-tick dd{font-size:22px} .aa-r{margin-left:auto} .aa-clock{font-size:22px} .aa-brand span{display:none} }
@media (max-width:640px){ .aa-w{flex-wrap:wrap} .aa-w ul{order:3;flex-basis:100%} .aa-w .aa-go{margin-left:auto} }
@media (max-height:520px){ #ao-amb{padding-top:calc(var(--st) + 4px)} .aa-h{padding:0 0 6px;gap:10px;flex-wrap:nowrap} .aa-brand span{display:none}
  .aa-tick{order:0;flex-basis:auto;display:flex;flex-wrap:nowrap;gap:6px} .aa-tick div{min-width:0;padding:3px 10px;border-radius:10px} .aa-tick dt{font-size:11px} .aa-tick dd{font-size:16px}
  .aa-clock{font-size:18px} .aa-live span{display:none} .aa-w{padding:4px 10px;margin-bottom:6px;flex-wrap:nowrap} .aa-w ul{display:none} .aa-w b{font-size:13.5px} .aa-w .aa-go{min-height:36px;margin-left:auto}
  .aa-x{min-height:36px} .aa-f{height:28px} .aa-run{top:5px;font-size:13px} }
@media (max-height:520px) and (max-width:700px){ .aa-tick dt{display:none} }
@media (max-width:420px){ #ao-amb{padding-left:calc(var(--sl) + 10px);padding-right:calc(var(--sr) + 10px)} .aa-live span{display:none} }
@media (prefers-reduced-motion: reduce){ .aa-run{animation:none;position:static;white-space:normal;padding-top:8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden} .aa-f{height:auto;max-height:56px;-webkit-mask-image:none;mask-image:none} #ao .ao-live.on .dot{animation:none} }
`;
const FS_ICON = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>`;
function build(host){ if (!$("#ao-css")){ const st = document.createElement("style"); st.id = "ao-css"; st.textContent = CSS; document.head.appendChild(st); }
  const sec = document.createElement("section"); sec.className = "card"; sec.id = "ao"; sec.setAttribute("aria-label", "The office, live");
  sec.innerHTML = `<div class="ao-h"><h2>The office</h2><span class="ao-live" role="status"><i class="dot" data-h="off"></i><span></span></span>
    <button type="button" class="ao-fs" data-ao-full>${FS_ICON}Full screen</button>
    <p class="ao-sub">Your team at work, live. Tap anyone to see their day, or your desk for what waits on you.</p></div>
    <div class="ao-home"><div class="ao-stage"><canvas role="img"></canvas><div class="ao-sr" aria-label="Team"></div></div></div>`;
  host.parentNode.insertBefore(sec, host);
  E.sec = sec; E.home = $(".ao-home", sec); E.stage = $(".ao-stage", sec); E.cv = $("canvas", sec); E.g = E.cv.getContext("2d"); E.sr = $(".ao-sr", sec);
  const amb = document.createElement("div"); amb.id = "ao-amb"; amb.hidden = true; amb.setAttribute("role", "dialog"); amb.setAttribute("aria-modal", "true"); amb.setAttribute("aria-label", "The office, full screen");
  amb.innerHTML = `<header class="aa-h"><div class="aa-brand"><i></i>Mileset HQ<span>&nbsp;· the office</span></div>
    <dl class="aa-tick"><div data-k="mem"><dt>Members</dt><dd>–</dd></div><div data-k="fw"><dt>First workouts</dt><dd>–</dd></div><div data-k="left" class="red"><dt>Founding spots left</dt><dd>–</dd></div><div data-k="su"><dt>Sign-ups, last 24 hours</dt><dd>–</dd></div></dl>
    <div class="aa-r"><span class="aa-live"><i class="dot" data-h="off"></i><span></span></span><time class="aa-clock"></time><button type="button" class="aa-x" data-ao-exit>Exit</button></div></header>
    <div class="aa-w"><b></b><ul></ul><button type="button" class="aa-go" data-ao-apv>Open Approvals</button></div>
    <div class="aa-stage"></div>
    <footer class="aa-f" aria-label="Latest activity"><div class="aa-run"></div></footer>`;
  document.body.appendChild(amb); E.amb = amb;
  if (E.ro) E.ro.disconnect(); if (E.io) E.io.disconnect();
  E.ro = new ResizeObserver(() => { clearTimeout(E.rt); E.rt = setTimeout(relayout, 60); }); E.ro.observe(E.stage); E.ro.observe($(".aa-stage", amb));
  if ("IntersectionObserver" in window){ E.io = new IntersectionObserver(es => { visible = amb.hidden ? es[es.length - 1].isIntersecting : true; if (visible) wake(); }); E.io.observe(E.stage); }
  amb.addEventListener("keydown", trap);
  E.cv.addEventListener("click", onTap); E.cv.addEventListener("pointermove", onMove); E.cv.addEventListener("pointerleave", () => { hover = null; E.cv.classList.remove("hand"); });
  wake(); }
setInterval(() => { if (E.sec && E.sec.isConnected) try { tick(); } catch(e){ console.error(e); } }, 1000);
// keep Tab inside the full-screen display
function trap(e){ if (e.key !== "Tab") return; const f = [...E.amb.querySelectorAll("button:not([hidden]),[data-ao-apv],[tabindex='0']")].filter(x => x.offsetParent || x === document.activeElement); if (!f.length) return;
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0){ e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1){ e.preventDefault(); f[0].focus(); } }
document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
document.addEventListener("fullscreenchange", () => { clearTimeout(E.rt); E.rt = setTimeout(relayout, 60); });
// a new screen density (moving the window to another monitor) redraws sharp
(function dprWatch(){ const m = matchMedia(`(resolution: ${devicePixelRatio || 1}dppx)`); const f = () => { m.removeEventListener("change", f); if (L) relayout(); dprWatch(); }; m.addEventListener("change", f); })();
calm.addEventListener("change", () => { if (E.run) E.run._k = ""; drawAmb(); wake(); });

function hitAt(ev){ if (!L) return null; const r = E.cv.getBoundingClientRect(), x = (ev.clientX - r.left) / L.u, y = (ev.clientY - r.top) / L.u;
  for (const a of A.values()){ const p = a.mode === "seat" ? a.seat : a.pos; if (!p) continue;
    if (a.mode !== "seat" ? Math.abs(x - p.x) < 14 * K && y > p.y - 30 * K && y < p.y + 3 : Math.abs(x - p.x) < 30 * K && y > p.y - 36 * K && y < p.y + 30 * K) return {agent: a.id}; }
  const d = L.boss.desk; if (x > d.x - 8 && x < d.x + d.w + 8 && y > d.y - 32 && y < d.y + 34) return {boss: true};
  return null; }
function onMove(ev){ if (ev.pointerType !== "mouse") return; const h = hitAt(ev); hover = h && h.agent || null; E.cv.classList.toggle("hand", !!h); }
function onTap(ev){ const h = hitAt(ev); if (!h) return;
  if (h.agent) HQ.board.open(h.agent, E.cv); else if (h.boss) goApprovals(); }
function goApprovals(){ if (amb) close(); if (C) C.setTab("approvals"); }

// ---------- the full-screen display ----------
async function open(fromUser){ if (amb || !E.amb) return; amb = true; visible = true; wake();
  if (C && C.setTab && document.querySelector("#tabs [data-tab=office]") && document.querySelector("#tabs [data-tab=office]").getAttribute("aria-selected") !== "true") C.setTab("office");
  E.amb.hidden = false; $(".aa-stage", E.amb).appendChild(E.stage); document.documentElement.classList.add("ao-lock");
  try { sessionStorage.setItem("ao-amb", "1"); } catch(e){}
  const de = document.documentElement; if (fromUser && de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen({navigationUI: "hide"}).catch(() => {});
  keepAwake(); clockTick(); E.clock = setInterval(clockTick, 1000); drawAmb(); requestAnimationFrame(relayout);
  if (!fromUser || !de.requestFullscreen){ const h = document.createElement("div"); h.className = "aa-hint"; h.textContent = innerWidth > 900 ? "Press F11 for full screen. Press Esc to leave." : "Scroll to see the whole office. Tap Exit to leave.";
    $(".aa-stage", E.amb).appendChild(h); setTimeout(() => { h.style.opacity = "0"; setTimeout(() => h.remove(), 700); }, 7000); }
  setTimeout(() => { const x = $("[data-ao-exit]", E.amb); if (x) x.focus({preventScroll: true}); }, 40); }
function close(){ if (!amb) return; amb = false; E.amb.hidden = true; E.home.appendChild(E.stage); document.documentElement.classList.remove("ao-lock");
  try { sessionStorage.removeItem("ao-amb"); } catch(e){}
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  clearInterval(E.clock); if (wakeLock){ wakeLock.release().catch(() => {}); wakeLock = null; } requestAnimationFrame(relayout);
  const b = $("[data-ao-full]", E.sec); if (b) b.focus({preventScroll: true}); }
async function keepAwake(){ if (!amb || !("wakeLock" in navigator) || wakeLock) return; try { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", () => { wakeLock = null; }); } catch(e){} }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && amb) keepAwake(); });
function clockTick(){ const c = $(".aa-clock", E.amb); if (c) c.textContent = new Date().toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}); }
function count(el, v){ const to = v == null || !isFinite(v) ? null : +v; if (to == null){ el.textContent = "–"; el._v = null; return; }
  const from = el._v; el._v = to; if (from == null || from === to || calm.matches){ el.textContent = to.toLocaleString(); return; }
  const t0 = performance.now(), step2 = tt => { const p = Math.min(1, (tt - t0) / 800), e = 1 - Math.pow(1 - p, 3); if (el._v !== to) return; el.textContent = Math.round(from + (to - from) * e).toLocaleString(); if (p < 1) requestAnimationFrame(step2); };
  requestAnimationFrame(step2); }
function drawAmb(){ if (!amb) return; const hs = ST.hs, el = k => $(`.aa-tick [data-k=${k}] dd`, E.amb);
  count(el("mem"), hs.members ? hs.members.total : null); count(el("fw"), hs.activation ? hs.activation.first_workout : null);
  count(el("left"), hs.founding ? hs.founding.left : null); count(el("su"), hs.signups ? hs.signups.d1 : null);
  const lv = $(".aa-live", E.amb); $(".dot", lv).dataset.h = ST.fresh.h; $("span", lv).textContent = ST.fresh.say;
  const w = $(".aa-w", E.amb), list = W.slice(0, 6);
  w.classList.toggle("none", !ST.waiting); $("b", w).textContent = ST.waiting ? plural(ST.waiting, "thing waits", "things wait") + " for your yes" : ST.locked ? "Locked: open HQ from your private link" : "Nothing waits on your yes";
  const priv = it => it.kind === "email", h = list.map(it => `<li data-ao-apv tabindex="0" role="button"${priv(it) ? "" : ` title="${esc(it.title)}"`}><em>${esc((KIND[it.kind] || "Decision") + (it.n ? " #" + it.n : ""))}</em>${esc(priv(it) ? "to a member" : cut(it.title, 64))}</li>`).join("") + (W.length > 6 ? `<li data-ao-apv>${esc(plural(W.length - 6, "more"))}</li>` : "");
  const ul = $("ul", w); if (ul._h !== h){ ul.innerHTML = h; ul._h = h; } $(".aa-go", w).hidden = !ST.waiting;
  // the activity line: the latest 14 things, in a seamless loop (rebuilt only when something new lands)
  const ev = EV.slice(0, 14), run = $(".aa-run", E.amb), key = ev.map(e => e.key).join("|") + "@" + Math.floor(Date.now() / 60e3) + calm.matches; E.run = run;
  if (run._k !== key){ run._k = key; const one = ev.length ? ev.map(e => `<span${e.bad ? ' class="bad"' : ""}><b>${esc(nameOf(e.agent))}</b>${esc(cut(e.text, 110))}<time>${esc(ago(e.at))}</time></span>`).join("") : `<span>Nothing logged in the last day yet.</span>`;
    run.innerHTML = calm.matches ? one : one + one; run.style.setProperty("--d", Math.max(30, ev.length * 7) + "s"); } }
const nameOf = id => { const a = A.get(id); return a ? a.name : HQ.ROLE[id] || String(id || "").replace(/[-_]/g, " ").replace(/^\w/, c => c.toUpperCase()); };

// keyboard and screen readers: every person is a button in a list the canvas describes
function drawSr(){ const L2 = [...A.values()].sort((x, y) => x.name.localeCompare(y.name));
  const h = `<button type="button" data-ao-apv>Your desk: ${esc(ST.waiting ? plural(ST.waiting, "thing waits", "things wait") + " for your yes" : "nothing waits on you")}</button>` +
    L2.map(a => `<button type="button" data-ao-who="${esc(a.id)}">${esc(a.name)}: ${esc(a.label)}${a.task ? ", " + esc(a.task) : ""}</button>`).join("");
  if (E.sr._h !== h){ E.sr.innerHTML = h; E.sr._h = h; }
  const working = L2.filter(a => a.st === "work").length;
  E.cv.setAttribute("aria-label", `The office: ${plural(working, "person", "people")} working, ${ST.waiting ? plural(ST.waiting, "thing") + " waiting for your yes" : "nothing waiting on you"}.`); }

document.addEventListener("click", e => { const t = e.target.closest ? e.target : null; if (!t) return;
  if (t.closest("[data-ao-full]")) return open(true);
  if (t.closest("[data-ao-exit]")) return close();
  if (t.closest("[data-ao-apv]")) return goApprovals();
  const w = t.closest("[data-ao-who]"); if (w) HQ.board.open(w.dataset.aoWho, w); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && amb && !(document.querySelector("#lb-sheet") && !document.querySelector("#lb-sheet").hidden)){ e.preventDefault(); close(); } });

// ---------- hook into the live board's draw (v2 calls it on every refresh while the Office tab is open) ----------
const drawBoard = HQ.board.draw;
HQ.board.draw = (host, ctx) => { drawBoard(host, ctx); if (!host) return;
  try { if (!E.sec || !E.sec.isConnected){ if (amb) close(); if (E.sec) E.sec.remove(); if (E.amb) E.amb.remove(); E.sec = null; L = null; build(host); ST.roster = ""; }
    sync(ctx); if (!L) relayout(); drawSr(); drawAmb();
    const lv = $(".ao-live", E.sec); $(".dot", lv).dataset.h = ST.fresh.h; $("span", lv).textContent = ST.fresh.say; lv.classList.toggle("on", ST.fresh.h === "ok");
    if (!E.autod){ E.autod = true; let want = /(?:^|[?&])office\b/.test(location.search); try { want = want || sessionStorage.getItem("ao-amb") === "1"; } catch(e){} if (want) setTimeout(() => open(false), 50); } }
  catch(e){ console.error(e); } };
HQ.office = {open: () => open(false), close, agents: () => [...A.values()].map(a => ({id: a.id, name: a.name, team: a.team, st: a.st, mode: a.mode, task: a.task || "", visit: a.visit ? a.visit.say : ""})),
  where: id => { const a = id === "boss" ? null : A.get(id), r = E.cv && E.cv.getBoundingClientRect(); if (!L || !r) return null;
    const p = a ? (a.mode === "seat" ? {x: a.seat.x, y: a.seat.y - 8 * K} : {x: a.pos.x, y: a.pos.y - 12 * K}) : {x: L.boss.desk.x + L.boss.desk.w / 2, y: L.boss.desk.y + 4};
    return {x: r.left + p.x * L.u, y: r.top + p.y * L.u}; },
  waiting: () => ST.waiting, layout: () => L && {u: L.u, rooms: Object.keys(L.rooms), w: E.w, h: E.h}, isOpen: () => amb};
})();
