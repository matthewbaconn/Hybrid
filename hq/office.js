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
   - a mail desk in the front office (Dec 3) with a red count of new replies from real people; tap it, or the mail
     button, for the mail desk sheet (hq/inbox.js)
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
const CHAIR = ["#262b3a", "#3a1d24", "#1d2b3a", "#26302a", "#33283d", "#3a3324"];
const FIXED = {duet: {shirt: "#ff8f73", hair: 1, hc: 2, skin: 0, set: true, acc: 0}, vesper: {shirt: "#20283a", tie: "#e5484d", hair: 0, hc: 0, skin: 2, set: true, acc: 0},
  stark: {robot: "#8fa3c4", eye: "#47b8ff"}, mac: {robot: "#d9dde6", eye: "#33d1c1"}};
function lookOf(id){ const f = FIXED[id] || {}, h = hash(id);
  return {robot: f.robot || "", eye: f.eye || "", skin: SKIN[f.skin != null ? f.skin : h % SKIN.length], hair: f.hair != null ? f.hair : (h >> 3) % 6, hc: HAIR[f.hc != null ? f.hc : (h >> 6) % HAIR.length],
    shirt: f.shirt || SHIRT[(h >> 9) % SHIRT.length], pants: PANTS[(h >> 12) % PANTS.length], tie: f.tie || "", set: !!f.set, cap: SHIRT[(h >> 15) % SHIRT.length], phase: (h % 1000) / 1000 * 6.28,
    acc: f.acc != null ? f.acc : (h >> 18) % 6, chair: CHAIR[(h >> 21) % CHAIR.length]}; }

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
const ST = {waiting: 0, fresh: {h: "off", say: ""}, hs: {}, nextGate: "", locked: true, coffees: 0, runs: 0, by: {}};
// the view: zoom (s) and the world point at the top left (x, y); ts/tx/ty are where it's easing to
const ZMAX = 3.6, cam = {s: 1, x: 0, y: 0, ts: 1, tx: 0, ty: 0, still: 0};
let focus = null, pop = null, lightH = null, V = {x0: 0, y0: 0, x1: 1e4, y1: 1e4};
const hourNow = () => lightH != null ? lightH : new Date().getHours();
const lightMode = () => { const h = hourNow(); return h >= 20 || h < 6 ? "night" : h < 8 ? "dawn" : h >= 17 ? "dusk" : "day"; };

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
    let a = A.get(k.id); if (!a){ a = {id: k.id, look: lookOf(k.id), mode: "seat", pos: null, path: [], flash: null, cool: t + 8e3 + Math.random() * 20e3, coffee: t + 15e3 + Math.random() * 90e3}; A.set(k.id, a); }
    a.name = k.name; a.team = teamOf(k); a.st = k.st; a.label = k.label; a.job = k.job || ""; a.robot = !!a.look.robot; a.next = k.next || ""; a.hist = k.hist || []; a.k = k;
    let task = "";
    if (k.st === "work"){ task = String(k.line || "").replace(/^Now:\s*/, "").replace(/\s·\sstarted.*$/, "");
      if (k.id === "duet" || k.room === "devices"){ const e = EV.find(x => x.agent === k.id && t - x.at < 3 * 3600e3); task = e ? e.text : k.id === "duet" ? "Working on your requests" : "On a job"; }
      if (k.id === "vesper"){ const r = (S.tel && Array.isArray(S.tel.run) ? S.tel.run : []).map(x => HQ.ROLE[x[0]] || x[0]); task = r.length ? "Running " + r.slice(0, 2).join(" and ") : (k.next || "Watching the team"); } }
    else if (k.st === "stuck") task = k.line || "Stuck on a run";
    else if (k.st === "warn") task = "Last run didn't finish";
    a.task = tidy(task); }
  for (const id of [...A.keys()]) if (!keep.has(id)) A.delete(id);
  // something new finished: a bubble with a tick (or a red mark) for 10 seconds
  let ding = false;
  for (const e of EV){ if (e.at <= seen) break; const a = A.get(e.agent); if (a && booted && t - e.at < 15 * 60e3){ a.flash = {text: e.text, bad: e.bad, until: performance.now() + 10e3}; ding = true; } }
  if (ding) blip("done");
  const mid = new Date().setHours(0, 0, 0, 0); ST.by = {};
  for (const e of EV){ if (e.at < mid || e.bad) continue; const a = A.get(e.agent); if (a && a.room) ST.by[a.room] = (ST.by[a.room] || 0) + 1; }
  seen = Math.max(seen, EV.length ? EV[0].at : 0, booted ? 0 : t);
  W = waitingList(); ST.waiting = W.length || (!C.waiting && S.tel && S.tel.apv ? +S.tel.apv.waiting || 0 : 0);
  ST.fresh = freshness(); ST.hs = C.M.hs || {}; ST.locked = !HQ.keyStr();
  const gd = C.M.m && C.M.m.desks && C.M.m.desks.worker; ST.nextGate = gd && toMs(gd.next) > t ? when(toMs(gd.next)) : "";
  const roster = [...A.values()].map(a => a.id + a.team).join();
  if (roster !== ST.roster && relayout()) ST.roster = roster;
  booted = true; }

// ---------- layout (world units; u = CSS px per unit) ----------
const K = 1.3;   // people and desks are drawn this much bigger than the room grid, so they read on a phone
const CELL = {w: 74, h: 96}, ROOMPAD = 8, HEAD = 28, COR = 22, LANE = 14, WIN = 36, BOSS = {w: 168, h: 112};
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
  L = {u, Wu, Hu, cssH, rooms, cors, doors, boss: {room: b, desk: bd, spots}};
  furnish();
  for (const a of A.values()) if (a.mode !== "seat"){ a.mode = "seat"; a.pos = {...a.seat}; a.path = []; a.visit = null; a.spot = null; }
  sizeCanvas(Wcss, amb ? Math.max(cssH, Math.round(r.height)) : cssH); bg = null; zbg = null; LT = null;
  if (focus && L.rooms[focus]) focusRoom(focus, true); else { focus = null; clampCam(); snapCam(); }
  if (pop) placePop();
  wake(); return true; }

// a route along the track: desk > room door > corridor > side lane > corridor 0 > a room's door > target
function route(a, to, toRoom){ const pts = [], d1 = L.doors[a.room], d2 = L.doors[toRoom]; if (!d1 || !d2) return [to];
  if (toRoom === a.room) return [{...a.stand}, to];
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
  // idle people take breaks: a coffee, the water cooler, the sofa, a quick run on the treadmill (two out at a time)
  for (const s of L.spots) if (s.who && (!A.has(s.who) || A.get(s.who).mode === "seat")) s.who = null;
  const out = [...A.values()].filter(a => a.mode === "out" || a.mode === "back" && a.was === "out").length, free = L.spots.filter(s => !s.who);
  if (out < 2 && free.length){ const idle = [...A.values()].filter(a => !a.robot && a.seat && a.st === "idle" && a.mode === "seat" && t > a.coffee);
    if (idle.length){ const a = idle[Math.floor(Math.random() * idle.length)], s = free[Math.floor(Math.random() * free.length)]; s.who = a.id; a.spot = s;
      go(a, route(a, {x: s.x, y: s.y}, s.room), "out"); a.stay = s.stay; a.coffee = t + 120e3 + Math.random() * 240e3; } } }
function go(a, path, mode){ a.path = path; a.mode = mode; a.was = mode; a.arrived = 0; a.counted = false; }
function step(a, dt){ if (!a.path.length) return;
  const p = a.path[0], dx = p.x - a.pos.x, dy = p.y - a.pos.y, d = Math.hypot(dx, dy), s = SPEED * dt;
  a.dir = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0;
  if (d <= s){ a.pos = {x: p.x, y: p.y}; a.path.shift();
    if (!a.path.length){ if (a.mode === "back"){ a.mode = "seat"; a.pos = {...a.seat}; a.visit = null; }
      else { a.arrived = performance.now(); } } }
  else { a.pos.x += dx / d * s; a.pos.y += dy / d * s; } }
function walkBack(a){ const target = {...a.seat}, from = a.mode === "visit" ? "boss" : a.spot ? a.spot.room : "front";
  const fake = {room: from, stand: {...a.pos}};
  const p = route(fake, a.stand, a.room); p.push(target); a.path = p; a.mode = "back"; }

// ---------- canvas ----------
const E = {sec: null, stage: null, cv: null, g: null, home: null, amb: null, sr: null, dpr: 1, w: 0, h: 0};
let bg = null, zbg = null, LT = null, bgAt = 0, raf = 0, lastT = 0, lastDraw = 0, visible = true, hover = null;
function sizeCanvas(w, h){ const dpr = Math.min(2, devicePixelRatio || 1); E.dpr = dpr; E.w = w; E.h = h;
  E.cv.width = Math.round(w * dpr); E.cv.height = Math.round(h * dpr); E.cv.style.width = w + "px"; E.cv.style.height = h + "px"; }
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };

function sky(g, t){ const h = hourNow(), top = h < 5 || h >= 20 ? ["#060a15", "#15203a"] : h < 8 ? ["#0f1a33", "#b8506a"] : h < 17 ? ["#245f9c", "#8fc6ea"] : ["#151c38", "#c0353f"];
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

// ---------- furniture: what hangs on each wall, what stands on each floor, where people take a break ----------
const WALLH = HEAD - 4, PLATEY = (WALLH - 11) / 2 + 1;
const TEAMC = {boss: "#e5484d", front: "#ff8f73", growth: "#e5484d", eng: "#47b8ff", ops: "#f5b84a", mach: "#8fa3c4"};
const LIVEW = {front: [52, 16, "neon"], growth: [64, 20, "board"], eng: [58, 20, "code"], ops: [54, 20, "chart"], mach: [42, 18, "panel"]};
const DECOR = {front: ["frame", "window", "frame", "window"], growth: ["poster:track", "window", "poster:10K", "medals"], eng: ["kanban", "window", "poster:code", "window"],
  ops: ["map", "window", "poster:q4", "window"], mach: ["vent", "stripe", "vent", "stripe"]};
const DSZ = {frame: [12, 10], window: [24, 16], poster: [14, 17], medals: [20, 14], kanban: [34, 18], map: [30, 18], vent: [16, 12], stripe: [22, 6]};
const FLOOR = {front: ["mail", "coffee", "cooler", "sofa", "plant"], growth: ["tread", "bells", "plant"], eng: ["server", "plant"], ops: ["table", "plant"], mach: ["mrack", "mrack", "mrack"]};
const FSZ = {mail: [30, 20], coffee: [16, 26], cooler: [10, 26], sofa: [44, 22], tread: [26, 42], bells: [21, 8], server: [14, 34], plant: [12, 16], table: [46, 34], mrack: [15, 38]};
const SPOT = {mail: ["Checking the mail desk", "stand", 9e3], coffee: ["Coffee break", "stand", 8e3], cooler: ["Water break", "stand", 8e3], sofa: ["Short break on the sofa", "sit", 20e3], tread: ["Out for a quick run", "run", 18e3]};
const OBJ = {mail: "Mail desk", coffee: "Coffee machine", cooler: "Water cooler", sofa: "Sofa", tread: "Treadmill", bells: "Dumbbells", plant: "Plant", server: "Build server", table: "Strategy table",
  mrack: "Machine rack", neon: "Mileset sign", board: "Growth board", code: "Engineering screen", chart: "Done today", panel: "Machine status", vrack: "Vesper's server",
  clock: "Clock", founding: "Founding 100", frame: "Photo", window: "Window", poster: "Poster", medals: "Race medals", kanban: "Task board", map: "Strategy map"};
function furnish(){ const props = [], objs = [], decor = [], spots = [], at = {}, g = E.g; g.font = `650 7.4px ${FONT}`;
  for (const rm of Object.values(L.rooms)){ const {x, y, w, hgt: h} = rm, pw = g.measureText(ROOMS[rm.id] || rm.id).width + 14;
    rm.plateW = pw; objs.push({id: "plate-" + rm.id, k: "plate", room: rm.id, x: x + 5, y: y + PLATEY, w: pw, h: 11});
    if (rm.id === "boss") continue;
    const lv = LIVEW[rm.id];
    // floor props: the first free patch of floor, scanning from the back wall down, so empty corners get furniture too
    const seats = (rm.list || []).filter(a => a.seat), x0 = x + 5, x1 = x + w - 5, y0 = y + HEAD + 4, y1 = y + h - 5;
    const occ = seats.map(a => ({x0: a.seat.x - 31, x1: a.seat.x + (a.id === "vesper" ? 47 : 31), y0: a.seat.y - 40 * K, y1: a.seat.y + 36 * K}));
    const clear = r => r.x0 >= x0 && r.x1 <= x1 && r.y0 >= y0 && r.y1 <= y1 && !occ.some(q => r.x0 < q.x1 + 4 && q.x0 < r.x1 + 4 && r.y0 < q.y1 + 4 && q.y0 < r.y1 + 4);
    let n = 0;
    for (const k of FLOOR[rm.id] || []){ const [fw, fh] = FSZ[k], sp = SPOT[k], below = sp && sp[1] === "stand" ? 15 : 0; let o = null;
      for (let py = y0; !o && py + fh + below <= y1; py += 4) for (let px = x0; px + fw <= x1; px += 4) if (clear({x0: px, x1: px + fw, y0: py, y1: py + fh + below})){ o = {id: rm.id + "-" + k + "-" + n++, k, room: rm.id, x: px, y: py, w: fw, h: fh}; break; }
      if (!o) continue; occ.push({x0: o.x, x1: o.x + fw, y0: o.y, y1: o.y + fh + below}); props.push(o); objs.push(o);
      if (sp){ const sy = sp[1] === "sit" ? o.y + o.h - 5 : sp[1] === "run" ? o.y + o.h - 9 : o.y + o.h + 13;
        spots.push({k, room: rm.id, x: o.x + o.w / 2, y: sy, say: sp[0], pose: sp[1], stay: sp[2], who: null, o}); } }
    // the mail desk always gets a place: when the front floor is too full (a phone), it goes on the wall as a mail rack
    let wallR = x + w - 8;
    if (rm.id === "front" && !props.some(o => o.k === "mail")){ const o = {id: "front-mail-wall", k: "mail", wall: true, room: rm.id, x: wallR - 22, y: y + 3, w: 22, h: WALLH - 6};
      props.push(o); objs.push(o); wallR = o.x - 10; }
    // the live piece sits at the right end of the back wall; pictures and windows fill the space between
    let end = wallR;
    if (lv && wallR - x > lv[0] + pw + 16){ const o = {id: lv[2], k: lv[2], room: rm.id, x: wallR - lv[0], y: y + 1 + (WALLH - lv[1]) / 2, w: lv[0], h: lv[1]}; at[lv[2]] = o; objs.push(o); end = o.x - 10; }
    let cx = x + 5 + pw + 10;
    for (const it of DECOR[rm.id] || []){ const [k, arg] = it.split(":"), [dw, dh] = DSZ[k]; if (cx + dw > end) break;
      const dc = {k, arg, x: cx, y: y + 1 + (WALLH - dh) / 2, w: dw, h: dh}; decor.push(dc);
      if (OBJ[k]) objs.push({id: rm.id + "-" + k + "-" + decor.length, k, arg, room: rm.id, x: dc.x, y: dc.y, w: dw, h: dh}); cx += dw + 10; } }
  // your office: the clock, the Founding 100 poster; Vesper's rack beside its desk
  const b = L.boss.room; objs.push({id: "clock", k: "clock", room: "boss", x: b.x + b.w - 26, y: b.y + 16, w: 16, h: 16});
  if (b.w > 150) objs.push({id: "founding", k: "founding", room: "boss", x: b.x + b.w - 45, y: b.y + 35, w: 26, h: 18});
  const v = A.get("vesper"); if (v && v.desk){ const rx = v.seat.x + (v.desk.x + v.desk.w + 3 - v.seat.x) * K, ry = v.seat.y + (v.desk.y - 22 - v.seat.y) * K;
    objs.push({id: "vrack", k: "vrack", room: v.room, x: rx, y: ry, w: 9 * K, h: 34 * K}); }
  Object.assign(L, {props, objs, decor, spots, at}); }

// ---------- the background: floors, walls, the track, furniture (cached; redrawn on resize, zoom and every 10 minutes) ----------
// one canvas each for the background, the zoomed background and the light, reused (phones cap canvas memory)
function scratch(key, w, h){ const c = E[key] || (E[key] = document.createElement("canvas")); if (c.width !== w || c.height !== h){ c.width = w; c.height = h; }
  const g = c.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, w, h); c._k = ""; return c; }
function drawBg(zoomed){ const c = scratch(zoomed ? "zc" : "bc", E.cv.width, E.cv.height), u = L.u * E.dpr, g = c.getContext("2d");
  if (zoomed){ const k = u * cam.s; g.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k); } else g.setTransform(u, 0, 0, u, 0, 0);
  paintBg(g); return c; }
