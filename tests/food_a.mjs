// Food tab redesign (Version A) tests with mocked API:
//   - training day, rest day, no meals, over target, food off
//   - photo, text, barcode, recovery "Log it", and meal edit/delete paths open and save via the logging sheet
//   - field menu opens the AI coach
//   - haptics: "success" when a meal is added, "light" on day taps
//   - dark and light at 320, 393 and 430 widths (no horizontal overflow, no clipped controls, clear of input/tab bars)
// Run: node tests/food_a.mjs  (SHOTS=previews/food-a/shots saves 393px dark/light screenshots)
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "package.json"));
const {chromium} = require("playwright");

let fails = 0;
const ok = (cond, msg, extra) => {
  if (cond) console.log("ok   " + msg);
  else { fails++; console.log("FAIL " + msg + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); }
};

const TYPES = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[path.extname(f)] || "application/octet-stream"});
  fs.createReadStream(f).pipe(r);
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(ROOT, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

// Fixed clock: Monday Dec 21, 2026 12:00 PM ET (17:00 UTC)
const NOW = "2026-12-21T17:00:00Z";
const TODAY = "2026-12-21"; // Monday (dow = 0)
const TUE = "2026-12-22";   // Tuesday (rest day when days = [0, 2, 4, 6])
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(path.join(ROOT, SHOTS), {recursive: true});

const BASE_PROFILE = {
  name: "Alex", goal: "half", start: "2026-12-07", built: "2026-12-07", raceDate: "2027-03-14",
  goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880,
  days: [0, 2, 4, 6], longDay: 6, lifts: 0, liftDays: [], liftExp: "Some",
  weight: 168, heightIn: 69, age: 31, sex: "f", pv: 3, peak: 40
};
const TEMPO_ACT = [{id: "a1", date: TODAY, type: "run", name: "Tempo run", mi: 6, minutes: 48, avg_hr: 162, cal: 480, source: "garmin"}];
const SAMPLE_MEALS = [
  {id: "f1", date: TODAY, meal: "Breakfast", name: "Oats, banana, coffee", cal: 540, protein: 24, carbs: 86, fat: 11},
  {id: "f2", date: TODAY, meal: "Lunch", name: "Chicken rice bowl", cal: 720, protein: 52, carbs: 78, fat: 18}
];

const EAN = "4006381333931";
const barcodePng = p => p.evaluate(code => {
  const L = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"],
    G = L.map(x => [...x].map(b => b === "0" ? "1" : "0").reverse().join("")),
    R = L.map(x => [...x].map(b => b === "0" ? "1" : "0").join("")),
    PAR = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
  const d = [...code].map(Number);
  let bits = "101";
  for (let i = 1; i <= 6; i++) bits += (PAR[d[0]][i - 1] === "L" ? L : G)[d[i]];
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += R[d[i]];
  bits += "101";
  const m = 4, q = 12 * m, c = document.createElement("canvas");
  c.width = bits.length * m + 2 * q; c.height = 260;
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "#000";
  [...bits].forEach((b, i) => { if (b === "1") x.fillRect(q + i * m, 30, m, 200); });
  return c.toDataURL("image/png").split(",")[1];
}, EAN).then(b => ({name: "barcode.png", mimeType: "image/png", buffer: Buffer.from(b, "base64")}));

const plateJpg = p => p.evaluate(() => {
  const c = document.createElement("canvas"); c.width = c.height = 400;
  const x = c.getContext("2d");
  x.fillStyle = "#e9e2d0"; x.fillRect(0, 0, 400, 400);
  x.fillStyle = "#fff"; x.beginPath(); x.arc(200, 200, 160, 0, 7); x.fill();
  x.fillStyle = "#c58b3a"; x.fillRect(130, 150, 140, 90);
  return c.toDataURL("image/jpeg").split(",")[1];
}).then(b => ({name: "plate.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b, "base64")}));

const b = await chromium.launch();
const pageErrs = [];

async function openFood({width = 393, height = 852, theme = "dark", food = SAMPLE_MEALS, acts = TEMPO_ACT, profile = BASE_PROFILE, showFood = true, analyzeItems = null, ios = true} = {}){
  const ctx = await b.newContext({viewport: {width, height}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(NOW));
  const state = {posts: [], deletes: [], analyzes: 0};
  await ctx.addInitScript(([th, native]) => {
    try {
      localStorage.setItem("hp-token", "test");
      localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-new", "9999");
      localStorage.setItem("hy-nask", String(Date.now()));
      localStorage.setItem("hy-theme", th);
      localStorage.setItem("hy-food-ai-consent", "1");
      localStorage.setItem("hy-actpop", '["a1"]');
    } catch(e){}
    window.__haptics = [];
    if (native){
      window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => "ios",
        Plugins: {
          Haptics: {
            impact: async o => { window.__haptics.push({type: "impact", style: o && o.style}); },
            notification: async o => { window.__haptics.push({type: "notification", kind: o && o.type}); }
          },
          StatusBar: {setStyle: async () => {}},
          Keyboard: {setStyle: async () => {}},
          MilesetAppearance: {set: async () => {}}
        }
      };
    }
  }, [theme, ios]);
  const p = await ctx.newPage();
  p.on("pageerror", e => pageErrs.push(`${theme}/${width}: ${e.message}`));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/world\.openfoodfacts\.org/, r => r.fulfill({
    json: {status: 1, product: {product_name: "Greek Yogurt", brands: "Fage", serving_size: "170 g", nutriments: {"energy-kcal_serving": 100, proteins_serving: 18, carbohydrates_serving: 6, fat_serving: 0}}}
  }));
  let nid = 10;
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|workers\.dev|api\.milesetapp\.com/, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me"){
      return r.fulfill({json: {
        user: {id: "u1", name: "Alex Runner", email: "alex@example.com", terms_at: "2026-11-01T10:00:00Z", created: "2026-11-15T10:00:00Z"},
        profile, activities: acts, done: [], food,
        features: {ask: true, ready2: true}, coach: true,
        ai: {on: true, asked: true, needs: false, available: true},
        strava: {available: false, connected: false}, garmin: {available: true, connected: true},
        push: {key: "", devices: 0},
        settings: {tz: "America/New_York", run_time: "17:30", show_food: showFood}
      }});
    }
    if (u.pathname === "/api/food/analyze"){
      state.analyzes++;
      const items = analyzeItems || [{name: "Salmon rice bowl", amount: "1 bowl", cal: 680, protein: 42, carbs: 68, fat: 22}];
      return r.fulfill({json: {items, note: ""}});
    }
    if (u.pathname === "/api/food" && m === "POST"){
      const j = JSON.parse(r.request().postData() || "{}");
      state.posts.push(j);
      return r.fulfill({json: {items: (j.items || []).map(x => ({...x, id: "f" + (++nid), meal: j.meal, date: j.date}))}});
    }
    if (u.pathname.startsWith("/api/food/") && m === "DELETE"){
      state.deletes.push(u.pathname.split("/").pop());
      return r.fulfill({json: {ok: true}});
    }
    return r.fulfill({json: {ok: true}});
  });
  await p.goto(ORIGIN + "/index.html#food");
  await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  await p.waitForSelector("#splash", {state: "hidden", timeout: 15000}).catch(() => {});
  await p.evaluate(() => document.fonts && document.fonts.ready);
  await p.waitForTimeout(400);
  return {p, ctx, state};
}

