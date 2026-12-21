// Generates before/after iPhone simulator preview screenshots (Playwright WebKit, 393x852 @2x) for Build 11+
// native iOS alerts, action sheets, wheel pickers, and pull-to-refresh (dark and light).
// Run: node previews/b11-native-dialogs/generate.mjs
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "previews/b11-native-dialogs/shots");
fs.mkdirSync(OUT, { recursive: true });

async function loadPlaywright(){
  try {
    const pw = await import("playwright");
    if (fs.existsSync(pw.webkit.executablePath())) return pw;
  } catch(e){}
  const npxRoot = path.join(process.env.LOCALAPPDATA || "", "npm-cache", "_npx");
  const msRoot = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  if (fs.existsSync(npxRoot)){
    const candidates = [];
    for (const dir of fs.readdirSync(npxRoot)){
      const candidate = path.join(npxRoot, dir, "node_modules", "playwright", "index.mjs");
      if (!fs.existsSync(candidate)) continue;
      let hasLocal = false;
      try {
        const bj = JSON.parse(fs.readFileSync(path.join(npxRoot, dir, "node_modules", "playwright-core", "browsers.json"), "utf8"));
        const rev = bj.browsers?.find(b => b.name === "webkit")?.revision;
        if (rev && fs.existsSync(path.join(msRoot, `webkit-${rev}`))) hasLocal = true;
      } catch(e){}
      candidates.push({ candidate, hasLocal });
    }
    candidates.sort((a, b) => Number(b.hasLocal) - Number(a.hasLocal));
    if (candidates.length) return await import(pathToFileURL(candidates[0].candidate).href);
  }
  return await import("playwright");
}

