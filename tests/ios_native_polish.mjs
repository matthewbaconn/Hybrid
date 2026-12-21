// Build 11+: native iOS polish pass verification (iPhone app only; web app unchanged).
// Tests both isNativeIOS=true (Playwright WebKit) and isNativeIOS=false (web parity).
//   node tests/ios_native_polish.mjs
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function loadPlaywright() {
  try {
    const pw = await import("playwright");
    if (fs.existsSync(pw.webkit.executablePath())) return pw;
  } catch {}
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
  return await import("playwright");
}

const { webkit } = await loadPlaywright();

let fails = 0;
const ok = (cond, msg, detail) => {
  console.log((cond ? "ok   " : "FAIL ") + msg + (!cond && detail !== undefined ? " -> " + JSON.stringify(detail) : ""));
  if (!cond) fails++;
};

// 1. Native launch screen assets & Capacitor config
const capCfg = JSON.parse(fs.readFileSync(path.join(ROOT, "capacitor.config.json"), "utf8"));
ok(capCfg.plugins?.SplashScreen?.launchAutoHide === false, "capacitor.config.json sets SplashScreen.launchAutoHide = false for no-flash handoff");
ok(capCfg.plugins?.SplashScreen?.backgroundColor === "#07080B", "capacitor.config.json keeps #07080B splash background");

for (const [f, minBytes] of [
  ["splash-2732x2732.png", 15000],
  ["splash-2732x2732-1.png", 15000],
  ["splash-2732x2732-2.png", 12000]
]) {
  const full = path.join(ROOT, "ios/App/App/Assets.xcassets/Splash.imageset", f);
  const buf = fs.readFileSync(full);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  ok(w === h && w >= 900 && buf.length > minBytes, `Splash.imageset/${f} contains real Mileset logo (${w}x${h}, ${buf.length} bytes)`);
}

