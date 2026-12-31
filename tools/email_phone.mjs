// Draws the phone pictures in the member emails: a real app screen inside an iPhone (titanium edge, side buttons, Dynamic
// Island, status bar). The app screen itself is never changed.
//   node tools/email_phone.mjs <folder with today-light.png, plan-light.png, fuel-light.png, recovery-light.png, together-light.png>
// Screens are light, 390 x 844 at 2x, taken with an iPhone's safe areas (54 at the top), so the status bar has its own room. Writes brand/email/app-*.jpg (1040 x 1080).
import fs from "node:fs"; import path from "node:path"; import { chromium } from "playwright";
const src = process.argv[2], out = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../brand/email");
const font = path.resolve(out, "../../tests/fixtures/inter-latin.woff2");
const data = (f, t) => "data:" + t + ";base64," + fs.readFileSync(f).toString("base64");
const css = `@font-face{font-family:I;src:url(${data(font, "font/woff2")});font-weight:100 900}
*{box-sizing:border-box}body{margin:0}.c{position:relative;width:520px;height:540px;overflow:hidden;background:#E4DCCF}
.z{position:absolute;left:50%;top:26px;transform:translateX(-50%) scale(.86);transform-origin:top center}
.edge{position:relative;padding:3.5px;border-radius:66px;background:linear-gradient(90deg,#77736C 0,#D9D5CE 1.2%,#A29E97 2.4%,#A29E97 97.6%,#D9D5CE 98.8%,#77736C 100%);box-shadow:0 26px 50px -18px rgba(40,30,18,.45),0 6px 14px rgba(40,30,18,.16)}
.bez{padding:9px;border-radius:62.5px;background:#050506;box-shadow:inset 0 0 0 1px #2B2A29}
.scr{position:relative;width:390px;height:844px;border-radius:54px;overflow:hidden;background:#F6F2EB}
.scr img{position:absolute;left:0;top:0;width:390px;display:block}
.isl{position:absolute;left:50%;top:11px;width:122px;height:36px;margin-left:-61px;border-radius:18px;background:#000}
.isl:after{content:"";position:absolute;right:11px;top:11.5px;width:13px;height:13px;border-radius:50%;background:radial-gradient(circle at 40% 38%,#26305A 0,#10131F 45%,#08090D 100%)}
.t{position:absolute;left:49px;top:18px;font:600 17px/22px I;letter-spacing:-.2px;color:#0B0B0D}
.s{position:absolute;right:30px;top:22px;display:flex;gap:6px;align-items:center;color:#0B0B0D}
.b{position:absolute;width:3.5px;background:linear-gradient(180deg,#8B8780,#B9B5AE 12%,#9A968F 88%,#77736C);z-index:-1}
.l{left:-2.8px;border-radius:2px 0 0 2px}.r{right:-2.8px;border-radius:0 2px 2px 0}`;
const icons = `<svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx=".9"/><rect x="5" y="5.4" width="3" height="6.6" rx=".9"/><rect x="10" y="2.7" width="3" height="9.3" rx=".9"/><rect x="15" y="0" width="3" height="12" rx=".9"/></svg>
<svg width="17" height="12" viewBox="0 0 17 12" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M1 4.1a10.8 10.8 0 0 1 15 0"/><path d="M3.7 6.9a7 7 0 0 1 9.6 0"/><path d="M8.5 11.6 6.4 9.4a3 3 0 0 1 4.2 0z" fill="currentColor" stroke="none"/></svg>
<svg width="27" height="13" viewBox="0 0 27 13" fill="none"><rect x=".5" y=".5" width="23" height="12" rx="3.8" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.5" fill="currentColor"/><path d="M25 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.700-1.400-2z" fill="currentColor" opacity=".45"/></svg>`;
const b = await chromium.launch(), p = await b.newPage({viewport: {width: 520, height: 540}, deviceScaleFactor: 2});
for (const [k, f] of Object.entries({today: "today", plan: "plan", food: "fuel", recovery: "recovery", friends: "together"})){
  await p.setContent("<style>" + css + '</style><div class="c"><div class="z"><div class="edge"><i class="b l" style="top:118px;height:32px"></i><i class="b l" style="top:176px;height:62px"></i><i class="b l" style="top:252px;height:62px"></i><i class="b r" style="top:196px;height:98px"></i><div class="bez"><div class="scr"><img src="' + data(path.join(src, f + "-light.png"), "image/png") + '"><div class="isl"></div><div class="t">9:41</div><div class="s">' + icons + "</div></div></div></div></div></div>");
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
  await p.screenshot({path: path.join(out, "app-" + k + ".jpg"), type: "jpeg", quality: 86});
}
await b.close();
