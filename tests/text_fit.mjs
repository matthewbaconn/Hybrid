import {answerTracking} from "./run_walk.mjs";
// Text fits its box, across the app (Matthew, Dec 10, 2026: "make sure all the words in the boxes are centered and not
// falling out, throughout the whole app"). Opens the welcome page, sign-up, the setup questions for each kind of goal, the
// plan preview, every tab, every screen reachable from them and every screen the app names, at 320 (a small phone with
// Display Zoom), 360 and 390 phone widths and on desktop, in dark and light. API mocked, test data only. On each screen it checks:
//   - spill: a word sticks out of the box it sits in (a button, chip, card, pill, input) or off the screen edge
//   - cut: a label is cut short ("Ta…") or clipped by its box
//   - off-center: a label in a button, chip, option, pill or tab isn't centered in it (3 px either way)
//   - tight: words touch the side of their card (no room inside)
//   - uneven: two boxes side by side (a typed answer next to another) don't line up
//   - blend: an answer box or button is the same colour as the card behind it, so its words float with no box
// Run: node tests/text_fit.mjs   (ROOT=<checkout> to check another copy; VERBOSE=1 lists every hit; SHOTS=<dir> saves
// a picture of every screen with a hit; ALL_SHOTS=1 every screen)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const PORT = +(process.env.PORT || 8089), SHOTS = process.env.SHOTS || "", VERBOSE = !!process.env.VERBOSE;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; }
    // test only: a handle on the app's own go(screen), so every screen can be opened directly
    if (p === "/index.html") b = Buffer.from(String(b).replace("function go(s){", "window.__go = s => go(s);\nfunction go(s){"));
    r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
// every screen the app names (its titles and its Back map)
const SCREEN_IDS = (() => { const h = fs.readFileSync(path.join(root, "index.html"), "utf8"), ids = new Set();
  for (const m of h.matchAll(/^const (SCR_T|SCR_UP) = \{([\s\S]*?)\};/gm)) for (const k of m[2].matchAll(/(?:^|[,{]\s*)"?([a-z][a-z0-9-]*)"?\s*:/g)) ids.add(k[1]);
  return [...ids]; })();
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const USER = {id: "u1", name: "Alexandra Runner-Whitfield", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)};
const PROFILE = {name: "Alexandra", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(monday, -14), built: add(monday, -14), pv: 3, peak: 40, shortDays: [{d: 3, mi: 4}]};
const ACTS = [1, 2, 4, 6, 8, 9, 11].map((n, i) => ({id: "a" + n, date: add(today, -n), type: i % 3 === 2 ? "WeightTraining" : "Run", name: i % 3 === 2 ? "Upper body strength session" : "Morning run along the river path",
  distance_mi: i % 3 === 2 ? 0 : 4 + i, moving_sec: 2400 + i * 300, avg_hr: 148, source: "garmin"}));
