// Option A Guided Onboarding (Build 11) full verification + iPhone screenshot generator.
// Saves iPhone-size (393x852) PNG screenshots of every onboarding & sign-up screen to previews/b11-onboarding-a/shots/.
//   node tests/onboarding_guided.mjs
import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = path.join(root, "previews", "b11-onboarding-a", "shots");
fs.mkdirSync(SHOTS, { recursive: true });

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"
};
const PORT = 8765;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(r);
});
await new Promise(r => srv.listen(PORT, r));

let fails = 0;
const t = (ok, name, extra) => {
  console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : " :: " + extra));
  if (!ok) fails++;
};

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const savedShots = [];

async function openIOS({ theme = "dark", gClient = "test.apps.googleusercontent.com" } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: theme,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"
  });
  const p = await ctx.newPage();
  const state = { hkAuthCalls: 0, pushPermCalls: 0, localNotifCalls: 0, signupBodies: [], savedProf: null };

  await p.addInitScript(th => {
    try {
      Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true });
      localStorage.setItem("hy-theme", th);
      localStorage.setItem("hp-intro-seen", "1");
      sessionStorage.setItem("hp-intro-seen", "1");
    } catch (e) {}
    window.__cap = { hkAuth: 0, pushPerm: 0, localPerm: 0 };
    window.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "ios",
      Plugins: {
        MilesetHealthKit: {
          async isAvailable() { return { available: true }; },
          async requestAuthorization() { window.__cap.hkAuth++; return { granted: true }; },
          async enableBackgroundDelivery() { return { enabled: true }; },
          async syncData() { return { tz: "America/New_York", workouts: [], sleep: [], hrv: [], rhr: [], days: [] }; }
        },
        MilesetAppleAuth: {
          async authorize() { return { identityToken: "apple.id.jwt", user: "001.apple", email: "casey@mileset.app", fullName: "Casey" }; }
        },
        PushNotifications: {
          async checkPermissions() { return { receive: window.__cap.pushPerm > 0 ? "granted" : "prompt" }; },
          async requestPermissions() { window.__cap.pushPerm++; return { receive: "granted" }; },
          async register() { return {}; },
          addListener() { return { remove: async () => {} }; }
        },
        LocalNotifications: {
          async checkPermissions() { return { display: window.__cap.localPerm > 0 ? "granted" : "prompt" }; },
          async requestPermissions() { window.__cap.localPerm++; return { display: "granted" }; },
          async schedule() {},
          async cancel() {}
        },
        Haptics: {
          async notification() {},
          async impact() {}
        }
      }
    };
  }, theme);

  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    const raw = r.request().postData();
    const body = raw ? JSON.parse(raw) : {};
    if (u.pathname === "/api/founding") return r.fulfill({ json: { left: 42, max: 100, members: 58 } });
    if (u.pathname === "/api/auth/google/config") return r.fulfill({ json: { client_id: gClient, ios_client_id: gClient } });
    if (u.pathname === "/api/signup") { state.signupBodies.push(body); return r.fulfill({ json: { token: "tok-guided", user: { id: "ug1", name: body.name || "Casey", email: body.email, terms_at: "2026-12-18" } } }); }
    if (u.pathname === "/api/me") return r.fulfill({ json: { user: { id: "ug1", name: "Casey", email: "casey@mileset.app", terms_at: "2026-12-18" }, profile: state.savedProf, activities: [], health: [], food: [], push: { ios_ready: true, devices: 0 } } });
    if (u.pathname === "/api/profile" && m === "PUT") { state.savedProf = body.profile; return r.fulfill({ json: { ok: true } }); }
    return r.fulfill({ json: { ok: true } });
  });

  await p.goto("http://localhost:" + PORT + "/index.html");
  await p.waitForSelector(".welcome h1", { timeout: 10000 });
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(500);
  return { ctx, p, state };
}

async function snap(p, file) {
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(350);
  const full = path.join(SHOTS, file);
  await p.screenshot({ path: full, fullPage: true });
  savedShots.push("previews/b11-onboarding-a/shots/" + file);
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  t(!overflow, "no horizontal overflow on " + file);
}