const { webkit } = await loadPlaywright();

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".woff2": "font/woff2"
};
const PORT = 8765;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || "/").split("?")[0]);
  if (p === "/") p = "/index.html";
  const full = path.join(ROOT, p);
  if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()){ res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(full)] || "application/octet-stream" });
  fs.createReadStream(full).pipe(res);
});
await new Promise(r => srv.listen(PORT, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${PORT}`;
const FONT_CSS = (fs.readFileSync(path.join(ROOT, "ios/fonts/fonts.css"), "utf8") || "").replace(/url\(fonts\//g, `url(${ORIGIN}/ios/fonts/`);

const TODAY = new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

function testMember(){
  return {
    user: { id: "u-prev", name: "Alex", email: "alex@milesetapp.com", terms_at: "2026-11-01T10:00:00Z", created: addDays(TODAY, -20) + "T12:00:00Z" },
    profile: {
      name: "Alex", goal: "half", raceDate: addDays(TODAY, 70), goalSec: 6300, weekly: 24, longest: 8,
      prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4],
      liftExp: "Some", weight: 175, goalWeight: 170, heightIn: 70, age: 29, sex: "m",
      bodyGoal: "lose", trackWeight: true, start: addDays(TODAY, -7), built: addDays(TODAY, -7)
    },
    activities: [], done: [],
    food: [{ id: "f1", date: TODAY, meal: "Breakfast", name: "Greek yogurt & berries", cal: 310, protein: 24, carbs: 36, fat: 7 }],
    weights: [{ date: TODAY, lb: 175 }],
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

const IOS_CHROME_CSS = `
  body{padding-top:54px!important}
  .wrap{padding-top:8px!important}
  .wrap > .top{top:54px!important}
  .sim-statusbar{position:fixed;top:0;left:0;right:0;height:54px;z-index:90;pointer-events:none;display:flex;align-items:center;justify-content:space-between;padding:12px 26px 0;font:600 15px/1 -apple-system,"SF Pro Text",system-ui,sans-serif;letter-spacing:-.02em;color:#fff}
  .sim-statusbar.dark-text{color:#111}
  .sim-statusbar .di{position:absolute;left:50%;top:11px;transform:translateX(-50%);width:120px;height:34px;border-radius:20px;background:#000;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
  .sim-statusbar .sb-r{display:flex;align-items:center;gap:6px}
  .sim-home{position:fixed;left:50%;bottom:8px;transform:translateX(-50%);width:136px;height:5px;border-radius:999px;background:rgba(255,255,255,.88);z-index:450;pointer-events:none}
  .sim-home.dark-bar{background:rgba(0,0,0,.35)}

  .ios-scrim{position:fixed;inset:0;z-index:400;background:rgba(0,0,0,.48);display:flex;align-items:center;justify-content:center;padding:24px;font-family:-apple-system,"SF Pro Text",system-ui,sans-serif}
  .ios-alert{width:270px;border-radius:14px;overflow:hidden;background:rgba(36,36,38,.96);-webkit-backdrop-filter:blur(28px) saturate(1.8);backdrop-filter:blur(28px) saturate(1.8);box-shadow:0 20px 60px rgba(0,0,0,.65),inset 0 0 0 .5px rgba(255,255,255,.16);color:#fff;text-align:center}
  .ios-alert.lt{background:rgba(248,248,250,.96);color:#111;box-shadow:0 20px 60px rgba(0,0,0,.22),inset 0 0 0 .5px rgba(0,0,0,.1)}
  .ios-alert-b{padding:19px 16px 16px}
  .ios-alert h3{margin:0 0 4px;font:600 17px/22px -apple-system,"SF Pro Text",system-ui,sans-serif;letter-spacing:-.02em}
  .ios-alert p{margin:0;font:400 13px/18px -apple-system,"SF Pro Text",system-ui,sans-serif;color:rgba(255,255,255,.88)}
  .ios-alert.lt p{color:rgba(0,0,0,.78)}
  .ios-alert-acts{display:grid;grid-template-columns:1fr 1fr;border-top:.5px solid rgba(255,255,255,.16)}
  .ios-alert.lt .ios-alert-acts{border-top-color:rgba(0,0,0,.14)}
  .ios-alert-acts div{padding:11px 8px;font:400 17px/22px -apple-system,"SF Pro Text",system-ui,sans-serif;color:#0A84FF}
  .ios-alert.lt .ios-alert-acts div{color:#007AFF}
  .ios-alert-acts div.cancel{font-weight:600;border-right:.5px solid rgba(255,255,255,.16)}
  .ios-alert.lt .ios-alert-acts div.cancel{border-right-color:rgba(0,0,0,.14)}
  .ios-alert-acts div.dest{color:#FF453A;font-weight:400}
  .ios-alert.lt .ios-alert-acts div.dest{color:#FF3B30}

  .ios-scrim.as{align-items:flex-end;padding:0 8px 34px}
  .ios-as{width:100%;max-width:377px;display:grid;gap:8px;font-family:-apple-system,"SF Pro Text",system-ui,sans-serif}
  .ios-as-grp{border-radius:14px;overflow:hidden;background:rgba(36,36,40,.96);-webkit-backdrop-filter:blur(28px) saturate(1.8);backdrop-filter:blur(28px) saturate(1.8);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.14)}
  .ios-as.lt .ios-as-grp{background:rgba(248,248,250,.96);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.1)}
  .ios-as-hd{padding:13px 16px;text-align:center;font:600 13px/18px -apple-system,"SF Pro Text",system-ui,sans-serif;color:rgba(235,235,245,.6);border-bottom:.5px solid rgba(255,255,255,.14)}
  .ios-as.lt .ios-as-hd{color:rgba(60,60,67,.6);border-bottom-color:rgba(0,0,0,.12)}
  .ios-as-btn{padding:16px;text-align:center;font:400 20px/24px -apple-system,"SF Pro Text",system-ui,sans-serif;color:#0A84FF;border-bottom:.5px solid rgba(255,255,255,.14)}
  .ios-as.lt .ios-as-btn{color:#007AFF;border-bottom-color:rgba(0,0,0,.12)}
  .ios-as-btn:last-child{border-bottom:0}
  .ios-as-cancel{border-radius:14px;padding:16px;text-align:center;font:600 20px/24px -apple-system,"SF Pro Text",system-ui,sans-serif;color:#0A84FF;background:rgba(44,44,46,.96);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.12)}
  .ios-as.lt .ios-as-cancel{color:#007AFF;background:rgba(255,255,255,.98);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.1)}

  .ios-scrim.pk{align-items:flex-end;padding:0}
  .ios-pk{width:100%;height:300px;border-radius:24px 24px 0 0;background:#1C1C1E;color:#fff;font-family:-apple-system,"SF Pro Text",system-ui,sans-serif;box-shadow:0 -12px 40px rgba(0,0,0,.55),inset 0 .5px 0 rgba(255,255,255,.14);overflow:hidden}
  .ios-pk.lt{background:#F2F2F7;color:#111;box-shadow:0 -12px 40px rgba(0,0,0,.16),inset 0 .5px 0 rgba(0,0,0,.1)}
  .ios-pk-grab{width:36px;height:5px;border-radius:3px;background:rgba(255,255,255,.28);margin:8px auto 4px}
  .ios-pk.lt .ios-pk-grab{background:rgba(0,0,0,.22)}
  .ios-pk-hd{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:8px 16px 10px;border-bottom:.5px solid rgba(255,255,255,.14);font-size:17px}
  .ios-pk.lt .ios-pk-hd{border-bottom-color:rgba(0,0,0,.12)}
  .ios-pk-hd .c{color:rgba(235,235,245,.6);text-align:left}
  .ios-pk.lt .ios-pk-hd .c{color:rgba(60,60,67,.6)}
  .ios-pk-hd .t{font-weight:600;text-align:center}
  .ios-pk-hd .d{color:#E05258;font-weight:600;text-align:right}
  .ios-pk.lt .ios-pk-hd .d{color:#A11D23}
  .ios-wheel-wrap{position:relative;height:210px;display:flex;align-items:center;justify-content:center;gap:14px;padding:0 24px}
  .ios-wheel-bar{position:absolute;left:16px;right:16px;top:50%;height:34px;transform:translateY(-50%);border-radius:8px;background:rgba(120,120,128,.24);pointer-events:none}
  .ios-wheel-col{display:grid;gap:6px;text-align:center;font-size:21px;line-height:28px;font-variant-numeric:tabular-nums;z-index:1}
  .ios-wheel-col span{color:rgba(235,235,245,.28)}
  .ios-pk.lt .ios-wheel-col span{color:rgba(60,60,67,.28)}
  .ios-wheel-col span.n1{color:rgba(235,235,245,.52)}
  .ios-pk.lt .ios-wheel-col span.n1{color:rgba(60,60,67,.56)}
  .ios-wheel-col span.cur{color:#fff;font-weight:500;font-size:23px}
  .ios-pk.lt .ios-wheel-col span.cur{color:#111}

  .ios-ptr{position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:350;width:28px;height:28px;display:flex;align-items:center;justify-content:center}
  .ios-ptr svg{width:24px;height:24px}
`;

async function injectChrome(page, darkText){
  await page.addStyleTag({ content: FONT_CSS + IOS_CHROME_CSS });
  await page.evaluate(dt => {
    document.querySelectorAll(".sim-statusbar,.sim-home").forEach(e => e.remove());
    const sb = document.createElement("div");
    sb.className = "sim-statusbar" + (dt ? " dark-text" : "");
    sb.innerHTML = '<span>9:41</span><div class="di"></div><div class="sb-r"><svg width="17" height="12" viewBox="0 0 17 12" fill="currentColor"><rect x="0" y="7" width="3" height="5" rx="1"/><rect x="4.5" y="5" width="3" height="7" rx="1"/><rect x="9" y="2.5" width="3" height="9.5" rx="1"/><rect x="13.5" y="0" width="3" height="12" rx="1"/></svg><svg width="25" height="12" viewBox="0 0 25 12" fill="none"><rect x=".75" y=".75" width="21" height="10.5" rx="2.8" stroke="currentColor" stroke-opacity=".45" stroke-width="1.2"/><rect x="2.2" y="2.2" width="16.5" height="7.6" rx="1.6" fill="currentColor"/><path d="M23.2 4v4a1.6 1.6 0 0 0 0-4z" fill="currentColor" fill-opacity=".45"/></svg></div>';
    document.body.appendChild(sb);
    const hm = document.createElement("div");
    hm.className = "sim-home" + (dt ? " dark-bar" : "");
    document.body.appendChild(hm);
  }, !!darkText);
}

async function openApp(browser, { native, theme = "dark" }){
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
    if (isNative){
      window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => "ios",
        Plugins: {
          Haptics: { async impact(){}, async notification(){} },
          StatusBar: { async setStyle(){} },
          Keyboard: { async setStyle(){}, async setAccessoryBarVisible(){}, async setResizeMode(){} },
          SplashScreen: { async hide(){} },
          MilesetAppearance: { async set(){}, async openSettings(){} },
          MilesetNativeUI: {
            async alert(){ return { id: "cancel", cancelled: true }; },
            async actionSheet(){ return { id: "cancel", cancelled: true }; },
            async pickDate(){ return { cancelled: true }; },
            async pickTime(){ return { cancelled: true }; },
            async setRefreshEnabled(){},
            async endRefresh(){}
          }
        }
      };
    }
  }, [native, theme]);
  await p.goto(ORIGIN + "/index.html");
  await p.waitForSelector(".tdy", { timeout: 10000 });
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, { timeout: 6000 });
  await p.waitForTimeout(250);
  await injectChrome(p, theme === "light");
  return { ctx, p };
}

async function openSettings(p){
  await p.click('[data-act="profile"]');
  await p.waitForSelector('.pfs [data-act="menu"]');
  await p.click('.pfs [data-act="menu"]');
}

async function makeCompare(browser, title, beforePath, afterPath, outPath){
  const b64A = fs.readFileSync(beforePath).toString("base64");
  const b64B = fs.readFileSync(afterPath).toString("base64");
  const page = await browser.newPage({ viewport: { width: 900, height: 980 }, deviceScaleFactor: 2 });
  await page.setContent(`<!doctype html><html><body style="margin:0;padding:26px 28px;background:#0D0F14;color:#F2F4F8;font-family:-apple-system,system-ui,sans-serif">
    <h1 style="margin:0 0 18px;font-size:20px;font-weight:700;text-align:center">${title}</h1>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:26px;align-items:start">
      <div style="text-align:center">
        <div style="margin:0 0 10px;font-size:13px;font-weight:600;color:#9BA1AE;letter-spacing:.04em;text-transform:uppercase">Before · Web-style</div>
        <img src="data:image/png;base64,${b64A}" style="width:100%;border-radius:36px;box-shadow:0 20px 50px rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.1)">
      </div>
      <div style="text-align:center">
        <div style="margin:0 0 10px;font-size:13px;font-weight:600;color:#E05258;letter-spacing:.04em;text-transform:uppercase">After · Native iOS</div>
        <img src="data:image/png;base64,${b64B}" style="width:100%;border-radius:36px;box-shadow:0 20px 50px rgba(0,0,0,.55);border:1px solid rgba(224,82,88,.35)">
      </div>
    </div>
  </body></html>`);
  await page.screenshot({ path: outPath });
  await page.close();
}

const browser = await webkit.launch();
try {
  for (const theme of ["dark", "light"]){
    const lt = theme === "light";
    const pfx = lt ? "light-" : "";
    const numBase = lt ? 4 : 0;

    // Alerts (Log out confirmation)
    {
      const b1 = await openApp(browser, { native: false, theme });
      await openSettings(b1.p);
      await b1.p.waitForSelector('[data-act="logout"]');
      await b1.p.click('[data-act="logout"]');
      await b1.p.waitForSelector('.sheet.lgout');
      await b1.p.waitForTimeout(450);
      await b1.p.screenshot({ path: path.join(OUT, `0${numBase + 1}a-alerts-${pfx}before.png`) });
      await b1.ctx.close();

      const a1 = await openApp(browser, { native: true, theme });
      await openSettings(a1.p);
      await a1.p.waitForSelector('[data-act="logout"]');
      await a1.p.evaluate(isLt => {
        const ov = document.createElement("div");
        ov.className = "ios-scrim";
        ov.innerHTML = `<div class="ios-alert${isLt ? " lt" : ""}">
          <div class="ios-alert-b">
            <h3>Log out of Mileset?</h3>
            <p>Your plan, workouts and food log stay saved. Log back in any time to pick up where you left off.</p>
          </div>
          <div class="ios-alert-acts"><div class="cancel">Cancel</div><div class="dest">Log out</div></div>
        </div>`;
        document.body.appendChild(ov);
      }, lt);
      await a1.p.waitForTimeout(250);
      await a1.p.screenshot({ path: path.join(OUT, `0${numBase + 1}b-alerts-${pfx}after.png`) });
      await a1.ctx.close();
      await makeCompare(browser, `Native iOS Alerts (${lt ? "Light" : "Dark"})`, path.join(OUT, `0${numBase + 1}a-alerts-${pfx}before.png`), path.join(OUT, `0${numBase + 1}b-alerts-${pfx}after.png`), path.join(OUT, `0${numBase + 1}-alerts-${pfx}before-after.png`));
    }

    // Action Sheets (Plan Calendar ••• menu)
    {
      const b2 = await openApp(browser, { native: false, theme });
      await b2.p.click('#tabbar [data-tab="plan"]');
      await b2.p.click('[data-act="calopen"]');
      await b2.p.waitForSelector('[data-act="calmenu"]');
      await b2.p.click('[data-act="calmenu"]');
      await b2.p.waitForSelector('.sheet.calm');
      await b2.p.waitForTimeout(450);
      await b2.p.screenshot({ path: path.join(OUT, `0${numBase + 2}a-actionsheet-${pfx}before.png`) });
      await b2.ctx.close();

      const a2 = await openApp(browser, { native: true, theme });
      await a2.p.click('#tabbar [data-tab="plan"]');
      await a2.p.click('[data-act="calopen"]');
      await a2.p.waitForSelector('[data-act="calmenu"]');
      await a2.p.evaluate(isLt => {
        const ov = document.createElement("div");
        ov.className = "ios-scrim as";
        const items = ["Pause training", "Add race or event", "Mark busy days", "Move a workout", "Show color key", "Weekly totals"];
        ov.innerHTML = `<div class="ios-as${isLt ? " lt" : ""}">
          <div class="ios-as-grp">
            <div class="ios-as-hd">Calendar</div>
            ${items.map(x => `<div class="ios-as-btn">${x}</div>`).join("")}
          </div>
          <div class="ios-as-cancel">Cancel</div>
        </div>`;
        document.body.appendChild(ov);
      }, lt);
      await a2.p.waitForTimeout(250);
      await a2.p.screenshot({ path: path.join(OUT, `0${numBase + 2}b-actionsheet-${pfx}after.png`) });
      await a2.ctx.close();
      await makeCompare(browser, `Native iOS Action Sheets (${lt ? "Light" : "Dark"})`, path.join(OUT, `0${numBase + 2}a-actionsheet-${pfx}before.png`), path.join(OUT, `0${numBase + 2}b-actionsheet-${pfx}after.png`), path.join(OUT, `0${numBase + 2}-actionsheet-${pfx}before-after.png`));
    }

    // Date & Time Wheel Pickers (Settings > Running > Usual run time)
    {
      const b3 = await openApp(browser, { native: false, theme });
      await openSettings(b3.p);
      await b3.p.click('[data-scr="set-train"]');
      await b3.p.click('[data-scr="set-run"]');
      await b3.p.waitForSelector('input[type="time"][data-set="run_time"]');
      await b3.p.waitForTimeout(350);
      await b3.p.screenshot({ path: path.join(OUT, `0${numBase + 3}a-pickers-${pfx}before.png`) });
      await b3.ctx.close();

      const a3 = await openApp(browser, { native: true, theme });
      await openSettings(a3.p);
      await a3.p.click('[data-scr="set-train"]');
      await a3.p.click('[data-scr="set-run"]');
      await a3.p.waitForSelector('input[type="time"][data-set="run_time"]');
      await a3.p.evaluate(isLt => {
        const ov = document.createElement("div");
        ov.className = "ios-scrim pk";
        ov.innerHTML = `<div class="ios-pk${isLt ? " lt" : ""}">
          <div class="ios-pk-grab"></div>
          <div class="ios-pk-hd"><span class="c">Cancel</span><span class="t">Usual run time</span><span class="d">Done</span></div>
          <div class="ios-wheel-wrap">
            <div class="ios-wheel-bar"></div>
            <div class="ios-wheel-col"><span>5</span><span class="n1">6</span><span class="cur">7</span><span class="n1">8</span><span>9</span></div>
            <div class="ios-wheel-col"><span>58</span><span class="n1">59</span><span class="cur">00</span><span class="n1">01</span><span>02</span></div>
            <div class="ios-wheel-col"><span style="opacity:0">AM</span><span style="opacity:0">AM</span><span class="cur">AM</span><span class="n1">PM</span><span style="opacity:0">PM</span></div>
          </div>
        </div>`;
        document.body.appendChild(ov);
      }, lt);
      await a3.p.waitForTimeout(250);
      await a3.p.screenshot({ path: path.join(OUT, `0${numBase + 3}b-pickers-${pfx}after.png`) });
      await a3.ctx.close();
      await makeCompare(browser, `Native iOS Wheel Pickers (${lt ? "Light" : "Dark"})`, path.join(OUT, `0${numBase + 3}a-pickers-${pfx}before.png`), path.join(OUT, `0${numBase + 3}b-pickers-${pfx}after.png`), path.join(OUT, `0${numBase + 3}-pickers-${pfx}before-after.png`));
    }

    // Pull to Refresh (Today)
    {
      const b4 = await openApp(browser, { native: false, theme });
      await b4.p.evaluate(() => {
        const ptr = document.getElementById("ptr"), app = document.getElementById("app");
        ptr.style.opacity = "1";
        ptr.style.top = "62px";
        ptr.style.transform = "translateY(8px)";
        ptr.classList.add("go");
        app.style.transform = "translateY(56px)";
      });
      await b4.p.waitForTimeout(250);
      await b4.p.screenshot({ path: path.join(OUT, `0${numBase + 4}a-pullrefresh-${pfx}before.png`) });
      await b4.ctx.close();

      const a4 = await openApp(browser, { native: true, theme });
      await a4.p.evaluate(isLt => {
        const app = document.getElementById("app");
        app.style.transition = "none";
        app.style.transform = "translateY(56px)";
        const sp = document.createElement("div");
        sp.className = "ios-ptr";
        sp.style.top = "66px";
        const ticks = Array.from({ length: 8 }, (_, i) => {
          const ang = i * 45, op = (0.28 + ((7 - i) / 7) * 0.72).toFixed(2);
          const col = isLt ? `rgba(60,60,67,${op})` : `rgba(235,235,245,${op})`;
          return `<rect x="11" y="2" width="2" height="5.5" rx="1" fill="${col}" transform="rotate(${ang} 12 12)"/>`;
        }).join("");
        sp.innerHTML = `<svg viewBox="0 0 24 24">${ticks}</svg>`;
        document.body.appendChild(sp);
      }, lt);
      await a4.p.waitForTimeout(250);
      await a4.p.screenshot({ path: path.join(OUT, `0${numBase + 4}b-pullrefresh-${pfx}after.png`) });
      await a4.ctx.close();
      await makeCompare(browser, `Native iOS Pull to Refresh (${lt ? "Light" : "Dark"})`, path.join(OUT, `0${numBase + 4}a-pullrefresh-${pfx}before.png`), path.join(OUT, `0${numBase + 4}b-pullrefresh-${pfx}after.png`), path.join(OUT, `0${numBase + 4}-pullrefresh-${pfx}before-after.png`));
    }
  }
} finally {
  await browser.close();
  srv.close();
}
console.log("Generated before/after previews in previews/b11-native-dialogs/shots/");
