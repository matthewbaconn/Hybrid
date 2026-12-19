// Verification & preview screenshots for Profile Option C (no Garmin badge) + easier More access (task 119).
// Modes:
//   node tools/profile_option_c_shots.mjs before   -> captures before-today-dark.png on untouched code
//   node tools/profile_option_c_shots.mjs after    -> captures after shots, 2 More access options, and runs phone layout checks
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const OUT = path.join(root, "previews", "profile-option-c", "shots");
fs.mkdirSync(OUT, { recursive: true });

async function loadPlaywright() {
  const candidates = [
    path.join(root, "node_modules", "playwright", "index.mjs"),
    "C:/Users/matth/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs",
    "C:/Users/matth/code/hy-hq-approve/node_modules/playwright/index.mjs",
    "C:/Users/matth/code/mileset/node_modules/playwright/index.mjs",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return await import("file:///" + c.replace(/\\/g, "/"));
  }
  return await import("playwright");
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

const PORT = 8010;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p);
  if (!f.startsWith(root)) { r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => {
    if (e) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" });
    r.end(b);
  });
});

await new Promise((r) => srv.listen(PORT, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${PORT}`;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8")
  .replace(/url\(fonts\//g, `url(${ORIGIN}/ios/fonts/`);

const NOW = "2026-12-19T14:00:00Z";
const TODAY = "2026-12-19";
const add = (d, n) => {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

function makeMember() {
  const USER = { id: "u-test", name: "Alex Rivera", email: "alex@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(TODAY, -24) + "T12:00:00Z" };
  const PROFILE = {
    name: "Alex", goal: "half", raceDate: add(TODAY, 42), goalSec: 6300, weekly: 24, longest: 8,
    prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4],
    liftExp: "Some", ownWeek: 1, weight: 168, goalWeight: 165, heightIn: 70, age: 27, sex: "m",
    bodyGoal: "lose", trackWeight: true, start: "2026-11-23", built: "2026-11-23", pv: 3, peak: 36,
  };
  const ACTS = [1, 2, 3, 5, 6, 8].map((n, i) => ({
    id: "a" + n, date: add(TODAY, -n), start_local: add(TODAY, -n) + "T07:05:00",
    type: i === 2 ? "lift" : "run", name: i === 2 ? "Upper body strength" : i === 4 ? "Long run" : "Morning run",
    mi: i === 2 ? 0 : [3.1, 5, 0, 4, 8, 3][i], minutes: i === 2 ? 45 : [28, 45, 0, 37, 75, 28][i],
    avg_hr: 148, max_hr: 171, cal: 420, source: i % 2 ? "strava" : "garmin",
  }));
  const food = [
    ["Breakfast", "Greek yogurt with berries", 260, 22, 30, 6],
    ["Lunch", "Chicken rice bowl", 640, 45, 70, 16],
  ].map(([meal, name, cal, protein, carbs, fat], i) => ({ id: "f" + i, date: TODAY, meal, name, cal, protein, carbs, fat }));
  const weights = Array.from({ length: 14 }, (_, i) => ({ date: add(TODAY, -i), lb: 168 }));
  const health = Array.from({ length: 7 }, (_, i) => ({ date: add(TODAY, -i), sleep_h: 7.4, sleep_score: 84, rhr: 52, hrv: 61, steps: 8400, source: "garmin" }));
  return {
    user: USER, profile: PROFILE, activities: ACTS, done: [add(TODAY, -1) + "-0", add(TODAY, -2) + "-0"],
    food, weights, health, checkins: [{ date: TODAY, sleep_h: 7.4, sleep_q: 4, soreness: 2, energy: 4, stress: 2 }],
    features: { ready2: true, ask: true, rename: true, liftdays: true, rough: true },
    ai: { on: true, asked: true, needs: false, available: true },
    coach: true,
    strava: { available: true, connected: false },
    garmin: { available: true, connected: true, last_push: new Date(Date.parse(NOW) - 14 * 60000).toISOString(), workouts: 4 },
    devices: [],
    push: { key: "x", devices: 1, ios_push: true, ios_ready: true },
    founding: 37,
    entitlement: { tier: "founding", active: true, paid: false, source: "founding", expires_at: null, trial: false, paywall: false },
    settings: { tz: "America/New_York", run_time: "07:00", morning: "07:00", bedtime: "21:30", units_pref: "imperial", ai: true },
  };
}

async function openApp(pw, theme = "dark", vp = { width: 393, height: 852 }) {
  const browser = await pw.chromium.launch();
  const ctx = await browser.newContext({
    viewport: vp,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    timezoneId: "America/New_York",
    locale: "en-US",
    colorScheme: theme,
    serviceWorkers: "block",
  });
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript((th) => {
    try {
      localStorage.setItem("hp-token", "test");
      localStorage.setItem("hy-new", "9999");
      localStorage.setItem("hy-nask", String(Date.now()));
      localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-theme", th);
      localStorage.setItem("hy-ftour", "1");
      localStorage.setItem("hp-intro-seen", "1");
      sessionStorage.setItem("hp-intro-seen", "1");
    } catch {}
    window.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "ios",
      Plugins: {
        Haptics: { impact: async () => {}, selectionStart: async () => {}, selectionChanged: async () => {} },
        StatusBar: { setStyle: async () => {}, setBackgroundColor: async () => {} },
        Keyboard: { setStyle: async () => {}, addListener: () => ({ remove() {} }) },
        MilesetAppearance: { set: async () => {} },
        App: { addListener: () => ({ remove() {} }) },
      },
    };
  }, theme);

  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, (r) => r.fulfill({ contentType: "text/css", body: FONT_CSS }));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager|accounts\.google|clarity\.ms/, (r) => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({ json: makeMember() });
    if (u.pathname === "/api/founding") return r.fulfill({ json: { left: 41 } });
    return r.fulfill({ json: { ok: true } });
  });

  await p.goto(ORIGIN + "/");
  await p.waitForSelector(".tdy", { timeout: 12000 });
  await p.waitForTimeout(1400);
  await p.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  // Dismiss any auto-opened post-workout sheet if present
  await p.evaluate(() => {
    const b = document.querySelector(".back:not(.out) [data-act='close']");
    if (b) b.click();
  });
  await p.waitForTimeout(350);
  return { browser, ctx, p, errs };
}

function phoneChecks(tag) {
  const issues = [];
  const W = window.innerWidth;
  const H = window.innerHeight;
  if (document.documentElement.scrollWidth > W + 1) {
    issues.push(`${tag}: horizontal overflow ${document.documentElement.scrollWidth} > ${W}`);
  }
  const modalOpen = !!document.querySelector(".back:not(.out)");
  const tapEls = [...document.querySelectorAll("button, [role=button], a[href], [data-tab]")].filter((el) => {
    if (modalOpen && !el.closest(".back:not(.out)")) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < H;
  });
  for (const el of tapEls) {
    const r = el.getBoundingClientRect();
    if (r.right > W + 2 || r.left < -2) {
      issues.push(`${tag}: element offscreen (${Math.round(r.left)}..${Math.round(r.right)}): ${(el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30)}`);
    }
    if (!el.closest(".tb-lens") && r.height < 43.5 && !el.closest(".profsheet .prof-switch")) {
      issues.push(`${tag}: tap height < 44px (${r.height.toFixed(1)}): ${(el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30)}`);
    }
  }
  const bar = document.getElementById("tabbar");
  if (bar && !bar.hidden && !document.querySelector(".back:not(.out)")) {
    const br = bar.getBoundingClientRect();
    if (br.bottom > H + 1) issues.push(`${tag}: tabbar below viewport (${br.bottom} > ${H})`);
  }
  const sh = document.querySelector(".back:not(.out) .sheet");
  if (sh) {
    const sr = sh.getBoundingClientRect();
    if (Math.abs(sr.bottom - H) > 2) issues.push(`${tag}: sheet bottom ${Math.round(sr.bottom)} != viewport ${H}`);
  }
  return issues;
}

const mode = process.argv[2] || "after";
const pw = await loadPlaywright();

try {
  if (mode === "before") {
    const { browser, ctx, p, errs } = await openApp(pw, "dark");
    await p.screenshot({ path: path.join(OUT, "before-today-dark.png") });
    await ctx.close();
    await browser.close();
    console.log("Saved before-today-dark.png" + (errs.length ? " (errors: " + errs.join(", ") + ")" : ""));
  } else {
    const issues = [];
    // 1. After: Today Dark (Option 1 shipped: Profile pic only top right, no Garmin badge, labeled More tab in tabbar)
    {
      const { browser, ctx, p, errs } = await openApp(pw, "dark");
      issues.push(...errs.map((e) => "dark: " + e));
      issues.push(...await p.evaluate(phoneChecks, "after-today-dark"));
      await p.screenshot({ path: path.join(OUT, "after-today-dark.png") });
      await p.screenshot({ path: path.join(OUT, "more-option-1-tabbar-dark.png") });

      // Open Profile Option C sheet
      await p.click('[data-act="profopen"]');
      await p.waitForSelector(".sheet.profsheet", { timeout: 5000 });
      await p.waitForTimeout(450);
      issues.push(...await p.evaluate(phoneChecks, "after-profile-sheet-dark"));
      await p.screenshot({ path: path.join(OUT, "after-profile-sheet-dark.png") });

      // Test interactive AI Coach switch inside Profile sheet
      const aiSw = await p.$('.sheet.profsheet [data-act="profai"]');
      if (!aiSw) issues.push("profile-sheet: missing AI Coach switch");
      else {
        const before = await aiSw.getAttribute("aria-checked");
        await aiSw.click();
        await p.waitForTimeout(250);
        const after = await p.locator('.sheet.profsheet [data-act="profai"]').getAttribute("aria-checked");
        if (before === after) issues.push("profile-sheet: AI Coach switch did not toggle");
        await p.locator('.sheet.profsheet [data-act="profai"]').click();
        await p.waitForTimeout(250);
      }

      // Close Profile sheet with Done button
      await p.click('.sheet.profsheet [data-act="close"]');
      await p.waitForTimeout(450);

      // Tap labeled More tab in bottom tab bar
      await p.click('#tabbar [data-tab="more"]');
      await p.waitForTimeout(550);
      await p.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
      issues.push(...await p.evaluate(phoneChecks, "more-screen-dark"));
      await p.screenshot({ path: path.join(OUT, "more-option-1-more-screen-dark.png") });

      // Option 2 for More access mockup (alternative: clear labeled More button on Today + 5-tab bar)
      await p.click('#tabbar [data-tab="today"]');
      await p.waitForTimeout(650);
      await p.evaluate(() => {
        document.querySelectorAll(".toast").forEach((t) => t.remove());
        const moreTab = document.querySelector('#tabbar [data-tab="more"]');
        if (moreTab) moreTab.hidden = true;
        const bar = document.getElementById("tabbar");
        if (bar) {
          bar.classList.remove("lens-anim");
          bar.style.gridTemplateColumns = "repeat(5, minmax(0, 1fr))";
        }
        const tdy = document.querySelector(".tdy .dhead");
        const dq = document.querySelector(".tdy .dquick");
        if (tdy && dq && !dq.querySelector(".dmore-opt2")) {
          dq.style.display = "grid";
          dq.style.gridTemplateColumns = "repeat(3, minmax(0, 1fr))";
          dq.style.width = "100%";
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "dqt dmore-opt2";
          btn.innerHTML = '<span class="qcirc"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg></span><span class="lab">More</span>';
          dq.appendChild(btn);
        }
        if (typeof tabLens === "function") tabLens(true);
      });
      await p.waitForTimeout(120);
      await p.evaluate(() => {
        const l = document.querySelector("#tabbar .tb-lens");
        const a = document.querySelector('#tabbar [data-tab="today"]');
        if (l && a) {
          l.style.transform = "translateX(" + a.offsetLeft + "px)";
          l.style.width = a.offsetWidth + "px";
        }
      });
      await p.waitForTimeout(150);
      await p.screenshot({ path: path.join(OUT, "more-option-2-today-button-dark.png") });

      await ctx.close();
      await browser.close();
    }

    // 2. After: Today Light + Profile sheet Light
    {
      const { browser, ctx, p, errs } = await openApp(pw, "light");
      issues.push(...errs.map((e) => "light: " + e));
      issues.push(...await p.evaluate(phoneChecks, "after-today-light"));
      await p.screenshot({ path: path.join(OUT, "after-today-light.png") });

      await p.click('[data-act="profopen"]');
      await p.waitForSelector(".sheet.profsheet", { timeout: 5000 });
      await p.waitForTimeout(450);
      issues.push(...await p.evaluate(phoneChecks, "after-profile-sheet-light"));
      await p.screenshot({ path: path.join(OUT, "after-profile-sheet-light.png") });

      await ctx.close();
      await browser.close();
    }

    if (issues.length) {
      console.error("PHONE CHECK ISSUES:\n" + issues.join("\n"));
      process.exitCode = 1;
    } else {
      console.log("PHONE LAYOUT CHECKS PASS (all shots saved to previews/profile-option-c/shots/)");
    }
  }
} finally {
  srv.close();
}
