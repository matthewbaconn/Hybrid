// Log in and sign-up screens (Dec 7, Matthew: "a remember password checkbox and then users phones will remember it? And can
// we also add signing in Apple and google?"; Apple skipped, it needs a paid developer account). Mocks the API and Google's
// script in the browser (no live data, no real Google). Checks:
//   - password managers: the email box is the "username" (type email) and the password box "current-password" on log in,
//     "new-password" on sign-up, both with names, inside the form; reset's two boxes are "new-password"
//   - Google off (config null): no Google button and Google's script never loads
//   - Google on: an "or" line and Google's button on log in and sign-up, in dark and light, inside the screen
//   - sign-up with Google without the 18+ / terms box: says so and sends nothing; with it: one request with the box, the
//     name and the source, then the app signs in (token kept, Today shows)
//   - log in with Google for an email with no account (409): moves to sign-up and says why
//   - log in with Google for a member: signed in
//   - email and password log in still works and hands the password to the browser's password manager where it can
//   - after logging out, Welcome back fills in the last email that logged in on this phone (Dec 14)
//   cd api && node ../tests/signin_ui.mjs   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +(process.env.PORT || 8113);
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const SHOTS = process.env.SHOTS;
const meJ = {user: {id: "u1", name: "Casey Runner", email: "casey@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: null, activities: [], done: [], features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {devices: 0}};
// Google's script, stood in: draws a button that, when tapped, hands back the credential the test chose
const FAKE_GSI = `window.google = {accounts: {id: {
  initialize(o){ window.__gsiInit = o; },
  renderButton(el, o){ window.__gsiOpts = o; const b = document.createElement("button"); b.type = "button"; b.id = "fake-g"; b.textContent = o.text === "signup_with" ? "Sign up with Google" : "Continue with Google";
    // looks like Google's real "outline" button (white, grey border, the G on the left) so previews show what members see
    b.innerHTML = '<svg width="18" height="18" viewBox="0 0 48 48" style="position:absolute;left:12px;top:11px"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.6c-.5 2.9-2.2 5.4-4.7 7.1l7.3 5.7c4.3-4 6.8-9.9 6.8-17.3z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.3-5.7c-2 1.4-4.7 2.3-8.6 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>' + b.textContent;
    b.style.cssText = "position:relative;width:" + (o.width || 300) + "px;height:40px;border-radius:4px;background:#fff;color:#1f1f1f;border:1px solid #dadce0;font:500 14px Roboto,Arial,sans-serif"; b.onclick = () => window.__gsiInit.callback({credential: window.__cred || "header.payload.sig"}); el.appendChild(b); } }}};`;
const b = await chromium.launch();
async function open({google = true, theme = "dark", cfgDelay = 0, auth = () => ({status: 200, json: {token: "f".repeat(64), user: meJ.user}})} = {}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: SHOTS ? 2 : 1}), p = await ctx.newPage();
  const sent = [], gsiLoads = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(th => { try { localStorage.setItem("hy-theme", th); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hp-src", "ui-test"); } catch(e){} }, theme);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/accounts\.google\.com\/gsi\/client/, r => { gsiLoads.push(1); return r.fulfill({contentType: "text/javascript", body: FAKE_GSI}); });
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname, m = r.request().method();
    let body = null; try { body = JSON.parse(r.request().postData() || "null"); } catch(e){}
    if (m !== "GET") sent.push({path: u, body});
    if (u === "/api/auth/google/config") return new Promise(ok => setTimeout(ok, cfgDelay)).then(() => r.fulfill({json: {client_id: google ? "test.apps.googleusercontent.com" : null}}));
    if (u === "/api/auth/google" || u === "/api/login" || u === "/api/signup"){ const a = auth(u, body); return r.fulfill({status: a.status, json: a.json}); }
    if (u === "/api/me") return r.fulfill({json: meJ});
    return r.fulfill({json: u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}}); });
  await p.goto("http://localhost:" + PORT + "/?test=1");
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(700);
  return {p, ctx, sent, gsiLoads};
}
// the app's own Log in / Create account buttons (data-act), pressed the way a tap does
const toAuth = async (p, view) => { await p.evaluate(v => { const b = document.createElement("button"); b.dataset.act = v === "signup" ? "authsignup" : "authlogin"; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); }, view);
  await p.waitForSelector("#authform"); await p.waitForTimeout(400); };