try {
  // Full walkthrough capturing EVERY screen in iPhone size (Dark)
  const { ctx, p, state } = await openIOS({ theme: "dark" });

  // 1. Welcome
  const wel = await p.evaluate(() => ({
    hasMark: !!document.querySelector(".wel-mark") && document.querySelector(".wel-mark").getAttribute("src") === "brand/mileset-mark-192.png",
    hasStart: document.querySelector('[data-act="d1"]')?.textContent?.trim(),
    hasLogin: document.querySelector('[data-act="authlogin"]')?.textContent?.trim(),
    hasSample: document.querySelectorAll('[data-act="sample"]').length,
    bolts: Array.from(document.querySelectorAll("svg path")).filter(el => (el.getAttribute("d") || "").includes("14a1 1 0 0 1-.78")).length
  }));
  t(wel.hasMark, "Welcome uses real Mileset mark");
  t(wel.hasStart === "Get started" && wel.hasLogin === "Log in" && wel.hasSample === 0, "Welcome has strictly Get started and Log in paths");
  t(wel.bolts === 0, "Welcome has zero lightning bolt SVGs");
  await snap(p, "01-welcome.png");

  // 2. What do you train? (multi-select: Running + Lose weight + Strength)
  await p.click('[data-act="d1"]');
  await p.waitForSelector("#obg-h");
  t((await p.innerText("#obg-h")).trim() === "What do you train?", "Screen 1 asks What do you train? once");
  await p.click('[data-act="gpick"][data-k="pick"][data-v="run"]');
  await p.click('[data-act="gpick"][data-k="pick"][data-v="bike"]');
  await p.click('[data-act="gpick"][data-k="pick"][data-v="lose"]');
  await p.click('[data-act="gpick"][data-k="pick"][data-v="strength"]');
  t(await p.locator('.ob-list [data-act="gpick"][aria-pressed="true"]').count() === 4, "Multiple goals can be picked with red checkmarks");
  // Verify NO green, orange, or purple computed background on selected checkmarks
  const colorsOk = await p.evaluate(() => {
    const chk = document.querySelector('.ob-row[aria-pressed="true"] .ob-chk');
    if (!chk) return false;
    const cs = getComputedStyle(chk);
    return !/142,\s*209|34,\s*197|16,\s*185|255,\s*140|147,\s*51/i.test(cs.color + cs.borderColor + cs.backgroundColor);
  });
  t(colorsOk, "Selected checkmark stays strictly Mileset red (no green/orange/purple)");
  await snap(p, "02-train-goals.png");

  // 3. Lose weight -> Weight & Goal scroll wheels IMMEDIATELY right after!
  await p.click('[data-act="gnext"]');
  await p.waitForSelector("#wh-cur");
  t((await p.innerText("#obg-h")).trim() === "Your weight and goal", "Lose weight opens scroll wheels immediately after train goals");
  await snap(p, "03-weight-wheels-lb.png");
  // Test lb -> kg toggle + wheel snap click
  await p.click('[data-act="gunit"][data-v="metric"]');
  await p.waitForTimeout(150);
  t(await p.locator('#wh-cur .ob-wh-opt').first().innerText().then(x => /kg/.test(x)), "Unit toggle switches wheels to kg");
  await p.click('#wh-goal [data-act="gwsnap"][data-v="72"]');
  await p.waitForTimeout(250);
  t(/72 kg/.test(await p.innerText("#g-wdelta")), "Goal wheel snap updates delta summary cleanly");
  await p.click('[data-act="gunit"][data-v="imperial"]');
  await p.waitForTimeout(150);

  // 4. Main focus (Running + Cycling both selected)
  await p.click('[data-act="gnext"]');
  await p.waitForSelector('[data-act="gpick"][data-k="sport"]');
  t((await p.innerText("#obg-h")).trim() === "Which one is your main focus?", "2+ cardio picks ask main focus without repeating train question");
  await p.click('[data-act="gpick"][data-k="sport"][data-v="run"]');
  await snap(p, "04-main-focus.png");

  // 5. Distance / goal
  await p.click('[data-act="gnext"]');
  await p.waitForSelector('[data-act="gpick"][data-k="goal"]');
  await p.click('[data-act="gpick"][data-k="goal"][data-v="half"]');
  await snap(p, "05-distance.png");

  // 6. Race-day date picker
  await p.click('[data-act="gnext"]');
  await p.waitForSelector("#g-rdate");
  t((await p.innerText("#obg-h")).trim() === "When is race day?", "Race distance shows race-day date picker");
  await snap(p, "06-race-date.png");

  // 7. Lifting days
  await p.click('[data-act="gnext"]');
  await p.waitForSelector('[data-act="gpick"][data-k="lifts"]');
  await snap(p, "07-lifting-days.png");

  // 8. Training days
  await p.click('[data-act="gnext"]');
  await p.waitForSelector('[data-act="gpick"][data-k="days"]');
  await snap(p, "08-training-days.png");

  // 9. Long session day
  await p.click('[data-act="gnext"]');
  await p.waitForSelector('[data-act="gpick"][data-k="longDay"]');
  await snap(p, "09-long-day.png");

  // 10. Wearables list (Apple Health, Garmin Connect, Oura, WHOOP, COROS, Strava)
  await p.click('[data-act="gnext"]');
  await p.waitForSelector('[data-act="gpick"][data-k="wearable"]');
  const wearTxt = await p.innerText(".ob-list");
  t(["Apple Health", "Garmin Connect", "Oura", "WHOOP", "COROS", "Strava"].every(w => wearTxt.includes(w)), "Wearables list shows all 6 expected devices/apps");
  await p.click('[data-act="gpick"][data-k="wearable"][data-v="apple"]');
  await p.click('[data-act="gpick"][data-k="wearable"][data-v="garmin"]');
  await snap(p, "10-wearables.png");

  // 11. Apple Health primer BEFORE Apple prompt
  await p.click('[data-act="gnext"]');
  await p.waitForSelector('[data-act="gahallow"]');
  t(await p.evaluate(() => window.__cap.hkAuth) === 0, "HealthKit authorization is NOT requested before primer button tap");
  t(await p.locator('img[src="brand/works-with-apple-health.svg"]').count() === 1, "Apple Health primer uses official badge");
  await snap(p, "11-apple-health-primer.png");
  await p.click('[data-act="gahallow"]');
  await p.waitForSelector('[data-act="gnotifallow"]');
  t(await p.evaluate(() => window.__cap.hkAuth) === 1, "Tapping Allow Apple Health triggers HealthKit authorization");

  // 12. Notifications primer with lock screen samples BEFORE Apple prompt
  t(await p.evaluate(() => window.__cap.pushPerm) === 0, "Notification authorization is NOT requested before primer button tap");
  t(await p.locator(".ob-lock-msg").count() === 2 && await p.locator('.ob-lock-msg img[src="brand/mileset-mark-192.png"]').count() === 2, "Notifications primer displays 2 sample lock-screen messages with Mileset mark");
  await snap(p, "12-notifications-primer.png");
  await p.click('[data-act="gnotifallow"]');

  // 13. Building ring with rising percentage -> Your plan is ready (no Option C fill-in)
  await p.waitForSelector(".ob-ring #ob-bpct", { timeout: 4000 });
  t((await p.innerText("#obg-h")).trim() === "Building your plan", "Building your plan ring renders");
  const pctTxt1 = (await p.innerText("#ob-bpct")).trim();
  const pct1 = parseInt(pctTxt1, 10);
  t(/^\d+%$/.test(pctTxt1) && pct1 >= 0 && pct1 < 100, "Building ring shows initial percentage (" + pctTxt1 + ")");
  t(await p.locator(".d1lock, .pvw, .obg-ready").count() === 0, "No Option C week fill-in behind building ring");
  await p.waitForTimeout(260);
  const pctTxt2 = (await p.innerText("#ob-bpct")).trim();
  const pct2 = parseInt(pctTxt2, 10);
  t(/^\d+%$/.test(pctTxt2) && pct2 > pct1 && pct2 <= 100, "Building percentage rises (" + pctTxt1 + " -> " + pctTxt2 + ")");
  await p.screenshot({ path: path.join(SHOTS, "13-building-plan.png"), fullPage: true });
  savedShots.push("previews/b11-onboarding-a/shots/13-building-plan.png");

  await p.waitForSelector(".obg-ready", { timeout: 10000 });
  t((await p.innerText("#obg-h")).trim() === "Your plan is ready", "Your plan is ready renders after building ring");
  t(await p.locator('.obg-ready-mark svg.mark').count() === 1, "Plan ready screen displays Mileset mark");
  await snap(p, "14-plan-ready.png");

  // 14. Sign-up screen: Continue with Apple, Continue with Google, email + live password checklist
  await p.click('[data-act="gsave"]');
  await p.waitForSelector("#authform");
  t(await p.innerText('[data-act="appleauth"]') === "Continue with Apple", "Continue with Apple button present");
  t(await p.innerText('[data-act="googleauth"]') === "Continue with Google", "Continue with Google button present");
  await p.fill("#a-email", "casey@mileset.app");

  // Weak password checks live checklist
  await p.fill("#a-pass", "lowercaseonly");
  let chk = await p.evaluate(() => Array.from(document.querySelectorAll("#pw-str li")).map(el => el.classList.contains("met")));
  t(chk[0] === true && chk[1] === false && chk[2] === false, "Live checklist updates: 10+ met, capital & special unmet");
  await p.check("#a-agree");
  await p.click('#authform [type="submit"]');
  await p.waitForTimeout(200);
  t(state.signupBodies.length === 0 && /capital/i.test(await p.innerText("#authform .err")), "Client rejects missing capital letter before calling server");
  await snap(p, "15-signup-checklist-partial.png");

  // Satisfy all 3 password rules
  await p.fill("#a-pass", "Mileset-Runner-11!");
  chk = await p.evaluate(() => Array.from(document.querySelectorAll("#pw-str li")).map(el => el.classList.contains("met")));
  t(chk[0] === true && chk[1] === true && chk[2] === true, "Live checklist marks all 3 rules met in red");
  await snap(p, "16-signup-checklist-ready.png");

  await p.click('#authform [type="submit"]');
  await p.waitForSelector("#tabbar:not([hidden])", { timeout: 15000 });
  t(state.signupBodies.length === 1 && state.savedProf && state.savedProf.goal === "half" && state.savedProf.trackWeight === true, "Guided plan saves directly after sign-up and enters app");

  await ctx.close();

  // Password reset screen also enforces new rules & shows live checklist + Light mode Welcome/Weight preview
  const light = await openIOS({ theme: "light" });
  await light.p.goto("http://localhost:" + PORT + "/index.html#reset=" + "b".repeat(64));
  await light.p.waitForSelector("#a-pass2", { timeout: 8000 });
  t(await light.p.locator("#pw-str .pw-chk li").count() === 3, "Password reset renders 3-rule live checklist");
  await light.p.fill("#a-pass", "WeakNoSpecial1");
  await light.p.fill("#a-pass2", "WeakNoSpecial1");
  await light.p.click('#authform [type="submit"]');
  t(/special/i.test(await light.p.innerText("#authform .err")), "Password reset enforces special character on client");
  await light.p.fill("#a-pass", "Strong-Reset-11!");
  await light.p.fill("#a-pass2", "Strong-Reset-11!");
  await snap(light.p, "17-password-reset-light.png");

  await light.p.goto("http://localhost:" + PORT + "/index.html");
  await light.p.waitForSelector(".welcome h1");
  await light.p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, { timeout: 8000 }).catch(() => {});
  await light.p.waitForTimeout(400);
  await snap(light.p, "18-welcome-light.png");
  await light.ctx.close();
} finally {
  await browser.close();
  srv.close();
}

console.log("Saved " + savedShots.length + " screenshots to " + SHOTS);
console.log(fails ? fails + " failed" : "ALL GUIDED ONBOARDING TESTS PASSED");
process.exit(fails ? 1 : 0);
