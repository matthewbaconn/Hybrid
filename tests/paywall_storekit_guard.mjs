// iPhone paywall guard (Dec 11 fix): Buy can never be on, and no free trial is ever promised, unless the App Store has
// returned that plan with its own price. The trial shows only for a plan whose free-trial offer this Apple ID is eligible for.
// If the plans can't load, the sheet says so, offers Try again, and Buy stays off. No browser, no network.
//   node tests/paywall_storekit_guard.mjs
import {readFileSync} from "node:fs";
import vm from "node:vm";
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
function fn(name){
  const i = html.search(new RegExp("(async )?function " + name + "\\(")); if (i < 0) throw new Error("missing " + name);
  let d = 0, j = html.indexOf("{", i);
  for (let k = j; k < html.length; k++){ if (html[k] === "{") d++; else if (html[k] === "}" && --d === 0) return html.slice(i, k + 1); }
}
// the picture on top, the three lines and the Free/Pro table (Dec 22) are drawn by the same sheet: this is the whole block, with no plan, so its marked examples
const src = "var plan = null;\n" + html.slice(html.indexOf("const PW_YES = "), html.indexOf("function pwToggle(")) + "\n" + ["skProd", "skTrialDays", "loadSkProducts", "giftUntil", "renderPaywall", "buySubscription"].map(fn).join("\n");
const P = (id, price, extra) => Object.assign({id, displayPrice: "$" + price, price}, extra || {});
const both = extra => [P("mileset_yearly", 79.99, extra), P("mileset_monthly", 12.99, extra)];
function ctxOf(state, plugin){
  const sheet = {innerHTML: "", dataset: {}, classList: {contains: () => false}}, calls = [];
  const sk = plugin === undefined ? {purchase: o => { calls.push(o); return Promise.resolve({cancelled: true}); }} : plugin;
  const ctx = Object.assign({ent: {tier: "free", active: false}, skProducts: [], skSel: "mileset_yearly", skBusy: false, skLoad: "idle",
    Intl, Date, Number, Math, Promise, setTimeout, clearTimeout, Array,
    $: q => q === ".sheet.paywall" ? sheet : null, freeRise: () => false, D_CHEV: "", D_SEARCH: "", DAYS: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], reduceMotion: true, console, plan: null, me: null, escU: s => String(s), uDn: x => x, uDU: () => "mi", uD: x => x + " mi", esc: s => String(s), fmtD: d => "D" + d,
    capPlugin: () => sk, toast(){}, closeMenu(){}}, state);
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return {ctx, sheet, calls};
}
function render(state){ const t = ctxOf(state); vm.runInContext("renderPaywall('coach')", t.ctx); return t.sheet.innerHTML; }
const buyTag = h => (h.match(/<button[^>]*data-act="skbuy"[^>]*>[^<]*<\/button>/) || [""])[0];
const buyOn = h => { const b = buyTag(h); return !!b && !/\sdisabled/.test(b); };

// 1. nothing back from the App Store yet
let h = render({skLoad: "loading"});
ok(!buyOn(h), "plans not loaded yet: Buy is off");
ok(!/free trial/i.test(h), "plans not loaded yet: no free trial promised");
ok(/Loading plans/.test(buyTag(h)), "plans not loaded yet: button says Loading plans");
ok(!/\$79\.99|\$12\.99/.test(h), "plans not loaded yet: no made-up prices");
h = render({skLoad: "idle"});
ok(!buyOn(h) && !/free trial/i.test(h), "before the lookup starts: Buy off, no trial");

// 2. lookup failed
h = render({skLoad: "fail"});
ok(!buyOn(h) && !/free trial/i.test(h), "lookup failed: Buy off, no trial");
ok(/Can.t load plans/.test(h) && /data-act="skretry"/.test(h), "lookup failed: says plans can't load and offers Try again");
ok(/data-act="skrestore"/.test(h) && /Terms of Use/.test(h) && /Privacy Policy/.test(h), "lookup failed: Restore, Terms and Privacy still shown");