const attrs = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); return e ? {ac: e.getAttribute("autocomplete"), name: e.name, type: e.type, inForm: !!e.closest("form#authform")} : null; }, sel);

// 0. Dec 8: Google's on/off answer lands after the member started typing: the boxes keep what they typed, and the button appears
{ const {p, ctx} = await open({cfgDelay: 2500});
  await toAuth(p, "login");
  await p.fill("#a-email", "fast@typer.test"); await p.fill("#a-pass", "typed-before-google");
  await p.waitForSelector("#fake-g", {timeout: 8000}).catch(() => {});
  const v = await p.evaluate(() => [document.querySelector("#a-email").value, document.querySelector("#a-pass").value, !!document.querySelector("#fake-g")]);
  t(v[0] === "fast@typer.test" && v[1] === "typed-before-google" && v[2], "typing before Google's answer: email and password are kept and the Google button appears (" + JSON.stringify(v.map((x, i) => i === 1 ? !!x : x)) + ")");
  await ctx.close(); }

// 1. password managers + Google off
{ const {p, ctx, gsiLoads} = await open({google: false});
  await toAuth(p, "login");
  const em = await attrs(p, "#a-email"), pw = await attrs(p, "#a-pass");
  t(em && em.ac === "username" && em.type === "email" && em.name === "email" && em.inForm, "log in: the email box is the username for password managers (" + JSON.stringify(em) + ")");
  t(pw && pw.ac === "current-password" && pw.name === "password" && pw.inForm, "log in: the password box is current-password (" + JSON.stringify(pw) + ")");
  t(await p.locator("#gbtn").count() === 0 && gsiLoads.length === 0, "Google off: no Google button, and Google's script never loads");
  await toAuth(p, "signup");
  const pw2 = await attrs(p, "#a-pass"), em2 = await attrs(p, "#a-email");
  t(pw2 && pw2.ac === "new-password" && em2 && em2.ac === "username", "sign-up: username + new-password, so the phone offers a strong password and saves it");
  await p.goto("http://localhost:" + PORT + "/?test=1#reset=" + "c".repeat(64)); await p.waitForSelector("#a-pass2", {timeout: 8000});
  t((await attrs(p, "#a-pass")).ac === "new-password" && (await attrs(p, "#a-pass2")).ac === "new-password", "reset: both boxes are new-password");
  // Dec 22: a used or expired link says so and offers a new one right there
  await p.route(/\/api\/password\/reset$/, r => r.fulfill({status: 400, json: {error: "That reset link has expired or was already used. Ask for a new one."}}));
  t(await p.locator('#authform .lgA-foot [data-act="authforgot"]').count() === 0, "reset: no new-link button before anything went wrong");
  await p.fill("#a-pass", "Secret-pass-123!"); await p.fill("#a-pass2", "Secret-pass-123!"); await p.click("#authform button[type=submit]"); await p.waitForTimeout(700);
  const again = p.locator('#authform [data-act="authforgot"]');
  t(/already used/.test(await p.innerText("#authform .err")) && await again.count() === 1, "reset: a used link says so and has an Email me a new link button");
  if (await again.count()) await again.click(); await p.waitForTimeout(400);
  t(/Reset password/.test(await p.innerText("#authform")) && await p.locator("#a-email").count() === 1, "reset: the button opens the email step");
  await ctx.close(); }

