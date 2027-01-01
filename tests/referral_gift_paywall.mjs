// Creator gift month on iOS (Dec 10 fix): while referral_free_until is in the future the StoreKit paywall offers no plan,
// no trial and no buy button (Apple's 7-day trial would bill before the gift ends); it shows the end date instead.
// After the gift ends, or for any other tier, the normal paywall is unchanged. No browser, no network.
//   node tests/referral_gift_paywall.mjs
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
const src = "var plan = null;\n" + html.slice(html.indexOf("const PW_YES = "), html.indexOf("function pwToggle(")) + "\n" + ["skProd", "skTrialDays", "giftUntil", "renderPaywall", "buySubscription"].map(fn).join("\n");
function run(ent, act){
  const sheet = {innerHTML: "", dataset: {}, classList: {contains: () => false}}, calls = [];
  const ctx = {ent, skProducts: [{id: "mileset_yearly", displayPrice: "$79.99", price: 79.99, introTrialDays: 7, introEligible: true}, {id: "mileset_monthly", displayPrice: "$12.99", price: 12.99, introTrialDays: 7, introEligible: true}], skSel: "mileset_yearly", skBusy: false, skLoad: "ok", Intl, Date, Number, Math,
    $: q => q === ".sheet.paywall" ? sheet : null, freeRise: () => false, D_CHEV: "", D_SEARCH: "", DAYS: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], reduceMotion: true, console, plan: null, me: null, escU: s => String(s), uDn: x => x, uDU: () => "mi", uD: x => x + " mi", esc: s => String(s), fmtD: d => "D" + d,
    capPlugin: () => ({purchase: o => { calls.push(o); return Promise.resolve({cancelled: true}); }}), toast(){}, closeMenu(){}};
  vm.runInNewContext(src + "\n" + act, ctx);
  return {html: sheet.innerHTML, calls};
}
const fut = new Date(Date.now() + 20 * 864e5).toISOString(), past = new Date(Date.now() - 864e5).toISOString();
const gift = {tier: "referral", active: true, referral_free_until: fut};
const g = run(gift, "renderPaywall('coach')");
ok(!/data-act="skbuy"|data-act="skpick"|free trial/i.test(g.html), "gift month: no plan, no trial and no buy button");
ok(g.html.includes("D" + fut.slice(0, 10)) && /nothing is charged/i.test(g.html), "gift month: shows the end date and that nothing is charged");
ok(/data-act="skrestore"/.test(g.html), "gift month: Restore purchases still there");
const b = run(gift, "buySubscription()");
ok(b.calls.length === 0, "gift month: a buy call starts no StoreKit purchase");
const e = run({tier: "referral", active: true, referral_free_until: past}, "renderPaywall('coach')");
ok(/data-act="skbuy"/.test(e.html) && /7-day free trial/.test(e.html), "gift ended: the normal paywall comes back");
const f = run({tier: "free", active: false, referral_free_until: null}, "renderPaywall('coach')");
ok(/data-act="skbuy"/.test(f.html) && /data-act="skpick"/.test(f.html), "free member: normal paywall unchanged");
const fb = run({tier: "free", active: false}, "buySubscription()");
ok(fb.calls.length === 1, "free member: buy still starts the StoreKit purchase");
ok(/"Choose a plan from " \+ dStr/.test(html) && !/"Upgrade or choose a plan"/.test(html), "Settings: gift members see when plans open, not an upgrade row");
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