function paintBg(g){ const Hmax = L.Hu + 400;
  g.fillStyle = P.floor; g.fillRect(0, 0, L.Wu + 400, Hmax); g.strokeStyle = "rgba(255,255,255,.025)"; g.lineWidth = 0.6;
  for (let x = 0; x < L.Wu; x += 16){ g.beginPath(); g.moveTo(x, WIN); g.lineTo(x, Hmax); g.stroke(); }
  for (let y = WIN; y < Hmax; y += 16){ g.beginPath(); g.moveTo(0, y); g.lineTo(L.Wu, y); g.stroke(); }
  // the track: side lanes and corridors, a start line by your office
  const bot = L.cors.length ? L.cors[L.cors.length - 1].y + COR : L.Hu - 10;
  if (L.cors.length){ drawTrack(g, 3, L.cors[0].y + 4, LANE - 6, bot - L.cors[0].y - 8, true); drawTrack(g, L.Wu - LANE + 3, L.cors[0].y + 4, LANE - 6, bot - L.cors[0].y - 8, true); }
  for (const c of L.cors) drawTrack(g, 2, c.y + 4, L.Wu - 4, COR - 8, false);
  if (L.cors.length){ const sx = L.doors.boss.x + 18, c = L.cors[0]; for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++){ g.fillStyle = (i + j) % 2 ? P.chalk : "#1a1a1a"; g.fillRect(sx + j * 2, c.y + 4 + i * (COR - 8) / 6, 2, (COR - 8) / 6); }
    g.save(); g.fillStyle = "rgba(241,237,230,.18)"; g.font = `800 9px ${FONT}`; g.textBaseline = "middle"; g.fillText("MILESET", sx + 10, c.y + COR / 2 + 0.5); g.restore(); }
  // rooms: each its own floor and a back wall with a name plate
  for (const rm of Object.values(L.rooms)){ const {x, y, w, hgt: h} = rm;
    g.save(); rr(g, x, y, w, h, 7); g.clip(); floorOf(g, rm); backWall(g, rm); g.restore();
    rr(g, x, y, w, h, 7); g.strokeStyle = P.line; g.lineWidth = 1.2; g.stroke();
    if (rm.id === "boss"){ g.strokeStyle = "rgba(143,208,255,.35)"; g.lineWidth = 0.8; rr(g, x + 2, y + 2, w - 4, h - 4, 6); g.stroke(); }   // glass walls
    const d = L.doors[rm.id]; g.fillStyle = rm.id === "boss" ? "#231d22" : P.floor2; g.fillRect(d.x - 7, rm.row === 0 ? y + h - 1.5 : y - 0.5, 14, 2.4); }
  for (const d of L.decor) decorItem(g, d);
  for (const o of L.props) prop(g, o);
  for (const a of A.values()){ if (!a.desk) continue; big(g, a.seat, () => chair(g, a.seat.x, a.seat.y, a.robot, a.look.chair)); }
  bossRoom(g); }
function floorOf(g, rm){ const {x, y, w, hgt: h} = rm, id = rm.id;
  g.fillStyle = {boss: "#231d22", front: "#1c2030", growth: "#1a1d26", eng: "#18202c", ops: "#211f22", mach: "#1b1f27"}[id] || P.floor2; g.fillRect(x, y, w, h);
  if (id === "boss" || id === "ops"){ g.strokeStyle = "rgba(255,230,210,.045)"; g.lineWidth = 0.5;
    for (let yy = y + HEAD, r = 0; yy < y + h; yy += 7, r++){ g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke();
      for (let xx = x + (r % 2 ? 14 : 0); xx < x + w; xx += 28){ g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx, yy + 7); g.stroke(); } } }
  else if (id === "front"){ g.fillStyle = "rgba(255,143,115,.07)"; for (let yy = y + HEAD + 3; yy < y + h; yy += 6) for (let xx = x + 3 + ((yy / 6) % 2) * 3; xx < x + w; xx += 6) g.fillRect(xx, yy, 0.8, 0.8); }
  else if (id === "growth"){ for (let i = 0, n = Math.min(700, w * h / 36); i < n; i++){ const hh = hash(id + i); g.fillStyle = hh % 3 ? "rgba(255,255,255,.05)" : "rgba(229,72,77,.12)"; g.fillRect(x + (hh % 997) / 997 * w, y + HEAD + ((hh >> 10) % 991) / 991 * (h - HEAD), 0.7, 0.7); } }
  else if (id === "eng"){ g.strokeStyle = "rgba(71,184,255,.06)"; g.lineWidth = 0.5; for (let xx = x; xx < x + w; xx += 12){ g.beginPath(); g.moveTo(xx, y + HEAD); g.lineTo(xx, y + h); g.stroke(); }
    for (let yy = y + HEAD; yy < y + h; yy += 12){ g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke(); } }
  else if (id === "mach"){ g.strokeStyle = "rgba(200,210,230,.07)"; g.lineWidth = 0.7; for (let yy = y + HEAD + 3, r = 0; yy < y + h; yy += 5, r++) for (let xx = x + (r % 2) * 4; xx < x + w; xx += 8){ g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + 2.4, yy - (r % 2 ? 1.4 : -1.4)); g.stroke(); } } }
function backWall(g, rm){ const {x, y, w} = rm, wh = rm.id === "boss" ? 30 : WALLH, gr = g.createLinearGradient(0, y, 0, y + wh);
  gr.addColorStop(0, P.wallTop); gr.addColorStop(1, P.wall); g.fillStyle = gr; g.fillRect(x, y, w, wh);
  g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(x, y + wh, w, 1.6); g.fillStyle = "rgba(255,255,255,.05)"; g.fillRect(x, y + wh - 1.2, w, 1.2);
  // the name plate: a dark plate with the team's colour on its edge
  g.fillStyle = "rgba(9,12,19,.78)"; rr(g, x + 5, y + PLATEY, rm.plateW, 11, 2.2); g.fill(); g.fillStyle = TEAMC[rm.id] || P.red; g.fillRect(x + 5, y + PLATEY + 2, 1.6, 7);
  g.fillStyle = "rgba(239,236,230,.9)"; g.font = `650 7.4px ${FONT}`; g.textBaseline = "middle"; g.fillText(ROOMS[rm.id] || rm.id, x + 10, y + PLATEY + 5.9); g.textBaseline = "alphabetic"; }
function win(g, x, y, w, h){ const m = lightMode(), SK = {night: ["#070b17", "#17223e"], dawn: ["#1a2244", "#d0707a"], day: ["#3f86c7", "#a9d6f2"], dusk: ["#1b1f40", "#d9524a"]}[m];
  g.fillStyle = "#3a4256"; g.fillRect(x - 1, y - 1, w + 2, h + 2);
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, SK[0]); gr.addColorStop(1, SK[1]); g.fillStyle = gr; g.fillRect(x, y, w, h);
  if (m === "night"){ g.fillStyle = "rgba(255,255,255,.7)"; for (let i = 0; i < w / 5; i++){ const hh = hash("st" + x + i); g.fillRect(x + (hh % 97) / 97 * w, y + ((hh >> 8) % 53) / 53 * h * 0.4, 0.5, 0.5); } }
  let bx = x, i = 0; while (bx < x + w){ const bw = 3 + hash("b" + x + i) % 6, bh = h * 0.22 + hash("h" + x + i) % Math.max(1, Math.round(h * 0.42)), tw = Math.min(bw, x + w - bx);
    g.fillStyle = i % 2 ? "#0d1220" : "#131b2c"; g.fillRect(bx, y + h - bh, tw, bh);
    if (m !== "day") for (let wy = y + h - bh + 1.5; wy < y + h - 1; wy += 2.5) for (let wx = bx + 0.8; wx < bx + tw - 0.8; wx += 2) if (hash(x + ":" + wx + ":" + wy) % 4 === 0){ g.fillStyle = "rgba(245,184,74,.8)"; g.fillRect(wx, wy, 0.8, 1); }
    bx += bw + 0.6; i++; }
  g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(x + w / 2 - 0.4, y, 0.8, h); g.fillRect(x, y + h * 0.45, w, 0.6);
  g.fillStyle = "rgba(255,255,255,.06)"; g.beginPath(); g.moveTo(x + w * 0.15, y); g.lineTo(x + w * 0.3, y); g.lineTo(x + w * 0.12, y + h); g.lineTo(x, y + h); g.lineTo(x, y + h * 0.7); g.fill(); }
function decorItem(g, d){ const {x, y, w, h} = d;
  switch (d.k){
    case "window": return win(g, x, y, w, h);
    case "frame": { g.fillStyle = "#5a4636"; g.fillRect(x, y, w, h); g.fillStyle = "#e9e4d8"; g.fillRect(x + 1.2, y + 1.2, w - 2.4, h - 2.4); const hh = hash(x + "f");
      g.fillStyle = SHIRT[hh % SHIRT.length]; g.beginPath(); g.arc(x + w * 0.38, y + h * 0.5, h * 0.24, 0, 7); g.fill(); g.fillStyle = SHIRT[(hh >> 4) % SHIRT.length]; g.fillRect(x + w * 0.5, y + h * 0.3, w * 0.3, h * 0.42); return; }
    case "poster": { g.fillStyle = "#14181f"; g.fillRect(x, y, w, h); g.fillStyle = P.red; g.fillRect(x, y, w, 1.6);
      g.textAlign = "center"; g.fillStyle = "#efece6";
      if (d.arg === "track"){ g.strokeStyle = P.red; g.lineWidth = 1.6; rr(g, x + 3, y + 4, w - 6, h - 8, (w - 6) / 2); g.stroke(); g.strokeStyle = "rgba(239,236,230,.6)"; g.lineWidth = 0.4; rr(g, x + 3, y + 4, w - 6, h - 8, (w - 6) / 2); g.stroke(); }
      else if (d.arg === "10K"){ g.font = `800 5.4px ${FONT}`; g.fillText("10K", x + w / 2, y + 9); g.font = `600 2.6px ${FONT}`; g.fillStyle = "rgba(239,236,230,.7)"; g.fillText("RACE DAY", x + w / 2, y + 13); }
      else if (d.arg === "code"){ g.fillStyle = P.sky; g.font = `800 5px ${FONT}`; g.fillText("</>", x + w / 2, y + 10.5); }
      else { g.fillStyle = P.amber; for (let i = 0; i < 4; i++) g.fillRect(x + 2.6 + i * 2.4, y + h - 3 - (i + 1) * 2.4, 1.6, (i + 1) * 2.4); g.font = `800 3px ${FONT}`; g.fillStyle = "#efece6"; g.fillText("Q4", x + w / 2, y + 5.6); }
      g.textAlign = "start"; return; }
    case "medals": { for (let i = 0; i < 3; i++){ const mx = x + 3.5 + i * 6.5; g.strokeStyle = [P.red, P.sky, P.amber][i]; g.lineWidth = 0.9; g.beginPath(); g.moveTo(mx - 1.6, y); g.lineTo(mx, y + 7); g.lineTo(mx + 1.6, y); g.stroke();
      g.fillStyle = ["#d9b45a", "#c9ccd6", "#c28a4a"][i]; g.beginPath(); g.arc(mx, y + 9, 2.4, 0, 7); g.fill(); } return; }
    case "kanban": { g.fillStyle = "#e9e7e1"; g.fillRect(x, y, w, h); g.fillStyle = "#c9ccd6"; g.fillRect(x + w / 3, y + 1, 0.4, h - 2); g.fillRect(x + w * 2 / 3, y + 1, 0.4, h - 2);
      const NC = ["#f5d76e", "#8fd0ff", "#ff9aa0", "#9fe3c2"]; for (let c = 0; c < 3; c++) for (let r = 0; r < 3 - c % 2; r++){ g.fillStyle = NC[(c + r) % 4]; g.fillRect(x + 1.5 + c * w / 3, y + 2 + r * 5, w / 3 - 3, 3.6); } return; }
    case "map": { g.fillStyle = "#1d3040"; g.fillRect(x, y, w, h); g.fillStyle = "#2f5a5e";
      for (const [mx, my, rx, ry] of [[0.22, 0.4, 0.13, 0.22], [0.3, 0.72, 0.07, 0.18], [0.55, 0.38, 0.1, 0.18], [0.6, 0.66, 0.08, 0.2], [0.8, 0.42, 0.13, 0.2]]){ g.beginPath(); g.ellipse(x + mx * w, y + my * h, rx * w, ry * h, 0, 0, 7); g.fill(); }
      g.fillStyle = P.red; for (const [mx, my] of [[0.2, 0.35], [0.56, 0.36], [0.78, 0.5]]){ g.beginPath(); g.arc(x + mx * w, y + my * h, 0.9, 0, 7); g.fill(); } return; }
    case "vent": { g.fillStyle = "#2a3142"; g.fillRect(x, y, w, h); g.fillStyle = "#151a24"; for (let i = 0; i < 4; i++) g.fillRect(x + 1.5, y + 1.6 + i * 2.6, w - 3, 1.2); return; }
    case "stripe": { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = "#f5b84a"; g.fillRect(x, y, w, h); g.fillStyle = "#1a1a1a";
      for (let i = -h; i < w; i += 4){ g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + 2, y + h); g.lineTo(x + i + 2 + h, y); g.lineTo(x + i + h, y); g.fill(); } g.restore(); return; } } }
function prop(g, o){ const {x, y, w, h} = o, cx = x + w / 2;
  const shadow = () => { g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(cx, y + h, w * 0.55, 2, 0, 0, 7); g.fill(); };
  switch (o.k){
    case "mail": if (o.wall){ g.fillStyle = P.wood; rr(g, x, y, w, h, 1.5); g.fill(); g.fillStyle = "#2a3040";                                      // a wall mail rack
        for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++){ const cx2 = x + 2 + c * 6.6, cy2 = y + 2 + r * 8; g.fillStyle = "#2a3040"; g.fillRect(cx2, cy2, 5.4, 6.4);
          if ((r + c) % 2 === 0){ g.fillStyle = "#f4f2ec"; g.fillRect(cx2 + 0.6, cy2 + 2.4, 4.2, 3.4); } }
        g.fillStyle = P.red; g.fillRect(x + 3.4, y + 5, 1.4, 1.4); return; }
      shadow(); g.fillStyle = P.wood; rr(g, x, y + 7, w, h - 7, 1.5); g.fill(); g.fillStyle = P.woodTop; rr(g, x, y + 5, w, 6, 1.5); g.fill();   // the desk
      g.fillStyle = "#2a3040"; rr(g, x + 3, y - 2, 11, 8, 1); g.fill(); g.fillStyle = "#3a4258"; g.fillRect(x + 3, y - 2, 11, 1.4);                     // letter tray
      for (let i = 0; i < 3; i++){ g.fillStyle = i % 2 ? "#e9e6de" : "#f6f4ee"; g.fillRect(x + 4.2, y + 3.2 - i * 1.3, 8.6, 1.1); }
      g.fillStyle = "#f4f2ec"; g.fillRect(x + 17, y + 0.5, 9, 6); g.strokeStyle = "#b9bcc6"; g.lineWidth = 0.5; g.beginPath(); g.moveTo(x + 17, y + 0.5); g.lineTo(x + 21.5, y + 4); g.lineTo(x + 26, y + 0.5); g.stroke();   // an envelope
      g.fillStyle = P.red; g.fillRect(x + 23.6, y + 1.4, 1.6, 1.6); g.fillStyle = "#3b2a22"; g.fillRect(x + 2, y + h - 2, 2, 2); g.fillRect(x + w - 4, y + h - 2, 2, 2); return;
    case "coffee": shadow(); g.fillStyle = "#3a3346"; rr(g, x, y + 10, w, h - 10, 1.5); g.fill();          // cabinet
      g.fillStyle = "#2a3040"; rr(g, x + 1.5, y, w - 3, 14, 2); g.fill(); g.fillStyle = "#3a4258"; g.fillRect(x + 1.5, y, w - 3, 3);
      g.fillStyle = "#11141c"; g.fillRect(x + 4, y + 6, w - 8, 6); g.fillStyle = P.red; g.beginPath(); g.arc(x + w - 4, y + 4.4, 0.9, 0, 7); g.fill();
      g.fillStyle = "#e9e7e1"; g.fillRect(cx - 1.4, y + 9, 2.8, 3); for (let i = 0; i < 3; i++){ g.fillStyle = ["#e9e7e1", "#e5484d", "#47b8ff"][i]; g.fillRect(x + 2 + i * 4, y + 15, 2.6, 3); } return;
    case "cooler": shadow(); g.fillStyle = "#cfd6e4"; rr(g, x + 1, y + 11, w - 2, h - 11, 1.5); g.fill(); g.fillStyle = "rgba(71,184,255,.55)"; rr(g, x + 1.5, y, w - 3, 11, [3, 3, 1, 1]); g.fill();
      g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(x + 2.5, y + 2, 1, 7); g.fillStyle = P.sky; g.fillRect(cx - 1.6, y + 15, 1.2, 1.4); g.fillStyle = P.red; g.fillRect(cx + 0.4, y + 15, 1.2, 1.4); return;
    case "sofa": shadow(); g.fillStyle = "#4a1419"; rr(g, x, y, w, h, 4); g.fill(); g.fillStyle = P.leather; rr(g, x + 3, y + 3, w - 6, 8, 3); g.fill();
      g.fillStyle = "#7d2229"; rr(g, x + 3, y + 10, (w - 7) / 2, h - 13, 2.5); g.fill(); rr(g, x + 4 + (w - 7) / 2, y + 10, (w - 7) / 2, h - 13, 2.5); g.fill();
      g.fillStyle = "#e9e7e1"; rr(g, x + w - 12, y + 5, 7, 5, 1.5); g.fill(); return;
    case "tread": shadow(); g.fillStyle = "#262c3a"; rr(g, x, y + 8, w, h - 8, 3); g.fill(); g.fillStyle = "#11141b"; rr(g, x + 4, y + 10, w - 8, h - 13, 1.5); g.fill();
      g.fillStyle = "#3a4256"; g.fillRect(x + 1, y + 2, 2, 10); g.fillRect(x + w - 3, y + 2, 2, 10); g.fillStyle = "#1a2030"; rr(g, x + 2, y, w - 4, 6, 1.5); g.fill(); return;
    case "bells": g.fillStyle = "#2a3040"; g.fillRect(x, y + 4, w, 3); for (let i = 0; i < 3; i++){ const bx = x + 2 + i * 6.6; g.fillStyle = "#596580"; g.fillRect(bx + 1, y + 2, 3, 1); g.fillStyle = "#1a1d26"; g.fillRect(bx, y, 1.4, 4); g.fillRect(bx + 3.6, y, 1.4, 4); } return;
    case "plant": g.fillStyle = "#3a3346"; rr(g, cx - 4, y + h - 6, 8, 6, 1.5); g.fill(); g.fillStyle = P.plant;
      for (const [dx, dy, r] of [[0, -6, 4], [-3.4, -3.6, 3], [3.4, -3.6, 3], [0, -10, 2.6], [-2, -8.4, 2.2], [2.4, -8.4, 2.2]]){ g.beginPath(); g.arc(cx + dx, y + h - 6 + dy, r, 0, 7); g.fill(); }
      g.fillStyle = "rgba(255,255,255,.08)"; g.beginPath(); g.arc(cx - 1, y + h - 13, 1.6, 0, 7); g.fill(); return;
    case "server": case "mrack": shadow(); g.fillStyle = o.k === "server" ? "#1f2533" : "#252b38"; rr(g, x, y, w, h, 1.5); g.fill();
      for (let i = 0, n = Math.floor((h - 4) / 4.6); i < n; i++){ g.fillStyle = "#2b3346"; g.fillRect(x + 1.4, y + 2 + i * 4.6, w - 2.8, 3.2); } return;
    case "table": shadow(); for (const [dx, dy] of [[-0.3, -0.2], [1.06, -0.2], [-0.3, 0.75], [1.06, 0.75]]){ g.fillStyle = "#262b3a"; rr(g, x + dx * w * 0.86 + 4, y + dy * h + 8, 8, 8, 2.5); g.fill(); }
      g.fillStyle = P.wood; rr(g, x + 4, y + 8, w - 8, h - 14, 3); g.fill(); g.fillStyle = P.woodTop; rr(g, x + 4, y + 6, w - 8, h - 16, 3); g.fill();
      g.fillStyle = "#f4f2ec"; g.fillRect(x + 10, y + 10, 7, 5); g.save(); g.translate(x + 26, y + 12); g.rotate(0.2); g.fillRect(-3, -2.4, 6, 5); g.restore(); g.fillStyle = P.amber; g.fillRect(x + w - 15, y + 9, 3, 3); return; } }