// 2. Google on: the button, dark and light
for (const theme of ["dark", "light"]){
  const {p, ctx, gsiLoads} = await open({theme});
  for (const view of ["login", "signup"]){
    await toAuth(p, view); await p.waitForSelector("#fake-g", {timeout: 5000}).catch(() => {});
    const r = await p.evaluate(() => { const g = document.querySelector("#fake-g"), or = document.querySelector(".gsi-or"); const b = g && g.getBoundingClientRect();
      return {g: !!g, or: or ? or.textContent.trim() : "", text: g && g.textContent, left: b && Math.round(b.left), right: b && Math.round(b.right), w: innerWidth, opts: window.__gsiOpts}; });
    t(r.g && /^or\b/.test(r.or) && r.left >= 0 && r.right <= r.w, theme + ", " + view + ": an 'or' line and Google's button, inside the screen (" + r.text + ")");
    t(r.opts && r.opts.theme === "outline" && r.opts.logo_alignment === "left" && r.opts.text === (view === "signup" ? "signup_with" : "continue_with"), theme + ", " + view + ": Google's standard white button, G on the left, says " + (view === "signup" ? "Sign up" : "Continue"));
    if (view === "signup"){   // Dec 7 (Matthew: "the black is just ugly and the location of it is too"): the partner logos sit under the buttons, no black box
      const w = await p.evaluate(() => { const ww = document.querySelector("#authform .ww"), g = document.querySelector("#gbtn"), sub = document.querySelector("#authform button[type=submit]");
        const vis = s => [...document.querySelectorAll(s)].filter(e => e.offsetParent).map(e => e.getAttribute("src"));
        return ww && {below: ww.getBoundingClientRect().top >= Math.max(sub.getBoundingClientRect().bottom, g ? g.getBoundingClientRect().bottom : 0), bg: getComputedStyle(ww.querySelector(".ww-row")).backgroundColor, strava: vis("#authform .ww-s")}; });
      t(w && w.below, theme + ", sign-up: the 'Connects to' logos sit under the buttons, not above the form");
      t(await p.evaluate(() => { const l = document.querySelector('#authform [data-act="authlogin"]'), ww = document.querySelector("#authform .ww"); return !!(l && ww && l.getBoundingClientRect().bottom <= ww.getBoundingClientRect().top); }), theme + ", sign-up: 'Already have an account? Log in' sits above the logos");
      const gw = await p.evaluate(() => { const g = document.querySelector("#gbtn").getBoundingClientRect(), s = document.querySelector("#authform button[type=submit]").getBoundingClientRect(); return Math.abs(g.width - s.width) <= 2 || g.width >= 399; });
      t(gw, theme + ", sign-up: the box for Google's button is as wide as Create account");
      // Dec 15 (build 9 audit): the buttons ran edge to edge while the fields sat 16px in (Dec 22: the fields sit in one inset card, like Log in)
      const edge = await p.evaluate(() => { const e0 = document.querySelector("#authform input[type=email], #a-email"), f = (e0.closest(".lgA-card") || e0).getBoundingClientRect(), s = document.querySelector("#authform button[type=submit]").getBoundingClientRect(); return Math.abs(f.left - s.left) <= 1 && Math.abs(f.right - s.right) <= 1; });
      t(edge, theme + ", sign-up: Create account lines up with the fields, not edge to edge");
      t(w && /rgba\(0, 0, 0, 0\)|transparent/.test(w.bg) && w.strava.length === 1 && w.strava[0].includes(theme === "light" ? "orange" : "white"), theme + ", sign-up: no box behind the logos, Strava's " + (theme === "light" ? "orange" : "white") + " badge (" + JSON.stringify(w) + ")");
    }
    if (SHOTS) await p.screenshot({path: SHOTS + "/" + theme + "-" + view + ".png", fullPage: true});
  }
  t(gsiLoads.length === 1, theme + ": Google's script loads once");
  await ctx.close(); }

// 3. sign-up with Google
{ const {p, ctx, sent} = await open({auth: (u, body) => u === "/api/auth/google" ? {status: 200, json: {token: "a".repeat(64), user: meJ.user, created: true}} : {status: 500, json: {}}});
  await toAuth(p, "signup"); await p.waitForSelector("#fake-g");
  await p.fill("#a-name", "Casey"); await p.click("#fake-g"); await p.waitForTimeout(300);
  t(sent.filter(s => s.path === "/api/auth/google").length === 0 && /18 or older/.test(await p.textContent("#authform .err")), "sign-up with Google, box not ticked: says so and sends nothing");
  await p.check("#a-agree"); await p.click("#fake-g");
  // the tab bar can already show before sign-in (guest Today), so wait for the sign-in itself
  await p.waitForFunction(() => localStorage.getItem("hp-token") && !document.querySelector("#authform"), null, {timeout: 8000}).catch(() => {});
  const g = sent.filter(s => s.path === "/api/auth/google");
  t(g.length === 1 && g[0].body.agree === true && g[0].body.name === "Casey" && g[0].body.src === "ui-test" && g[0].body.credential === "header.payload.sig", "box ticked: one request with the credential, the box, the name and the source");
  t(await p.evaluate(() => localStorage.getItem("hp-token")) === "a".repeat(64) && await p.locator("#authform").count() === 0, "signed in: token kept, the sign-up screen is gone");
  await ctx.close(); }

