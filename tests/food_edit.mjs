// Edit food (Jan 1, 2027; a member couldn't change a food once it was logged). The real app against the real Worker on a throwaway database:
// what Save sends is read back from the database. Name, amount, numbers, meal and day, Undo, delete, no signal (sent and not yet sent food),
// a fast that is running, a food deleted on another phone, and the layout on small, usual and big phones.
// Run: node tests/food_edit.mjs     SHOTS=<folder> saves pictures (dark and light)
import fs from "node:fs";
import {kit} from "./path_kit.mjs";
const T = "2027-01-01", Y = "2026-12-31", SHOTS = process.env.SHOTS, theme = process.env.THEME || "dark"; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const k = await kit({wall: true, theme, ios: !!process.env.IOS, settings: {ai: true}, profile: {name: "Casey", goal: "half", start: "2026-12-28", raceDate: "2027-03-21", weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, heightIn: 70, age: 31, sex: "m", lifts: 2, liftExp: "Some", days: [0, 2, 4, 6], longDay: 6},
  seed: async ({req}) => { await req("POST", "/api/food", {date: T, meal: "Breakfast", items: [{name: "Oatmeal with berries", cal: 333, protein: 11, carbs: 55, fat: 7}]}); await req("POST", "/api/food", {date: T, meal: "Lunch", items: [{name: "Chicken rice bowl", cal: 680, protein: 45, carbs: 80, fat: 16}]}); await req("POST", "/api/food", {date: Y, meal: "Dinner", items: [{name: "Salmon", cal: 500, protein: 40, carbs: 5, fat: 30}]}); }});
const {p, t, raw, uid, net} = k;
const db = n => raw.prepare("SELECT * FROM food WHERE user_id = ? AND name = ?").get(uid, n), wait = ms => p.waitForTimeout(ms), has = async n => (await p.locator(".fz .fd-r .fd-n b:visible").allTextContents()).includes(n);
const row = n => p.locator(".fz .fd-r:visible", {hasText: n}), open = async n => { await row(n).locator(".fd-n").click(); await p.waitForSelector(".sheet.fed"); await wait(600); }, val = id => p.inputValue("#fed-" + id);
const save = async () => { await p.click('.fed [data-act="fedsave"]'); await wait(700); }, off = () => p.locator('.fed [data-act="fedsave"]').isDisabled(), toast = async () => (await p.locator(".toast").allTextContents()).join(), undo = async () => { await p.click(".toast-undo"); await wait(700); };
const setDay = d => p.evaluate(d => { const e = document.getElementById("fed-date"); e.value = d; e.dispatchEvent(new Event("input", {bubbles: true})); }, d), day = async d => { await p.click('.fz .fd-d[data-date="' + d + '"]:visible'); await wait(400); };
const box = () => p.evaluate(() => JSON.parse(localStorage.getItem("hy-outbox") || "[]")), online = async () => { net.down = false; await p.evaluate(() => dispatchEvent(new Event("online"))); await wait(1500); };
const shot = async n => { if (SHOTS) await p.screenshot({path: SHOTS + "/" + n + "-" + theme + ".png"}); };
const step = async (name, f) => { try { await f(); } catch(e){ t(false, name + " stopped", String(e.message || e).slice(0, 400)); if (SHOTS) await p.screenshot({path: SHOTS + "/fail.png"}); await p.evaluate(() => { const x = document.querySelector('.back:not(.out) [data-act="close"]'); if (x) x.click(); }).catch(() => {}); net.down = false; await wait(600); } };
await k.open("#food").catch(() => {}); if (!await p.locator(".fz:visible").count()) await p.click('#tabbar [data-tab="food"]'); await p.waitForSelector(".fz .fd-r"); await wait(800);