function plant(g, x, y){ prop(g, {k: "plant", x: x - 6, y: y - 12, w: 12, h: 16}); }
function chair(g, x, y, robot, col){ if (robot){ g.fillStyle = "#273044"; rr(g, x - 9, y - 6, 18, 6, 2); g.fill(); g.fillStyle = "rgba(71,184,255,.25)"; g.fillRect(x - 6, y - 3, 12, 1); return; }
  g.fillStyle = col || "#262b3a"; rr(g, x - 8.5, y - 22, 17, 20, 4); g.fill(); g.fillStyle = "rgba(255,255,255,.07)"; rr(g, x - 8.5, y - 22, 17, 4, [4, 4, 0, 0]); g.fill();
  g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x - 1, y - 2, 2, 3); }
function bossRoom(g){ const {room: b, desk: d} = L.boss, cx = d.x + d.w / 2;
  // a wide window behind your desk, a rug, a shelf of books and a framed Founding 100 poster
  const mx = b.x + 5 + (b.plateW || 50) + 7, wx = mx + 9;
  if (b.x + b.w - 32 - wx > 26) win(g, wx, b.y + 5, b.x + b.w - 32 - wx, 20);
  g.fillStyle = "rgba(92,13,18,.55)"; g.beginPath(); g.ellipse(cx, d.y + d.d + 4, d.w * 0.78, 13, 0, 0, 7); g.fill();
  g.strokeStyle = "rgba(229,72,77,.35)"; g.lineWidth = 0.8; g.beginPath(); g.ellipse(cx, d.y + d.d + 4, d.w * 0.7, 10.5, 0, 0, 7); g.stroke();
  if (b.w > 150){ const sx = b.x + 10, sy = b.y + 38; g.fillStyle = "#2a2f3e"; g.fillRect(sx, sy, 30, 2); g.fillRect(sx, sy + 14, 30, 2);
    const BK = ["#e5484d", "#47b8ff", "#f5b84a", "#e9e7e1", "#33d1c1", "#ff8f73"];
    for (let i = 0; i < 6; i++){ g.fillStyle = BK[i]; g.fillRect(sx + 2 + i * 4.4, sy - 9 + (i % 3), 3.4, 9 - (i % 3)); }
    g.fillStyle = "#d9b45a"; g.fillRect(sx + 4, sy + 7, 6, 7); g.fillRect(sx + 3, sy + 13, 8, 1.2); g.fillStyle = "#9aa3b8"; g.fillRect(sx + 16, sy + 8, 10, 6);
    const px = b.x + b.w - 44, py = b.y + 36; g.fillStyle = "#3b2a22"; g.fillRect(px - 1.2, py - 1.2, 26.4, 18.4); g.fillStyle = "#1a1012"; g.fillRect(px, py, 24, 16);
    g.fillStyle = P.red; g.font = `800 5px ${FONT}`; g.textAlign = "center"; g.fillText("100", px + 12, py + 8); g.fillStyle = "rgba(239,236,230,.8)"; g.font = `650 3.2px ${FONT}`; g.fillText("FOUNDING", px + 12, py + 12.6); g.textAlign = "start"; }
  // wall: a marathon medal (under the name plate) and the clock face (hands are drawn live)
  { g.strokeStyle = P.red; g.lineWidth = 1.2; g.beginPath(); g.moveTo(mx - 4, b.y + 6); g.lineTo(mx, b.y + 14); g.lineTo(mx + 4, b.y + 6); g.stroke();
    g.fillStyle = "#d9b45a"; g.beginPath(); g.arc(mx, b.y + 17, 3.4, 0, 7); g.fill(); g.fillStyle = "#a8832f"; g.beginPath(); g.arc(mx, b.y + 17, 1.6, 0, 7); g.fill(); }
  g.fillStyle = "#f1ede6"; g.beginPath(); g.arc(b.x + b.w - 18, b.y + 24, 7, 0, 7); g.fill(); g.strokeStyle = "#3b4459"; g.lineWidth = 1; g.stroke();
  g.fillStyle = "#3b4459"; for (let i = 0; i < 12; i++){ const an = i / 12 * 6.283; g.fillRect(b.x + b.w - 18 + Math.cos(an) * 5.6 - 0.3, b.y + 24 + Math.sin(an) * 5.6 - 0.3, 0.6, 0.6); }
  // your chair, empty: you're out running
  g.fillStyle = P.leather; rr(g, cx - 13, d.y - 30, 26, 30, 6); g.fill(); g.fillStyle = "#86232a"; rr(g, cx - 13, d.y - 30, 26, 6, [6, 6, 0, 0]); g.fill();
  g.fillStyle = P.woodTop; rr(g, d.x, d.y, d.w, d.d, 2); g.fill(); g.fillStyle = P.wood; g.fillRect(d.x + 2, d.y + d.d, d.w - 4, d.f);
  g.fillStyle = "#6e4c38"; g.fillRect(d.x, d.y, d.w, 1.4);
  g.fillStyle = "rgba(239,236,230,.85)"; g.font = `700 6px ${FONT}`; g.textAlign = "center"; g.fillText("You", cx, d.y + d.d + d.f / 2 + 2.2); g.textAlign = "start";
  g.fillStyle = "#30384c"; rr(g, cx - 12, d.y - 6, 24, 10, 1.5); g.fill(); g.fillStyle = "#222838"; g.fillRect(cx - 1.5, d.y + 3, 3, 3);
  // a running shoe and a water bottle on the desk
  g.fillStyle = P.red; rr(g, d.x + d.w - 22, d.y + 4, 9, 3.4, [1, 2.4, 1, 1]); g.fill(); g.fillStyle = "#f4f2ec"; g.fillRect(d.x + d.w - 22, d.y + 6.6, 9, 0.8);
  g.fillStyle = "rgba(71,184,255,.7)"; rr(g, d.x + 26, d.y + 1, 3, 7, 1); g.fill(); }