const ME = profile => ({user: USER, profile, activities: profile ? ACTS : [], done: [], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: true},
  push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00", morning: "07:00", bedtime: "21:30"}});
const VIEWS = {"phone-320": {viewport: {width: 320, height: 640}, isMobile: true, hasTouch: true}, "phone-360": {viewport: {width: 360, height: 780}, isMobile: true, hasTouch: true}, "phone-390": {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true},
  desktop: {viewport: {width: 1280, height: 860}}};
const ONLY = (process.env.VIEWS || "").split(",").filter(Boolean);
const b = await chromium.launch();
const hits = new Map(); let screens = 0, crashes = 0;

// runs in the page: every problem on the screen as it is now
function audit(){
  const out = [], seen = new Set();
  const cs = e => getComputedStyle(e);
  const vis = e => { const r = e.getBoundingClientRect(), s = cs(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && +s.opacity !== 0; };
  const name = e => { let s = e.tagName.toLowerCase(); if (e.id) s += "#" + e.id; const c = [...e.classList].slice(0, 2).join("."); if (c) s += "." + c; return s; };
  const pathOf = e => { const a = []; for (let x = e; x && x !== document.body && a.length < 4; x = x.parentElement) a.unshift(name(x)); return a.join(" > "); };
  const isBox = e => { const s = cs(e); if (e === document.body || e === document.documentElement) return false;
    const bg = s.backgroundColor, hasBg = bg && !/rgba\(0, 0, 0, 0\)|transparent/.test(bg), hasBorder = ["Top", "Right", "Bottom", "Left"].some(k => parseFloat(s["border" + k + "Width"]) > 0 && !/rgba\(0, 0, 0, 0\)/.test(s["border" + k + "Color"]));
    return hasBg || hasBorder || /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(e.tagName); };
  const BTN = "button, .btn, .opt span, .chip, .chipb, .pill, [role=tab], .seg button, .tabbar button, a.btn, .linkbtn, .iconbtn, .hcheck, .hsee";
  const vw = document.documentElement.clientWidth;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()){
    const t = n.textContent.replace(/\s+/g, " ").trim(); if (!t) continue;
    const el = n.parentElement; if (!el || !vis(el) || el.closest("svg, script, style, noscript, [aria-hidden=true], .sr-only, .sr, .vh, .visually-hidden")) continue;
    if (el.closest(".toast:not(.on), [hidden]") || el.closest("details:not([open])") && !el.closest("summary")) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const rs = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1); if (!rs.length) continue;
    // the box it sits in, and anything on the way that clips it
    let box = null, clip = null;
    for (let x = el; x && x !== document.body; x = x.parentElement){
      const s = cs(x);
      if (!clip && (s.overflowX !== "visible" || s.overflowY !== "visible") && !/auto|scroll/.test(s.overflowX)) clip = x;
      if (/auto|scroll/.test(s.overflowX)) break;   // a sideways scroller: text inside is meant to run on
      if (!box && isBox(x)) box = x;
      if (box && clip) break;
    }
    const tol = 1.5;
    if (clip){ const c = clip.getBoundingClientRect(); if (rs.every(r => r.right <= c.left + tol || r.left >= c.right - tol || r.bottom <= c.top + tol || r.top >= c.bottom - tol)) continue; }
    if (box && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(box.tagName)){ const b = box.getBoundingClientRect(), bs = cs(box);
      const card = parseFloat(bs.borderTopLeftRadius) >= 8 && b.width > 120;
      if (card && rs.some(r => r.left - b.left < 4 && r.right <= b.right || b.right - r.right < 4 && r.left >= b.left)){
        const k = "tight|" + pathOf(box); if (!seen.has(k)){ seen.add(k); out.push({kind: "tight", what: "touches the edge of its box (no room inside)", at: pathOf(box), text: t.slice(0, 50)}); } } }
    for (const r of rs){
      if (r.right > vw + tol || r.left < -tol){ const k = "spill|off screen|" + pathOf(el); if (!seen.has(k)){ seen.add(k); out.push({kind: "spill", what: "off the screen edge", at: pathOf(el), text: t.slice(0, 50)}); } }
      if (box){ const b = box.getBoundingClientRect();
        if (r.right > b.right + tol || r.left < b.left - tol || r.bottom > b.bottom + tol || r.top < b.top - tol){
          const k = "spill|" + pathOf(box); if (!seen.has(k)){ seen.add(k); out.push({kind: "spill", what: "sticks out of its box", at: pathOf(box), text: t.slice(0, 50)}); } } }
    }
    // cut short: the label is wider than its box and ends in "…", or the box clips part of it off
    if (clip){ const s = cs(clip), c = clip.getBoundingClientRect();
      const ell = cs(el).textOverflow === "ellipsis" ? el : s.textOverflow === "ellipsis" ? clip : null;
      const crossed = rs.some(r => (r.left < c.left - tol && r.right > c.left + tol) || (r.right > c.right + tol && r.left < c.right - tol) || (s.overflowY === "hidden" && r.bottom > c.bottom + tol && r.top < c.bottom - tol));
      if (ell && ell.scrollWidth > ell.clientWidth + 1 || crossed){
        const k = "cut|" + pathOf(clip); if (!seen.has(k)){ seen.add(k); out.push({kind: "cut", what: ell ? "cut short with …" : "clipped by its box", at: pathOf(clip), text: t.slice(0, 50), dbg: [Math.round(c.left), Math.round(c.right), ...rs.map(r => Math.round(r.left) + "-" + Math.round(r.right))].join(" ")}); } } }
  }
  // boxes side by side (two typed answers in one row) line up
  { const ins = [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea")].filter(vis).map(e => [e, e.getBoundingClientRect()]);
    for (let i = 0; i < ins.length; i++) for (let j = i + 1; j < ins.length; j++){ const [ea, a] = ins[i], [eb, b] = ins[j];
      const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (overlap > Math.min(a.height, b.height) * .3 && (Math.abs(a.top - b.top) > 2 || Math.abs(a.bottom - b.bottom) > 2) && (a.right <= b.left || b.right <= a.left) && a.height < 80 && b.height < 80){
        const k = "row|" + pathOf(ea) + "|" + pathOf(eb); if (!seen.has(k)){ seen.add(k); out.push({kind: "uneven", what: "boxes side by side don't line up (" + Math.round(b.top - a.top) + "/" + Math.round(b.bottom - a.bottom) + " px)", at: pathOf(ea) + " / " + name(eb), text: (ea.labels && ea.labels[0] ? ea.labels[0].textContent : "").trim().slice(0, 50)}); } } } }
  // an answer box you can't see: same colour as the card behind it and no edge (light mode inside a card)
  { const bgOf = x => { for (; x && x !== document.documentElement; x = x.parentElement){ const c = cs(x).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return cs(document.body).backgroundColor; };
    for (const e of document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=range]), select, textarea, .opt input:not(:checked) + span, .btn:not(.ghost):not(.linkbtn)")){
      if (!vis(e)) continue; const s = cs(e), own = s.backgroundColor;
      if (/rgba\(0, 0, 0, 0\)|transparent/.test(own)) continue;
      const edge = ["Top", "Bottom"].some(k => parseFloat(s["border" + k + "Width"]) > 0 && s["border" + k + "Color"] !== bgOf(e.parentElement) && !/rgba\(0, 0, 0, 0\)/.test(s["border" + k + "Color"])) || s.boxShadow !== "none";
      if (!edge && own === bgOf(e.parentElement)){ const k = "blend|" + pathOf(e); if (!seen.has(k)){ seen.add(k); out.push({kind: "blend", what: "box is the same colour as the card behind it", at: pathOf(e), text: (e.value || e.textContent || e.placeholder || "").trim().slice(0, 50)}); } } } }
  // centered labels
  for (const e of document.querySelectorAll(BTN)){
    if (!vis(e) || e.closest("svg")) continue;
    const s = cs(e); if (s.display === "inline" || s.display === "contents") continue;
    const hasLook = !/rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0 && !/rgba\(0, 0, 0, 0\)/.test(s.borderTopColor);
    if (!hasLook) continue;   // a bare text label (a dot and a word), not a box
    // a wide row (icon, words, arrow) runs from the left on purpose: only real labels and small buttons are checked
    if (e.getBoundingClientRect().width > 200 && !e.matches(".btn, .opt span, .chipb, .pill, [role=tab], .tabbar button, .seg button")) continue;
    const kids = []; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = w.nextNode(); n; n = w.nextNode()){
      if (n.nodeType === 3){ if (!n.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(n); kids.push(...[...r.getClientRects()].filter(x => x.width > 1)); }
      else if (/^(svg|img|i)$/i.test(n.tagName) || n.classList.contains("ic")){ const r = n.getBoundingClientRect(); if (r.width > 1 && vis(n)) kids.push(r); }
    }
    if (!kids.length || !kids.some(k => k.height > 6)) continue;
    let L = Math.min(...kids.map(k => k.left)), R = Math.max(...kids.map(k => k.right));
    for (const pe of ["::before", "::after"]){ const ps = getComputedStyle(e, pe);
      if (ps.content && ps.content !== "none" && ps.content !== "normal" && ps.display !== "none" && !/absolute|fixed/.test(ps.position)){
        const w = (parseFloat(ps.width) || 0) + (parseFloat(ps.marginLeft) || 0) + (parseFloat(ps.marginRight) || 0) + (/flex|grid/.test(s.display) ? parseFloat(s.columnGap) || 0 : 0); if (pe === "::before") L -= w; else R += w; } }
    const T = Math.min(...kids.map(k => k.top)), B = Math.max(...kids.map(k => k.bottom));
    const lines = new Set(kids.map(k => Math.round(k.top / 4))).size;
    const bb = e.getBoundingClientRect(), pl = parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth), pr = parseFloat(s.paddingRight) + parseFloat(s.borderRightWidth);
    const pt = parseFloat(s.paddingTop) + parseFloat(s.borderTopWidth), pb = parseFloat(s.paddingBottom) + parseFloat(s.borderBottomWidth);
    const cx = (bb.left + pl + bb.right - pr) / 2, cy = (bb.top + pt + bb.bottom - pb) / 2;
    const room = (bb.width - pl - pr) - (R - L);
    // only labels meant to sit in the middle: not a row-style button that runs text from the left on purpose
    if (/left|start/.test(s.textAlign) && s.justifyContent !== "center" && room > 40 && e.matches(".srow, .scard, .deep, [class*=row]")) continue;
    if (room > 2 && Math.abs((L + R) / 2 - cx) > 3 && e.matches("button, .btn, .opt span, .chip, .chipb, .pill, [role=tab], .tabbar button, a.btn"))
      { const k = "hc|" + pathOf(e); if (!seen.has(k)){ seen.add(k); out.push({kind: "off-center", what: "label not centered across (" + Math.round((L + R) / 2 - cx) + " px)" + (lines > 1 ? ", " + lines + " lines" : ""), at: pathOf(e), text: e.textContent.replace(/\s+/g, " ").trim().slice(0, 50)}); } }
    if (lines === 1 && bb.height - pt - pb - (B - T) > 2 && Math.abs((T + B) / 2 - cy) > 3)
      { const k = "vc|" + pathOf(e); if (!seen.has(k)){ seen.add(k); out.push({kind: "off-center", what: "label not centered up and down (" + Math.round((T + B) / 2 - cy) + " px)", at: pathOf(e), text: e.textContent.replace(/\s+/g, " ").trim().slice(0, 50)}); } }
  }
  return out;
}