await step("amount", async () => {
  t(/Tap a food to change it/.test(await p.locator(".fz:visible").innerText()), "the page says a food can be tapped, until the first time"); await shot("1-food");
  await open("Oatmeal"); await shot("2-edit"); t(await val("name") === "Oatmeal with berries" && await val("cal") === "333" && await val("amt") === "1" && await off(), "a tap opens it with what was logged, and nothing to save yet");
  for (const n of [0.5, 2, 1.5, 0.5]) await p.click('.fed [data-act="fedamt"][data-n="' + n + '"]');
  t([await val("cal"), await val("protein"), await val("carbs"), await val("fat"), await val("amt")].join() === "167,6,28,4,0.5", "half of it: every number is half of the logged one, however often it was tapped", await val("cal"));
  await p.click('.fed [data-act="fedamt"][data-n="1"]'); t(await val("cal") === "333" && await off(), "back to 1 is exactly what was logged");
  await p.fill("#fed-amt", "3/4"); t(await val("cal") === "250", "a typed amount works, also as a fraction", await val("cal")); await p.fill("#fed-amt", "1,5"); t(await val("cal") === "500", "and with a comma", await val("cal"));
  await p.fill("#fed-amt", "lots"); await save(); t(/Check the amount/.test(await p.innerText("#fed-err")), "an amount that can't be read says so");
  await p.fill("#fed-amt", "2"); await p.fill("#fed-cal", "700"); await p.click('.fed [data-act="fedamt"][data-n="1"]'); t(await val("cal") === "350", "a number typed by hand is kept when the amount changes", await val("cal"));
  await p.fill("#fed-cal", "12000"); await save(); t(/too many calories/.test(await p.innerText("#fed-err")) && db("Oatmeal with berries").cal === 333, "a slip in the number is caught");
  await p.fill("#fed-cal", "350"); await p.click('.fed [data-act="fedamt"][data-n="2"]'); await shot("3-changed"); await save(); await shot("4-saved");
  let r = db("Oatmeal with berries"); t(r.cal === 700 && r.protein === 22 && r.carbs === 110 && r.fat === 14 && r.meal === "Breakfast", "saved on the server", r); t(/^Saved/.test(await toast()) && /700/.test(await row("Oatmeal").innerText()) && !/Tap a food/.test(await p.locator(".fz:visible").innerText()), "and on the page, with Undo", await toast());
  await undo(); r = db("Oatmeal with berries"); t(r.cal === 333 && r.protein === 11 && /333/.test(await row("Oatmeal").innerText()), "Undo puts the old numbers back", r); });

await step("name, meal, day", async () => {
  await open("Oatmeal"); await p.fill("#fed-name", ""); await save(); t(/Add a food name/.test(await p.innerText("#fed-err")), "a food needs a name"); await p.fill("#fed-name", "Porridge <b>"); await p.click('.fed [data-act="fedmeal"][data-m="Snack"]'); await save();
  t(db("Porridge <b>")?.meal === "Snack" && await has("Porridge <b>"), "a new name and another meal"); await open("Porridge"); await p.fill("#fed-name", "Oats"); await p.click('.fed [data-act="fedmeal"][data-m="Breakfast"]'); await save();
  await open("Oats"); await setDay(Y); t(await p.innerText("#fed-dl") === "Yesterday", "the day shows in words"); await save(); t(db("Oats").date === Y && !await has("Oats") && /^Moved to yesterday/.test(await toast()), "moved to yesterday: gone from today", await toast());
  await day(Y); t(await has("Oats") && await has("Salmon"), "and on yesterday's page"); await undo(); t(db("Oats").date === T && !await has("Oats"), "Undo brings it back to today"); await day(T); t(await has("Oats"), "it's on today again");
  await open("Oats"); await setDay("2027-01-05"); t(await val("date") === T, "never a day in the future"); await p.click('.fed [data-act="close"]'); await wait(500); });