// ---------- people ----------
// what someone does at their desk between runs: each person drifts through these, a few seconds each
const IDLE = ["sip", "phone", "stretch", "look", "swivel", "read", "sip"];
function person(g, a, x, y, t, pose){ const L2 = a.look, ph = L2.phase, s = 1;
  const run = pose === "run", walk = pose === "walk" || run, seated = !walk && pose !== "stand";
  const act = pose === "idle" && a.mode === "seat" ? IDLE[hash(a.id + ":" + Math.floor((t / 1000 + ph * 10) / 6)) % IDLE.length] : pose === "idle" ? "sip"
    : pose === "work" && (t / 1000 + ph * 5) % 14 < 1.8 ? "think" : "";
  let dir = walk ? (a.dir || 0) : 0;
  if (act === "look") dir = Math.sin(t / 900 + ph) > 0 ? 1 : -1;
  if (act === "swivel"){ const sv = Math.sin(t / 700 + ph); x += sv * 1.2; dir = sv > 0.3 ? 1 : sv < -0.3 ? -1 : 0; }
  const spd = run ? 75 : 130, amp = run ? 4.2 : 3;
  let hipY = y, bob = 0, lean = 0;
  if (walk) bob = -Math.abs(Math.sin(t / spd + ph)) * (run ? 1.8 : 1.1);
  if (pose === "idle") lean = act === "stretch" ? -1.6 : -0.6 + Math.sin(t / 1600 + ph) * 0.3;
  const legH = 8.5 * s, torsoH = 11 * s, tw = 12 * s, headR = 5.3 * s, down = act === "phone" || act === "read" ? 1.3 : 0;
  if (!seated) hipY = y - legH + bob; else hipY = y - 3.5;
  const tY = hipY - torsoH + lean, hx = x + (pose === "sleep" ? 1.6 : 0) + dir * 0.4, hy = tY - headR + (pose === "sleep" ? 3.2 : 0.6) + down;
  if (!seated){ g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(x, y + 0.6, 6.5, 1.8, 0, 0, 7); g.fill(); }
  // legs
  const sw = walk ? Math.sin(t / spd + ph) * amp : 0;
  g.fillStyle = L2.robot ? "#596580" : L2.pants;
  rr(g, x - 4.6 + sw * 0.3, hipY, 3.8, legH, 1.4); g.fill(); rr(g, x + 0.8 - sw * 0.3, hipY, 3.8, legH, 1.4); g.fill();
  if (!seated){ g.fillStyle = run ? "#e9e7e1" : "#12141a"; rr(g, x - 5 + sw * 0.5, y - 1.6, 4.6, 2, 1); g.fill(); rr(g, x + 0.6 - sw * 0.5, y - 1.6, 4.6, 2, 1); g.fill();
    if (run){ g.fillStyle = P.red; g.fillRect(x - 5 + sw * 0.5, y - 0.4, 4.6, 0.6); g.fillRect(x + 0.6 - sw * 0.5, y - 0.4, 4.6, 0.6); } }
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
  if (pose === "work"){ const k = Math.sin(t / 55 + ph), k2 = Math.sin(t / 55 + ph + 2.4); armTo(shL, x - 4.5, hipY + 1 + k * 0.7);
    if (act === "think") armTo(shR, hx + 2.6, hy + headR * 0.85); else armTo(shR, x + 4.5, hipY + 1 + k2 * 0.7); }
  else if (pose === "idle"){
    if (act === "stretch"){ const k = Math.sin(t / 400 + ph) * 0.8; armTo(shL, x - 5.5, tY - 7 + k); armTo(shR, x + 5.5, tY - 7 - k); }
    else if (act === "phone"){ armTo(shL, x - 5, hipY + 1); armTo(shR, x + 2.2, tY + 3.6); g.fillStyle = "#15171d"; rr(g, x + 0.8, tY + 0.4, 2.8, 4.4, 0.6); g.fill();
      g.fillStyle = "rgba(143,208,255,.9)"; g.fillRect(x + 1.2, tY + 0.9, 2, 3.2); }
    else if (act === "read"){ armTo(shL, x - 3, tY + 5); armTo(shR, x + 3, tY + 5); g.fillStyle = "#f4f2ec"; g.save(); g.translate(x, tY + 3.6); g.rotate(-0.08); g.fillRect(-4.2, -2.6, 8.4, 5.6);
      g.fillStyle = "#b9bcc6"; for (let i = 0; i < 3; i++) g.fillRect(-3.2, -1.4 + i * 1.6, 6.4 - (i === 2 ? 2 : 0), 0.4); g.restore(); }
    else { const sip = act === "sip" && (t / 1000 + ph) % 7 < 1.6; armTo(shL, x - 5, hipY + 1); armTo(shR, x + (sip ? 2.5 : 5.5), sip ? tY + 3 : hipY + 0.5);
      if (sip){ g.fillStyle = "#e9e7e1"; rr(g, x + 1, tY + 0.6, 3.4, 3.6, 0.8); g.fill(); } } }
  else if (pose === "sleep"){ armTo(shL, x - 3, hipY - 1); armTo(shR, x + 3, hipY - 1); }
  else if (run){ armTo(shL, x - tw / 2 + 0.5, tY + 6 - sw * 0.5); armTo(shR, x + tw / 2 - 0.5, tY + 6 + sw * 0.5); }
  else if (walk){ armTo(shL, x - tw / 2 - 0.5 - sw * 0.25, hipY - 0.5); armTo(shR, x + tw / 2 + 0.5 + sw * 0.25, hipY - 0.5); }
  else if (pose === "stand"){ armTo(shL, x - tw / 2 - 0.5, hipY); armTo(shR, x + 3, tY + 6.5);
    if (a.visit){ g.fillStyle = "#f4f2ec"; rr(g, x + 1.5, tY + 3, 6, 7.5, 0.8); g.fill(); g.fillStyle = P.red; g.fillRect(x + 5.6, tY + 3, 1.9, 2.8); }
    else if (a.spot && (a.spot.k === "coffee" || a.spot.k === "cooler")){ g.fillStyle = a.spot.k === "cooler" ? "rgba(143,208,255,.9)" : "#e9e7e1"; rr(g, x + 1.8, tY + 4.6, 3, 3.4, 0.7); g.fill(); } }
  // neck + head
  if (!L2.robot){ g.fillStyle = sk; g.fillRect(x - 1.6, tY - 1.6, 3.2, 2.4); g.beginPath(); g.arc(hx, hy, headR, 0, 7); g.fill(); hair(g, L2, hx, hy, headR); }
  else { g.fillStyle = L2.robot; rr(g, hx - 6, hy - 4.6, 12, 9.6, 3); g.fill(); g.fillStyle = "#0b1220"; rr(g, hx - 4.6, hy - 2.2, 9.2, 4.6, 2); g.fill();
    g.strokeStyle = L2.robot; g.lineWidth = 0.9; g.beginPath(); g.moveTo(hx, hy - 4.6); g.lineTo(hx, hy - 7.5); g.stroke();
    g.fillStyle = a.st === "work" ? P.red : "#3c4458"; g.beginPath(); g.arc(hx, hy - 8, 1.2, 0, 7); g.fill(); }
  // eyes (they blink, and look where they're going)
  const blink = ((t / 1000 + ph * 3) % 4.3) < 0.13 || pose === "sleep", ey = hy + (L2.robot ? 0 : headR * 0.12) + (down ? 0.5 : 0), ex = headR * 0.4 + dir * 0.5;
  g.fillStyle = L2.robot ? (L2.eye) : "#15161b";
  if (blink){ g.fillRect(hx - ex - 0.8, ey, 1.6, 0.45); g.fillRect(hx + ex - 0.8 + dir * 0.5, ey, 1.6, 0.45); }
  else if (L2.robot){ g.globalAlpha = a.st === "asleep" ? 0.3 : 1; g.fillRect(hx - 3.2, ey - 0.6, 2.2, 1.3); g.fillRect(hx + 1, ey - 0.6, 2.2, 1.3); g.globalAlpha = 1; }
  else { g.beginPath(); g.arc(hx - ex + dir * 0.5, ey, 0.75, 0, 7); g.arc(hx + ex + dir * 0.5, ey, 0.75, 0, 7); g.fill(); }
  // glasses, a beard or headphones: each person's own look
  if (!L2.robot){ const ac = L2.acc;
    if (ac === 1 || ac === 4){ g.strokeStyle = ac === 1 ? "#15161b" : "#9e3b2f"; g.lineWidth = 0.45; g.beginPath(); g.arc(hx - ex + dir * 0.5, ey, 1.5, 0, 7); g.moveTo(hx + ex + dir * 0.5 + 1.5, ey); g.arc(hx + ex + dir * 0.5, ey, 1.5, 0, 7);
      g.moveTo(hx - ex + dir * 0.5 + 1.5, ey); g.lineTo(hx + ex + dir * 0.5 - 1.5, ey); g.stroke(); }
    else if (ac === 3){ g.fillStyle = L2.hc; g.beginPath(); g.arc(hx, hy + headR * 0.32, headR * 0.82, 0.15 * Math.PI, 0.85 * Math.PI); g.lineTo(hx - headR * 0.5, hy + headR * 0.45); g.fill(); }
    else if (ac === 2 && !L2.set){ g.strokeStyle = "#1c1f28"; g.lineWidth = 1.1; g.beginPath(); g.arc(hx, hy - 0.4, headR + 0.7, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      g.fillStyle = P.red; rr(g, hx - headR - 1.6, hy - 1.6, 2.2, 3.6, 1); g.fill(); rr(g, hx + headR - 0.6, hy - 1.6, 2.2, 3.6, 1); g.fill(); } }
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
  // keyboard, and the one thing on their desk that says what they do
  if (a.st !== "paused"){ g.fillStyle = "#1d2230"; rr(g, mx - 6, d.y + 8.6, 12, 2.6, 0.6); g.fill(); if (on){ g.fillStyle = "rgba(71,184,255,.35)"; g.fillRect(mx - 5 + ((t / 90) % 10), d.y + 9.2, 1.2, 1.2); }
    deskProp(g, a, d.x + 3, d.y + 7.5, t, on); }
  // mug, with steam while they're idle
  const mgx = d.x + d.w - 8; g.fillStyle = a.look.cap; rr(g, mgx, d.y + 3, 3.6, 4, 0.8); g.fill();
  if (a.st === "idle" && !a.robot && !calm.matches){ g.strokeStyle = "rgba(239,236,230,.35)"; g.lineWidth = 0.6; g.beginPath(); const k = (t / 700) % 1; g.moveTo(mgx + 1.8, d.y + 2 - k * 3); g.quadraticCurveTo(mgx + 3.2, d.y - k * 3, mgx + 1.8, d.y - 2 - k * 3); g.stroke(); }
  // status lamp on the desk front
  const lc = {work: P.red, idle: P.sky, stuck: P.bad, warn: P.amber}[a.st] || P.off, pulse = a.st === "work" || a.st === "stuck" ? 0.6 + 0.4 * Math.sin(t / 260) : 1;
  g.globalAlpha = off ? 0.5 : pulse; g.fillStyle = lc; g.beginPath(); g.arc(d.x + 5, d.y + d.d + 2 + d.f / 2, 1.5, 0, 7); g.fill(); g.globalAlpha = 1;
  if (a.st === "paused"){ g.fillStyle = "#e9e7e1"; g.beginPath(); g.moveTo(d.x + 9, d.y + 9); g.lineTo(d.x + 12, d.y + 3); g.lineTo(d.x + 15, d.y + 9); g.fill(); g.fillStyle = P.ink; g.font = `800 2.6px ${FONT}`; g.fillText("OFF", d.x + 10.3, d.y + 8.2); } }
// the desk item comes from what they work on (a camera for content, a second screen for code ...), else something personal
function propOf(a){ if (a._prop && a._prop[0] === a.task) return a._prop[1]; const s = (a.id + " " + a.job + " " + a.task).toLowerCase();
  const p = /reel|insta|tiktok|video|graphic|social|content|carousel|caption/.test(s) ? "camera" : /email|outreach|nudge|mail|inbox|member/.test(s) ? "mail"
    : /ship|test|qa|build|code|worker|dev|fix|audit|bug/.test(s) ? "screen2" : /score|finance|report|ceo|brief|review|plan|strateg|money|spend/.test(s) ? "chart"
    : /seo|search|google|site|page/.test(s) ? "glass" : ["plant", "photo", "duck", "books", "bottle", "cactus"][hash(a.id) % 6];
  a._prop = [a.task, p]; return p; }
function deskProp(g, a, x, y, t, on){ if (a.robot) return; const p = propOf(a);
  switch (p){
    case "camera": g.fillStyle = "#1a1d26"; rr(g, x, y - 3, 6.4, 4.2, 0.8); g.fill(); g.fillStyle = "#596580"; g.beginPath(); g.arc(x + 3.2, y - 0.9, 1.4, 0, 7); g.fill();
      g.fillStyle = on && Math.sin(t / 300) > 0 ? P.red : "#3a4256"; g.fillRect(x + 5, y - 2.6, 0.9, 0.9); break;
    case "mail": g.fillStyle = "#f4f2ec"; g.fillRect(x, y - 3, 6.4, 4); g.strokeStyle = "#b9bcc6"; g.lineWidth = 0.4; g.beginPath(); g.moveTo(x, y - 3); g.lineTo(x + 3.2, y - 0.8); g.lineTo(x + 6.4, y - 3); g.stroke();
      if (on){ g.fillStyle = P.red; g.beginPath(); g.arc(x + 6.2, y - 3.2, 0.9, 0, 7); g.fill(); } break;
    case "screen2": g.fillStyle = "#222838"; g.fillRect(x, y - 4.6, 7, 4.4); g.fillStyle = on ? "#0b1220" : "#1a1f2c"; g.fillRect(x + 0.6, y - 4, 5.8, 3.2);
      if (on){ g.fillStyle = P.sky; for (let i = 0; i < 3; i++) g.fillRect(x + 1.1, y - 3.5 + i, 1 + ((hash(i + "" + Math.floor(t / 400)) % 40) / 10), 0.45); } g.fillStyle = "#30384c"; g.fillRect(x + 2.8, y - 0.2, 1.4, 0.8); break;
    case "chart": g.fillStyle = "#f4f2ec"; g.fillRect(x, y - 3.6, 6.4, 4.4); g.fillStyle = P.amber; g.fillRect(x + 1, y - 0.6, 1, 0.9); g.fillStyle = P.red; g.fillRect(x + 2.6, y - 1.8, 1, 2.1); g.fillStyle = P.sky; g.fillRect(x + 4.2, y - 2.8, 1, 3.1); break;
    case "glass": g.strokeStyle = "#c9ccd6"; g.lineWidth = 0.7; g.beginPath(); g.arc(x + 2.4, y - 2, 1.8, 0, 7); g.stroke(); g.lineWidth = 1; g.beginPath(); g.moveTo(x + 3.7, y - 0.7); g.lineTo(x + 5.6, y + 1); g.stroke(); break;
    case "plant": g.fillStyle = "#3a3346"; g.fillRect(x + 1.2, y - 1.6, 3.6, 2.4); g.fillStyle = P.plant; g.beginPath(); g.arc(x + 3, y - 3, 1.9, 0, 7); g.arc(x + 1.8, y - 2.2, 1.2, 0, 7); g.arc(x + 4.2, y - 2.2, 1.2, 0, 7); g.fill(); break;
    case "photo": g.fillStyle = "#5a4636"; g.fillRect(x, y - 4.2, 5, 4.6); g.fillStyle = "#8fc6ea"; g.fillRect(x + 0.7, y - 3.5, 3.6, 3.2); g.fillStyle = "#2fae8f"; g.fillRect(x + 0.7, y - 1.6, 3.6, 1.3); break;
    case "duck": g.fillStyle = "#f5d76e"; g.beginPath(); g.ellipse(x + 3, y - 0.8, 2.4, 1.5, 0, 0, 7); g.arc(x + 4.2, y - 2.6, 1.3, 0, 7); g.fill(); g.fillStyle = "#f08a3c"; g.fillRect(x + 5.2, y - 2.7, 1, 0.6); break;
    case "books": g.fillStyle = "#47b8ff"; g.fillRect(x, y - 1.6, 6.4, 1.6); g.fillStyle = "#e5484d"; g.fillRect(x + 0.6, y - 3.2, 5.4, 1.6); g.fillStyle = "#f5b84a"; g.fillRect(x + 0.2, y - 4.6, 5, 1.4); break;
    case "bottle": g.fillStyle = "rgba(71,184,255,.75)"; rr(g, x + 2, y - 5, 2.4, 5.6, 0.8); g.fill(); g.fillStyle = "#e9e7e1"; g.fillRect(x + 2.3, y - 5.6, 1.8, 0.9); break;
    default: g.fillStyle = "#3a3346"; g.fillRect(x + 1.4, y - 1.4, 3.2, 2.2); g.fillStyle = "#3fb37f"; rr(g, x + 2.2, y - 5.4, 1.6, 4.2, 0.8); g.fill(); g.fillRect(x + 1.2, y - 3.6, 1.2, 0.8); g.fillRect(x + 1.2, y - 4.4, 0.8, 1.2); } }

function nameTag(g, a){ const d = a.desk, x = d.x + d.w / 2, y = d.y + d.d + d.f + 9, txt = a.name, sub = a.label, z = cam.s;
  g.textAlign = "center"; g.textBaseline = "alphabetic";
  g.fillStyle = a.st === "paused" || a.st === "asleep" ? "rgba(239,236,230,.55)" : "rgba(239,236,230,.95)"; g.font = `650 ${Math.max(6.6 / Math.sqrt(z), 11 / (L.u * K * z))}px ${FONT}`; g.fillText(cut(txt, 18), x, y);
  g.fillStyle = {work: "#ff9aa0", idle: "#8fd0ff", stuck: "#ff8a95", warn: "#f5c76e"}[a.st] || "rgba(163,166,180,.8)"; g.font = `500 ${Math.max(5.4 / Math.sqrt(z), 10 / (L.u * K * z))}px ${FONT}`; g.fillText(cut(sub, 22), x, y + Math.max(7 / Math.sqrt(z), 12 / (L.u * K * z)));
  g.textAlign = "start"; }

// ---------- bubbles ----------
function wrap(g, text, maxW, lines){ const words = String(text).split(" "), out = []; let cur = "";
  for (const w of words){ const tr = cur ? cur + " " + w : w; if (g.measureText(tr).width <= maxW) cur = tr; else { if (cur) out.push(cur); cur = w; if (out.length === lines) break; } }
  if (out.length < lines && cur) out.push(cur);
  if (out.length === lines && (out.join(" ").length < String(text).length)){ let l = out[lines - 1]; while (l.length > 1 && g.measureText(l + "…").width > maxW) l = l.slice(0, -1); out[lines - 1] = l.trimEnd() + "…"; }
  return out.slice(0, lines); }
function bubble(g, x, y, text, tone, fs, measure, anchorY){ text = String(text).replace(/^\w/, c => c.toUpperCase()); g.font = `600 ${fs}px ${FONT}`;
  const maxW = fs * 13, lines = wrap(g, text, maxW, 2), w = Math.max(...lines.map(l => g.measureText(l).width)) + 8, lh = fs * 1.28, h = lines.length * lh + 5;
  let bx = clamp(x - w / 2, Math.max(3, V.x0 + 3), Math.min(L.Wu, V.x1) - w - 3); const by = Math.max(Math.max(WIN, V.y0) + 1, y - h - 4);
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
const camMoving = () => cam.ts !== cam.s || cam.tx !== cam.x || cam.ty !== cam.y;
// the view eases to where it's headed (snaps under reduced motion, or while a finger is on it)
function camStep(dt, t){ if (!camMoving()) return; const k = calm.matches || ptr.size ? 1 : 1 - Math.exp(-dt * 11);
  cam.s += (cam.ts - cam.s) * k; cam.x += (cam.tx - cam.x) * k; cam.y += (cam.ty - cam.y) * k;
  if (Math.abs(cam.ts - cam.s) < 4e-3 && Math.abs(cam.tx - cam.x) < 0.3 && Math.abs(cam.ty - cam.y) < 0.3){ cam.s = cam.ts; cam.x = cam.tx; cam.y = cam.ty; }
  cam.still = t; }
let nextKey = 0;
function frame(ts){ raf = 0;
  if (!visible || document.hidden || !L || !E.g || !E.cv.isConnected) return;     // asleep until something wakes it
  raf = requestAnimationFrame(frame);
  if (ts - lastDraw < (calm.matches && !camMoving() ? 1000 : 32)) return;     // about 30 frames a second (once a second with reduced motion)
  const dt = Math.min(0.1, (ts - (lastT || ts)) / 1000); lastT = ts; lastDraw = ts;
  const g = E.g, t = performance.now(), u = L.u * E.dpr, ta = calm.matches ? 0 : t;
  camStep(dt, t);
  if (!bg || Date.now() - bgAt > 600e3){ bg = drawBg(false); zbg = null; LT = null; bgAt = Date.now(); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (cam.s === 1 && !cam.x && !cam.y) g.drawImage(bg, 0, 0);
  else { const key = cam.s + ":" + cam.x + ":" + cam.y + ":" + bgAt;
    if (!(zbg && zbg._k === key) && !camMoving() && !ptr.size && t - cam.still > 160){ zbg = drawBg(true); zbg._k = key; }
    if (zbg && zbg._k === key) g.drawImage(zbg, 0, 0);
    else { g.fillStyle = P.floor; g.fillRect(0, 0, E.cv.width, E.cv.height); g.setTransform(cam.s, 0, 0, cam.s, -cam.x * u * cam.s, -cam.y * u * cam.s); g.drawImage(bg, 0, 0); } }
  const kz = u * cam.s; g.setTransform(kz, 0, 0, kz, -cam.x * kz, -cam.y * kz);
  V = {x0: cam.x, y0: cam.y, x1: cam.x + E.w / (L.u * cam.s), y1: cam.y + E.h / (L.u * cam.s)};
  sky(g, t);
  // walkers move; visits and breaks end; returns start
  for (const a of A.values()){ if (a.mode === "seat") continue; step(a, dt);
    if (!a.path.length && a.arrived && (a.mode === "visit" || a.mode === "out")){
      if (!a.counted){ a.counted = true; if (a.mode === "visit") blip("visit"); else if (a.spot && a.spot.k === "tread") ST.runs++; else if (a.spot && (a.spot.k === "coffee" || a.spot.k === "cooler")) ST.coffees++; }
      if (performance.now() - a.arrived > a.stay) walkBack(a); } }
  live(g, ta);
  const seated = [], walkers = [];
  for (const a of A.values()) (a.mode === "seat" ? seated : walkers).push(a);
  const tops = new Map();
  for (const a of seated){ if (a.st === "paused" || !a.seat) continue;
    const pose = a.st === "work" ? "work" : a.st === "asleep" ? "sleep" : "idle";
    tops.set(a.id, a.seat.y + (big(g, a.seat, () => person(g, a, a.seat.x, a.seat.y, ta, pose)).top - a.seat.y) * K); }
  for (const a of A.values()){ if (!a.desk) continue; big(g, a.seat, () => deskFront(g, a, ta));
    if (a.mode === "seat" && (a.st === "stuck" || a.st === "warn")){ g.strokeStyle = a.st === "stuck" ? P.bad : P.amber; g.globalAlpha = 0.35 + 0.35 * Math.sin(t / 300); g.lineWidth = 1.2; g.beginPath(); g.ellipse(a.seat.x, a.seat.y - 8 * K, 15 * K, 19 * K, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
    if (a.mode === "seat" && a.st === "asleep" && !calm.matches){ g.fillStyle = "rgba(239,236,230,.6)"; const k = (t / 1400 + a.look.phase) % 1; g.globalAlpha = 1 - k; g.font = `700 ${5 * K}px ${FONT}`; g.fillText("z", a.seat.x + (5 + k * 5) * K, a.seat.y - (22 + k * 8) * K); g.globalAlpha = 1; } }
  walkers.sort((x, y) => x.pos.y - y.pos.y);
  for (const a of walkers){ const sp = a.mode === "out" && !a.path.length ? a.spot : null, pose = a.path.length ? "walk" : sp && sp.pose === "run" ? "run" : sp && sp.pose === "sit" ? "idle" : "stand";
    tops.set(a.id, a.pos.y + (big(g, a.pos, () => person(g, a, a.pos.x, a.pos.y, pose === "run" || pose === "walk" ? t : ta, pose)).top - a.pos.y) * K); }
  for (const a of A.values()) a.top = tops.get(a.id);
  // evening light: the room dims, desks and screens glow (cached; redrawn when who's working changes)
  const lt = lightLayer(); if (lt){ g.setTransform(2 * cam.s, 0, 0, 2 * cam.s, -cam.x * u * cam.s, -cam.y * u * cam.s); g.drawImage(lt, 0, 0); g.setTransform(kz, 0, 0, kz, -cam.x * kz, -cam.y * kz); }
  for (const a of A.values()) if (a.desk) big(g, a.seat, () => nameTag(g, a));
  bubbles(g, t, tops);
  highlight(g, t);
  if (ST.locked){ g.fillStyle = "rgba(9,9,12,.55)"; g.fillRect(V.x0, V.y0, V.x1 - V.x0, V.y1 - V.y0); g.fillStyle = "#efece6"; g.font = `650 ${9 / cam.s}px ${FONT}`; g.textAlign = "center";
    g.fillText("Locked. Open HQ from your private link to see the team.", (V.x0 + V.x1) / 2, (V.y0 + Math.min(V.y1, L.Hu)) / 2); g.textAlign = "start"; }
  placePop(); placeRoom(); ctlSync();
  // with sound on: soft key taps while anyone in view is typing
  if (SND.on && t > nextKey){ const typing = [...A.values()].some(a => a.st === "work" && a.mode === "seat" && !a.robot && a.seat && a.seat.x > V.x0 && a.seat.x < V.x1 && a.seat.y > V.y0 && a.seat.y < V.y1);
    nextKey = t + 90 + Math.random() * 300; if (typing) blip("key"); } }

function lightLayer(){ const m = lightMode(); if (m === "day" || !E.cv.width) return null;
  const work = [...A.values()].filter(a => a.st === "work" && a.desk).map(a => a.id).join(), key = m + work + bgAt + E.cv.width + "x" + E.cv.height + L.Hu;
  if (LT && LT._k === key) return LT;
  const c = scratch("lc", Math.ceil(E.cv.width / 2), Math.ceil(E.cv.height / 2)), g = c.getContext("2d"), u = L.u * E.dpr / 2; g.setTransform(u, 0, 0, u, 0, 0);
  const ww = E.w / L.u, wh = E.h / L.u;
  g.fillStyle = m === "night" ? "rgba(3,6,22,.5)" : "rgba(20,8,30,.22)"; g.fillRect(0, 0, ww, wh);
  const glow = (x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
  g.globalCompositeOperation = "destination-out";
  for (const rm of Object.values(L.rooms)){ const n = Math.max(1, Math.round(rm.w / 110)); for (let i = 0; i < n; i++) glow(rm.x + rm.w * (i + 0.5) / n, rm.y + HEAD + 12, Math.min(64, rm.w / n * 0.62), "rgba(0,0,0,.45)"); }
  for (const a of A.values()) if (a.st === "work" && a.desk) glow(a.seat.x, a.seat.y - 12, 36, "rgba(0,0,0,.85)");
  const d = L.boss.desk; glow(d.x + d.w / 2, d.y, 54, "rgba(0,0,0,.7)");
  for (const k in L.at){ const o = L.at[k]; glow(o.x + o.w / 2, o.y + o.h / 2, 30, "rgba(0,0,0,.7)"); }
  for (const w of L.decor) if (w.k === "window") glow(w.x + w.w / 2, w.y + w.h, 26, m === "night" ? "rgba(0,0,0,.35)" : "rgba(0,0,0,.6)");
  g.globalCompositeOperation = "source-over";
  for (const a of A.values()) if (a.st === "work" && a.desk) glow(a.seat.x, a.seat.y - 10, 26, "rgba(71,184,255,.10)");
  glow(d.x + d.w / 2, d.y + 4, 40, "rgba(245,184,74,.10)");
  if (L.at.neon){ const o = L.at.neon; glow(o.x + o.w / 2, o.y + o.h, 40, "rgba(229,72,77,.10)"); }
  if (m !== "night"){ g.fillStyle = "rgba(255,120,60,.05)"; g.fillRect(0, 0, ww, wh); }
  c._k = key; LT = c; return c; }

// what the pointer is on, what's open and the room you stepped into get an outline
function highlight(g, t){ const box = h => { if (!h) return null;
    if (h.kind === "agent"){ const a = A.get(h.id); if (!a) return null; const p = a.mode === "seat" ? a.seat : a.pos; return a.mode === "seat" ? [p.x - 30 * K, p.y - 36 * K, 60 * K, 66 * K, 6] : [p.x - 14 * K, p.y - 32 * K, 28 * K, 36 * K, 5]; }
    if (h.kind === "boss"){ const d = L.boss.desk; return [d.x - 8, d.y - 32, d.w + 16, 66, 6]; }
    if (h.kind === "obj"){ const o = L.objs.find(o => o.id === h.id); return o ? [o.x - 2, o.y - 2, o.w + 4, o.h + 4, 3] : null; }
    if (h.kind === "room"){ const r = L.rooms[h.id]; return r ? [r.x + 1, r.y + 1, r.w - 2, r.hgt - 2, 7] : null; } return null; };
  const draw = (b, col, w) => { if (!b) return; g.strokeStyle = col; g.lineWidth = w; rr(g, b[0], b[1], b[2], b[3], b[4]); g.stroke(); };
  if (focus && L.rooms[focus] && E.pulse){ const k = (t - E.pulse) / 1400; if (k < 1){ g.globalAlpha = 1 - k; draw(box({kind: "room", id: focus}), "#8fd0ff", 1.6 / cam.s + 1.2 * (1 - k)); g.globalAlpha = 1; } }
  if (hover && !(pop && hover.kind === pop.kind && hover.id === pop.id)) draw(box(hover), "rgba(143,208,255,.75)", 0.8);
  if (pop) draw(box(pop), "#8fd0ff", 1.1); }

// live details: clock hands, your inbox and flag, Vesper's rack, the wall screens, the treadmill belt, the coffee steam
function live(g, t){ const b = L.boss.room, d = L.boss.desk, cx = d.x + d.w / 2, n = new Date();
  const ccx = b.x + b.w - 18, ccy = b.y + 24, hA = ((n.getHours() % 12) + n.getMinutes() / 60) / 12 * 6.283 - 1.571, mA = n.getMinutes() / 60 * 6.283 - 1.571, sA = n.getSeconds() / 60 * 6.283 - 1.571;
  g.strokeStyle = "#20283a"; g.lineCap = "round"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(ccx, ccy); g.lineTo(ccx + Math.cos(hA) * 3.6, ccy + Math.sin(hA) * 3.6); g.stroke();
  g.lineWidth = 0.7; g.beginPath(); g.moveTo(ccx, ccy); g.lineTo(ccx + Math.cos(mA) * 5.4, ccy + Math.sin(mA) * 5.4); g.stroke();
  if (cam.s > 1.6){ g.strokeStyle = P.red; g.lineWidth = 0.3; g.beginPath(); g.moveTo(ccx, ccy); g.lineTo(ccx + Math.cos(sA) * 5.8, ccy + Math.sin(sA) * 5.8); g.stroke(); }
  // inbox: one sheet per thing waiting (up to 8), and a red flag that waves while anything waits
  const k = Math.min(8, ST.waiting); g.fillStyle = "#3b2a22"; g.fillRect(d.x + 6, d.y + 9, 16, 3);
  for (let i = 0; i < k; i++){ g.fillStyle = i % 2 ? "#e9e6de" : "#f6f4ee"; g.fillRect(d.x + 7 + (i % 2) * 0.6, d.y + 8 - i * 1.1, 14, 1.2); }
  if (ST.waiting){ const fx = d.x + d.w - 10, fy = d.y - 14; g.strokeStyle = "#c9ccd6"; g.lineWidth = 0.9; g.beginPath(); g.moveTo(fx, d.y + 10); g.lineTo(fx, fy); g.stroke();
    const wv = calm.matches ? 0 : Math.sin(t / 200) * 1.4; g.fillStyle = P.red; g.beginPath(); g.moveTo(fx, fy); g.quadraticCurveTo(fx + 6, fy + 1 + wv, fx + 12, fy + wv * 0.6); g.lineTo(fx + 12, fy + 7 + wv * 0.6); g.quadraticCurveTo(fx + 6, fy + 8 + wv, fx, fy + 7); g.fill();
    g.fillStyle = "#fff"; g.font = `800 5.6px ${FONT}`; g.textAlign = "center"; g.fillText(String(ST.waiting), fx + 6, fy + 5.4 + wv * 0.4); g.textAlign = "start";
    g.fillStyle = "#ff9aa0"; g.font = `650 5.6px ${FONT}`; g.textAlign = "center"; g.fillText(plural(ST.waiting, "thing waits", "things wait") + " for your yes", cx, d.y + d.d + d.f + 9); g.textAlign = "start"; }
  else { g.fillStyle = "rgba(143,208,255,.85)"; g.font = `600 5.6px ${FONT}`; g.textAlign = "center"; g.fillText("Nothing waits on you", cx, d.y + d.d + d.f + 9); g.textAlign = "start"; }
  // Vesper's rack: blinks while the relay checks in (faster when it's busy), amber when slow, red when it stops
  const v = A.get("vesper"); if (v && v.desk){ g.save(); g.translate(v.seat.x, v.seat.y); g.scale(K, K); g.translate(-v.seat.x, -v.seat.y); const rx = v.desk.x + v.desk.w + 3, ry = v.desk.y - 22; g.fillStyle = "#1f2533"; rr(g, rx, ry, 9, 34, 1.5); g.fill();
    const col = ST.fresh.h === "ok" ? P.sky : ST.fresh.h === "warn" ? P.amber : ST.fresh.h === "bad" ? P.bad : P.off, sp = v.st === "work" ? 70 : 140;
    for (let i = 0; i < 7; i++){ g.fillStyle = "#2b3346"; g.fillRect(rx + 1.4, ry + 2 + i * 4.6, 6.2, 3.2); g.fillStyle = col; g.globalAlpha = ST.fresh.h === "ok" && !calm.matches ? (Math.sin(t / sp + i * 1.7) > 0.2 ? 1 : 0.25) : 0.9; g.fillRect(rx + 2.2, ry + 3 + i * 4.6, 1.2, 1.2); g.globalAlpha = 1; } g.restore(); }
  // server racks in engineering and the machine room blink too
  for (const o of L.props){ if (o.k !== "server" && o.k !== "mrack") continue; const busy = o.k === "server" ? workingIn("eng") > 0 : workingIn("mach") > 0;
    for (let i = 0, nn = Math.floor((o.h - 4) / 4.6); i < nn; i++){ g.fillStyle = (hash(o.id + i) % 3 ? P.sky : P.plant); g.globalAlpha = calm.matches ? 0.8 : Math.sin(t / (busy ? 90 : 260) + i * 2.1 + o.x) > 0 ? 1 : 0.2; g.fillRect(o.x + 2.2, o.y + 3 + i * 4.6, 1.1, 1.1); g.fillRect(o.x + 4, o.y + 3 + i * 4.6, 1.1, 1.1); } g.globalAlpha = 1; }
  // the mail desk: a red count for new replies from real people, an amber dot while a reply still waits on us
  const mb = mailBadge(); for (const o of L.props){ if (o.k !== "mail" || !mb.ready) continue; const bx = o.x + o.w - 2, by = o.y - 6;
    if (mb.n){ const bob = calm.matches ? 0 : Math.sin(t / 320) * 0.8, r = mb.n > 9 ? 5.2 : 4.2; g.fillStyle = P.red; g.beginPath(); g.arc(bx, by + bob, r, 0, 7); g.fill();
      g.fillStyle = "#fff"; g.font = `800 5.4px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(mb.n > 9 ? "9+" : String(mb.n), bx, by + bob + 0.3); g.textAlign = "start"; g.textBaseline = "alphabetic"; }
    else if (mb.turn){ g.fillStyle = P.amber; g.beginPath(); g.arc(bx, by + 2, 2, 0, 7); g.fill(); } }
  const at = L.at; g.textBaseline = "middle";
  // front office: the Mileset sign, lit (it flickers now and then)
  if (at.neon){ const o = at.neon, fl = !calm.matches && hash(Math.floor(t / 90)) % 97 === 0; g.fillStyle = "#0e1118"; rr(g, o.x, o.y, o.w, o.h, 2.5); g.fill();
    g.save(); g.font = `850 8.4px ${FONT}`; g.textAlign = "center"; if (!fl){ g.shadowColor = "rgba(229,72,77,.95)"; g.shadowBlur = 6 * L.u * E.dpr * cam.s / 2; }
    g.fillStyle = fl ? "#5b2226" : "#ff5a63"; g.fillText("MILESET", o.x + o.w / 2, o.y + o.h / 2 + 0.4); g.restore(); }
  // growth floor whiteboard: Founding 100 and sign-ups this week, live
  if (at.board){ const o = at.board, hs = ST.hs, f = hs.founding || {}, wx = o.x, wy = o.y;
    g.fillStyle = "#3a4256"; g.fillRect(wx - 1, wy - 1, o.w + 2, o.h + 2); g.fillStyle = "#eceae4"; rr(g, wx, wy, o.w, o.h, 1.2); g.fill();
    g.fillStyle = "#1b2130"; g.font = `750 6px ${FONT}`; g.fillText(f.claimed != null ? `Founding ${f.claimed} of ${f.max || 100}` : "Founding 100", wx + 4, wy + 5.4);
    if (f.claimed != null){ g.fillStyle = "#c8cbd4"; g.fillRect(wx + 4, wy + 9.4, o.w - 8, 2.2); g.fillStyle = P.red; g.fillRect(wx + 4, wy + 9.4, (o.w - 8) * clamp(f.claimed / (f.max || 100), 0, 1), 2.2); }
    g.fillStyle = "#b8323a"; g.font = `650 5.2px ${FONT}`; g.fillText(hs.signups && hs.signups.d7 != null ? plural(+hs.signups.d7, "sign-up") + " this week" : "Sign-ups", wx + 4, wy + 15.4); }
  // engineering screen: code scrolls while anyone in engineering works; the next ship gate along the bottom
  if (at.code){ const o = at.code, busy = workingIn("eng") > 0; g.fillStyle = "#0b1220"; rr(g, o.x, o.y, o.w, o.h, 1.5); g.fill(); g.save(); g.beginPath(); g.rect(o.x + 1, o.y + 1, o.w - 2, o.h - 8); g.clip();
    const off = busy && !calm.matches ? (t / 60) % 3 : 0, top = busy ? Math.floor(t / 180) : 0, CC = [P.sky, "#33d1c1", P.amber, "#ff9aa0", "#c9ccd6"];
    for (let i = 0; i < 6; i++){ const hh = hash("c" + (top + i)); g.fillStyle = CC[hh % 5]; g.globalAlpha = busy ? 0.9 : 0.35; g.fillRect(o.x + 3 + (hh >> 4) % 3 * 2.4, o.y + 2 + i * 3 - off, 6 + (hh >> 7) % 26, 1.2); } g.restore(); g.globalAlpha = 1;
    g.fillStyle = "#13203a"; g.fillRect(o.x + 1, o.y + o.h - 7, o.w - 2, 6); g.fillStyle = P.sky; g.font = `650 4.1px ${FONT}`; g.fillText(cut(ST.nextGate ? "Next ship gate " + ST.nextGate : "Engineering", 26), o.x + 3, o.y + o.h - 3.8); }
  // strategy: what each team finished today
  if (at.chart){ const o = at.chart, R = ["growth", "eng", "front", "ops", "mach"], mx = Math.max(1, ...R.map(r => ST.by[r] || 0)); g.fillStyle = "#eceae4"; rr(g, o.x, o.y, o.w, o.h, 1.2); g.fill();
    g.fillStyle = "#1b2130"; g.font = `750 4.2px ${FONT}`; g.fillText("Done today", o.x + 3, o.y + 3.6);
    R.forEach((r, i) => { const v2 = ST.by[r] || 0, bh = 10 * v2 / mx, bx = o.x + 4 + i * ((o.w - 8) / R.length); g.fillStyle = "#d4d6dd"; g.fillRect(bx, o.y + 7, (o.w - 8) / R.length - 2.4, 10);
      g.fillStyle = TEAMC[r]; g.fillRect(bx, o.y + 17 - bh, (o.w - 8) / R.length - 2.4, bh); }); }
  // machine room: Stark and the Mac, one light each
  if (at.panel){ const o = at.panel; g.fillStyle = "#151a24"; rr(g, o.x, o.y, o.w, o.h, 1.5); g.fill(); g.font = `650 4.4px ${FONT}`;
    ["stark", "mac"].forEach((id, i) => { const a = A.get(id), col = !a ? P.off : {work: P.red, idle: P.sky, warn: P.amber, stuck: P.bad}[a.st] || P.off;
      g.fillStyle = col; g.globalAlpha = a && a.st === "work" && !calm.matches ? 0.6 + 0.4 * Math.sin(t / 200 + i) : 1; g.beginPath(); g.arc(o.x + 5, o.y + 5 + i * 8, 1.6, 0, 7); g.fill(); g.globalAlpha = 1;
      g.fillStyle = "#c9ccd6"; g.fillText(a ? a.name : id, o.x + 9, o.y + 5.2 + i * 8); }); }
  g.textBaseline = "alphabetic";
  // the treadmill belt moves under whoever's on it; the coffee machine steams while someone's there
  for (const s of L.spots){ const o = s.o;
    if (s.k === "tread"){ const on = !!s.who && A.get(s.who) && !A.get(s.who).path.length; g.save(); g.beginPath(); g.rect(o.x + 4, o.y + 10, o.w - 8, o.h - 13); g.clip(); g.strokeStyle = "rgba(255,255,255,.08)"; g.lineWidth = 0.6;
      const sh = on && !calm.matches ? (t / 40) % 5 : 0; for (let yy = o.y + 10 - 5 + sh; yy < o.y + o.h; yy += 5){ g.beginPath(); g.moveTo(o.x + 4, yy); g.lineTo(o.x + o.w - 4, yy); g.stroke(); } g.restore();
      g.fillStyle = on ? P.red : "#3a4256"; g.font = `700 3.4px ${FONT}`; g.textAlign = "center"; g.fillText(on ? "8:00/mi" : "Ready", o.x + o.w / 2, o.y + 4.2); g.textAlign = "start"; }
    if (s.k === "coffee" && s.who && !calm.matches){ g.strokeStyle = "rgba(239,236,230,.4)"; g.lineWidth = 0.6; for (let i = 0; i < 2; i++){ const kk = (t / 800 + i * 0.5) % 1; g.globalAlpha = 1 - kk; g.beginPath(); g.moveTo(o.x + o.w / 2 + i, o.y + 8 - kk * 7); g.quadraticCurveTo(o.x + o.w / 2 + 2 + i, o.y + 5 - kk * 7, o.x + o.w / 2 + i, o.y + 2 - kk * 7); g.stroke(); } g.globalAlpha = 1; } } }
const workingIn = room => { let n = 0; for (const a of A.values()) if (a.room === room && a.st === "work") n++; return n; };

let rot = 0, rotAt = 0;
function bubbles(g, t, tops){ const z = cam.s, fs = Math.max(11 / (L.u * z), 5.6 / Math.sqrt(z)), cand = [], inV = (x, y) => x > V.x0 - 20 && x < V.x1 + 20 && y > V.y0 && y < V.y1 + 40;
  for (const a of A.values()){ const top = tops.get(a.id); if (top == null) continue; const x = a.mode === "seat" ? (a.seat || a.pos).x : a.pos.x; if (!inV(x, top)) continue;
    if (a.mode === "visit" && !a.path.length && a.visit) cand.push({a, x, y: top, text: a.visit.say, tone: "visit", p: 5});
    else if (a.flash && a.flash.until > performance.now()) cand.push({a, x, y: top, text: (a.flash.bad ? "Problem: " : "Done: ") + a.flash.text, tone: a.flash.bad ? "bad" : "done", p: 4});
    else if (a.mode === "seat" && a.st === "stuck" && a.task) cand.push({a, x, y: top, text: a.task, tone: "bad", p: 3});
    else if (a.mode === "seat" && a.st === "work" && a.task) cand.push({a, x, y: top, text: a.task, tone: "", p: 2});
    else if (a.mode === "seat" && a.st === "warn") cand.push({a, x, y: top, text: a.task, tone: "", p: 1});
    else if (a.mode === "out" && !a.path.length && a.spot) cand.push({a, x, y: top, text: a.spot.say, tone: "", p: 1}); }
  const budget = Math.max(3, Math.floor((V.x1 - V.x0) * (Math.min(V.y1, L.Hu) - V.y0) * z * z / 16000));
  if (t - rotAt > 7000){ rot++; rotAt = t; }
  cand.sort((x, y) => y.p - x.p);
  const fixed = cand.filter(c => c.p >= 3), rest = cand.filter(c => c.p < 3), show = fixed.slice(0, budget);
  for (let i = 0; i < rest.length && show.length < budget; i++) show.push(rest[(i + rot) % rest.length]);
  // place top priority first; a bubble that would overlap another moves up a step, and is skipped if it still can't fit
  const top0 = Math.max(WIN, V.y0) + 1, placed = [], hit = r => placed.some(q => r.x < q.x + q.w + 1 && q.x < r.x + r.w + 1 && r.y < q.y + q.h + 1 && q.y < r.y + r.h + 1);
  for (const c of show){ let y = c.y, m = bubble(g, c.x, y, c.text, c.tone, fs, true), k = 0;
    while (hit(m) && k++ < 3){ const q = placed.filter(q => m.x < q.x + q.w + 1 && q.x < m.x + m.w + 1 && m.y < q.y + q.h + 1 && q.y < m.y + m.h + 1); y = Math.min(...q.map(q => q.y)) + 2; m = bubble(g, c.x, y, c.text, c.tone, fs, true); }
    if (hit(m) || m.y <= top0 && y < c.y) continue; placed.push(bubble(g, c.x, y, c.text, c.tone, fs, false, c.y)); } }

// ---------- DOM: the card, the full-screen display, keyboard access ----------
const CSS = `
#ao{padding:0;overflow:hidden;overflow:clip;position:relative}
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
.ao-stage canvas.hand{cursor:pointer} .ao-stage canvas.grab{cursor:grab} .ao-stage canvas.grabbing{cursor:grabbing}
.ao-ctl{position:sticky;top:calc(var(--aobar,0px) + 8px);height:0;z-index:4;display:flex;justify-content:flex-end;gap:6px;padding:0 10px;line-height:1.2;pointer-events:none}
#ao-amb .ao-ctl{top:8px}
.ao-ctl button{pointer-events:auto;margin-top:8px;min-width:44px;height:44px;border-radius:12px;background:rgba(21,27,39,.88);border:1px solid #2c374c;color:var(--ink);font-size:20px;font-weight:650;display:inline-flex;align-items:center;justify-content:center;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.ao-ctl button:hover{border-color:var(--sky)} .ao-ctl button:disabled{opacity:.4;cursor:default} .ao-ctl button[hidden]{display:none}
.ao-ctl [data-ao-z=fit]{font-size:14px;padding:0 14px} .ao-ctl [data-ao-mail]{position:relative}
.ao-mn{position:absolute;top:-5px;right:-5px;min-width:18px;height:18px;padding:0 5px;box-sizing:border-box;border-radius:9px;background:#e5484d;color:#fff;font-size:11px;font-weight:800;line-height:18px;text-align:center}
.ao-mn.turn{background:#f5b84a;color:#1a1206;min-width:10px;width:10px;height:10px;padding:0;top:-2px;right:-2px} .ao-ctl svg{width:18px;height:18px}
.ao-ctl [data-ao-snd] .on{display:none} .ao-ctl [data-ao-snd][aria-pressed=true] .on{display:block} .ao-ctl [data-ao-snd][aria-pressed=true] .off{display:none}
.ao-ctl [data-ao-snd][aria-pressed=true]{border-color:var(--sky)}
.ao-pop,.ao-room,.ao-tip{position:absolute;left:0;top:0;line-height:1.4;color:var(--ink);will-change:transform}
.ao-pop{z-index:6;width:min(310px,calc(100% - 12px));box-sizing:border-box;background:#141a26;border:1px solid #2c374c;border-radius:16px;padding:14px 16px 16px;box-shadow:0 14px 36px rgba(0,0,0,.5);font-size:14px}
.ao-pop:focus{outline:none} .ao-pop:focus-visible{outline:2px solid var(--sky)} .ao-pop[hidden],.ao-room[hidden],.ao-tip[hidden]{display:none}
.ao-pop h3{margin:0 40px 6px 0;font-size:17px;letter-spacing:-.01em}
.ao-st{display:inline-block;font-size:12.5px;font-weight:650;padding:2px 10px;border-radius:999px;background:#202838;color:var(--mut)}
.ao-st[data-st=work]{color:#ff9aa0;background:rgba(229,72,77,.15)} .ao-st[data-st=idle]{color:#8fd0ff;background:rgba(71,184,255,.12)}
.ao-st[data-st=stuck]{color:#ff8a95;background:rgba(229,72,77,.2)} .ao-st[data-st=warn]{color:#f5c76e;background:rgba(245,184,74,.14)}
.ao-pj{margin:8px 0 0;color:var(--mut);font-size:13.5px}
.ao-pop dl{display:grid;grid-template-columns:auto 1fr;gap:7px 12px;margin:12px 0 0}
.ao-pop dt{color:var(--mut);font-size:12.5px;white-space:nowrap;padding-top:1px} .ao-pop dd{margin:0;font-size:13.5px;overflow-wrap:anywhere}
.ao-runs{white-space:pre-line}
.ao-wl{margin:10px 0 0;padding:0;list-style:none;display:grid;gap:6px;font-size:13.5px} .ao-wl b{color:#ff9aa0;font-weight:700;margin-right:4px}
.ao-pa{margin-top:14px;display:flex;gap:8px}
.ao-pa button,.ao-room .ao-go{min-height:44px;padding:8px 16px;border-radius:12px;background:var(--brand2);color:#fff;font-weight:700;font-size:14px}
.ao-px{position:absolute;right:6px;top:6px;width:44px;height:44px;border-radius:12px;font-size:24px;line-height:1;color:var(--mut)} .ao-px:hover{color:var(--ink);background:#1e2533}
.ao-tip{z-index:7;pointer-events:none;max-width:260px;background:rgba(10,13,20,.95);border:1px solid #2c374c;border-radius:9px;padding:5px 10px;font-size:12.5px}
.ao-room{z-index:5;width:min(330px,calc(100% - 12px));box-sizing:border-box;background:rgba(20,26,38,.96);border:1px solid #2c374c;border-radius:16px;padding:10px 12px 12px 14px;font-size:13.5px;box-shadow:0 10px 28px rgba(0,0,0,.4)}
.ao-rh{display:flex;align-items:center;gap:8px} .ao-rh h3{margin:0;font-size:15.5px;flex:1}
.ao-rh button{min-height:44px;padding:6px 12px;border-radius:10px;background:#212a3b;font-size:13px;font-weight:650}
.ao-room p{margin:2px 0 8px;color:var(--mut)}
.ao-room ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.ao-room li button{display:inline-flex;align-items:center;gap:7px;min-height:44px;padding:4px 12px;border-radius:999px;background:#1a2030;border:1px solid #2c374c;font-size:13px}
.ao-room li button:hover{border-color:var(--sky)}
.ao-room li i{width:8px;height:8px;border-radius:50%;background:#5b6378} .ao-room li i[data-st=work]{background:#e5484d} .ao-room li i[data-st=idle]{background:#47b8ff} .ao-room li i[data-st=stuck]{background:#ff6b74} .ao-room li i[data-st=warn]{background:#f5b84a}
@media (prefers-reduced-motion: reduce){ .ao-pop,.ao-room{transition:none} }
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
.aa-w li{flex:none;min-height:44px;display:flex;align-items:center;max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:5px 11px;border-radius:999px;background:#1a1216;border:1px solid rgba(229,72,77,.4);font-size:13.5px;cursor:pointer}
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
  .aa-clock{font-size:18px} .aa-live span{display:none} .aa-w{padding:4px 10px;margin-bottom:6px;flex-wrap:nowrap} .aa-w ul{display:none} .aa-w b{font-size:13.5px} .aa-w .aa-go{min-height:44px;margin-left:auto}
  .aa-x{min-height:44px} .aa-f{height:28px} .aa-run{top:5px;font-size:13px} }
@media (max-height:520px) and (max-width:700px){ .aa-tick dt{display:none} }
@media (max-width:420px){ #ao-amb{padding-left:calc(var(--sl) + 10px);padding-right:calc(var(--sr) + 10px)} .aa-live span{display:none} }
@media (prefers-reduced-motion: reduce){ .aa-run{animation:none;position:static;white-space:normal;padding-top:8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden} .aa-f{height:auto;max-height:56px;-webkit-mask-image:none;mask-image:none} #ao .ao-live.on .dot{animation:none} }
`;
const FS_ICON = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>`;
function build(host){ if (!$("#ao-css")){ const st = document.createElement("style"); st.id = "ao-css"; st.textContent = CSS; document.head.appendChild(st); }
  const sec = document.createElement("section"); sec.className = "card"; sec.id = "ao"; sec.setAttribute("aria-label", "The office, live");
  sec.innerHTML = `<div class="ao-h"><h2>The office</h2><span class="ao-live" role="status"><i class="dot" data-h="off"></i><span></span></span>
    <button type="button" class="ao-fs" data-ao-full>${FS_ICON}Full screen</button>
    <p class="ao-sub">Your team at work, live. Tap anyone or anything to see what it&rsquo;s doing right now, or tap a room to step inside.</p></div>
    <div class="ao-home"><div class="ao-stage"><div class="ao-ctl"><button type="button" data-ao-mail aria-label="Mail desk" hidden><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="M3 5.5l7 5.5 7-5.5"/></svg><b class="ao-mn" hidden></b></button><button type="button" data-ao-z="fit" hidden>Whole office</button><button type="button" data-ao-z="out" aria-label="Zoom out" disabled>&minus;</button><button type="button" data-ao-z="in" aria-label="Zoom in">+</button><button type="button" data-ao-snd aria-pressed="false" aria-label="Turn office sound on"><svg class="off" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h3l4-3v10l-4-3H3z"/><path d="M14 8l4 4M18 8l-4 4"/></svg><svg class="on" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h3l4-3v10l-4-3H3z"/><path d="M13.5 7.5a3.5 3.5 0 010 5M15.8 5.2a6.8 6.8 0 010 9.6"/></svg></button></div><canvas role="img"></canvas><div class="ao-room" hidden></div><div class="ao-pop" role="dialog" aria-label="Details" tabindex="-1" hidden></div><div class="ao-tip" aria-hidden="true" hidden></div><div class="ao-sr" aria-label="Team"></div></div></div>`;
  host.parentNode.insertBefore(sec, host);
  E.sec = sec; E.home = $(".ao-home", sec); E.stage = $(".ao-stage", sec); E.cv = $("canvas", sec); E.g = E.cv.getContext("2d"); E.sr = $(".ao-sr", sec);
  E.ctl = $(".ao-ctl", sec); E.pop = $(".ao-pop", sec); E.room = $(".ao-room", sec); E.tip = $(".ao-tip", sec);
  const bar = $("#bar"); if (bar) sec.style.setProperty("--aobar", bar.offsetHeight + "px");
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
  E.cv.addEventListener("click", onTap); E.cv.addEventListener("pointermove", onMove); bindPointer(E.cv);
  E.cv.addEventListener("pointerleave", () => { hover = null; E.cv.classList.remove("hand"); E.tip.hidden = true; wake(); });
  wake(); }
setInterval(() => { if (E.sec && E.sec.isConnected) try { tick(); if (pop) renderPop(); } catch(e){ console.error(e); } }, 1000);
// keep Tab inside the full-screen display
function trap(e){ if (e.key !== "Tab") return; const f = [...E.amb.querySelectorAll("button:not([hidden]),[data-ao-apv],[tabindex='0']")].filter(x => x.offsetParent || x === document.activeElement); if (!f.length) return;
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0){ e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1){ e.preventDefault(); f[0].focus(); } }
document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
document.addEventListener("fullscreenchange", () => { clearTimeout(E.rt); E.rt = setTimeout(relayout, 60); });
// a new screen density (moving the window to another monitor) redraws sharp
(function dprWatch(){ const m = matchMedia(`(resolution: ${devicePixelRatio || 1}dppx)`); const f = () => { m.removeEventListener("change", f); if (L) relayout(); dprWatch(); }; m.addEventListener("change", f); })();
calm.addEventListener("change", () => { if (E.run) E.run._k = ""; drawAmb(); wake(); });

// ---------- touch, mouse and keys: what's under the pointer, zoom and pan, the popover, the room card ----------
function toWorld(ev){ const r = E.cv.getBoundingClientRect(), k = L.u * cam.s; return {x: (ev.clientX - r.left) / k + cam.x, y: (ev.clientY - r.top) / k + cam.y}; }
function hitAt(ev){ if (!L) return null; const {x, y} = toWorld(ev);
  for (const a of A.values()){ if (a.mode === "seat" || !a.pos) continue; const p = a.pos; if (Math.abs(x - p.x) < 14 * K && y > p.y - 32 * K && y < p.y + 4) return {kind: "agent", id: a.id}; }
  for (const a of A.values()){ if (a.mode !== "seat" || !a.seat) continue; const p = a.seat; if (Math.abs(x - p.x) < 24 * K && y > p.y - 36 * K && y < p.y + 30 * K) return {kind: "agent", id: a.id}; }
  for (let i = L.objs.length - 1; i >= 0; i--){ const o = L.objs[i]; if (x >= o.x - 2 && x <= o.x + o.w + 2 && y >= o.y - 2 && y <= o.y + o.h + 2) return o.k === "plate" ? {kind: "room", id: o.room, plate: true} : {kind: "obj", id: o.id}; }
  const d = L.boss.desk; if (x > d.x - 8 && x < d.x + d.w + 8 && y > d.y - 32 && y < d.y + 34) return {kind: "boss", id: "boss"};
  for (const rm of Object.values(L.rooms)) if (x >= rm.x && x <= rm.x + rm.w && y >= rm.y && y <= rm.y + rm.hgt) return {kind: "room", id: rm.id};
  return null; }
const same = (p, q) => !!p && !!q && p.kind === q.kind && p.id === q.id;
function tipOf(h){ if (h.kind === "agent"){ const a = A.get(h.id); return a ? a.name + ": " + (nowOf(a)) : ""; }
  if (h.kind === "boss") return "Your desk: " + (ST.waiting ? plural(ST.waiting, "thing waits", "things wait") + " for your yes" : "nothing waits on you");
  if (h.kind === "obj"){ const o = L.objs.find(o => o.id === h.id); if (o && o.k === "mail"){ const mb = mailBadge(); return "Mail desk" + (mb.ready ? ": " + (mb.n ? plural(mb.n, "new reply", "new replies") : mb.turn ? plural(mb.turn, "reply waits", "replies wait") + " on us" : "no new replies") : ""); }
    return o ? OBJ[o.k] || "" : ""; }
  if (h.kind === "room") return (ROOMS[h.id] || h.id) + (focus === h.id ? "" : ": tap to step inside"); return ""; }
function onMove(ev){ if (ev.pointerType !== "mouse" || ptr.size) return; const h = hitAt(ev); hover = h && !(h.kind === "room" && !h.plate && focus === h.id) ? h : null;
  if (!same(hover, E.hov)){ E.hov = hover; lastDraw = 0; } E.cv.classList.toggle("hand", !!hover); const tip = E.tip, txt = hover ? tipOf(hover) : "";
  if (!txt){ tip.hidden = true; return; } if (tip._t !== txt){ tip.textContent = txt; tip._t = txt; } tip.hidden = false;
  const r = E.stage.getBoundingClientRect(); tip.style.transform = `translate(${Math.round(Math.min(ev.clientX - r.left + 14, E.w - tip.offsetWidth - 6))}px,${Math.round(ev.clientY - r.top + 16)}px)`; wake(); }
function onTap(ev){ if (dragged){ dragged = false; return; } const h = hitAt(ev); E.tip.hidden = true;
  if (!h){ closePop(); return; }
  if (h.kind === "room"){ if (pop) closePop(); else if (focus === h.id){ if (h.plate) zoomBtn("fit"); } else focusRoom(h.id); return; }
  if (same(pop, h)){ closePop(); return; }
  if (h.kind === "obj" && HQ.inbox){ const o = L.objs.find(o => o.id === h.id); if (o && o.k === "mail"){ closePop(); blip("pop"); HQ.inbox.open(E.cv); return; } }
  openPop({kind: h.kind, id: h.id}); }
function goApprovals(){ closePop(); if (amb) close(); if (C) C.setTab("approvals"); }

// zoom and pan: pinch or drag on a phone, the wheel in full screen (or with Ctrl), the + and − buttons anywhere
const ptr = new Map(); let pinch = null, drag = null, dragged = false, pinched = false;
function clampCam(){ if (!L) return; cam.ts = clamp(cam.ts, 1, ZMAX); const ww = E.w / L.u, wh = E.h / L.u;
  if (cam.ts <= 1.001){ cam.ts = 1; cam.tx = 0; cam.ty = 0; return; }
  cam.tx = clamp(cam.tx, 0, ww - ww / cam.ts); cam.ty = clamp(cam.ty, 0, wh - wh / cam.ts); }
function snapCam(){ cam.s = cam.ts; cam.x = cam.tx; cam.y = cam.ty; }
function zoomAt(s, cx, cy, snap){ if (!L) return; const r = E.cv.getBoundingClientRect(), k0 = L.u * cam.ts, wx = (cx - r.left) / k0 + cam.tx, wy = (cy - r.top) / k0 + cam.ty;
  const was = cam.ts; cam.ts = clamp(s, 1, ZMAX); const k1 = L.u * cam.ts; cam.tx = wx - (cx - r.left) / k1; cam.ty = wy - (cy - r.top) / k1; clampCam(); if (snap) snapCam();
  if (was > 1 && cam.ts === 1 && focus){ focus = null; drawRoomCard(); } lastDraw = 0; wake(); }
function zoomBtn(kind){ if (!L) return;
  if (kind === "fit"){ focus = null; cam.ts = 1; clampCam(); if (calm.matches) snapCam(); drawRoomCard(); wake(); return; }
  const r = E.cv.getBoundingClientRect(), vt = Math.max(r.top, 0), vb = Math.min(r.bottom, innerHeight);
  zoomAt(cam.ts * (kind === "in" ? 1.6 : 1 / 1.6), r.left + r.width / 2, vb > vt ? (vt + vb) / 2 : r.top + r.height / 2); }
function bindPointer(cv){
  cv.addEventListener("pointerdown", e => { if (e.pointerType === "mouse" && e.button !== 0) return; ptr.set(e.pointerId, {x: e.clientX, y: e.clientY}); if (ptr.size === 1) dragged = false;
    if (ptr.size === 2){ const [a, b] = [...ptr.values()], r = E.cv.getBoundingClientRect(), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, k = L.u * cam.ts;
      pinched = true; pinch = {d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: cam.ts, wx: (mx - r.left) / k + cam.tx, wy: (my - r.top) / k + cam.ty}; drag = null; dragged = true; }
    else drag = {x: e.clientX, y: e.clientY, tx: cam.tx, ty: cam.ty};
    if (cam.ts > 1 || ptr.size === 2) try { cv.setPointerCapture(e.pointerId); } catch(err){} });
  cv.addEventListener("pointermove", e => { if (!ptr.has(e.pointerId)) return; ptr.set(e.pointerId, {x: e.clientX, y: e.clientY}); if (!L) return;
    if (pinch && ptr.size >= 2){ const [a, b] = [...ptr.values()], r = E.cv.getBoundingClientRect(), d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      cam.ts = clamp(pinch.s * d / pinch.d, 1, ZMAX); const k = L.u * cam.ts; cam.tx = pinch.wx - (mx - r.left) / k; cam.ty = pinch.wy - (my - r.top) / k; clampCam(); snapCam(); e.preventDefault(); wake(); return; }
    if (drag && cam.ts > 1){ const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!dragged && Math.hypot(dx, dy) > 6){ dragged = true; E.cv.classList.add("grabbing"); }
      if (dragged){ cam.tx = drag.tx - dx / (L.u * cam.ts); cam.ty = drag.ty - dy / (L.u * cam.ts); clampCam(); snapCam(); wake(); } } });
  const up = e => { if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); if (ptr.size < 2) pinch = null;
    if (!ptr.size){ drag = null; E.cv.classList.remove("grabbing"); if (pinched && cam.ts === 1 && focus){ focus = null; drawRoomCard(); } pinched = false; }
    else { const p = [...ptr.values()][0]; drag = {x: p.x, y: p.y, tx: cam.tx, ty: cam.ty}; } };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", e => { up(e); dragged = false; }); cv.addEventListener("lostpointercapture", up);
  ptr.clear(); pinch = drag = null; E.ptrUp = up;
  cv.addEventListener("wheel", e => { if (!L || !(amb || e.ctrlKey)) return; e.preventDefault();
    zoomAt(cam.ts * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY, false); }, {passive: false}); }
function ctlSync(){ const z = cam.ts > 1.001, key = (z ? 1 : 0) + "" + (focus ? 1 : 0) + (cam.ts >= ZMAX - 0.01 ? 1 : 0);
  if (E.ctl._k === key) return; E.ctl._k = key;
  $("[data-ao-z=fit]", E.ctl).hidden = !(z || focus); $("[data-ao-z=out]", E.ctl).disabled = !z; $("[data-ao-z=in]", E.ctl).disabled = cam.ts >= ZMAX - 0.01;
  E.cv.style.touchAction = z ? "none" : "pan-y"; E.cv.classList.toggle("grab", z); }
function scrollToY(wy){ const k = L.u * cam.ts, beh = calm.matches ? "auto" : "smooth";
  if (amb){ const st = $(".aa-stage", E.amb); st.scrollTo({top: Math.max(0, (wy - cam.ty) * k - 12), behavior: beh}); return; }
  const r = E.cv.getBoundingClientRect(), bar = ($("#bar") || {offsetHeight: 0}).offsetHeight || 0, y = r.top + (wy - cam.ty) * k;
  if (y < bar + 4 || y > innerHeight * 0.45) scrollBy({top: y - bar - 12, behavior: beh}); }
// step into a room: it fills the view (or, when it's already big enough, scrolls into view) and its card says who's in it
function focusRoom(id, quiet){ const rm = L && L.rooms[id]; if (!rm) return; focus = id; lastDraw = 0; if (!quiet) closePop();
  const stH = amb ? $(".aa-stage", E.amb).clientHeight : innerHeight - (($("#bar") || {offsetHeight: 0}).offsetHeight || 0) - 24;
  const pad = 60 / L.u, visH = Math.max(160, Math.min(E.h, stH)) / L.u - pad, ww = E.w / L.u, s = Math.min(ww / (rm.w + 16), visH / (rm.hgt + 16), ZMAX);
  if (s >= 1.25){ cam.ts = s; cam.tx = rm.x + rm.w / 2 - ww / s / 2; cam.ty = rm.y - pad / s - Math.max(0, (visH / s - rm.hgt) / 2); } else cam.ts = 1;
  clampCam(); if (quiet || calm.matches) snapCam();
  if (!quiet){ E.pulse = performance.now(); blip("pop"); scrollToY(cam.ts > 1 ? cam.ty : rm.y - 60 / L.u); }
  drawRoomCard(); wake(); }

// ---------- the popover: what a person or thing is doing right now ----------
const STILL = {idle: "Between runs, nothing running right now", asleep: "Asleep until its next run", paused: "Turned off, no runs scheduled", work: "Working", stuck: "Stuck on a run", warn: "Its last run didn't finish"};
const nowOf = a => a.mode === "visit" && a.visit ? "Bringing you something: " + a.visit.say.replace(/^\w/, c => c.toLowerCase()) : a.task || STILL[a.st] || a.label;
function lastOf(a){ const e = EV.find(x => x.agent === a.id); if (e) return (e.bad ? "Problem: " : "") + cut(e.text, 140) + " (" + ago(e.at) + ")";
  const h = a.hist && a.hist[0]; if (h) return tidy(h.what).slice(0, 140) + (toMs(h.at) > 0 ? " (" + ago(toMs(h.at)) + ")" : "");
  return a.k && a.k.line ? cut(tidy(String(a.k.line).replace(/^(Now|Last):\s*/, "")), 140) : "Nothing reported yet"; }
// the model a worker runs on, only when Vesper reports it (it doesn't yet); never a guess
function modelOf(a){ const m = C && C.M && C.M.m || {}, md = m.desks && m.desks[a.id] || {}, role = m.x && m.x.roles && m.x.roles[a.id] || {};
  const v = (a.k && a.k.model) || md.model || role.model; return v ? cut(String(v), 40) : ""; }
function mailBadge(){ try { return HQ.inbox ? HQ.inbox.badge() : {n: 0, turn: 0, ready: false}; } catch(e){ return {n: 0, turn: 0, ready: false}; } }
function mailBtn(){ const b = E.ctl && $("[data-ao-mail]", E.ctl); if (!b) return; b.hidden = !HQ.inbox; const mb = mailBadge(), n = $(".ao-mn", b);
  n.hidden = !(mb.n || mb.turn); n.classList.toggle("turn", !mb.n && !!mb.turn); n.textContent = mb.n ? (mb.n > 9 ? "9+" : String(mb.n)) : "";
  b.setAttribute("aria-label", "Mail desk" + (mb.n ? ", " + plural(mb.n, "new reply", "new replies") : mb.turn ? ", " + plural(mb.turn, "reply waits", "replies wait") + " on us" : "")); }
const dd = (k, v) => v ? `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>` : "";
function popHtml(p){ const X = `<button type="button" class="ao-px" data-ao-pclose aria-label="Close">×</button>`;
  if (p.kind === "agent"){ const a = A.get(p.id); if (!a) return "";
    const runs = (a.hist || []).slice(0, 3).map(h => (h.ok ? "" : "Didn't finish: ") + cut(tidy(h.what), 60) + (toMs(h.at) > 0 ? " · " + ago(toMs(h.at)) : "")).join("\n");
    return X + `<h3>${esc(a.name)}</h3><span class="ao-st" data-st="${esc(a.st)}">${esc(a.label || a.st)}</span>${a.job ? `<p class="ao-pj">${esc(a.job)}</p>` : ""}
      <dl>${dd("Now", nowOf(a))}${dd("Last result", lastOf(a))}${dd("Coming up", a.next)}${dd("Model", modelOf(a) || "Not reported yet")}${runs ? `<dt>Recent runs</dt><dd class="ao-runs">${esc(runs)}</dd>` : ""}</dl>
      <div class="ao-pa"><button type="button" class="pri" data-ao-day="${esc(a.id)}">Their full day</button></div>`; }
  if (p.kind === "boss"){ const list = W.slice(0, 5);
    return X + `<h3>Your desk</h3><p class="ao-pj">${esc(ST.waiting ? plural(ST.waiting, "thing waits", "things wait") + " for your yes." : ST.locked ? "Locked. Open HQ from your private link." : "Nothing waits on your yes right now.")}</p>
      ${list.length ? `<ul class="ao-wl">${list.map(it => `<li><b>${esc((KIND[it.kind] || "Decision") + (it.n ? " #" + it.n : ""))}</b> ${esc(it.kind === "email" ? "to a member" : cut(it.title, 70))}</li>`).join("")}</ul>` : ""}
      ${ST.waiting ? `<div class="ao-pa"><button type="button" class="pri" data-ao-apv>Open Approvals</button></div>` : ""}`; }
  if (p.kind === "obj"){ const o = L && L.objs.find(o => o.id === p.id); if (!o) return ""; const b = objPop(o);
    return X + `<h3>${esc(b.t)}</h3>${b.s ? `<p class="ao-pj">${esc(b.s)}</p>` : ""}${b.rows.length ? `<dl>${b.rows.map(r => dd(r[0], r[1] == null || r[1] === "" ? "Not reported yet" : String(r[1]))).join("")}</dl>` : ""}`
      + (o.k === "mail" && HQ.inbox ? `<div class="ao-pa"><button type="button" class="pri" data-ao-mail>Open the mail desk</button></div>` : ""); }
  return ""; }
function objPop(o){ const hs = ST.hs || {}, f = hs.founding || {}, spot = L.spots.find(s => s.o === o), who = spot && spot.who && A.get(spot.who) ? A.get(spot.who).name : "Nobody right now";
  const names = room => [...A.values()].filter(a => a.room === room && a.st === "work").map(a => a.name).join(", ") || "Nobody right now", st = id => { const a = A.get(id); return a ? a.label + (a.task ? ": " + a.task : "") : "Not set up"; };
  switch (o.k){
    case "mail": { const mb = mailBadge(); return {t: "Mail desk", s: "Real people's replies to our emails, with the whole thread.", rows: mb.ready ? [["New replies", String(mb.n)], ["Waiting on us", String(mb.turn)], ["There now", who]] : [["There now", who]]}; }
    case "coffee": return {t: "Coffee machine", s: "Idle people wander over between runs.", rows: [["There now", who]]};
    case "cooler": return {t: "Water cooler", s: "", rows: [["There now", who]]};
    case "sofa": return {t: "Sofa", s: "For a short break between runs.", rows: [["On it now", who]]};
    case "tread": return {t: "Treadmill", s: "Quick runs between jobs. It's a running company.", rows: [["On it now", who]]};
    case "bells": return {t: "Dumbbells", s: "For the growth team.", rows: []};
    case "plant": return {t: "Plant", s: "", rows: []};
    case "server": case "code": return {t: o.k === "code" ? "Engineering screen" : "Build server", s: "Where app changes get tested before the ship gate.", rows: [["Next ship gate", ST.nextGate], ["Working now", names("eng")]]};
    case "board": return {t: "Growth board", s: "Live from HQ.", rows: [["Founding 100", f.claimed != null ? f.claimed + " of " + (f.max || 100) + " claimed" : ""], ["Sign-ups this week", hs.signups ? hs.signups.d7 : ""], ["Members", hs.members ? hs.members.total : ""]]};
    case "founding": return {t: "Founding 100", s: "", rows: [["Claimed", f.claimed], ["Spots left", f.left]]};
    case "chart": return {t: "Done today", s: "Finished work logged today, by team.", rows: ["growth", "eng", "front", "ops", "mach"].map(r => [ROOMS[r], String(ST.by[r] || 0)])};
    case "table": return {t: "Strategy table", s: "", rows: [["Working now", names("ops")]]};
    case "neon": return {t: "Mileset", s: "", rows: [["Members", hs.members ? hs.members.total : ""], ["HQ", ST.fresh.say]]};
    case "mrack": case "panel": return {t: "Machine room", s: "Your own computers, running jobs for the team.", rows: [["Stark", st("stark")], ["Mac", st("mac")]]};
    case "vrack": { const r = (S.tel && Array.isArray(S.tel.run) ? S.tel.run : []).map(x => HQ.ROLE[x[0]] || x[0]);
      return {t: "Vesper's server", s: "Runs the workers, the ship gate and your approvals.", rows: [["Status", ST.fresh.say], ["Running now", r.length ? r.slice(0, 3).join(", ") : "Nothing right now"]]}; }
    case "window": { const m = lightMode(); return {t: "Window", s: m === "night" ? "Night outside. The team keeps working." : m === "dawn" ? "Sun's coming up." : m === "dusk" ? "Sun's going down." : "Daylight outside.", rows: [["Your time", new Date().toLocaleTimeString([], {hour: "numeric", minute: "2-digit"})]]}; }
    case "kanban": return {t: "Task board", s: "What engineering is on.", rows: [["Working now", names("eng")], ["Waiting for your yes", String(ST.waiting)], ["Next ship gate", ST.nextGate]]};
    case "map": return {t: "Strategy map", s: "Where the plan stands.", rows: [["Working now", names("ops")], ["Founding 100", f.claimed != null ? f.claimed + " of " + (f.max || 100) + " claimed" : ""]]};
    case "medals": return {t: "Race medals", s: "Hung up after every big run. It's a running company.", rows: []};
    case "frame": return {t: "Photo", s: "The team, on a long run.", rows: []};
    case "poster": return {t: o.arg === "10K" ? "10K race poster" : o.arg === "code" ? "Ship it poster" : o.arg === "q4" ? "This quarter's goal" : "Track poster",
      s: o.arg === "q4" ? "Fill the Founding 100." : o.arg === "code" ? "Small changes, tested, shipped every hour." : "", rows: o.arg === "q4" ? [["Claimed so far", f.claimed]] : []};
    case "clock": return {t: new Date().toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}), s: "", rows: [["Your desk", ST.waiting ? plural(ST.waiting, "thing waits", "things wait") + " for your yes" : "Nothing waits on you"], ["Next ship gate", ST.nextGate]]};
    default: return {t: OBJ[o.k] || "", s: "", rows: []}; } }
function anchorOf(p){ if (!L) return null;
  if (p.kind === "agent"){ const a = A.get(p.id); if (!a) return null; const q = a.mode === "seat" ? a.seat : a.pos; if (!q) return null; return {x: q.x, top: a.top != null ? a.top : q.y - 36 * K, bot: q.y + (a.mode === "seat" ? 30 * K : 4)}; }
  if (p.kind === "boss"){ const d = L.boss.desk; return {x: d.x + d.w / 2, top: d.y - 30, bot: d.y + d.d + d.f}; }
  if (p.kind === "obj"){ const o = L.objs.find(o => o.id === p.id); return o ? {x: o.x + o.w / 2, top: o.y, bot: o.y + o.h} : null; } return null; }
function renderPop(){ const el = E.pop; if (!el) return; if (!pop){ el.hidden = true; return; } const h = popHtml(pop); if (!h){ closePop(); return; }
  if (el._h && (el._down || el.contains(document.activeElement) && document.activeElement !== el)) return;
  if (el._h !== h){ el.innerHTML = h; el._h = h; el._p = ""; } el.hidden = false; }
function placePop(){ const el = E.pop; if (!pop || !el || el.hidden) return; const an = anchorOf(pop); if (!an){ closePop(); return; }
  const k = L.u * cam.s, pw = el.offsetWidth, ph = el.offsetHeight, sx = (an.x - cam.x) * k, st = (an.top - cam.y) * k, sb = (an.bot - cam.y) * k;
  let top = st - ph - 10; if (top < 6) top = sb + 10; if (top + ph > E.h - 6) top = Math.max(6, E.h - ph - 6);
  const left = clamp(sx - pw / 2, 6, Math.max(6, E.w - pw - 6)), key = Math.round(left) + "," + Math.round(top);
  if (el._p !== key){ el._p = key; el.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`; } }
function openPop(p){ if (!pop) E.popRet = document.activeElement; pop = p; lastDraw = 0; renderPop(); placePop(); blip("pop"); wake();
  requestAnimationFrame(() => { if (!E.pop || E.pop.hidden) return; try { E.pop.scrollIntoView({block: "nearest", behavior: calm.matches ? "auto" : "smooth"}); } catch(e){} E.pop.focus({preventScroll: true}); }); }
function closePop(){ if (!pop) return; pop = null; lastDraw = 0; const had = E.pop && E.pop.contains(document.activeElement);
  if (E.pop){ E.pop.hidden = true; E.pop._h = ""; E.pop._down = false; }
  if (had){ const b = E.popRet; (b && b.isConnected && b !== document.body && b !== E.cv ? b : $("[data-ao-z=in]", E.ctl)).focus({preventScroll: true}); } wake(); }

// ---------- the room card: who's in the room you stepped into ----------
function drawRoomCard(){ const el = E.room; if (!el) return; const rm = focus && L && L.rooms[focus]; if (!rm){ el.hidden = true; el._h = ""; return; }
  const ppl = [...A.values()].filter(a => a.room === focus).sort((x, y) => (x.st !== "work") - (y.st !== "work") || x.name.localeCompare(y.name)), wk = ppl.filter(a => a.st === "work").length;
  const line = focus === "boss" ? (ST.waiting ? plural(ST.waiting, "thing waits", "things wait") + " for your yes." : "Nothing waits on your yes.")
    : `${plural(ppl.length, "person", "people")}, ${wk} working, ${plural(ST.by[focus] || 0, "thing")} done today.`;
  const h = `<div class="ao-rh"><h3>${esc(ROOMS[focus] || focus)}</h3><button type="button" data-ao-z="fit">Whole office</button></div><p>${esc(line)}</p>` +
    (focus === "boss" ? (ST.waiting ? `<button type="button" class="ao-go" data-ao-apv>Open Approvals</button>` : "")
      : `<ul>${ppl.map(a => `<li><button type="button" data-ao-pick="${esc(a.id)}"><i data-st="${esc(a.st)}"></i>${esc(a.name)}</button></li>`).join("")}</ul>`);
  if (el._h !== h){ el.innerHTML = h; el._h = h; el._p = ""; } el.hidden = false; placeRoom(); }
function placeRoom(){ const el = E.room; if (!el || el.hidden || !focus || !L || !L.rooms[focus]) return; const vis = pop ? "hidden" : ""; if (el.style.visibility !== vis) el.style.visibility = vis; const rm = L.rooms[focus], k = L.u * cam.s, cw = el.offsetWidth, ch = el.offsetHeight;
  const rl = (rm.x - cam.x) * k, rr2 = (rm.x + rm.w - cam.x) * k, rt = (rm.y - cam.y) * k, bot = (rm.y + rm.hgt - cam.y) * k; let top = bot + 8, left = rl + 8;
  // below the room if it fits, else beside it, else tucked inside its bottom edge
  if (top + ch > E.h - 6){ const side = rr2 + 10 + cw <= E.w - 6 ? rr2 + 10 : rl - 10 - cw >= 6 ? rl - 10 - cw : null;
    if (side != null){ left = side; top = clamp(rt + 50, 6, Math.max(6, E.h - ch - 6)); } else top = Math.max(6, Math.min(E.h, bot) - ch - 8); }
  left = clamp(left, 6, Math.max(6, E.w - cw - 6)); const key = Math.round(left) + "," + Math.round(top);
  if (el._p !== key){ el._p = key; el.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`; } }

// ---------- sound: off until you turn it on; a soft room hum, key taps, a chime when work finishes ----------
const SND = {on: false, ctx: null, master: null};
function sound(on){ SND.on = on; const b = E.ctl && $("[data-ao-snd]", E.ctl); if (b){ b.setAttribute("aria-pressed", on ? "true" : "false"); b.setAttribute("aria-label", on ? "Turn office sound off" : "Turn office sound on"); }
  try { if (on && !SND.ctx){ const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = new AC(), m = c.createGain(); m.gain.value = 0; m.connect(c.destination);
      const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); let last = 0;
      for (let i = 0; i < len; i++){ last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
      const src = c.createBufferSource(), lp = c.createBiquadFilter(), hg = c.createGain(); src.buffer = buf; src.loop = true; lp.type = "lowpass"; lp.frequency.value = 320; hg.gain.value = 0.10;
      src.connect(lp); lp.connect(hg); hg.connect(m); src.start(); SND.ctx = c; SND.master = m; }
    if (!SND.ctx) return; if (on) SND.ctx.resume(); SND.master.gain.setTargetAtTime(on ? 0.7 : 0, SND.ctx.currentTime, 0.25);
    if (!on) setTimeout(() => { if (!SND.on && SND.ctx) SND.ctx.suspend(); }, 1500); } catch(e){} }
function blip(kind){ if (!SND.on || !SND.ctx || document.hidden || SND.ctx.state !== "running") return;
  try { const c = SND.ctx, t0 = c.currentTime;
    if (kind === "key"){ const n = c.createBufferSource(), len = Math.floor(c.sampleRate * 0.03), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len); const hp = c.createBiquadFilter(), g = c.createGain(); hp.type = "highpass"; hp.frequency.value = 2200; g.gain.value = 0.05;
      n.buffer = buf; n.connect(hp); hp.connect(g); g.connect(SND.master); n.start(t0); return; }
    const notes = kind === "done" ? [[880, 0], [1318, 0.09]] : kind === "visit" ? [[196, 0], [196, 0.2]] : [[660, 0]];
    for (const [f, dl] of notes){ const o = c.createOscillator(), g = c.createGain(); o.type = kind === "visit" ? "triangle" : "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + dl); g.gain.linearRampToValueAtTime(kind === "pop" ? 0.05 : 0.11, t0 + dl + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dl + 0.32);
      o.connect(g); g.connect(SND.master); o.start(t0 + dl); o.stop(t0 + dl + 0.35); } } catch(e){} }
addEventListener("pointerup", e => { if (E.ptrUp) E.ptrUp(e); if (E.pop) setTimeout(() => { if (E.pop) E.pop._down = false; }, 0); }, true);
addEventListener("pointercancel", e => { if (E.ptrUp) E.ptrUp(e); if (E.pop) E.pop._down = false; }, true);
addEventListener("pointerdown", e => { if (E.pop && E.pop.contains(e.target)) E.pop._down = true; }, true);
document.addEventListener("visibilitychange", () => { if (!SND.ctx) return; if (document.hidden) SND.ctx.suspend(); else if (SND.on) SND.ctx.resume(); });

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
    L2.map(a => `<button type="button" data-ao-who="${esc(a.id)}">${esc(a.name)}: ${esc(a.label)}${a.task ? ", " + esc(a.task) : ""}</button>`).join("") +
    (L ? Object.keys(L.rooms).map(id => `<button type="button" data-ao-room="${esc(id)}">Step into ${esc(ROOMS[id] || id)}</button>`).join("") : "");
  if (E.sr._h !== h){ E.sr.innerHTML = h; E.sr._h = h; }
  const working = L2.filter(a => a.st === "work").length;
  E.cv.setAttribute("aria-label", `The office: ${plural(working, "person", "people")} working, ${ST.waiting ? plural(ST.waiting, "thing") + " waiting for your yes" : "nothing waiting on you"}.`); }

document.addEventListener("click", e => { const t = e.target.closest ? e.target : null; if (!t) return;
  if (t.closest("[data-ao-full]")) return open(true);
  if (t.closest("[data-ao-exit]")) return close();
  const z = t.closest("[data-ao-z]"); if (z) return zoomBtn(z.dataset.aoZ);
  if (t.closest("[data-ao-snd]")) return sound(!SND.on);
  if (t.closest("[data-ao-pclose]")) return closePop();
  const dy = t.closest("[data-ao-day]"); if (dy){ const id = dy.dataset.aoDay; closePop(); return HQ.board.open(id, E.cv); }
  const pk = t.closest("[data-ao-pick]"); if (pk) return openPop({kind: "agent", id: pk.dataset.aoPick});
  const rb = t.closest("[data-ao-room]"); if (rb) return focusRoom(rb.dataset.aoRoom);
  if (t.closest("[data-ao-apv]")) return goApprovals();
  const ml = t.closest("[data-ao-mail]"); if (ml && HQ.inbox){ closePop(); return HQ.inbox.open(ml); }
  if (pop && !t.closest(".ao-stage") && !t.closest("#lb-sheet")) closePop();
  const w = t.closest("[data-ao-who]"); if (w) HQ.board.open(w.dataset.aoWho, w); });
// Escape steps back one level: the popover, then the zoomed room, then full screen
document.addEventListener("keydown", e => { if (e.key !== "Escape" || !E.sec || !E.sec.isConnected || !(amb || E.sec.offsetParent)) return;
  const sh = document.querySelector("#lb-sheet"), pl = document.querySelector("#pal"), mi = document.querySelector("#mi-sheet"); if (sh && !sh.hidden || pl && !pl.hidden || mi && !mi.hidden) return;
  if (pop){ e.preventDefault(); closePop(); return; }
  if ((focus || cam.ts > 1) && (amb || E.sec.offsetParent)){ e.preventDefault(); zoomBtn("fit"); return; }
  if (amb){ e.preventDefault(); close(); } });

// ---------- hook into the live board's draw (v2 calls it on every refresh while the Office tab is open) ----------
const drawBoard = HQ.board.draw;
HQ.board.draw = (host, ctx) => { drawBoard(host, ctx); if (!host) return;
  try { if (!E.sec || !E.sec.isConnected){ if (amb) close(); if (E.sec) E.sec.remove(); if (E.amb) E.amb.remove(); E.sec = null; L = null; build(host); ST.roster = ""; }
    sync(ctx); if (!L) relayout(); drawSr(); drawAmb(); if (pop) renderPop(); drawRoomCard(); if (HQ.inbox) HQ.inbox.warm(); mailBtn();
    const lv = $(".ao-live", E.sec); $(".dot", lv).dataset.h = ST.fresh.h; $("span", lv).textContent = ST.fresh.say; lv.classList.toggle("on", ST.fresh.h === "ok");
    if (!E.autod){ E.autod = true; let want = /(?:^|[?&])office\b/.test(location.search); try { want = want || sessionStorage.getItem("ao-amb") === "1"; } catch(e){} if (want) setTimeout(() => open(false), 50); } }
  catch(e){ console.error(e); } };
HQ.office = {open: () => open(false), close, agents: () => [...A.values()].map(a => ({id: a.id, name: a.name, team: a.team, room: a.room, st: a.st, mode: a.mode, task: a.task || "", visit: a.visit ? a.visit.say : ""})),
  // where something is on screen, in page pixels: an agent's id, "boss", "room:<id>" (its name plate) or "obj:<id or kind>"
  where: id => { const r = E.cv && E.cv.getBoundingClientRect(); if (!L || !r) return null; let p = null;
    if (id === "boss") p = {x: L.boss.desk.x + L.boss.desk.w / 2, y: L.boss.desk.y + 4};
    else if (/^room:/.test(id)){ const rid = id.slice(5), pl = L.objs.find(o => o.k === "plate" && o.room === rid), rm = L.rooms[rid];
      p = pl ? {x: pl.x + pl.w / 2, y: pl.y + pl.h / 2} : rm ? {x: rm.x + 20, y: rm.y + PLATEY + 5.5} : null; }
    else if (/^obj:/.test(id)){ const k = id.slice(4), o = L.objs.find(o => o.id === k) || L.objs.find(o => o.k === k && o.k !== "plate"); if (o) p = {x: o.x + o.w / 2, y: o.y + o.h / 2}; }
    else { const a = A.get(id), q = a && (a.mode === "seat" ? a.seat : a.pos); if (q) p = {x: q.x, y: q.y - (a.mode === "seat" ? 8 : 12) * K}; }
    if (!p) return null; const k = L.u * cam.s; return {x: r.left + (p.x - cam.x) * k, y: r.top + (p.y - cam.y) * k}; },
  // the mail desk's badge, redrawn when the inbox read comes back or a thread is opened
  mail: () => { mailBtn(); lastDraw = 0; if (pop) renderPop(); wake(); }, mailDesk: () => !!(L && L.props.some(o => o.k === "mail")),
  waiting: () => ST.waiting, layout: () => L && {u: L.u, rooms: Object.keys(L.rooms), w: E.w, h: E.h}, isOpen: () => amb,
  cam: () => ({s: cam.s, x: cam.x, y: cam.y, ts: cam.ts}), focus: () => focus, pop: () => pop && {...pop}, sound: () => SND.on,
  objects: () => L ? L.objs.filter(o => o.k !== "plate").map(o => ({id: o.id, k: o.k, room: o.room, title: OBJ[o.k] || ""})) : [],
  zoom: k => zoomBtn(k), room: id => focusRoom(id),
  // preview the lighting at another hour (null goes back to the real time)
  light: h => { lightH = h == null ? null : h; bg = null; zbg = null; LT = null; wake(); }};
})();