// 3. plans loaded, no intro offer
h = render({skLoad: "ok", skProducts: both()});
ok(buyOn(h) && /Subscribe/.test(buyTag(h)), "plans loaded, no offer: Buy on, says Subscribe");
ok(!/free trial/i.test(h), "plans loaded, no offer: no free trial");
ok(/\$79\.99/.test(h) && /\$12\.99/.test(h) && /auto(matically)? renews/i.test(h), "plans loaded: App Store prices and renewal terms shown");

// 4. offer exists, account eligible
h = render({skLoad: "ok", skProducts: both({introTrialDays: 7, introEligible: true})});
ok(buyOn(h) && /Start 7-day free trial/.test(buyTag(h)), "eligible for the free trial: Buy says Start 7-day free trial");
ok(/7 days of Mileset Pro free, then <b>\$79\.99 a year<\/b>/.test(h), "eligible: terms say trial then the yearly price");

// 5. offer exists, eligibility unknown or false
for (const [label, extra] of [["eligibility unknown", {introTrialDays: 7}], ["trial already used", {introTrialDays: 7, introEligible: false}], ["paid intro, not free", {introTrialDays: 0, introEligible: true}]]){
  h = render({skLoad: "ok", skProducts: both(extra)});
  ok(buyOn(h) && !/free trial/i.test(h) && /Subscribe/.test(buyTag(h)), label + ": plain price, no trial");
}

// 6. a product with no price doesn't count
h = render({skLoad: "ok", skProducts: [{id: "mileset_yearly", price: 79.99, introTrialDays: 7, introEligible: true}]});
ok(!buyOn(h) && !/free trial/i.test(h), "plan without a localized price: Buy off, no trial");

// 7. only one plan came back and the other one is picked
h = render({skLoad: "ok", skSel: "mileset_yearly", skProducts: [P("mileset_monthly", 12.99)]});
ok(!buyOn(h) && !/\$79\.99/.test(h), "picked plan missing: Buy off for it");
h = render({skLoad: "ok", skSel: "mileset_monthly", skProducts: [P("mileset_monthly", 12.99)]});
ok(buyOn(h), "the plan that did load can still be bought");

// 8. buy is refused without a loaded plan
{
  const t = ctxOf({skLoad: "fail"}); await vm.runInContext("buySubscription()", t.ctx);
  ok(t.calls.length === 0, "buy with no loaded plan starts no StoreKit purchase");
  const u = ctxOf({skLoad: "ok", skProducts: both()}); await vm.runInContext("buySubscription()", u.ctx);
  ok(u.calls.length === 1 && u.calls[0].productId === "mileset_yearly", "buy with a loaded plan starts the purchase");
}

// 9. the lookup itself
const tick = () => new Promise(r => setTimeout(r, 20));
{
  const t = ctxOf({}, {getProducts: () => Promise.reject(new Error("offline"))}); vm.runInContext("loadSkProducts('coach')", t.ctx); await tick();
  ok(t.ctx.skLoad === "fail" && !buyOn(t.sheet.innerHTML) && /skretry/.test(t.sheet.innerHTML), "App Store error: shows the try-again state, Buy off");
  const e = ctxOf({}, {getProducts: () => Promise.resolve({products: []})}); vm.runInContext("loadSkProducts('coach')", e.ctx); await tick();
  ok(e.ctx.skLoad === "fail" && !buyOn(e.sheet.innerHTML), "App Store returns no plans: try-again state, Buy off");
  const n = ctxOf({}, null); vm.runInContext("loadSkProducts('coach')", n.ctx); await tick();
  ok(n.ctx.skLoad === "fail" && !buyOn(n.sheet.innerHTML), "no StoreKit at all: try-again state, Buy off");
  const g = ctxOf({}, {getProducts: () => Promise.resolve({products: both({introTrialDays: 7, introEligible: true})})}); vm.runInContext("loadSkProducts('coach')", g.ctx); await tick();
  ok(g.ctx.skLoad === "ok" && buyOn(g.sheet.innerHTML) && /Start 7-day free trial/.test(g.sheet.innerHTML), "App Store returns plans: Buy turns on with the trial");
}

// 10. source guards
ok(!/skPriceOf\(/.test(html), "no fallback prices left in the paywall");
ok(/if \(!skProd\(skSel\)\)\{ renderPaywall\(\); return; \}/.test(fn("buySubscription")), "buySubscription refuses a plan the App Store hasn't returned");
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