await step("hold, delete", async () => {
  const bx = await row("Oats").boundingBox(); await p.mouse.click(bx.x + 80, bx.y + 20, {button: "right"}); await wait(300); t((await p.locator("#lpm button[role=menuitem]").allInnerTexts()).join() === "Edit,Log again,Delete", "hold: Edit, Log again, Delete"); await p.click('#lpm button[role=menuitem][data-act="fedit"]'); await wait(600); t(await val("name") === "Oats", "Edit in the hold menu opens it");
  await p.click('.fed [data-act="feddel"]'); await wait(600); t(!await has("Oats") && /deleted/.test(await toast()), "Delete food takes it off"); await undo(); t(await has("Oats") && !!db("Oats"), "with Undo"); });

await step("no signal", async () => {
  net.down = true; await open("Oats"); await p.fill("#fed-cal", "400"); await save(); await wait(500); await shot("5-no-signal"); await open("Oats"); await p.fill("#fed-fat", "9"); await save(); await wait(500);
  let L = await box(); t(L.length === 1 && L[0].d.cal === 400 && L[0].d.fat === 9 && /400/.test(await row("Oats").innerText()), "no signal: on the page, and two changes wait as one", L); t(await p.locator(".toast-undo").count() === 1, "Undo is still there");
  await online(); let r = db("Oats"); t(r.cal === 400 && r.fat === 9 && !(await box()).length, "sent when the signal is back", r);
  // a food that was never sent yet
  net.down = true; await p.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "fztype"; document.querySelector("#app").append(b); b.click(); b.remove(); }); await p.fill("#m-name", "Banana"); await p.fill("#m-cal", "100"); await p.click('[data-act="fsave"]:visible'); await wait(900);
  await open("Banana"); await p.fill("#fed-cal", "120"); await setDay(Y); await save(); await wait(400); L = await box(); t(L.length === 2 && !await has("Banana"), "a food that still waits can be changed and moved", L.map(x => x.p));
  await day(Y); t(await has("Banana") && /120/.test(await row("Banana").innerText()), "it's on the other day"); await online(); r = db("Banana"); t(r && r.cal === 120 && r.date === Y && !(await box()).length, "then it's logged once, with the change", r);
  t(raw.prepare("SELECT COUNT(*) n FROM food WHERE user_id = ? AND name = 'Banana'").get(uid).n === 1 && await row("Banana").count() === 1, "once on the server and once on the page"); await open("Banana"); await p.fill("#fed-cal", "130"); await save(); t(db("Banana").cal === 130, "and can be changed again after that");
  // the app is closed with a change waiting
  net.down = true; await open("Banana"); await p.fill("#fed-cal", "140"); await save(); await wait(400); await p.reload(); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await wait(2500); if (!await p.locator(".fz:visible").count()) await p.click('#tabbar [data-tab="food"]'); await wait(500); await day(Y);
  t(await row("Banana").count() === 1 && /140/.test(await row("Banana").innerText()), "closed and opened with no signal: the change is still there"); await online(); t(db("Banana").cal === 140, "and is sent");
  net.down = true; await open("Banana"); await p.fill("#fed-cal", "150"); await save(); await wait(300); raw.prepare("DELETE FROM food WHERE name = 'Banana'").run(); await online(); t(!await has("Banana") && !(await box()).length, "deleted on another phone meanwhile: it leaves the page, nothing keeps waiting"); });

await step("deleted elsewhere", async () => { await open("Salmon"); raw.prepare("DELETE FROM food WHERE name = 'Salmon'").run(); await p.fill("#fed-cal", "10"); await save(); t(!await has("Salmon") && /already deleted/.test(await toast()), "a food deleted on another phone says so", await toast()); });

await step("refused", async () => { await day(T); await p.route(/\/api\/food\/[a-f0-9]{20}$/, r => r.fulfill({status: 500, json: {error: "Something went wrong. Try again."}})); await open("Oats"); await p.fill("#fed-cal", "999"); await save(); t(/400/.test(await row("Oats").innerText()) && db("Oats").cal === 400 && /went wrong/.test(await toast()), "the server can't save it: the old numbers come back, with a message", await toast()); await p.unroute(/\/api\/food\/[a-f0-9]{20}$/); });

