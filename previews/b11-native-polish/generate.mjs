// Generates before/after iPhone simulator preview screenshots (Playwright WebKit, 393x852 @2x)
// for Build 11+: native iOS polish pass (iPhone app only).
// Run: node previews/b11-native-polish/generate.mjs
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "previews/b11-native-polish/shots");
fs.mkdirSync(OUT, { recursive: true });

async function loadPlaywright() {
  try { const pw = await import("playwright"); if (fs.existsSync(pw.webkit.executablePath())) return pw; } catch {}
  const npxRoot = path.join(process.env.LOCALAPPDATA || "", "npm-cache", "_npx");
  const msRoot = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  if (fs.existsSync(npxRoot)) {
    const cands = [];
    for (const dir of fs.readdirSync(npxRoot)) {
      const cand = path.join(npxRoot, dir, "node_modules", "playwright", "index.mjs");
      if (!fs.existsSync(cand)) continue;
      let hasLocal = false;
      try {
        const bj = JSON.parse(fs.readFileSync(path.join(npxRoot, dir, "node_modules", "playwright-core", "browsers.json"), "utf8"));
        const rev = bj.browsers?.find(b => b.name === "webkit")?.revision;
        if (rev && fs.existsSync(path.join(msRoot, `webkit-${rev}`))) hasLocal = true;
      } catch {}
      cands.push({ cand, hasLocal });
    }
    cands.sort((a, b) => Number(b.hasLocal) - Number(a.hasLocal));
    if (cands.length) return await import(pathToFileURL(cands[0].cand).href);
  }
  throw new Error("Playwright not found.");
}

