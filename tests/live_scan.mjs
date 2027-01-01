// Live barcode scanning (Dec 30, 2026). A made-up member, a mocked food database and a stand-in camera that shows a real EAN-13 barcode,
// read by the app's own reader. Checks: it reads by itself, the camera goes off every way out, and every fallback still works.
// Run: node tests/live_scan.mjs    THEME=light  SHOTS=<folder>
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import fs from "node:fs";
import {chromium} from "playwright";
import {BUILD13} from "../api/build13.mjs";
const {openApp, member, pageChecks, srv} = await import("../tools/build11_audit_shots.mjs");
const THEME = process.env.THEME || "dark", SHOTS = process.env.SHOTS || "", CODE = "0123456789012";
let bad = 0; const t = (ok, name, x) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || x === undefined ? "" : "\n     " + x)); };
const me = on => { const m = member(); m.features = {ask: true, friends: true, ...Object.fromEntries(BUILD13.map(k => [k, k !== "livescan" || on]))}; m.settings = {...m.settings, tips: ["today", "plan", "food", "training", "activities", "moved"]}; return m; };
// the camera: a box of oat bars on a table. window.__cam.show = true turns the barcode towards it
const CAM = code => {
  const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"], P = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"][+code[0]];
  const inv = x => [...x].map(c => c === "1" ? "0" : "1").join(""), rev = x => [...x].reverse().join("");
  let bits = "101"; for (let i = 1; i < 7; i++) bits += P[i - 1] === "L" ? L[+code[i]] : rev(inv(L[+code[i]])); bits += "01010"; for (let i = 7; i < 13; i++) bits += inv(L[+code[i]]); bits += "101";
  const C = window.__cam = {show: false, deny: "", streams: [], asks: 0};
  const draw = (g, W, H, n) => { g.fillStyle = "#6d5a48"; g.fillRect(0, 0, W, H); g.save(); g.translate(W / 2 + Math.sin(n / 9) * 3, H / 2); g.rotate(.05); g.fillStyle = "#e9dcc3"; g.fillRect(-470, -330, 940, 660); g.fillStyle = "#3f6b4a"; g.fillRect(-470, -330, 940, 130);
    g.fillStyle = "#fff"; g.font = "700 64px sans-serif"; g.textAlign = "center"; g.fillText("OAT BARS", 0, -240);
    if (C.show){ g.fillStyle = "#fff"; g.fillRect(-250, -130, 500, 270); g.fillStyle = "#111"; [...bits].forEach((b, i) => { if (b === "1") g.fillRect(-190 + i * 4, -105, 4, 190); }); g.font = "30px monospace"; g.fillText(code, 0, 122); }
    g.restore(); };
  Object.defineProperty(navigator, "mediaDevices", {configurable: true, value: {getUserMedia: async q => { C.asks++; C.q = JSON.stringify(q); if (C.wait) await new Promise(r => C.go = r); if (C.deny) throw new DOMException("no", C.deny);
    const c = document.createElement("canvas"); c.width = 1280; c.height = 720; const g = c.getContext("2d"); let n = 0; draw(g, 1280, 720, 0); const iv = setInterval(() => draw(g, 1280, 720, n++), 60); const s = c.captureStream(15); s.iv = iv; C.streams.push(s); return s; }}});
  C.on = () => C.streams.filter(s => s.getTracks().some(t => t.readyState === "live")).length;
};
const b = await chromium.launch();
async function app(on, native = true){
  const x = await openApp(b, {theme: THEME, native, me: me(on), dsf: 2, init: CAM, initArg: CODE}), looked = [];
  await x.p.route(/world\.openfoodfacts\.org/, r => { looked.push(r.request().url()); r.fulfill({json: {status: 1, product: {product_name: "Oat bar", brands: "", serving_size: "1 bar (40 g)", nutriments: {"energy-kcal_serving": 170, proteins_serving: 4, carbohydrates_serving: 27, fat_serving: 5}}}}); });
  await x.p.evaluate(() => { __t.setTab("food"); }); await x.p.waitForTimeout(400);
  const cam = () => x.p.evaluate(() => __cam.on()), scan = async () => { await x.p.locator('.fz-ways [data-act="bclive"]').click(); await x.p.waitForFunction(() => { const v = document.querySelector("#bcam video"); return v && v.videoWidth; }, null, {timeout: 8000}); };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, {recursive: true}); await x.p.waitForTimeout(500); await x.p.screenshot({path: SHOTS + "/" + n + "-" + THEME + ".png"}); };
  return {...x, looked, cam, scan, shot, text: () => x.p.evaluate(() => (document.querySelector(".back:not(.out) .fadd") || {innerText: ""}).innerText)};
}
try { await Promise.all([
  (async () => { const {ctx, p, errs, looked, cam, scan, shot, text} = await app(true); await shot("1-food");
    await scan(); t(await cam() === 1, "Scan opens the camera inside the app"); t(/environment/.test(await p.evaluate(() => __cam.q)) && /"audio":false/.test(await p.evaluate(() => __cam.q)), "the back camera, no microphone");
    await p.waitForTimeout(900); t(!looked.length && /Point the camera at the barcode/.test(await text()), "nothing is looked up before there is a barcode");
    await p.evaluate(() => __t.render()); await p.waitForTimeout(400); t(await p.evaluate(() => { const v = document.querySelector("#bcam video"); return !!v && !v.paused; }) && await cam() === 1, "the picture survives the screen being drawn again");
    const fit = (await p.evaluate(pageChecks, ".sheet.fadd")).filter(c => /sideways|offscreen|clipped|tap/.test(c.k)); t(!fit.length, "it fits the phone", JSON.stringify(fit));
    await p.evaluate(() => { __cam.show = true; }); const t0 = Date.now(); if (SHOTS){ await p.evaluate(() => { const r = ZXingWASM.readBarcodes; window.__r = r; }); }
    await p.waitForSelector(".bcres", {timeout: 9000}).catch(() => {}); t(/Oat bar/.test(await text()), "it reads the barcode by itself (" + (Date.now() - t0) + " ms here)", await text());
    t(looked.length === 1 && looked[0].includes("/" + CODE + ".json"), "one look-up, of exactly that number", looked.join()); t(await cam() === 0, "the camera is off once it's read"); await shot("3-found");
    await p.locator('.bcwrap [data-act="bclive"]').click(); await p.waitForSelector(".bcres", {timeout: 9000}); t(await cam() === 0, "Scan another works"); await p.evaluate(() => { __cam.show = false; });
    // every way out switches the camera off
    for (const [name, out] of [["Cancel", () => p.locator('.fadd [data-act="close"]').first().click()], ["a tap beside the sheet", () => p.evaluate(() => __t.close())], ["another tab", () => p.evaluate(() => { document.querySelector(".back").remove(); __t.setTab("today"); })]]){
      await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); __t.setTab("food"); }); await p.waitForTimeout(300); await scan(); await out(); await p.waitForTimeout(700); t(await cam() === 0, "the camera goes off: " + name); }
    await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); __t.setTab("food"); }); await p.waitForTimeout(300); await scan();
    const vis = v => p.evaluate(v => { Object.defineProperty(document, "visibilityState", {configurable: true, get: () => v}); document.dispatchEvent(new Event("visibilitychange")); }, v);
    await vis("hidden"); t(await cam() === 0, "the camera goes off: leaving the app"); await vis("visible"); await p.waitForTimeout(900); t(await cam() === 1, "and comes back with it");
    await p.locator('[data-act="bctype"]').click(); await p.waitForTimeout(300); t(await cam() === 0 && await p.locator("#bc-code").count() === 1, "Type number: a box, and the camera off");
    await p.locator("#bc-code").fill(CODE); await p.locator('[data-act="bclook"]').click(); await p.waitForSelector(".bcres"); t(/170 cal/.test(await text()), "a typed number still works");
    // closed while the phone is still asking for the camera
    await p.evaluate(() => { __t.close(); __cam.wait = true; }); await p.waitForTimeout(600); await p.locator('.fz-ways [data-act="bclive"]').click(); await p.waitForTimeout(200); await p.evaluate(() => { __t.close(); __cam.go(); }); await p.waitForTimeout(500); t(await cam() === 0, "closed before saying yes: the camera never stays on");
    { const e = errs.filter(x => !/wasm streaming|ArrayBuffer inst/.test(x)); t(!e.length, "no page errors", e.join(" | ")); }; await ctx.close(); })(),
  (async () => { const {ctx, p, shot, text, cam} = await app(true); await p.evaluate(() => { __cam.deny = "NotAllowedError"; }); await p.locator('.fz-ways [data-act="bclive"]').click(); await p.waitForSelector("#bc-code");
    t(/can't use the camera/.test(await text()) && await p.locator('label:has(#food-barcode)').count() === 1 && await cam() === 0, "camera refused: it says so, with the photo and the number still there", await text()); await shot("4-refused");
    await p.evaluate(() => { __t.close(); __cam.deny = "NotFoundError"; }); await p.waitForTimeout(600); await p.locator('.fz-ways [data-act="bclive"]').click(); await p.waitForSelector("#bc-code"); t(/didn't open/.test(await text()), "no camera: the same way out"); await ctx.close(); })(),
  (async () => { const {ctx, p, scan, shot} = await app(true); await p.route(/zxing_reader\.wasm|zxing-reader\.js/, r => setTimeout(() => r.continue().catch(() => {}), 4000)); await p.evaluate(() => { __cam.show = true; }); await scan(); await shot("2-camera"); await ctx.close(); })(),
  (async () => { const {ctx, p} = await app(false); t(!await p.locator('[data-act="bclive"]').count() && await p.locator("#fz-barcode").count() === 1, "while held: Scan takes a photo, as today"); t(await p.evaluate(() => __cam.asks) === 0, "and the camera isn't asked for"); await ctx.close(); })()
]); } finally { await b.close(); srv.close(); }
console.log(bad ? "\n" + bad + " FAILED" : "\nAll passed"); process.exit(bad ? 1 : 0);