await step("quick undo", async () => { net.slow = 600; await open("Oats"); await p.fill("#fed-cal", "444"); await p.click('.fed [data-act="fedsave"]'); await p.waitForSelector(".toast-undo"); await p.click(".toast-undo"); await wait(2500); net.slow = 0; t(db("Oats").cal === 400 && /400/.test(await row("Oats").innerText()), "Undo while the change is still being sent: the old number wins", db("Oats")); });

await step("fast", async () => {
  k.env.BUILD13_OPEN = "fasting"; raw.prepare("INSERT INTO fasts (user_id, started_at, hours, ends_at, told) VALUES (?, '2027-01-01T01:00:00.000Z', 16, '2027-01-01T17:00:00.000Z', 0)").run(uid); await k.req("POST", "/api/food", {date: Y, meal: "Dinner", items: [{name: "Soup", cal: 200, protein: 8, carbs: 20, fat: 6}]});
  await p.reload(); await p.waitForSelector("#tabbar:not([hidden])"); await wait(2000); if (!await p.locator(".fz:visible").count()) await p.click('#tabbar [data-tab="food"]'); await wait(600); await day(T); const fasting = () => !!raw.prepare("SELECT 1 x FROM fasts WHERE user_id = ?").get(uid);   // since 8 last night
  await open("Oats"); await p.fill("#fed-cal", "420"); await save(); t(db("Oats").cal === 420 && fasting(), "a correction during a fast saves, and the fast goes on");
  await day(Y); await open("Soup"); await setDay(T); await save(); await shot("6-fast");
  t(await p.isVisible('.fed [data-act="fednow"]') && db("Soup").date === Y, "moved onto today during a fast: asks when it was eaten"); await p.click('.fed [data-act="fedback"]'); t(await p.isVisible("#fed-cal"), "Back returns to the food"); await save(); await p.click('.fed [data-act="fedbefore"]'); await wait(700);
  t(db("Soup").date === Y && fasting(), "before the fast: stays on the day the fast began"); await open("Soup"); await setDay(T); await save(); await p.click('.fed [data-act="fednow"]'); await wait(900); t(db("Soup").date === T && !fasting(), "just now: moved, and the fast ends"); });

await step("layout", async () => { await day(T);
  for (const [w, h, big] of [[320, 568], [393, 852], [430, 932], [320, 568, 1], [393, 852, 1]]){ await p.setViewportSize({width: w, height: h}); await p.evaluate(b => { document.documentElement.style.fontSize = b ? "24px" : ""; }, big); await wait(300); await open("Oats");
    const r = await p.evaluate(async () => { const out = []; for (const e of document.querySelectorAll(".fed button, .fed input, .fed h2, .fed .fa-r span")){ e.scrollIntoView({block: "nearest"}); const b = e.getBoundingClientRect(); if (b.left < -1 || b.right > innerWidth + 1) out.push("sideways " + (e.id || e.textContent)); if (/BUTTON|INPUT/.test(e.tagName) && b.height < 43.5) out.push("small " + (e.id || e.textContent) + Math.round(b.height)); if (e.tagName === "BUTTON" && e.scrollWidth > e.clientWidth + 1) out.push("cut " + e.textContent); } const s = document.querySelector(".sheet.fed").getBoundingClientRect(); if (s.top < 0 || s.bottom > innerHeight + 1) out.push("sheet"); return out; });
    t(!r.length, w + " wide" + (big ? ", large text" : "") + ": everything fits and can be reached", r); await p.evaluate(() => document.querySelector(".fed .fa-body").scrollTo(0, 0)); if (w !== 430) await shot("7-" + w + (big ? "-large" : "")); await p.click('.fed [data-act="close"]'); await wait(500); }
  await p.evaluate(() => { document.documentElement.style.fontSize = ""; }); });
await k.end();
