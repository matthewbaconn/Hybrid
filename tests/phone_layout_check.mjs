// Automated iPhone phone-layout check: runs on PRs and in the nightly audit.
// Loads every main screen and sheet at 375x667 and 393x852 in light and dark mode,
// fills inputs with realistic max-length values, simulates opening the keyboard,
// checks for clipped/overflowing text, tab-bar/keyboard overlaps, unreachable off-screen
// content, and tap targets under 44x44, and saves screenshots of every screen.
import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(process.env.ROOT || path.join(here, ".."));
const SHOTS = process.env.SHOTS || path.join(root, "e2e-shots", "phone-layout");

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p);
  if (!f.startsWith(root)) {
    r.writeHead(404);
    r.end();
    return;
  }
  fs.readFile(f, (e, b) => {
    if (e) {
      r.writeHead(404);
      r.end();
      return;
    }
    r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" });
    r.end(b);
  });
});

await new Promise(r => srv.listen(0, "127.0.0.1", r));
const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs
  .readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8")
  .replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

const NOW = "2026-12-10T14:00:00Z";
const TODAY = "2026-12-10";
const addDays = (d, n) => {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

const USER = {
  id: "u1",
  name: "Alex Runner",
  email: "fit@example.com",
  terms_at: "2026-11-01T10:00:00Z",
  created: addDays(TODAY, -20),
};
const PROFILE = {
  name: "Alex",
  goal: "half",
  raceDate: addDays(TODAY, 84),
  goalSec: 6300,
  weekly: 28,
  longest: 9,
  prDist: "10k",
  prSec: 2880,
  days: [0, 1, 3, 5, 6],
  longDay: 6,
  lifts: 2,
  liftDays: [1, 4],
  liftExp: "Some",
  ownWeek: 1,
  weight: 168,
  goalWeight: 160,
  heightIn: 74,
  age: 45,
  sex: "f",
  start: addDays(TODAY, -17),
  built: addDays(TODAY, -17),
  pv: 3,
  peak: 40,
};
const ACTS = [1, 2, 4, 6].map((n, i) => ({
  id: "a" + n,
  date: addDays(TODAY, -n),
  type: i === 2 ? "WeightTraining" : "Run",
  name: i === 2 ? "Upper body strength" : "Morning run",
  distance_mi: i === 2 ? 0 : 4 + i,
  moving_sec: 2400 + i * 300,
  avg_hr: 148,
  source: "garmin",
}));
const FOOD = [
  { id: "f1", date: TODAY, meal: "Breakfast", name: "Oats with berries and protein", cal: 460, protein: 32, carbs: 58, fat: 11 },
  { id: "f2", date: TODAY, meal: "Lunch", name: "Chicken burrito bowl", cal: 640, protein: 42, carbs: 68, fat: 19 },
];
const ME = {
  user: USER,
  profile: PROFILE,
  activities: ACTS,
  food: FOOD,
  done: [],
  health: [{ date: TODAY, sleep_h: 7.6, sleep_score: 82, hrv: 58, rhr: 50, source: "garmin" }],
  weights: [{ date: addDays(TODAY, -1), lb: 167.4 }],
  features: { ready2: true, refreward: true },
  ai: { on: true, asked: true, needs: false, available: true },
  coach: true,
  strava: { available: true, connected: false },
  garmin: { available: true, connected: true, last_push: NOW },
  push: { key: "x", devices: 0 },
  settings: { tz: "America/New_York", run_time: "07:00" },
};

const SIZES = [
  { width: 375, height: 667, kbHeight: 260, insets: { top: 20, bottom: 0 } },
  { width: 393, height: 852, kbHeight: 300, insets: { top: 59, bottom: 34 } },
];
const THEMES = ["light", "dark"];

// Fill visible inputs with realistic max-length values and return count of inputs filled.
async function fillVisibleInputs(page) {
  return page.evaluate(() => {
    const isVis = e => {
      if (e.closest('[hidden],[aria-hidden="true"],#swipe-under,.sr-only,.sr,.vh')) return false;
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      for (let a = e; a; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false;
      }
      return true;
    };
    const pickValue = el => {
      const id = (el.id || "").toLowerCase();
      const ph = (el.placeholder || "").toLowerCase();
      const type = (el.type || "text").toLowerCase();
      const ml = el.maxLength > 0 && el.maxLength < 200 ? el.maxLength : 40;
      if (type === "date") return "2027-03-15";
      if (type === "email" || id.includes("email")) return "maximiliana.runner@example.com".slice(0, ml);
      if (type === "password" || id.includes("pw") || id.includes("pass")) return "CorrectHorseBattery99!".slice(0, ml);
      if (id.endsWith("-cm")) return "188";
      if (id.endsWith("-ft")) return "6";
      if (id.endsWith("-in")) return "2";
      if (id.endsWith("-age")) return "45";
      if (id.endsWith("-w") || id.endsWith("-gw") || id.includes("weight")) return "120.5";
      if (id.includes("code") || id.includes("tfa")) return "123456".slice(0, ml);
      if (id.includes("goal") || id.includes("pr") || id.includes("easy")) return "1:45:00";
      if (id.includes("weekly") || id.includes("longest") || id.includes("hours") || id.includes("ride")) return "120.5";
      if (id.includes("cal") || id.includes("prot") || id.includes("carb") || id.includes("fat")) return "1250";
      if (el.tagName === "TEXTAREA" || id === "ask-q") {
        return "Can you adjust my long run to Saturday and add 15 min core?";
      }
      if (el.inputMode === "numeric" || el.inputMode === "decimal" || type === "number") return "120.5";
      if (id.includes("name") || ph.includes("name")) return "Maximiliana Runner".slice(0, ml);
      return "Maximiliana Test Value".slice(0, ml);
    };

    const inputs = [...document.querySelectorAll("input, textarea")].filter(
      e => isVis(e) && !e.disabled && !e.readOnly && !["hidden", "checkbox", "radio", "file", "submit", "button"].includes((e.type || "").toLowerCase())
    );
    for (const el of inputs) {
      el.value = pickValue(el);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return inputs.map(e => e.id || e.name || e.placeholder || e.tagName);
  });
}

// Inspect layout at rest (both top and scrolled to bottom) and with keyboard open on focusable inputs.
async function inspectScreen(page, { width, height, kbHeight }) {
  const issues = new Set();

  const runRestChecks = () =>
    page.evaluate(
      ({ width, height }) => {
        const out = [];
        const visible = e => {
          if (e.closest('[hidden],[aria-hidden="true"],#swipe-under,svg,.sr-only,.sr,.vh')) return false;
          if (e.closest("details:not([open]) > :not(summary)")) return false;
          const r = e.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return false;
          for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
            if (getComputedStyle(a).overflow !== "visible") {
              const q = a.getBoundingClientRect();
              if (r.bottom <= q.top + 1 || r.top >= q.bottom - 1 || r.right <= q.left + 1 || r.left >= q.right - 1) return false;
            }
          }
          for (let a = e; a; a = a.parentElement) {
            const s = getComputedStyle(a);
            if (s.visibility === "hidden" || s.display === "none" || +s.opacity === 0) return false;
          }
          return true;
        };
        const label = e =>
          e.tagName +
          (e.id ? "#" + e.id : "") +
          " " +
          (e.getAttribute("data-act") || e.getAttribute("data-tab") || e.getAttribute("aria-label") || e.textContent.trim().slice(0, 40));

        const tapHit = e => {
          const r = e.getBoundingClientRect();
          const a = getComputedStyle(e, "::after");
          if (a.content !== "none" && a.position === "absolute") {
            return {
              w: Math.max(r.width, parseFloat(a.width) || 0),
              h: Math.max(r.height, parseFloat(a.height) || 0),
            };
          }
          return { w: r.width, h: r.height };
        };

        const roots = new Set([document.documentElement, document.body, document.getElementById("app")]);
        const clippedOnPurpose = e => {
          for (let a = e.parentElement; a && !roots.has(a); a = a.parentElement) {
            const ox = getComputedStyle(a).overflowX;
            if (ox !== "visible") {
              const r = a.getBoundingClientRect();
              if (r.left >= -1 && r.right <= width + 1) return true;
            }
          }
          return false;
        };

        // 1. Horizontal off-screen / unreachable content
        if (document.documentElement.scrollWidth > width + 1) {
          out.push("horizontal document overflow (" + document.documentElement.scrollWidth + " > " + width + ")");
        }

        const scope = document.querySelectorAll("#app *, #tabbar *, .back:not(.out) *, #cr *");
        for (const e of scope) {
          if (!visible(e)) continue;
          const r = e.getBoundingClientRect();
          const s = getComputedStyle(e);

          if ((r.left < -4 || r.right > width + 4) && !clippedOnPurpose(e)) {
            out.push("off-screen horizontally: " + label(e) + " (" + Math.round(r.left) + ".." + Math.round(r.right) + ")");
          }

          // 2. Clipped / overflowing text inside inputs or buttons
          if (e.matches('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="date"])')) {
            const padX = (parseFloat(s.paddingLeft) || 0) + (parseFloat(s.paddingRight) || 0);
            const contentW = Math.max(0, e.clientWidth - padX);
            let textW = 0;
            if (e.value) {
              const cv = window.__plcCanvas || (window.__plcCanvas = document.createElement("canvas"));
              const cx = cv.getContext("2d");
              cx.font = s.font || `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
              textW = cx.measureText(e.value).width;
            }
            if ((e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1) || (contentW > 0 && textW > contentW + 1)) {
              out.push("input text clipped/overflows: " + label(e) + " (textW=" + Math.round(textW) + ", contentW=" + Math.round(contentW) + ")");
            }
            const p = e.parentElement;
            if (p && getComputedStyle(p).display === "flex" && r.right > p.getBoundingClientRect().right + 1) {
              out.push("input overflows parent box: " + label(e));
            }
          }
          if (e.matches('button, [role="button"], a.btn, .chipb')) {
            if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2 && s.textOverflow !== "ellipsis") {
              out.push("button text clipped/overflows: " + label(e) + " (scrollW=" + e.scrollWidth + " > clientW=" + e.clientWidth + ")");
            }
            if (e.clientHeight > 0 && e.scrollHeight > e.clientHeight + 2 && /hidden|clip/.test(s.overflowY)) {
              out.push("button text vertically clipped: " + label(e));
            }
          }

          // 3. Tap targets under 44x44
          if (e.matches('button, [role="button"], [data-tab], a[href], input:not([type="hidden"]), select, textarea, summary') && !e.matches(":disabled")) {
            const { w, h } = tapHit(e);
            if (w < 43.5 || h < 43.5) {
              out.push("tap target under 44x44 (" + Math.round(w) + "x" + Math.round(h) + "): " + label(e));
            }
          }
        }

        // 4. Fixed bottom tab bar overlap check
        const tabbar = document.getElementById("tabbar");
        const activeSheet = document.querySelector(".back:not(.out)");
        if (tabbar && !tabbar.hidden && getComputedStyle(tabbar).display !== "none" && !activeSheet) {
          const tb = tabbar.getBoundingClientRect();
          // Check fixed elements (like askbar, toast, etc.) overlapping tabbar
          for (const fx of document.querySelectorAll("#app .askbar, #wnpill, .toast, .view .btn.primary.block")) {
            if (!visible(fx) || fx.closest("#tabbar")) continue;
            const fr = fx.getBoundingClientRect();
            const isFixed = getComputedStyle(fx).position === "fixed";
            const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            const atBottom = window.scrollY >= maxScroll - 2;
            if ((isFixed || atBottom) && fr.bottom > tb.top - 1 && fr.top < tb.bottom + 1 && fr.right > tb.left && fr.left < tb.right) {
              out.push("overlaps fixed tab bar: " + label(fx) + " (bottom=" + Math.round(fr.bottom) + " > tabTop=" + Math.round(tb.top) + ")");
            }
          }
          // At bottom of scroll, check if last interactive/content elements in .view are still behind tabbar
          const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          if (window.scrollY >= maxScroll - 2) {
            for (const el of document.querySelectorAll(".view button, .view a[href], .view input, .view .card, .view .row, .view .srow, .view p, .view .hint, .view .fine")) {
              if (!visible(el)) continue;
              const er = el.getBoundingClientRect();
              if (er.bottom > tb.top + 2 && er.top < tb.bottom) {
                out.push("content overlaps tab bar at bottom of scroll: " + label(el) + " (bottom=" + Math.round(er.bottom) + " > tabTop=" + Math.round(tb.top) + ")");
                break;
              }
            }
          }
        }

        // 5. Content hidden off-screen vertically with no way to scroll to it
        for (const c of document.querySelectorAll(".back:not(.out) .sheet, #cr")) {
          if (!visible(c)) continue;
          const cr = c.getBoundingClientRect();
          const cs = getComputedStyle(c);
          if (/hidden|clip/.test(cs.overflowY) && c.scrollHeight > c.clientHeight + 2) {
            out.push("vertical content clipped with no scroll: " + label(c) + " (" + c.scrollHeight + " > " + c.clientHeight + ")");
          }
          if (cr.bottom > height + 2 && !/auto|scroll/.test(cs.overflowY)) {
            out.push("sheet extends off-screen without scroll: " + label(c));
          }
        }
        return out;
      },
      { width, height }
    );

  // Check at top of scroll
  for (const x of await runRestChecks()) issues.add(x);

  // Scroll to bottom and check again (tab bar overlap & bottom reachability)
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    for (const s of document.querySelectorAll(".back:not(.out) .sheet, #cr")) {
      if (s.scrollHeight > s.clientHeight) s.scrollTop = s.scrollHeight;
    }
  });
  await page.waitForTimeout(80);
  for (const x of await runRestChecks()) issues.add(x);

  // Scroll back to top before keyboard test
  await page.evaluate(() => window.scrollTo(0, 0));

  // 6. Focus inputs & simulate opening keyboard
  const inputIds = await page.evaluate(() => {
    const vis = e => {
      if (e.closest('[hidden],[aria-hidden="true"],#swipe-under,.sr-only,.sr,.vh')) return false;
      if (e.closest("details:not([open]) > :not(summary)")) return false;
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        if (getComputedStyle(a).overflow !== "visible") {
          const q = a.getBoundingClientRect();
          if (r.bottom <= q.top + 1 || r.top >= q.bottom - 1 || r.right <= q.left + 1 || r.left >= q.right - 1) return false;
        }
      }
      for (let a = e; a; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (s.visibility === "hidden" || s.display === "none" || +s.opacity === 0) return false;
      }
      return true;
    };
    return [...document.querySelectorAll("input, textarea")]
      .filter(e => vis(e) && !e.disabled && !e.readOnly && !["hidden", "checkbox", "radio", "file", "submit", "button"].includes((e.type || "").toLowerCase()))
      .slice(0, 6)
      .map((e, i) => {
        if (!e.id) e.dataset.plcIdx = String(i);
        return e.id ? "#" + e.id : '[data-plc-idx="' + i + '"]';
      });
  });

  for (const sel of inputIds) {
    const loc = page.locator(sel).first();
    if (!(await loc.count())) continue;
    await loc.evaluate(el => {
      el.scrollIntoView({ block: "center" });
      el.focus();
      const ev = new Event("keyboardWillShow");
      ev.keyboardHeight = window.__plcKb || 260;
      window.dispatchEvent(ev);
    });
    await page.waitForTimeout(100);
    const kbIssues = await page.evaluate(
      ({ sel, height, kbHeight }) => {
        const out = [];
        const kbTop = height - kbHeight;
        const el = document.querySelector(sel);
        if (el) {
          const r = el.getBoundingClientRect();
          if (r.bottom > kbTop + 2) {
            out.push("focused input covered by keyboard area: " + sel + " (bottom=" + Math.round(r.bottom) + " > kbTop=" + kbTop + ")");
          }
        }
        // Check if fixed tabbar or fixed askbar overlaps the keyboard area while input is focused
        const tabbar = document.getElementById("tabbar");
        if (tabbar && !tabbar.hidden && getComputedStyle(tabbar).display !== "none" && !document.querySelector(".back:not(.out)")) {
          const tb = tabbar.getBoundingClientRect();
          if (tb.bottom > kbTop + 2) {
            out.push("fixed tab bar overlaps keyboard area while editing " + sel + " (tabBottom=" + Math.round(tb.bottom) + " > kbTop=" + kbTop + ")");
          }
        }
        return out;
      },
      { sel, height, kbHeight }
    );
    for (const x of kbIssues) issues.add(x);
  }
  if (inputIds.length) {
    await page.evaluate(() => {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      window.dispatchEvent(new Event("keyboardDidHide"));
    });
  }

  return [...issues];
}

async function runConfig(browser, size, theme) {
  const { width, height, kbHeight, insets } = size;
  const config = `${width}x${height}-${theme}`;
  const shotDir = path.join(SHOTS, config);
  fs.mkdirSync(shotDir, { recursive: true });

  const results = [];
  const record = async (page, screen) => {
    await page.waitForTimeout(150);
    await page.evaluate(() =>
      Promise.race([
        Promise.all(
          document
            .getAnimations()
            .filter(a => a.effect && a.effect.getComputedTiming().iterations !== Infinity)
            .map(a => a.finished.catch(() => {}))
        ),
        new Promise(r => setTimeout(r, 1200)),
      ])
    );
    await fillVisibleInputs(page);
    await page.screenshot({ path: path.join(shotDir, screen.replace(/[^a-z0-9-]/gi, "_") + ".png") });
    const issues = await inspectScreen(page, { width, height, kbHeight });
    results.push({ config, screen, issues });
    console.log((issues.length ? "FAIL " : "ok   ") + config + " " + screen + (issues.length ? " -> " + issues.join("; ") : ""));
  };

  // 1. Signed-out screens: creator gift page /c/<code>, welcome, sign-up, login, plan builder
  {
    const ctx = await browser.newContext({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
      colorScheme: theme,
      timezoneId: "America/New_York",
      locale: "en-US",
      serviceWorkers: "block",
    });
    await ctx.clock.setFixedTime(new Date(NOW));
    await ctx.addInitScript(
      ({ th, kb }) => {
        localStorage.setItem("hy-theme", th);
        window.__plcKb = kb;
        window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {} };
      },
      { th: theme, kb: kbHeight }
    );
    await ctx.route("**/*", r => {
      const u = new URL(r.request().url());
      if (u.origin === ORIGIN) return r.continue();
      if (u.hostname === "fonts.googleapis.com") return r.fulfill({ contentType: "text/css", body: FONT_CSS });
      if (u.pathname === "/api/creator/maya") {
        return r.fulfill({ json: { name: "Maya Lin", photo: null, clip: null } });
      }
      if (u.pathname === "/api/me") return r.fulfill({ status: 401, json: { error: "auth" } });
      return r.fulfill({ json: { ok: true } });
    });

    const p = await ctx.newPage();
    try {
      const cdp = await ctx.newCDPSession(p);
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
    } catch {}

    // Creator gift page /c/maya (lands on /?src=creator_maya)
    await p.goto(ORIGIN + "/?src=creator_maya");
    await p.waitForSelector("#cr.on", { timeout: 5000 }).catch(() => {});
    await p.evaluate(() => document.fonts.ready);
    await record(p, "creator-gift");

    // Signed-out welcome
    await p.goto(ORIGIN + "/");
    await p.waitForSelector(".welcome", { timeout: 5000 });
    await p.evaluate(() => document.fonts.ready);
    await record(p, "welcome");

    // Sign-up flow & Login via real UI buttons
    await p.locator('[data-act="authlogin"]').first().click();
    await p.waitForSelector("#authform");
    await record(p, "auth-login");

    await p.locator('[data-act="authsignup"]').first().click();
    await p.waitForSelector("#authform");
    await record(p, "auth-signup");

    // Plan builder: go back to welcome, pick a chip, click Create my plan, and step through
    await p.goto(ORIGIN + "/");
    await p.waitForSelector(".welcome", { timeout: 5000 });
    await p.locator(".wi-chip").first().click();
    await p.locator('[data-act="d1"]').first().click();
    await p.waitForSelector(".setup", { timeout: 5000 });
    await record(p, "plan-builder-step0");
    for (let s = 1; s <= 3; s++) {
      const next = p.locator('[data-act="next"]').first();
      if (await next.count()) {
        await next.click();
        await p.waitForTimeout(150);
      }
      await record(p, "plan-builder-step" + s);
    }

    await ctx.close();
  }

  // 2. Signed-in screens & sheets
  {
    const ctx = await browser.newContext({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
      colorScheme: theme,
      timezoneId: "America/New_York",
      locale: "en-US",
      serviceWorkers: "block",
    });
    await ctx.clock.setFixedTime(new Date(NOW));
    await ctx.addInitScript(
      ({ th, kb }) => {
        localStorage.setItem("hp-token", "test");
        localStorage.setItem("hy-theme", th);
        localStorage.setItem("hy-new", "9999");
        localStorage.setItem("hy-nask", String(Date.now()));
        localStorage.setItem("hy-nonew", "1");
        localStorage.setItem("hy-ftour", "1");
        localStorage.setItem("hy-actpop", '["a1","a2","a4","a6"]');
        window.__plcKb = kb;
        window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {} };
      },
      { th: theme, kb: kbHeight }
    );
    let currentMe = structuredClone(ME);
    await ctx.route("**/*", r => {
      const u = new URL(r.request().url());
      if (u.origin === ORIGIN) return r.continue();
      if (u.hostname === "fonts.googleapis.com") return r.fulfill({ contentType: "text/css", body: FONT_CSS });
      if (u.pathname === "/api/me") return r.fulfill({ json: currentMe });
      if (u.pathname === "/api/cal/token") return r.fulfill({ json: { on: true, url: "https://example.com/cal.ics" } });
      if (u.hostname.endsWith("workers.dev") || u.hostname.startsWith("api.")) return r.fulfill({ json: { ok: true, items: [], list: [] } });
      return r.abort();
    });

    const p = await ctx.newPage();
    try {
      const cdp = await ctx.newCDPSession(p);
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
    } catch {}
    await p.goto(ORIGIN + "/");
    await p.waitForSelector("#tabbar:not([hidden])");
    await p.evaluate(() => document.fonts.ready);

    const home = async () => {
      await p.evaluate(() => {
        document.querySelectorAll(".back").forEach(b => b.remove());
        try { closeMenu(); } catch {}
      });
      for (let i = 0; i < 6; i++) {
        const back = p.locator('#app .scrbar [data-act="back"]').first();
        if (!(await back.count())) break;
        await back.evaluate(e => e.click());
        await p.waitForTimeout(60);
      }
    };

    // Main tabs: Today, Plan, Food, Progress (training), Activities
    for (const tab of ["today", "plan", "food", "training", "activities"]) {
      await home();
      await p.evaluate(t => {
        const b = [...document.querySelectorAll("#tabbar [data-tab]")].find(x => x.dataset.tab === t);
        if (b) b.click();
      }, tab);
      await record(p, "tab-" + tab);
    }

    // Settings & Body and goals (both US and Metric units)
    const goScreen = s =>
      p.evaluate(scr => {
        const e = document.createElement("button");
        e.dataset.act = "go";
        e.dataset.scr = scr;
        e.hidden = true;
        document.body.append(e);
        e.click();
        e.remove();
      }, s);

    for (const scr of ["settings", "set-acct", "set-train", "set-notif"]) {
      await home();
      await goScreen(scr);
      await record(p, "screen-" + scr);
    }

    // Body and goals in US (6 ft 2 in) and Metric (188 cm)
    await home();
    await goScreen("set-profile");
    await p.waitForSelector("#pf-ft", { timeout: 5000 }).catch(() => {});
    await record(p, "screen-set-profile-us");

    currentMe.settings.units_pref = "metric";
    await p.goto(ORIGIN + "/");
    await p.waitForSelector("#tabbar:not([hidden])");
    await p.waitForFunction(() => {
      const s = document.querySelector("#splash, .splash");
      return !s || s.hidden || getComputedStyle(s).display === "none" || +getComputedStyle(s).opacity === 0;
    }, { timeout: 5000 }).catch(() => {});
    await goScreen("set-profile");
    await p.waitForSelector("#pf-cm", { timeout: 5000 }).catch(() => {});
    await record(p, "screen-set-profile-metric");
    currentMe.settings.units_pref = "imperial";

    // Sheets: Food add, Coach/Ask, Paywall, Notifications, Delete account
    await home();
    await p.evaluate(() => {
      const b = document.querySelector('#tabbar [data-tab="food"]');
      if (b) b.click();
    });
    await p.waitForTimeout(100);
    await p.locator('[data-act="faddopen"]').first().evaluate(e => e.click());
    await record(p, "sheet-food-add");

    await home();
    await p.locator(".askbar").first().evaluate(e => e.click());
    await record(p, "sheet-coach");

    for (const [nm, fn] of [
      ["paywall", "openPaywall('plan')"],
      ["notifications", "iosNotifSheet()"],
      ["delete-account", "openDeleteSheet()"],
    ]) {
      await home();
      await p.evaluate(f => {
        try { (0, eval)(f); } catch {}
      }, fn);
      await record(p, "sheet-" + nm);
    }

    await ctx.close();
  }

  return results;
}

const browser = await chromium.launch();
const allResults = [];
try {
  for (const size of SIZES) {
    for (const theme of THEMES) {
      const res = await runConfig(browser, size, theme);
      allResults.push(...res);
    }
  }
} finally {
  await browser.close();
  await new Promise(r => srv.close(r));
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(SHOTS, "report.json"), JSON.stringify(allResults, null, 2));
}

const failed = allResults.filter(r => r.issues.length > 0);
console.log(`\nSummary: ${allResults.length - failed.length}/${allResults.length} screens passed, ${failed.length} failed.`);
if (failed.length > 0) {
  process.exitCode = 1;
}
