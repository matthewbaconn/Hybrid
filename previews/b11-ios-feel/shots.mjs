import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const OUT = path.join(HERE, "shots");
fs.mkdirSync(OUT, { recursive: true });

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp",
  ".json": "application/json", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json"
};
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(r);
});
await new Promise(ok => srv.listen(8010, "127.0.0.1", ok));
const ORIGIN = "http://127.0.0.1:8010";
const FONT_CSS = fs.readFileSync(path.join(ROOT, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

const today = "2026-12-18";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ME = {
  user: { id: "u1", name: "Alex Runner", email: "alex@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20) },
  profile: {
    name: "Alex", goal: "half", raceDate: add(today, 70), goalSec: 6300, weekly: 25, longest: 9,
    prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some",
    weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40
  },
  activities: [
    { id: "a1", date: add(today, -2), type: "Run", name: "Easy 5 mi", distance_mi: 5, moving_sec: 2700, avg_hr: 146, source: "garmin" },
    { id: "a2", date: add(today, -4), type: "WeightTraining", name: "Upper body strength", distance_mi: 0, moving_sec: 2400, source: "garmin" }
  ],
  food: [
    { id: "f1", date: today, meal: "Breakfast", name: "Greek yogurt with berries", cal: 240, protein: 20, carbs: 28, fat: 5 },
    { id: "f2", date: today, meal: "Lunch", name: "Chicken burrito bowl", cal: 680, protein: 45, carbs: 70, fat: 22 }
  ],
  done: [add(today, -2) + "-0"],
  health: [],
  features: { ask: true },
  strava: { available: true, connected: false },
  garmin: { available: true, connected: true },
  push: { key: "x", devices: 0 },
  settings: { tz: "America/New_York", run_time: "07:00" }
};

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const b = await chromium.launch();
const saved = [];

for (const mode of ["ios", "web"]) {
  for (const theme of ["dark", "light"]) {
    const ctx = await b.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      userAgent: IPHONE,
      timezoneId: "America/New_York",
      locale: "en-US"
    });
    await ctx.clock.setFixedTime(new Date("2026-12-18T14:00:00Z"));
    await ctx.addInitScript(({ native, th }) => {
      try {
        localStorage.setItem("hp-token", "test");
        localStorage.setItem("hy-nonew", "1");
        localStorage.setItem("hy-new", "9999");
        localStorage.setItem("hy-nask", String(Date.now()));
        localStorage.setItem("hy-ftour", "1");
        localStorage.setItem("hy-theme", th);
        localStorage.setItem("hy-actpop", "a1,a2");
      } catch (e) {}
      if (native) window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {} };
      document.addEventListener("DOMContentLoaded", () => {
        const st = document.createElement("style");
        st.textContent = "#splash{display:none!important}";
        document.head.append(st);
      });
    }, { native: mode === "ios", th: theme });

    const p = await ctx.newPage();
    await p.route(/fonts\.googleapis\.com/, r => r.fulfill({ contentType: "text/css", body: FONT_CSS }));
    await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
    await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => {
      const u = new URL(r.request().url());
      if (u.pathname === "/api/me") return r.fulfill({ json: ME });
      return r.fulfill({ json: { ok: true } });
    });

    const snap = async name => {
      await p.waitForTimeout(450);
      const file = `${mode}-${name}-${theme}.png`;
      await p.screenshot({ path: path.join(OUT, file) });
      saved.push(`previews/b11-ios-feel/shots/${file}`);
    };

    await p.goto(ORIGIN + "/index.html");
    await p.waitForSelector("#tabbar:not([hidden])", { timeout: 15000 });
    await p.evaluate(() => document.fonts && document.fonts.ready);
    await p.waitForTimeout(500);

    // 1. Today
    await snap("today");

    // 2. ... menu
    await p.click('[data-act="tabmenu"]');
    await p.waitForSelector("#lpm.on", { timeout: 5000 });
    await snap("tabmenu");

    // 3. More
    await p.click('#lpm [data-tab="more"]');
    await p.waitForSelector(".scard", { timeout: 5000 });
    await snap("more");

    // 4. Settings
    await p.click('[data-scr="settings"]');
    await p.waitForSelector(".scrbar", { timeout: 5000 });
    await snap("settings");

    // 5. Account -> Body and goals
    await p.click('[data-scr="set-acct"]');
    await p.waitForSelector('[data-scr="set-profile"]', { timeout: 5000 });
    await p.click('[data-scr="set-profile"]');
    await p.waitForSelector(".gform", { timeout: 5000 });
    await snap("body-goals");

    // 6. Food tab -> Add food sheet
    await p.click('#tabbar [data-tab="food"]');
    await p.waitForSelector('[data-act="faddopen"]', { timeout: 5000 });
    await p.click('[data-act="faddopen"]');
    await p.waitForSelector(".sheet.fadd", { timeout: 5000 });
    await snap("food-add");

    await ctx.close();
  }
}

await b.close();
srv.close();
console.log("Saved " + saved.length + " screenshots:\n" + saved.join("\n"));