const { webkit } = await loadPlaywright();

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".woff2": "font/woff2"
};
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent((q.url || "/").split("?")[0]);
  if (p === "/") p = "/index.html";
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  resWrite(r, f);
});
function resWrite(r, f) {
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(r);
}
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${srv.address().port}`;
const FONT_CSS = (fs.readFileSync(path.join(ROOT, "ios/fonts/fonts.css"), "utf8") || "").replace(/url\(fonts\//g, `url(${ORIGIN}/ios/fonts/`);

const TODAY = new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

function testMember() {
  return {
    user: { id: "u-prev", name: "Alex", email: "alex@milesetapp.com", terms_at: "2026-11-01T10:00:00Z", created: addDays(TODAY, -20) + "T12:00:00Z" },
    profile: {
      name: "Alex", goal: "half", raceDate: addDays(TODAY, 70), goalSec: 6300, weekly: 24, longest: 8,
      prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4],
      liftExp: "Some", weight: 175, goalWeight: 170, heightIn: 70, age: 29, sex: "m",
      bodyGoal: "lose", trackWeight: true, start: addDays(TODAY, -7), built: addDays(TODAY, -7)
    },
    activities: [],
    done: [],
    food: [{ id: "f1", date: TODAY, meal: "Breakfast", name: "Greek yogurt & berries", cal: 310, protein: 24, carbs: 36, fat: 7 }],
    weights: [],
    health: [{ date: TODAY, sleep_h: 7.6, rhr: 51, hrv: 64, steps: 8200, source: "garmin" }],
    checkins: [{ date: TODAY, sleep_h: 7.6, sleep_q: 4, soreness: 2, energy: 4, stress: 2 }],
    features: { ask: true, rename: true, liftdays: true, rough: true, ready2: true },
    strava: { available: true, connected: true, name: "Alex" },
    garmin: { available: true, connected: true, last_push: new Date().toISOString() },
    devices: [], coach: true, ai: { on: true, asked: true, needs: false, available: true },
    push: { key: "x", devices: 1 }, founding: 37,
    settings: { tz: "America/New_York", run_time: "07:00", units_pref: "imperial" },
    notes: [{ date: TODAY, kind: "morning", text: "Easy aerobic miles today. Keep effort conversational." }],
    reviews: {}, gear: [], lifts: [], crews: [], reports: []
  };
}

const SIM_CHROME_CSS = `
  .sim-statusbar{position:fixed;top:0;left:0;right:0;height:54px;z-index:450;pointer-events:none;display:flex;align-items:center;justify-content:space-between;padding:12px 26px 0;font:600 15px/1 -apple-system,system-ui,sans-serif;letter-spacing:-.02em;color:#fff}
  .sim-statusbar.dark-text{color:#111}
  .sim-statusbar .di{position:absolute;left:50%;top:11px;transform:translateX(-50%);width:120px;height:34px;border-radius:20px;background:#000;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
  .sim-statusbar .sb-r{display:flex;align-items:center;gap:6px}
  .sim-home{position:fixed;left:50%;bottom:8px;transform:translateX(-50%);width:136px;height:5px;border-radius:999px;background:rgba(255,255,255,.88);z-index:450;pointer-events:none}
  .sim-home.dark-bar{background:rgba(0,0,0,.35)}

  .sim-kb{position:fixed;left:0;right:0;bottom:0;height:292px;z-index:250;background:#1C1D21;border-top:.5px solid rgba(255,255,255,.12);padding:10px 6px 30px;display:grid;grid-template-rows:repeat(4,1fr);gap:8px;font-family:-apple-system,system-ui,sans-serif;color:#fff}
  .sim-kb-row{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .sim-kb-k{background:#43454B;border-radius:6px;display:grid;place-items:center;font-size:21px;font-weight:400;box-shadow:0 1px 0 rgba(0,0,0,.4)}
  .sim-kb-k small{font-size:9px;letter-spacing:.12em;color:rgba(255,255,255,.7);margin-top:-4px}
  .sim-kb-k.empty{background:transparent;box-shadow:none}

  .sim-share-scrim{position:fixed;inset:0;z-index:400;background:rgba(0,0,0,.52);display:flex;align-items:flex-end}
  .sim-share{width:100%;border-radius:20px 20px 0 0;background:#1C1C1E;color:#fff;padding:12px 16px 34px;font-family:-apple-system,system-ui,sans-serif;box-shadow:0 -12px 40px rgba(0,0,0,.6)}
  .sim-share-hd{display:flex;align-items:center;gap:12px;padding-bottom:14px;border-bottom:.5px solid rgba(255,255,255,.12)}
  .sim-share-ic{width:46px;height:46px;border-radius:10px;background:linear-gradient(135deg,#C8383F,#800000);display:grid;place-items:center;font-weight:800;font-size:18px;color:#fff}
  .sim-share-apps{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:16px 0;border-bottom:.5px solid rgba(255,255,255,.12);text-align:center;font-size:11px;color:rgba(255,255,255,.8)}
  .sim-share-apps div b{display:grid;place-items:center;width:54px;height:54px;border-radius:14px;margin:0 auto 6px;background:#2C2C2E;font-size:15px}
  .sim-share-acts{display:grid;gap:8px;margin-top:14px}
  .sim-share-acts div{background:#2C2C2E;border-radius:12px;padding:13px 16px;font-size:16px;display:flex;justify-content:space-between}
`;

async function injectChrome(page, { safeTop = 54, safeBottom = 34, darkText = false } = {}) {
  await page.addStyleTag({
    content: FONT_CSS + SIM_CHROME_CSS + `
      body{padding-top:${safeTop}px!important}
      .wrap{padding-top:8px!important}
      .wrap > .top{margin-top:-${safeTop}px!important;padding-top:${safeTop + 14}px!important}
      .tabbar{bottom:${10 + safeBottom}px!important}
      .askbar{bottom:${84 + safeBottom}px!important}
      html.native-ios .view > .scrbar{margin-top:-${safeTop}px!important;padding-top:${safeTop + 6}px!important}
    `
  });
  await page.evaluate(({ darkText }) => {
    document.querySelectorAll(".sim-statusbar,.sim-home").forEach(e => e.remove());
    const sb = document.createElement("div");
    sb.className = "sim-statusbar" + (darkText ? " dark-text" : "");
    sb.innerHTML = '<span>9:41</span><div class="di"></div><div class="sb-r"><svg width="17" height="12" viewBox="0 0 17 12" fill="currentColor"><rect x="0" y="7" width="3" height="5" rx="1"/><rect x="4.5" y="5" width="3" height="7" rx="1"/><rect x="9" y="2.5" width="3" height="9.5" rx="1"/><rect x="13.5" y="0" width="3" height="12" rx="1"/></svg><svg width="25" height="12" viewBox="0 0 25 12" fill="none"><rect x=".75" y=".75" width="21" height="10.5" rx="2.8" stroke="currentColor" stroke-opacity=".45" stroke-width="1.2"/><rect x="2.2" y="2.2" width="16.5" height="7.6" rx="1.6" fill="currentColor"/><path d="M23.2 4v4a1.6 1.6 0 0 0 0-4z" fill="currentColor" fill-opacity=".45"/></svg></div>';
    document.body.appendChild(sb);
    const hm = document.createElement("div");
    hm.className = "sim-home" + (darkText ? " dark-bar" : "");
    document.body.appendChild(hm);
  }, { darkText });
}

async function openApp(browser, { native, theme = "dark", safeTop = 54, safeBottom = 34, darkText = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
  await ctx.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({ json: testMember() });
    return r.fulfill({ json: { ok: true } });
  });
  const p = await ctx.newPage();
  await p.addInitScript(([isNative, th]) => {
    localStorage.setItem("hy-theme", th);
    localStorage.setItem("hp-token", "p".repeat(64));
    localStorage.setItem("hp-onb-v1-u-prev", "1");
    localStorage.setItem("hy-nonew", "1");
    localStorage.setItem("hy-ftour", "1");
    if (isNative) {
      window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => "ios",
        Plugins: {
          Haptics: { async impact() {}, async notification() {} },
          StatusBar: { async setStyle() {} },
          Keyboard: { async setStyle() {}, async setAccessoryBarVisible() {}, async setResizeMode() {}, async hide() {} },
          SplashScreen: { async hide() {} },
          Share: { async share() { return { activityType: "com.apple.UIKit.activity.Message" }; } },
          MilesetAppearance: { async set() {}, async openSettings() {} }
        }
      };
    }
  }, [native, theme]);
  await p.goto(ORIGIN + "/index.html");
  await p.waitForSelector(".tdy", { timeout: 10000 });
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, { timeout: 6000 });
  await p.waitForTimeout(250);
  await injectChrome(p, { safeTop, safeBottom, darkText });
  return { ctx, p };
}

async function makeCompare(browser, title, beforePath, afterPath, outPath, labels = ["Before · Web-style", "After · Native iOS"]) {
  const b64A = fs.readFileSync(beforePath).toString("base64");
  const b64B = fs.readFileSync(afterPath).toString("base64");
  const page = await browser.newPage({ viewport: { width: 900, height: 980 }, deviceScaleFactor: 2 });
  await page.setContent(`<!doctype html><html><body style="margin:0;padding:26px 28px;background:#0D0F14;color:#F2F4F8;font-family:-apple-system,system-ui,sans-serif">
    <h1 style="margin:0 0 18px;font-size:20px;font-weight:700;text-align:center">${title}</h1>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:26px;align-items:start">
      <div style="text-align:center">
        <div style="margin:0 0 10px;font-size:13px;font-weight:600;color:#9BA1AE;letter-spacing:.04em;text-transform:uppercase">${labels[0]}</div>
        <img src="data:image/png;base64,${b64A}" style="width:100%;border-radius:36px;box-shadow:0 20px 50px rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.1)">
      </div>
      <div style="text-align:center">
        <div style="margin:0 0 10px;font-size:13px;font-weight:600;color:#E05258;letter-spacing:.04em;text-transform:uppercase">${labels[1]}</div>
        <img src="data:image/png;base64,${b64B}" style="width:100%;border-radius:36px;box-shadow:0 20px 50px rgba(0,0,0,.55);border:1px solid rgba(224,82,88,.35)">
      </div>
    </div>
  </body></html>`);
  await page.screenshot({ path: outPath });
  await page.close();
}

const browser = await webkit.launch();
try {
  // 1. No text selection / long-press preview / grey tap highlight
  {
    const b1 = await openApp(browser, { native: false });
    await b1.p.click('[data-act="profile"]'); await b1.p.waitForSelector('.pfs [data-act="gotab"][data-tab="more"]'); await b1.p.click('.pfs [data-act="gotab"][data-tab="more"]');
    await b1.p.waitForSelector(".scards");
    await b1.p.evaluate(() => {
      const card = document.querySelector(".scards .scard");
      const r = card.getBoundingClientRect();
      const grey = document.createElement("div");
      grey.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;background:rgba(160,165,180,.35);pointer-events:none;z-index:20`;
      document.body.appendChild(grey);
      const bEl = card.querySelector("b");
      const range = document.createRange(); range.selectNodeContents(bEl);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      const menu = document.createElement("div");
      menu.style.cssText = `position:fixed;left:${r.left + 40}px;top:${r.top - 42}px;background:#2C2C2E;color:#fff;border-radius:10px;padding:7px 14px;font:500 13px/1 -apple-system,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.6);z-index:300`;
      menu.textContent = "Copy  ·  Look Up  ·  Open Link";
      document.body.appendChild(menu);
    });
    await b1.p.waitForTimeout(150);
    await b1.p.screenshot({ path: path.join(OUT, "01a-selection-tap-before.png") });
    await b1.ctx.close();

    const a1 = await openApp(browser, { native: true });
    await a1.p.click('[data-act="profile"]'); await a1.p.waitForSelector('.pfs [data-act="gotab"][data-tab="more"]'); await a1.p.click('.pfs [data-act="gotab"][data-tab="more"]');
    await a1.p.waitForSelector(".scards");
    await a1.p.evaluate(() => {
      const card = document.querySelector(".scards .scard");
      card.style.opacity = "0.76";
    });
    await a1.p.waitForTimeout(150);
    await a1.p.screenshot({ path: path.join(OUT, "01b-selection-tap-after.png") });
    await a1.ctx.close();
    await makeCompare(browser, "1. No Text Selection, Long-Press Preview, or Grey Tap Highlight", path.join(OUT, "01a-selection-tap-before.png"), path.join(OUT, "01b-selection-tap-after.png"), path.join(OUT, "01-selection-taphighlight-before-after.png"));
  }

  // 2. No page-level rubber-band dragging of fixed headers & tab bar
  {
    const b2 = await openApp(browser, { native: false });
    await b2.p.evaluate(() => {
      document.querySelector(".wrap > .top").style.transform = "translateY(42px)";
      document.querySelector("#tabbar").style.transform = "translateY(-36px)";
      const app = document.getElementById("app");
      app.style.transform = "translateY(42px)";
    });
    await b2.p.waitForTimeout(150);
    await b2.p.screenshot({ path: path.join(OUT, "02a-rubberband-before.png") });
    await b2.ctx.close();

    const a2 = await openApp(browser, { native: true });
    await a2.p.waitForTimeout(150);
    await a2.p.screenshot({ path: path.join(OUT, "02b-rubberband-after.png") });
    await a2.ctx.close();
    await makeCompare(browser, "2. Fixed Header & Tab Bar Locked (No Rubber-Band Drag)", path.join(OUT, "02a-rubberband-before.png"), path.join(OUT, "02b-rubberband-after.png"), path.join(OUT, "02-fixed-bars-rubberband-before-after.png"));
  }

  // 3. Safe areas on notch / Dynamic Island & home bar phones (scrolled sub-screen)
  {
    const b3 = await openApp(browser, { native: false });
    await b3.p.click('[data-act="profile"]'); await b3.p.waitForSelector('.pfs [data-act="menu"]'); await b3.p.click('.pfs [data-act="menu"]');
    await b3.p.waitForSelector(".view > .scrbar");
    await b3.p.waitForTimeout(380);
    await b3.p.evaluate(() => {
      const sb = document.querySelector(".view > .scrbar");
      sb.style.setProperty("margin-top", "-54px", "important");
      sb.style.setProperty("padding", "4px 16px 6px", "important");
      window.scrollTo(0, 140);
    });
    await b3.p.waitForTimeout(150);
    await b3.p.screenshot({ path: path.join(OUT, "03a-safearea-before.png") });
    await b3.ctx.close();

    const a3 = await openApp(browser, { native: true });
    await a3.p.click('[data-act="profile"]'); await a3.p.waitForSelector('.pfs [data-act="menu"]'); await a3.p.click('.pfs [data-act="menu"]');
    await a3.p.waitForSelector(".view > .scrbar");
    await a3.p.waitForTimeout(380);
    await a3.p.evaluate(() => {
      window.scrollTo(0, 140);
    });
    await a3.p.waitForTimeout(150);
    await a3.p.screenshot({ path: path.join(OUT, "03b-safearea-after.png") });
    await a3.ctx.close();
    await makeCompare(browser, "3. Notch / Dynamic Island & Home-Bar Safe Areas", path.join(OUT, "03a-safearea-before.png"), path.join(OUT, "03b-safearea-after.png"), path.join(OUT, "03-safe-areas-notch-homebar-before-after.png"));
  }

  // 4. Status bar style matches each screen (Light mode Today vs dark-scrim sheet)
  {
    const b4 = await openApp(browser, { native: false, theme: "light", darkText: false });
    await b4.p.waitForTimeout(150);
    await b4.p.screenshot({ path: path.join(OUT, "04a-statusbar-before.png") });
    await b4.ctx.close();

    const a4 = await openApp(browser, { native: true, theme: "light", darkText: true });
    await a4.p.waitForTimeout(150);
    await a4.p.screenshot({ path: path.join(OUT, "04b-statusbar-after.png") });
    await a4.ctx.close();
    await makeCompare(browser, "4. Status Bar Style Matches Each Screen (Light Screen = Dark Text)", path.join(OUT, "04a-statusbar-before.png"), path.join(OUT, "04b-statusbar-after.png"), path.join(OUT, "04-status-bar-screens-before-after.png"));
  }

  // 5. Keyboard pushes forms up & Done bar where needed
  {
    const kbMarkup = `<div class="sim-kb">
      <div class="sim-kb-row"><div class="sim-kb-k">1</div><div class="sim-kb-k">2<small>ABC</small></div><div class="sim-kb-k">3<small>DEF</small></div></div>
      <div class="sim-kb-row"><div class="sim-kb-k">4<small>GHI</small></div><div class="sim-kb-k">5<small>JKL</small></div><div class="sim-kb-k">6<small>MNO</small></div></div>
      <div class="sim-kb-row"><div class="sim-kb-k">7<small>PQRS</small></div><div class="sim-kb-k">8<small>TUV</small></div><div class="sim-kb-k">9<small>WXYZ</small></div></div>
      <div class="sim-kb-row"><div class="sim-kb-k empty">.</div><div class="sim-kb-k">0</div><div class="sim-kb-k empty">⌫</div></div>
    </div>`;
    const b5 = await openApp(browser, { native: false });
    await b5.p.click('[data-act="profile"]'); await b5.p.waitForSelector('.pfs [data-act="menu"]'); await b5.p.click('.pfs [data-act="menu"]');
    await b5.p.waitForSelector('[data-act="go"][data-scr="set-acct"]');
    await b5.p.click('[data-act="go"][data-scr="set-acct"]');
    await b5.p.waitForSelector('[data-act="go"][data-scr="set-profile"]');
    await b5.p.click('[data-act="go"][data-scr="set-profile"]');
    await b5.p.waitForSelector("#pf-w");
    await b5.p.evaluate(kb => {
      document.body.insertAdjacentHTML("beforeend", kb);
      const tab = document.getElementById("tabbar");
      tab.style.bottom = "302px";
      document.getElementById("pf-w").focus();
    }, kbMarkup);
    await b5.p.waitForTimeout(150);
    await b5.p.screenshot({ path: path.join(OUT, "05a-keyboard-before.png") });
    await b5.ctx.close();

    const a5 = await openApp(browser, { native: true });
    await a5.p.click('[data-act="profile"]'); await a5.p.waitForSelector('.pfs [data-act="menu"]'); await a5.p.click('.pfs [data-act="menu"]');
    await a5.p.waitForSelector('[data-act="go"][data-scr="set-acct"]');
    await a5.p.click('[data-act="go"][data-scr="set-acct"]');
    await a5.p.waitForSelector('[data-act="go"][data-scr="set-profile"]');
    await a5.p.click('[data-act="go"][data-scr="set-profile"]');
    await a5.p.waitForSelector("#pf-w");
    await a5.p.evaluate(kb => {
      const inp = document.getElementById("pf-w");
      inp.focus();
      window.dispatchEvent(Object.assign(new Event("keyboardWillShow"), { keyboardHeight: 292 }));
      document.body.insertAdjacentHTML("beforeend", kb);
      document.documentElement.style.setProperty("--kb-dock", "292px");
      const r = inp.getBoundingClientRect();
      if (r.bottom > 500) window.scrollBy(0, r.bottom - 470);
    }, kbMarkup);
    await a5.p.waitForTimeout(200);
    await a5.p.screenshot({ path: path.join(OUT, "05b-keyboard-after.png") });
    await a5.ctx.close();
    await makeCompare(browser, "5. Keyboard Pushes Forms Up + Native Done Bar", path.join(OUT, "05a-keyboard-before.png"), path.join(OUT, "05b-keyboard-after.png"), path.join(OUT, "05-keyboard-forms-donebar-before-after.png"));
  }

  // 6. Native share sheet for sharing
  {
    const b6 = await openApp(browser, { native: false });
    await b6.p.click('[data-act="profile"]'); await b6.p.waitForSelector('.pfs [data-act="gotab"][data-tab="more"]'); await b6.p.click('.pfs [data-act="gotab"][data-tab="more"]');
    await b6.p.waitForSelector('[data-act="invite"]');
    await b6.p.evaluate(() => {
      const t = document.createElement("div");
      t.className = "toast";
      t.textContent = "Invite copied. Paste it in a text.";
      document.body.appendChild(t);
    });
    await b6.p.waitForTimeout(150);
    await b6.p.screenshot({ path: path.join(OUT, "06a-share-before.png") });
    await b6.ctx.close();

    const a6 = await openApp(browser, { native: true });
    await a6.p.click('[data-act="profile"]'); await a6.p.waitForSelector('.pfs [data-act="gotab"][data-tab="more"]'); await a6.p.click('.pfs [data-act="gotab"][data-tab="more"]');
    await a6.p.waitForSelector('[data-act="invite"]');
    await a6.p.evaluate(() => {
      const ov = document.createElement("div");
      ov.className = "sim-share-scrim";
      ov.innerHTML = `<div class="sim-share">
        <div class="sim-share-hd"><div class="sim-share-ic">M</div><div><div style="font-weight:600;font-size:15px">Share Mileset</div><div style="font-size:12px;color:#8E8E93">app.milesetapp.com</div></div></div>
        <div class="sim-share-apps"><div><b>💬</b>Messages</div><div><b>✉️</b>Mail</div><div><b>📷</b>Instagram</div><div><b>•••</b>More</div></div>
        <div class="sim-share-acts"><div><span>Copy</span><span>📋</span></div><div><span>Add to Notes</span><span>📝</span></div></div>
      </div>`;
      document.body.appendChild(ov);
    });
    await a6.p.waitForTimeout(150);
    await a6.p.screenshot({ path: path.join(OUT, "06b-share-after.png") });
    await a6.ctx.close();
    await makeCompare(browser, "6. Native iOS Share Sheet", path.join(OUT, "06a-share-before.png"), path.join(OUT, "06b-share-after.png"), path.join(OUT, "06-native-share-sheet-before-after.png"));
  }

  // 7. Native Launch Screen with real Mileset logo
  {
    const splashB64 = fs.readFileSync(path.join(ROOT, "ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png")).toString("base64");
    const p7a = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
    await p7a.setContent(`<!doctype html><html><body style="margin:0;width:393px;height:852px;background:#07080B"></body></html>`);
    await injectChrome(p7a);
    await p7a.screenshot({ path: path.join(OUT, "07a-launch-before.png") });
    await p7a.close();

    const p7b = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
    await p7b.setContent(`<!doctype html><html><body style="margin:0;width:393px;height:852px;background:#07080B;overflow:hidden"><img src="data:image/png;base64,${splashB64}" style="width:100%;height:100%;object-fit:cover;display:block"></body></html>`);
    await injectChrome(p7b);
    await p7b.screenshot({ path: path.join(OUT, "07b-launch-after.png") });
    await p7b.close();
    await makeCompare(browser, "7. Native Launch Screen With Real Mileset Logo", path.join(OUT, "07a-launch-before.png"), path.join(OUT, "07b-launch-after.png"), path.join(OUT, "07-launch-screen-handoff-before-after.png"), ["Before · Blank black screen", "After · Real Mileset logo"]);
  }

  // 8. System font (SF Pro / -apple-system) vs web font (Instrument Sans / Archivo)
  {
    const b8 = await openApp(browser, { native: false });
    await b8.p.click('#tabbar [data-tab="plan"]');
    await b8.p.waitForSelector(".ptitle");
    await b8.p.waitForTimeout(250);
    await b8.p.screenshot({ path: path.join(OUT, "08a-font-before.png") });
    await b8.ctx.close();

    const a8 = await openApp(browser, { native: true });
    await a8.p.click('#tabbar [data-tab="plan"]');
    await a8.p.waitForSelector(".ptitle");
    await a8.p.waitForTimeout(250);
    await a8.p.screenshot({ path: path.join(OUT, "08b-font-after.png") });
    await a8.ctx.close();
    await makeCompare(browser, "8. iPhone System Font (-apple-system / SF Pro)", path.join(OUT, "08a-font-before.png"), path.join(OUT, "08b-font-after.png"), path.join(OUT, "08-system-font-before-after.png"), ["Before · Web fonts (Instrument Sans / Archivo)", "After · iPhone system font"]);
  }

  // 9. No white flash or skeleton jump while loading
  {
    const p9a = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
    await p9a.setContent(`<!doctype html><html><body style="margin:0;width:393px;height:852px;background:#FFFFFF"></body></html>`);
    await injectChrome(p9a, { darkText: true });
    await p9a.screenshot({ path: path.join(OUT, "09a-noflash-before.png") });
    await p9a.close();

    const a9 = await openApp(browser, { native: true, theme: "light", darkText: true });
    await a9.p.waitForTimeout(150);
    await a9.p.screenshot({ path: path.join(OUT, "09b-noflash-after.png") });
    await a9.ctx.close();
    await makeCompare(browser, "9. Smooth Launch Handoff (No White Flash or Jump)", path.join(OUT, "09a-noflash-before.png"), path.join(OUT, "09b-noflash-after.png"), path.join(OUT, "09-loading-no-jump-before-after.png"), ["Before · White/blank flash before render", "After · Direct themed handoff"]);
  }

  // 10. Light mode system font & scrolled sub-screen safe area
  {
    const b10 = await openApp(browser, { native: false, theme: "light", darkText: true });
    await b10.p.click('#tabbar [data-tab="plan"]');
    await b10.p.waitForSelector(".ptitle");
    await b10.p.waitForTimeout(250);
    await b10.p.screenshot({ path: path.join(OUT, "10a-light-font-before.png") });
    await b10.ctx.close();

    const a10 = await openApp(browser, { native: true, theme: "light", darkText: true });
    await a10.p.click('#tabbar [data-tab="plan"]');
    await a10.p.waitForSelector(".ptitle");
    await a10.p.waitForTimeout(250);
    await a10.p.screenshot({ path: path.join(OUT, "10b-light-font-after.png") });
    await a10.ctx.close();
    await makeCompare(browser, "10. Light Mode System Font & Status Bar", path.join(OUT, "10a-light-font-before.png"), path.join(OUT, "10b-light-font-after.png"), path.join(OUT, "10-light-system-font-before-after.png"), ["Before · Web fonts (Light)", "After · Native iOS system font (Light)"]);
  }

  console.log("Generated all before/after preview screenshots in", OUT);
} finally {
  await browser.close();
  srv.close();
}