async function check(p, where){
  await p.waitForTimeout(350);
  let found; try { found = await p.evaluate(audit); } catch(e){ return; }
  screens++;
  for (const f of found){ const k = f.kind + " | " + f.at + " | " + f.what.replace(/\(-?\d+ px\)/, "");
    if (!hits.has(k)) hits.set(k, {...f, where: new Set()}); hits.get(k).where.add(where); }
  if (SHOTS && (found.length || process.env.ALL_SHOTS)){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, where.replace(/[^a-z0-9-]+/gi, "_") + ".png"), fullPage: true}).catch(() => {}); }
}
async function open(view, me, theme, url = "/"){
  const ctx = await b.newContext(VIEWS[view]);
  await ctx.addInitScript(([theme, signedIn]) => { try { if (signedIn) localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", theme); localStorage.setItem("hy-actpop", JSON.stringify(["a1","a2","a4","a6","a8","a9","a11"])); } catch(e){}
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} }, [theme, !!me]);
  const p = await ctx.newPage();
  p.on("pageerror", e => { if (VERBOSE) console.log("page error: " + e.message); });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return me ? r.fulfill({json: me}) : r.fulfill({status: 401, json: {error: "no"}});
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 37, max: 100, ends: "2027-01-01", members: 63}});
    return r.fulfill({json: {ok: true}}); });
  await p.goto("http://localhost:" + PORT + url); await p.waitForTimeout(1800);
  return {p, ctx};
}
const clickSel = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) return false; e.click(); return true; }, sel);
const nextScreen = async p => { await clickSel(p, '[data-act="next"]'); await p.waitForTimeout(300); await answerTracking(p); };