try {
  // 1. Training day (Monday Dec 21) + Week strip + Around your run + Meals + Input row
  {
    const {p, ctx, state} = await openFood({theme: "dark"});
    const info = await p.evaluate(() => {
      const dateTxt = document.querySelector(".fda-date")?.textContent?.trim();
      const ttlTxt = document.querySelector(".fda-ttl")?.textContent?.trim();
      const pfBtn = document.querySelector('header.top [data-act="profile"]');
      const days = [...document.querySelectorAll(".fda-day")].map(el => ({
        lbl: el.querySelector("span")?.textContent, num: el.querySelector(".fda-num")?.textContent,
        today: el.classList.contains("is-today"), bg: getComputedStyle(el.querySelector(".fda-num")).backgroundColor,
        fg: getComputedStyle(el.querySelector(".fda-num")).color
      }));
      const hero = document.querySelector(".fda-hero");
      const kicker = document.querySelector(".fda-kicker")?.textContent?.trim();
      const calNum = document.querySelector(".fda-calnum")?.textContent?.trim();
      const calSub = document.querySelector(".fda-calsub")?.textContent?.trim();
      const note = document.querySelector(".fda-note")?.textContent?.trim();
      const macros = [...document.querySelectorAll(".fda-mac")].map(m => ({
        lbl: m.querySelector(".fda-mac-lbl")?.textContent,
        val: m.querySelector(".fda-mac-val")?.textContent,
        fillBg: getComputedStyle(m.querySelector(".fda-fill")).backgroundColor
      }));
      const around = document.querySelector(".fda-around");
      const aroundTxt = around ? around.innerText : "";
      const meals = [...document.querySelectorAll(".fda-meal-row")].map(r => r.innerText.replace(/\s+/g, " ").trim());
      const bar = document.getElementById("fda-bar");
      const ask = document.getElementById("askbar");
      return {dateTxt, ttlTxt, hasPf: !!pfBtn, days, heroBg: hero ? getComputedStyle(hero).backgroundImage : "", kicker, calNum, calSub, note, macros, aroundTxt, meals, barHidden: bar?.hidden, askHidden: ask?.hidden};
    });
    ok(info.dateTxt === "Monday, Dec 21" && info.ttlTxt === "Food" && info.hasPf, "Training day header shows Monday, Dec 21, Food, and profile button", info);
    ok(info.days.length === 7 && info.days.map(d => d.lbl).join("") === "MTWTFSS", "Week strip shows M to S labels", info.days.map(d => d.lbl));
    ok(info.days[0].today && /255,\s*77,\s*94/.test(info.days[0].bg) && /255,\s*255,\s*255/.test(info.days[0].fg), "Today is a red filled circle with white text", info.days[0]);
    ok(!info.days[1].today && /rgba?\(0,\s*0,\s*0,\s*0\)/.test(info.days[1].bg), "Other unselected days are plain", info.days[1]);
    ok(/gradient/i.test(info.heroBg) && /^FUEL FOR TODAY'S /.test(info.kicker || ""), "Hero card has gradient and red uppercase training kicker", {kicker: info.kicker});
    ok(/^\d[\d,]*$/.test(info.calNum || "") && /cal left of \d/.test(info.calSub || ""), "Hero card shows cal left of target", {calNum: info.calNum, calSub: info.calSub});
    ok(/adds \d[\d,]* cal/.test(info.note || ""), "Hero card shows training adds calories note", info.note);
    ok(info.macros.length === 3 && /255,\s*77,\s*94/.test(info.macros[0].fillBg) && /246,\s*242,\s*235/.test(info.macros[1].fillBg) && /185,\s*179,\s*170/.test(info.macros[2].fillBg), "Macro bars use red, Bone, Stone", info.macros);
    ok(/Around your run/.test(info.aroundTxt) && /5:30 PM/.test(info.aroundTxt) && /2–3 h before/.test(info.aroundTxt) && /Carbs you know, about 60 g/.test(info.aroundTxt) && /Within 1 h after/.test(info.aroundTxt) && /30 g protein \+ 60 g carbs/.test(info.aroundTxt) && /Log it/.test(info.aroundTxt), "Around your run card shows run time, pre-run carbs, and recovery meal with Log it", info.aroundTxt);
    ok(info.meals.some(m => /Breakfast.*Oats, banana, coffee.*540/.test(m)) && info.meals.some(m => /Lunch.*Chicken rice bowl.*720/.test(m)) && info.meals.some(m => /Dinner.*Add/.test(m)), "Meals card shows Breakfast, Lunch, and Dinner + Add", info.meals);
    ok(info.barHidden === false && info.askHidden === true, "Input row replaces coach bar on Food tab", {barHidden: info.barHidden, askHidden: info.askHidden});

    // Day tap -> rest day (Tuesday Dec 22) + light haptic
    await p.click('.fda-day[data-date="' + TUE + '"]');
    await p.waitForTimeout(250);
    const tue = await p.evaluate(() => ({
      dateTxt: document.querySelector(".fda-date")?.textContent?.trim(),
      kicker: document.querySelector(".fda-kicker")?.textContent?.trim(),
      around: !!document.querySelector(".fda-around"),
      note: document.querySelector(".fda-note")?.textContent || "",
      haptics: window.__haptics.slice()
    }));
    ok(tue.dateTxt === "Tuesday, Dec 22" && tue.kicker === "TUESDAY" && !tue.around && !tue.note, "Rest day hides Around your run and training note", tue);
    ok(tue.haptics.some(h => h.type === "impact" && h.style === "LIGHT"), "Day tap triggers light haptic", tue.haptics);

    // Back to Monday Dec 21, test "Log it" recovery meal pre-fill + save -> success haptic
    await p.click('.fda-day[data-date="' + TODAY + '"]');
    await p.waitForTimeout(200);
    await p.click('[data-act="fdarecover"]');
    await p.waitForSelector(".sheet.fadd.fda-sheet");
    const recSheet = await p.evaluate(() => ({
      cancel: document.querySelector(".fda-sh-cancel")?.textContent?.trim(),
      title: document.querySelector(".fda-sh-title")?.textContent?.trim(),
      add: document.querySelector(".fda-sh-add")?.textContent?.trim(),
      chip: document.querySelector(".fda-chip-rec")?.textContent?.trim(),
      name0: document.getElementById("est-name-0")?.value,
      cal0: document.getElementById("est-cal-0")?.value
    }));
    ok(recSheet.cancel === "Cancel" && recSheet.add === "Add" && recSheet.chip === "✓ Covers your recovery meal" && recSheet.name0 === "Recovery meal" && recSheet.cal0 === "360", "Log it opens pre-filled recovery sheet with green chip", recSheet);
    await p.click(".fda-sh-add");
    await p.waitForTimeout(400);
    const afterSave = await p.evaluate(() => ({sheet: !!document.querySelector(".sheet.fadd"), haptics: window.__haptics.slice()}));
    ok(!afterSave.sheet && state.posts.length === 1 && afterSave.haptics.some(h => h.type === "notification" && h.kind === "SUCCESS"), "Adding meal saves and triggers success haptic", {posts: state.posts.length, haptics: afterSave.haptics});

    // Tapping a logged meal opens it to edit & delete
    await p.click('[data-act="fdaedit"][data-meal="Breakfast"]');
    await p.waitForSelector(".sheet.fadd.fda-sheet");
    await p.fill("#est-cal-0", "580");
    await p.click(".fda-sh-add");
    await p.waitForTimeout(400);
    ok(state.deletes.includes("f1") && state.posts.some(x => x.meal === "Breakfast" && x.items[0].cal === 580), "Editing a meal deletes old row and saves updated meal", {deletes: state.deletes, posts: state.posts});

    // Field menu reaches Coach
    await p.click('[data-act="fdamenu"]');
    await p.waitForSelector(".sheet.fda-menu");
    await p.click('[data-act="fdaaskcoach"]');
    await p.waitForSelector(".sheet.asks");
    ok(await p.isVisible(".sheet.asks"), "Coach is reachable from the input field's menu");
    await p.click('[data-act="askclose"]');
    await p.waitForTimeout(300);
    await ctx.close();
  }

  // 2. Photo, Text, Barcode paths + recovery chip negative case + no-meals + over-target
  {
    const {p, ctx} = await openFood({
      theme: "dark", food: [], acts: TEMPO_ACT, ios: false,
      analyzeItems: [{name: "Toast and egg", amount: "2 slices", cal: 290, protein: 12, carbs: 28, fat: 14}]
    });
    const noMealsCal = await p.innerText(".fda-calnum");
    ok(/\d/.test(noMealsCal) && (await p.locator(".fda-meal-add").count()) === 4, "No meals state shows + Add on meal rows and full calories left", noMealsCal);

    // Text path (below recovery threshold -> no green chip)
    await p.fill("#fda-q", "Toast and egg");
    await p.press("#fda-q", "Enter");
    await p.waitForSelector(".sheet.fadd.fda-sheet");
    const txtSheet = await p.evaluate(() => ({
      title: document.querySelector(".fda-sh-title")?.textContent?.trim(),
      chip: !!document.querySelector(".fda-chip-rec"),
      sub: document.querySelector(".fda-sh-sub")?.textContent?.trim(),
      proColor: getComputedStyle(document.querySelector(".fda-tile-pro .fda-tile-v")).color
    }));
    ok(txtSheet.title === "From your meal" && !txtSheet.chip && /tap any line to fix it/.test(txtSheet.sub || "") && /255,\s*77,\s*94/.test(txtSheet.proColor), "Text path opens logging sheet without recovery chip when under 30P/60C", txtSheet);
    await p.click(".fda-sh-cancel");
    await p.waitForTimeout(350);

    // Photo path
    await p.setInputFiles("#fda-photo-in", await plateJpg(p));
    await p.waitForSelector(".sheet.fadd.fda-sheet .fda-sh-photo img", {timeout: 10000});
    await p.waitForTimeout(400);
    const photoTitle = await p.innerText(".fda-sh-title");
    ok(photoTitle === "From your photo", "Photo path opens logging sheet with photo and From your photo title", photoTitle);
    if (SHOTS) await p.screenshot({path: path.join(ROOT, SHOTS, "food-a-sheet-dark.png")});
    await p.click(".fda-sh-cancel");
    await p.waitForTimeout(350);

    // Barcode path
    await p.setInputFiles("#fda-bc-in", await barcodePng(p));
    await p.waitForSelector(".sheet.fadd.fda-sheet #est-name-0", {timeout: 15000});
    const bcSheet = await p.evaluate(() => ({
      title: document.querySelector(".fda-sh-title")?.textContent?.trim(),
      name: document.getElementById("est-name-0")?.value
    }));
    ok(bcSheet.title === "From barcode" && /Greek Yogurt/.test(bcSheet.name || ""), "Barcode path opens logging sheet with Open Food Facts product", bcSheet);
    await p.click(".fda-sh-cancel");
    await ctx.close();
  }

  // 3. Over target (neutral grey note, NO red over warning) + Rest day direct
  {
    const bigFood = [{id: "fo1", date: TODAY, meal: "Dinner", name: "Pasta feast", cal: 3600, protein: 110, carbs: 420, fat: 120}];
    const restProfile = {...BASE_PROFILE, days: [1, 3, 5, 6]}; // Monday is rest
    const {p, ctx} = await openFood({theme: "dark", food: bigFood, acts: [], profile: restProfile});
    const over = await p.evaluate(() => {
      const hero = document.querySelector(".fda-hero"), txt = hero ? hero.innerText : "";
      const notes = [...document.querySelectorAll(".fda-note")].map(e => ({txt: e.textContent, color: getComputedStyle(e).color}));
      const calCol = getComputedStyle(document.querySelector(".fda-calnum")).color;
      return {kicker: document.querySelector(".fda-kicker")?.textContent, around: !!document.querySelector(".fda-around"), txt, notes, calCol};
    });
    ok(over.kicker === "TODAY" && !over.around, "Rest day shows TODAY and hides Around your run", over);
    ok(/above your .* target/.test(over.txt) && !/\bover\b/i.test(over.txt) && !/255,\s*77,\s*94/.test(over.calCol) && over.notes.every(n => !/255,\s*77,\s*94/.test(n.color)), "Over target shows neutral grey note with no red over warning", over);
    await ctx.close();
  }

  // 4. Food off in Settings respected everywhere
  {
    const {p, ctx} = await openFood({theme: "dark", showFood: false});
    const off = await p.evaluate(() => ({
      foodTabHidden: !!document.querySelector('#tabbar [data-tab="food"]')?.hidden,
      fdaBarHidden: !!document.getElementById("fda-bar")?.hidden,
      hasHero: !!document.querySelector(".fda-hero"),
      hasAround: !!document.querySelector(".fda-around")
    }));
    ok(off.foodTabHidden && off.fdaBarHidden && !off.hasHero && !off.hasAround, "Food off hides Food tab, input bar, hero and around-your-run", off);
    await ctx.close();
  }

  // 5. Responsive layout & theme checks: Dark and Light at 320, 393, 430 widths
  for (const theme of ["dark", "light"]){
    for (const width of [320, 393, 430]){
      const {p, ctx} = await openFood({width, height: width === 320 ? 568 : 852, theme});
      const m = await p.evaluate(() => {
        const W = innerWidth;
        const vis = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden"; };
        const badSides = [];
        for (const el of document.querySelectorAll(".fda-wrap *, #fda-bar, #fda-bar *")){
          if (!vis(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.right > W + 1 || r.left < -1) badSides.push(el.className + " " + Math.round(r.left) + ".." + Math.round(r.right));
        }
        const bar = document.getElementById("fda-bar").getBoundingClientRect();
        const meals = document.querySelector(".fda-meals").getBoundingClientRect();
        const wrap = document.querySelector(".fda-wrap").getBoundingClientRect();
        return {scrollW: document.documentElement.scrollWidth, W, badSides, clearOfBar: wrap.bottom >= bar.top ? true : meals.bottom < bar.top - 4, mealsBottom: Math.round(meals.bottom), barTop: Math.round(bar.top)};
      });
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await p.waitForTimeout(80);
      const m2 = await p.evaluate(() => {
        const bar = document.getElementById("fda-bar").getBoundingClientRect();
        const meals = document.querySelector(".fda-meals").getBoundingClientRect();
        return {mealsBottom: Math.round(meals.bottom), barTop: Math.round(bar.top)};
      });
      ok(m.scrollW <= width + 1 && !m.badSides.length && m2.mealsBottom <= m2.barTop + 2, `${theme} ${width}px: no horizontal overflow and clears input bar`, {...m, ...m2});
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.waitForTimeout(60);
      if (SHOTS && width === 393) await p.screenshot({path: path.join(ROOT, SHOTS, `food-a-${theme}.png`)});
      // Open logging sheet in light 393 for light screenshot too
      if (SHOTS && width === 393 && theme === "light"){
        await p.click('[data-act="fdarecover"]');
        await p.waitForSelector(".sheet.fadd.fda-sheet");
        await p.waitForTimeout(300);
        await p.screenshot({path: path.join(ROOT, SHOTS, "food-a-sheet-light.png")});
      }
      await ctx.close();
    }
  }
} finally {
  await b.close();
  srv.close();
}

ok(!pageErrs.length, "no page errors", pageErrs);
console.log(fails ? `${fails} food_a check(s) failed` : "food_a: all checks pass");
process.exit(fails ? 1 : 0);