// 2. Serve workspace locally
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"
};
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent((q.url || "/").split("?")[0]);
  if (p === "/") p = "/index.html";
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(r);
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${srv.address().port}`;
const TODAY = new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

const ME = {
  user: { id: "u-pol", name: "Alex Runner", email: "alex@milesetapp.com", terms_at: "2026-11-01T10:00:00Z", created: addDays(TODAY, -20) + "T12:00:00Z" },
  profile: {
    name: "Alex", goal: "half", raceDate: addDays(TODAY, 70), goalSec: 6300, weekly: 24, longest: 8,
    prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4],
    liftExp: "Some", weight: 175, goalWeight: 170, heightIn: 70, age: 29, sex: "m",
    bodyGoal: "lose", trackWeight: true, start: addDays(TODAY, -7), built: addDays(TODAY, -7)
  },
  activities: [], done: [],
  food: [{ id: "f1", date: TODAY, meal: "Breakfast", name: "Oatmeal & berries", cal: 340, protein: 14, carbs: 56, fat: 6 }],
  weights: [{ date: TODAY, lb: 175 }],
  health: [{ date: TODAY, sleep_h: 7.5, rhr: 50, hrv: 65, steps: 8000, source: "garmin" }],
  checkins: [{ date: TODAY, sleep_h: 7.5, sleep_q: 4, soreness: 2, energy: 4, stress: 2 }],
  features: { ask: true, rename: true, liftdays: true, rough: true, ready2: true },
  strava: { available: true, connected: false },
  garmin: { available: true, connected: true, last_push: new Date().toISOString() },
  devices: [], coach: true, ai: { on: true, asked: true, needs: false, available: true },
  push: { key: "x", devices: 1 }, founding: 42,
  settings: { tz: "America/New_York", run_time: "07:00", units_pref: "imperial" },
  notes: [], reviews: {}, gear: [], lifts: [], crews: [], reports: []
};

const browser = await webkit.launch();

async function openPage({ native, theme = "dark", token = true }) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  await ctx.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
  await ctx.route(/hybrid-api\.hybridapp\.workers\.dev/, r => {
    const u = new URL(r.request().url()).pathname;
    return r.fulfill({ json: u === "/api/me" ? ME : { ok: true } });
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.addInitScript(([isNative, th, tok]) => {
    localStorage.setItem("hy-theme", th);
    if (tok) {
      localStorage.setItem("hp-token", "t".repeat(64));
      localStorage.setItem("hp-onb-v1-u-pol", "1");
      localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-nask", String(Date.now()));
    }
    window.__calls = [];
    window.__shareMode = "done";
    if (isNative) {
      window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => "ios",
        Plugins: {
          StatusBar: { setStyle: async o => { window.__calls.push(["StatusBar.setStyle", o]); } },
          Keyboard: {
            setAccessoryBarVisible: async o => { window.__calls.push(["Keyboard.setAccessoryBarVisible", o]); },
            setStyle: async o => { window.__calls.push(["Keyboard.setStyle", o]); },
            setResizeMode: async o => { window.__calls.push(["Keyboard.setResizeMode", o]); },
            hide: async () => { window.__calls.push(["Keyboard.hide", {}]); }
          },
          SplashScreen: { hide: async o => { window.__calls.push(["SplashScreen.hide", o]); } },
          Share: {
            share: async o => {
              window.__calls.push(["Share.share", o]);
              if (window.__shareMode === "cancel_empty") return { activityType: "" };
              return { activityType: "com.apple.UIKit.activity.Message" };
            }
          },
          MilesetAppearance: { set: async o => { window.__calls.push(["MilesetAppearance.set", o]); } },
          Haptics: { impact: async () => {}, notification: async () => {} }
        }
      };
    }
  }, [native, theme, token]);
  await p.goto(ORIGIN + "/index.html");
  await p.waitForSelector(token ? ".tdy" : ".welcome", { timeout: 10000 });
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, { timeout: 6000 });
  await p.waitForTimeout(150);
  return { ctx, p, errs };
}

try {
  // ---- A. Native iOS checks ----
  const ios = await openPage({ native: true, theme: "dark" });
  const rawCss = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  ok(/html\.native-ios\s*\*[^}]*-webkit-touch-callout\s*:\s*none/.test(rawCss), "CSS disables -webkit-touch-callout under html.native-ios");
  ok(/html\.native-ios\s*\*[^}]*-webkit-tap-highlight-color\s*:\s*rgba\(0,\s*0,\s*0,\s*0\)/.test(rawCss), "CSS disables grey tap highlight under html.native-ios");

  const initCheck = await ios.p.evaluate(() => {
    const html = document.documentElement;
    const csBody = getComputedStyle(document.body);
    const csBtn = getComputedStyle(document.querySelector(".tdy .hbtn") || document.body);
    const csTop = getComputedStyle(document.querySelector(".wrap > .top"));
    const csTab = getComputedStyle(document.querySelector("#tabbar"));
    const tmpIn = document.createElement("input"); document.body.appendChild(tmpIn);
    const csInput = getComputedStyle(tmpIn);
    const inputSel = csInput.webkitUserSelect || csInput.userSelect;
    tmpIn.remove();
    const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    (document.querySelector(".tdy .hbtn") || document.body).dispatchEvent(ev);
    return {
      nativeClass: html.classList.contains("native-ios"),
      bodyFont: csBody.fontFamily,
      btnUserSelect: csBtn.webkitUserSelect || csBtn.userSelect,
      contextMenuBlocked: ev.defaultPrevented,
      topTouchAction: csTop.touchAction,
      tabTouchAction: csTab.touchAction,
      inputUserSelect: inputSel,
      splashCalls: window.__calls.filter(c => c[0] === "SplashScreen.hide"),
      sbCalls: window.__calls.filter(c => c[0] === "StatusBar.setStyle")
    };
  });
  ok(initCheck.nativeClass, "html.native-ios applied early on iPhone app");
  ok(!/Instrument Sans|Archivo/i.test(initCheck.bodyFont) && /system-ui|-apple-system|SF Pro/i.test(initCheck.bodyFont), "iPhone app uses system font", initCheck.bodyFont);
  ok(initCheck.btnUserSelect === "none", "buttons disable text selection on iPhone", initCheck.btnUserSelect);
  ok(initCheck.contextMenuBlocked, "buttons & cards block contextmenu/link preview on iPhone", initCheck);
  ok(initCheck.topTouchAction === "none" && initCheck.tabTouchAction === "none", "fixed header & tabbar block rubber-band touch dragging", [initCheck.topTouchAction, initCheck.tabTouchAction]);
  ok(initCheck.inputUserSelect === "text", "text inputs remain selectable", initCheck.inputUserSelect);
  ok(initCheck.splashCalls.length >= 1, "SplashScreen.hide() called after first render on iPhone app");
  ok(initCheck.sbCalls.some(c => c[1].style === "DARK"), "StatusBar set to DARK (light text) on dark Today screen", initCheck.sbCalls);

  // Safe area check on scrolled sub-screen (.scrbar)
  await ios.p.click('[data-act="profile"]');
  await ios.p.waitForSelector('.pfs [data-act="menu"]');
  await ios.p.click('.pfs [data-act="menu"]');
  await ios.p.waitForSelector(".view > .scrbar");
  const scrSafe = await ios.p.evaluate(() => {
    const sb = document.querySelector(".view > .scrbar");
    const cs = getComputedStyle(sb);
    return { marginTop: cs.marginTop, paddingTop: cs.paddingTop, touchAction: cs.touchAction };
  });
  ok(parseFloat(scrSafe.paddingTop) >= 6, "sub-screen sticky .scrbar keeps safe-area top padding", scrSafe);

  // Keyboard pushes form up & shows Done bar on numeric input
  await ios.p.click('[data-act="go"][data-scr="set-acct"]');
  await ios.p.waitForSelector('[data-act="go"][data-scr="set-profile"]');
  await ios.p.click('[data-act="go"][data-scr="set-profile"]');
  await ios.p.waitForSelector("#pf-w");
  await ios.p.evaluate(() => {
    const inp = document.getElementById("pf-w");
    inp.focus();
    window.dispatchEvent(Object.assign(new Event("keyboardWillShow"), { keyboardHeight: 336 }));
  });
  await ios.p.waitForTimeout(150);
  const kbState = await ios.p.evaluate(() => {
    const bar = document.getElementById("ios-kb-bar");
    const tab = document.getElementById("tabbar");
    return {
      kbOpen: document.documentElement.classList.contains("kb-open"),
      barVisible: !!bar && !bar.hidden,
      doneText: bar?.querySelector(".kb-done")?.textContent,
      tabOpacity: getComputedStyle(tab).opacity
    };
  });
  ok(kbState.kbOpen && kbState.barVisible && kbState.doneText === "Done", "Keyboard Done bar shows for numeric inputs", kbState);
  ok(kbState.tabOpacity === "0", "Tab bar hides cleanly while keyboard is open", kbState.tabOpacity);
  await ios.p.click("#ios-kb-bar .kb-done");
  await ios.p.evaluate(() => window.dispatchEvent(new Event("keyboardDidHide")));
  await ios.p.waitForTimeout(100);
  ok(!(await ios.p.evaluate(() => document.documentElement.classList.contains("kb-open"))), "Tapping Done + keyboardDidHide clears kb-open");

  // StatusBar in Light mode: light on screens, dark when a sheet opens over dark scrim
  const iosLight = await openPage({ native: true, theme: "light" });
  const sbLight = await iosLight.p.evaluate(() => window.__calls.filter(c => c[0] === "StatusBar.setStyle").pop()?.[1]?.style);
  ok(sbLight === "LIGHT", "StatusBar switches to LIGHT (dark text) on Light mode screens", sbLight);

  await iosLight.p.click("#askbar");
  await iosLight.p.waitForSelector(".back.askback");
  await iosLight.p.waitForTimeout(100);
  const sbSheet = await iosLight.p.evaluate(() => window.__calls.filter(c => c[0] === "StatusBar.setStyle").pop()?.[1]?.style);
  ok(sbSheet === "DARK", "StatusBar switches to DARK (light text) when dark-scrim modal sheet opens", sbSheet);
  // Share cancel check (empty activityType resolves "cancel", not "sent")
  await iosLight.p.click('[data-act="askclose"]');
  await iosLight.p.waitForTimeout(300);
  await iosLight.p.click('[data-act="profile"]');
  await iosLight.p.waitForSelector('.pfs [data-act="gotab"][data-tab="more"]');
  await iosLight.p.click('.pfs [data-act="gotab"][data-tab="more"]');
  await iosLight.p.waitForSelector('[data-act="invite"]');
  await iosLight.p.evaluate(() => { window.__shareMode = "cancel_empty"; });
  await iosLight.p.click('[data-act="invite"]');
  await iosLight.p.waitForTimeout(200);
  const toastAfterCancel = await iosLight.p.evaluate(() => document.querySelector(".toast")?.textContent || "");
  ok(!/copied/i.test(toastAfterCancel), "Share sheet cancel with empty activityType does not fall back to clipboard copy");
  await iosLight.ctx.close();

  ok(ios.errs.length === 0, "Zero page errors in iPhone app mode", ios.errs);
  await ios.ctx.close();

  // ---- B. Web parity check (isNativeIOS === false) ----
  const web = await openPage({ native: false, theme: "dark" });
  const webCheck = await web.p.evaluate(() => {
    const html = document.documentElement;
    const csBody = getComputedStyle(document.body);
    return {
      nativeClass: html.classList.contains("native-ios"),
      bodyFont: csBody.fontFamily,
      kbBar: !!document.getElementById("ios-kb-bar"),
      splashCalls: window.__calls.filter(c => c[0] === "SplashScreen.hide").length
    };
  });
  ok(!webCheck.nativeClass, "Web app does NOT get html.native-ios");
  ok(/Instrument Sans/i.test(webCheck.bodyFont), "Web app keeps Instrument Sans font", webCheck.bodyFont);
  ok(!webCheck.kbBar && webCheck.splashCalls === 0, "Web app never creates iOS keyboard bar or calls SplashScreen", webCheck);
  ok(web.errs.length === 0, "Zero page errors in web mode", web.errs);
  await web.ctx.close();
} finally {
  await browser.close();
  srv.close();
}

console.log(fails ? `${fails} check(s) failed` : "ALL PASS");
process.exit(fails ? 1 : 0);