async function setupFlows(view, theme){
  // signed-out: welcome, the quick screens, log in and sign up
  { const {p, ctx} = await open(view, null, theme); await check(p, view + "/" + theme + "/welcome");
    if (await clickSel(p, '.welcome [data-act="d1"]')){ await check(p, view + "/" + theme + "/day1"); }
    await ctx.close(); }
  { const {p, ctx} = await open(view, null, theme, "/?fr=week"); await check(p, view + "/" + theme + "/first-week");
    for (const d of [0, 2, 4]) await clickSel(p, 'label.opt:has(input[name="frdays"][value="' + d + '"]), [data-act="frday"][data-d="' + d + '"]');
    await ctx.close(); }
  { const {p, ctx} = await open(view, null, theme); if (await clickSel(p, '.welcome [data-act="authsignup"]') || await clickSel(p, '[data-act="authsignup"]')) await check(p, view + "/" + theme + "/sign-up");
    await ctx.close(); }
  // signed in with no plan: the setup questions for each kind of goal
  for (const goal of ["marathon", "fitness", "fit-lose", "hyrox", "tri_olympic", "everyday"]){
    const {p, ctx} = await open(view, ME(null), theme);
    if (!(await clickSel(p, 'label.opt:has(input[name="goal"][value="' + goal + '"])'))){ await ctx.close(); continue; }
    await p.waitForTimeout(250); await check(p, view + "/" + theme + "/setup-" + goal + "-1");
    for (let i = 2; i <= 11; i++){
      if (await p.$("#s-weekly") && !(await p.inputValue("#s-weekly"))) await p.fill("#s-weekly", "28");
      if (await p.$("#s-w") && !(await p.inputValue("#s-w"))){ for (const [id, v] of [["s-ft", "5"], ["s-in", "9"], ["s-age", "31"], ["s-w", "168"], ["s-gw", "158"]]) if (await p.$("#" + id)) await p.fill("#" + id, v); }
      if (await p.$('input[name="shortDays"]') && !(await p.$('input[name="shortDays"]:checked'))){ await clickSel(p, 'label.opt:has(input[name="shortDays"])'); await p.waitForTimeout(150); if (await p.$("#s-cap")) await p.fill("#s-cap", "4"); }
      const last = await p.evaluate(() => /Build my plan/.test((document.querySelector('[data-act="next"]') || {}).textContent || ""));
      if (last){ await check(p, view + "/" + theme + "/setup-" + goal + "-" + i + "-last");
        if (await p.$(".rpv-edit")){ await clickSel(p, ".rpv-edit summary"); await check(p, view + "/" + theme + "/setup-" + goal + "-preview-edit"); }
        break; }
      await nextScreen(p); if (!(await p.$('[data-act="next"]'))) break;
      await check(p, view + "/" + theme + "/setup-" + goal + "-" + i);
    }
    await ctx.close();
  }
}