// 3b. Dec 22 (Matthew: "Yes, line it up"): the email form needs a first name. A blank one (or only spaces) sends nothing and keeps
// what was typed; Google (and Apple) sign-up never asks for it
{ const {p, ctx, sent} = await open({auth: u => u === "/api/signup" || u === "/api/auth/google" ? {status: 200, json: {token: "b".repeat(64), user: meJ.user, created: true}} : {status: 500, json: {}}});
  const signups = () => sent.filter(s => s.path === "/api/signup"), errT = () => p.textContent("#authform .err");
  await toAuth(p, "signup"); await p.waitForSelector("#fake-g");
  t(await p.getAttribute("#a-name", "placeholder") === "Required" && await p.getAttribute("#a-name", "aria-required") === "true", "email sign-up: First name says Required, on screen and to VoiceOver");
  await p.fill("#a-email", "new@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.check("#a-agree");
  for (const [v, what] of [["", "blank"], ["   ", "only spaces"]]){
    await p.fill("#a-name", v); await p.click('#authform [type="submit"]'); await p.waitForTimeout(300);
    t(signups().length === 0 && await p.locator("#authform").count() === 1 && /Enter your first name/.test(await errT()), "email sign-up, first name " + what + ": says so and sends nothing");
    if (!await p.locator("#authform").count()) break; }
  if (await p.locator("#authform").count()){
    t(await p.inputValue("#a-email") === "new@t.test" && await p.inputValue("#a-pass") === "Testpass123-1!" && await p.isChecked("#a-agree"), "the email, password and box are kept");
    await p.fill("#a-name", " Casey "); await p.click('#authform [type="submit"]');
    await p.waitForFunction(() => localStorage.getItem("hp-token"), null, {timeout: 8000}).catch(() => {});
    t(signups().length === 1 && signups()[0].body.name === "Casey", "with a first name: one sign-up request, with the name"); }
  await ctx.close(); }
{ const {p, ctx, sent} = await open({auth: u => u === "/api/auth/google" ? {status: 200, json: {token: "c".repeat(64), user: meJ.user, created: true}} : {status: 500, json: {}}});
  await toAuth(p, "signup"); await p.waitForSelector("#fake-g"); await p.check("#a-agree"); await p.click("#fake-g");
  await p.waitForFunction(() => localStorage.getItem("hp-token"), null, {timeout: 8000}).catch(() => {});
  t(sent.filter(s => s.path === "/api/auth/google").length === 1, "sign-up with Google, first name blank: goes through as before");
  await ctx.close(); }

// 4. log in with Google, no account yet -> sign-up
{ const {p, ctx} = await open({auth: u => u === "/api/auth/google" ? {status: 409, json: {error: "No Mileset account uses new@t.test yet. Tick the 18+ and terms box, then continue with Google to create one."}} : {status: 500, json: {}}});
  await toAuth(p, "login"); await p.waitForSelector("#fake-g"); await p.click("#fake-g"); await p.waitForTimeout(600);
  t(await p.locator("#a-agree").count() === 1 && /No Mileset account uses new@t\.test/.test(await p.textContent("#authform .err")) && await p.locator("#a-agree").count() === 1,
    "log in with Google, no account: moves to sign-up, says why, shows the box");
  await ctx.close(); }

// 5. log in with Google, a member
{ const {p, ctx} = await open({auth: u => u === "/api/auth/google" ? {status: 200, json: {token: "b".repeat(64), user: meJ.user}} : {status: 500, json: {}}});
  await toAuth(p, "login"); await p.waitForSelector("#fake-g"); await p.click("#fake-g");
  await p.waitForFunction(() => !document.querySelector("#authform"), null, {timeout: 8000}).catch(() => {});
  t(await p.evaluate(() => localStorage.getItem("hp-token")) === "b".repeat(64) && await p.locator("#authform").count() === 0, "log in with Google, a member: signed in (token kept, the log-in screen is gone)");
  await ctx.close(); }

// 6. email and password still work, and the password goes to the password manager where the browser has one
{ const {p, ctx, sent} = await open();
  await p.evaluate(() => { window.__stored = null; if (window.PasswordCredential) navigator.credentials.store = c => { window.__stored = {id: c.id, pw: c.password}; return Promise.resolve(c); }; });
  await toAuth(p, "login"); await p.fill("#a-email", "casey@t.test"); await p.fill("#a-pass", "Secret-pass-123!"); await p.click("#authform button[type=submit]");
  await p.waitForFunction(() => !document.querySelector("#authform"), null, {timeout: 8000}).catch(() => {});
  const l = sent.filter(s => s.path === "/api/login"), st = await p.evaluate(() => ({has: !!window.PasswordCredential, s: window.__stored}));
  t(l.length === 1 && l[0].body.email === "casey@t.test" && l[0].body.password === "Secret-pass-123!" && await p.evaluate(() => localStorage.getItem("hp-token")) === "f".repeat(64), "email and password log in still works");
  t(!st.has || (st.s && st.s.id === "casey@t.test" && st.s.pw === "Secret-pass-123!"), "the browser's password manager is handed the login (" + (st.has ? "PasswordCredential" : "not in this browser") + ")");
  // 7. Dec 14 ("Save my info"): logged out on this phone, "Welcome back" has the email filled in; sign-up stays blank
  t(await p.evaluate(() => localStorage.getItem("hp-last-email")) === "casey@t.test", "the email that logged in is kept on this phone");
  await p.evaluate(() => localStorage.removeItem("hp-token")); await p.reload(); await p.waitForTimeout(900);
  await toAuth(p, "login"); const pre = await p.inputValue("#a-email");
  await toAuth(p, "signup"); const preUp = await p.inputValue("#a-email");
  t(pre === "casey@t.test" && preUp === "", "after logging out, Welcome back fills in the email and Create account doesn't (" + JSON.stringify([pre, preUp]) + ")");
  // 8. Dec 15 (Matthew: "theres no remember me box when logging in"): Welcome back has a ticked Remember me box; sign-up doesn't.
  //    Unticked: the log-in isn't kept past closing the app and the email isn't kept
  await toAuth(p, "login"); const rm = await p.evaluate(() => { const e = document.querySelector("#a-remember"); return e ? e.checked && !!e.closest("form#authform") : null; });
  await toAuth(p, "signup"); const rmUp = await p.locator("#a-remember").count();
  t(rm === true && rmUp === 0, "Welcome back shows a ticked Remember me box, Create account doesn't");
  await toAuth(p, "login"); await p.uncheck("#a-remember"); await p.fill("#a-email", "casey@t.test"); await p.fill("#a-pass", "Secret-pass-123!"); await p.click("#authform button[type=submit]");
  await p.waitForFunction(() => !document.querySelector("#authform"), null, {timeout: 8000}).catch(() => {});
  const kept = await p.evaluate(() => ({ls: localStorage.getItem("hp-token"), ss: sessionStorage.getItem("hp-token"), em: localStorage.getItem("hp-last-email")}));
  t(!kept.ls && kept.ss === "f".repeat(64) && !kept.em && await p.locator("#authform").count() === 0, "Remember me unticked: logged in for now, but nothing kept for next time (" + JSON.stringify({ls: !!kept.ls, ss: !!kept.ss, em: !!kept.em}) + ")");
  await ctx.close(); }

await b.close(); srv.close();
console.log(bad ? bad + " failed" : "Sign-in screens OK");
process.exit(bad ? 1 : 0);