async function member(view, theme){
  const {p, ctx} = await open(view, ME(PROFILE), theme);
  // each step is a tab, the menu, or a screen link; a screen is reached again by replaying its steps from the Today tab
  const step = (p, st) => p.evaluate(st => {
    const pick = sel => [...document.querySelectorAll(sel)].find(x => x.offsetParent) || document.querySelector(sel);
    const pf = () => { const x = pick('[data-act="profile"]'); if (x) x.click(); };   // Settings and More sit in the Profile sheet (option C, Dec 19)
    if ((st[0] === "tab" && st[1] === "more") || st[0] === "menu") pf();
    const e = st[0] === "tab" ? pick((st[1] === "more" ? '.pfs ' : '') + '[data-tab="' + st[1] + '"]') : st[0] === "menu" ? pick('.pfs [data-act="menu"]') : pick('[data-scr="' + st[1] + '"]');
    if (!e) return false; e.click(); return true; }, st);
  const links = () => p.evaluate(() => [...new Set([...document.querySelectorAll("[data-scr]")].filter(e => e.offsetParent || e.getClientRects().length).map(e => e.dataset.scr))]);
  const tabs = await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-tab]")].map(e => e.dataset.tab).concat("more"))]);
  const starts = tabs.map(t => [["tab", t]]).concat([[["tab", tabs[0] || "today"], ["menu"]]]);
  const seen = new Set(), queue = [];
  for (const st of starts){
    for (const x of st){ await step(p, x); await p.waitForTimeout(300); }
    await check(p, view + "/" + theme + "/" + st.map(x => x[1] || x[0]).join("/"));
    for (const s of await links()) queue.push(st.concat([["scr", s]]));
    await step(p, ["tab", tabs[0] || "today"]); await p.waitForTimeout(250);
  }
  for (let qi = 0; qi < queue.length && seen.size < 90; qi++){
    const path = queue[qi], s = path[path.length - 1][1]; if (seen.has(s)) continue; seen.add(s);
    await step(p, ["tab", tabs[0] || "today"]); await p.waitForTimeout(200);
    let ok = true; for (const x of path){ if (!(await step(p, x))){ ok = false; break; } await p.waitForTimeout(280); }
    if (!ok) continue;
    await p.waitForTimeout(250); await check(p, view + "/" + theme + "/" + path.map(x => x[1] || x[0]).join("/"));
    if (path.length < 5) for (const m of await links()) if (!seen.has(m)) queue.push(path.concat([["scr", m]]));
  }
  // then every screen the app names, opened directly
  for (const id of SCREEN_IDS){ if (seen.has(id)) continue;
    await step(p, ["tab", tabs[0] || "today"]); await p.waitForTimeout(200);
    const ok = await p.evaluate(id => { if (!window.__go) return false; try { window.__go(id); return true; } catch(e){ return false; } }, id); if (!ok) continue;
    seen.add(id); await p.waitForTimeout(400); await check(p, view + "/" + theme + "/" + id); }
  await ctx.close();
  return seen.size;
}

try {
  for (const view of Object.keys(VIEWS)) for (const theme of ["dark", "light"]){
    if (ONLY.length && !ONLY.includes(view)) continue;
    try { await setupFlows(view, theme); } catch(e){ crashes++; console.log("setup flows (" + view + ", " + theme + ") stopped: " + e.message.split("\n")[0]); }
    try { const n = await member(view, theme); if (VERBOSE) console.log(view + " " + theme + ": " + n + " screens"); } catch(e){ crashes++; console.log("member screens (" + view + ", " + theme + ") stopped: " + e.message.split("\n")[0]); }
  }
} finally { await b.close(); srv.close(); }
const list = [...hits.values()].sort((a, b) => a.kind.localeCompare(b.kind) || b.where.size - a.where.size);
for (const h of list) console.log("FAIL " + h.kind.padEnd(10) + " " + h.what + " · " + h.at + ' · "' + h.text + '" · ' + (VERBOSE && h.dbg ? "[" + h.dbg + "] " : "") + h.where.size + " screen(s), e.g. " + [...h.where][0] + (VERBOSE ? "\n      " + [...h.where].join("\n      ") : ""));
console.log(screens + " screens checked" + (crashes ? ", " + crashes + " walk(s) stopped early" : ""));
console.log(list.length ? list.length + " text-fit problem(s)" : "text fits: all checks pass");
process.exit(list.length || crashes ? 1 : 0);
