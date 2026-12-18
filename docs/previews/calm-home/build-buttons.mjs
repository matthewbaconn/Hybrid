// Four versions of the top-right "Get the app" button, stacked in their real top bar so they can be compared.
// Preview only. Writes look-5-buttons.html (repo) and look-5-buttons-standalone.html (everything inlined).
// Run: node docs/previews/calm-home/build-buttons.mjs
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const home = path.join(here, "../../../home/");
const liveSrc = fs.readFileSync(path.join(home, "index.html"), "utf8").replace(/\r\n/g, "\n");
const live = liveSrc.split("\n");
const base = live.slice(live.indexOf("<style>") + 1, live.findIndex(l => l.startsWith("@media (max-width:350px)")) + 1).join("\n");
const qr = fs.readFileSync(path.join(here, "qr-testflight.svg"), "utf8").replace(/<svg [^>]*>/, m => m.replace(/ width="\d+" height="\d+"/, ' viewBox="0 0 31 31" width="176" height="176" shape-rendering="crispEdges"'));
const IPHONE = "https://testflight.apple.com/join/yDUYpv7V";
const APPLE = '<svg class="ap" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>';
const ARROW = '<svg class="ar" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const PHONE = '<svg class="ph" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.6"/><path d="M10.5 18.5h3"/></svg>';
const bar = (id, label, note, btn) => `<section class="opt" aria-label="Version ${id}"><p class="cap"><b>${id}</b> ${label}<span>${note}</span></p>
 <div class="bar"><div class="wrap"><span class="mark"><img src="mark-96.png" alt="" width="96" height="96"><span>MILESET</span></span><nav class="links" aria-hidden="true"><span>How it works</span><span>Founder</span></nav><span class="grow"></span>${btn}</div></div></section>`;
const css = `
body{margin:0;padding:0 0 80px}
.top{display:flex;justify-content:space-between;align-items:center;padding:20px var(--g)}
.top h1{font-size:clamp(22px,3vw,34px);letter-spacing:-.04em}
.top p{color:var(--muted);font-size:14px;margin-top:4px}
.opt{padding:26px var(--g) 0}
.cap{font-size:15px;margin:0 0 10px;color:var(--muted)}.cap b{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;background:var(--ink);color:var(--bg);font-size:13px;margin-right:10px}.cap span{display:block;margin:4px 0 0 36px;font-size:13px}
.bar{border:1px solid var(--line);border-radius:18px;background:var(--navbg)}
.bar .wrap{display:flex;align-items:center;gap:28px;height:68px;padding-inline:clamp(14px,2.4vw,26px)}
.bar .links{display:flex;gap:4px;margin:0}
.bar .links span{padding:10px 12px;color:var(--muted);font-weight:500;font-size:15px}
.grow{flex:1}
@media (max-width:640px){.bar .links{display:none}.bar .wrap{gap:12px}}
.tsw{display:flex}.seg2{display:flex;gap:2px;padding:3px;border-radius:999px;background:var(--raise);box-shadow:inset 0 0 0 1px var(--line)}
.seg2 button{width:34px;height:30px;margin:0;padding:0;border:0;border-radius:999px;background:none;color:var(--muted);display:grid;place-items:center;cursor:pointer}
.seg2 button[aria-checked=true]{background:var(--ink);color:var(--bg)}
.seg2 svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
/* shared button size */
.gb{position:relative;display:inline-flex;align-items:center;gap:9px;min-height:42px;padding:0 18px;border-radius:999px;border:0;font:600 15px/1 var(--sans);text-decoration:none;cursor:pointer;white-space:nowrap}
.gb svg{width:18px;height:18px;flex:none}
.gb .ar{fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.gb .ph{fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
/* A: red pill, Apple logo, arrow slides right */
.gA{background:linear-gradient(160deg,#BE383E,#800000);color:#fff}
.gA .ar{width:16px;height:16px;transition:transform .35s cubic-bezier(.2,.8,.2,1)}
.gA:hover .ar,.gA:focus-visible .ar{transform:translateX(5px)}
.gA .ap{width:17px;height:17px;margin-top:-2px}
/* B: outlined pill that fills red from the left */
.gB{color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--tint);background:linear-gradient(var(--red),var(--red)) 0 0/0% 100% no-repeat;transition:background-size .5s cubic-bezier(.65,0,.2,1),color .3s,box-shadow .3s}
.gB:hover,.gB:focus-visible{background-size:100% 100%;color:#fff;box-shadow:inset 0 0 0 1.5px var(--red)}
/* C: phone icon, opens a QR popover on desktop, goes straight to the download on a phone */
.cwrap{position:relative}
.gC{background:var(--ink);color:var(--bg)}
.gC:hover{background:var(--red);color:#fff}
.gC svg{transition:transform .35s cubic-bezier(.2,.8,.2,1)}
.gC[aria-expanded=true]{background:var(--red);color:#fff}.gC[aria-expanded=true] svg{transform:rotate(-8deg)}
.pop{position:absolute;right:0;top:calc(100% + 12px);width:236px;padding:18px 18px 16px;border-radius:20px;background:var(--raise);box-shadow:var(--ring),0 24px 60px -20px rgba(0,0,0,.5);z-index:5;display:none;text-align:center}
.pop.on{display:block;animation:pop .3s cubic-bezier(.2,.8,.2,1)}
@keyframes pop{from{opacity:0;transform:translateY(-6px) scale(.98)}to{opacity:1;transform:none}}
.pop .qr{display:block;margin:0 auto 12px;padding:10px;border-radius:14px;background:#fff;width:fit-content}
.pop .qr svg{display:block;width:176px;height:176px}
.pop p{margin:0;font-size:14px;line-height:1.35;color:var(--muted)}
.pop a{display:inline-block;margin-top:10px;font-size:14px;font-weight:600;color:var(--ink);text-underline-offset:3px}
/* D: red pill with a small live tag beside it */
.dwrap{display:flex;align-items:center;gap:14px}
.tag{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--muted);white-space:nowrap}
.tag i{width:7px;height:7px;border-radius:50%;background:var(--tint);box-shadow:0 0 0 0 color-mix(in srgb,var(--tint) 55%,transparent);animation:live 2.4s ease-out infinite}
@keyframes live{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--tint) 55%,transparent)}70%,100%{box-shadow:0 0 0 9px transparent}}
.gD{background:linear-gradient(160deg,#BE383E,#800000);color:#fff}
@media (max-width:640px){.tag{display:none}}
@media (prefers-reduced-motion:reduce){.tag i{animation:none}.pop.on{animation:none}.gA .ar,.gC svg{transition:none}}
`;
const body = `<div class="top"><div><h1>Get the app: four button ideas</h1><p>Hover each one. C opens a QR code on a computer, and goes straight to the download on a phone.</p></div><div class="tsw" data-tsw></div></div>
${bar("A", "Red pill, Apple logo, arrow slides right", "Apple asks that its logo is only used in its own badges, so this one needs a check before it goes live.", `<a class="gb gA" href="${IPHONE}">${APPLE}Get the app${ARROW}</a>`)}
${bar("B", "Outlined pill that fills red from the left", "Quiet until you point at it.", `<a class="gb gB" href="${IPHONE}">Get the app</a>`)}
${bar("C", "Phone icon, QR popover on a computer", "On a phone the same button goes straight to the download.", `<div class="cwrap"><button type="button" class="gb gC" id="cbtn" aria-expanded="false" aria-controls="cpop">${PHONE}Get the app</button><div class="pop" id="cpop" role="dialog" aria-label="Scan to get the app"><span class="qr">${qr}</span><p>Scan with your iPhone camera to join the beta.</p><a href="${IPHONE}" target="_blank" rel="noopener">Or open TestFlight</a></div></div>`)}
${bar("D", "Red pill with a small live tag beside it", "The tag hides on narrow phones.", `<div class="dwrap"><span class="tag"><i></i>Free for life, first 100 members</span><a class="gb gD" href="${IPHONE}">Get the app</a></div>`)}`;
const js = `
(function(){
  var d = document.documentElement, box = document.querySelector("[data-tsw]");
  var SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>', MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
  box.innerHTML = '<div class="seg2" role="radiogroup" aria-label="Theme"><button type="button" role="radio" data-t="light" aria-label="Light">' + SUN + '</button><button type="button" role="radio" data-t="dark" aria-label="Dark">' + MOON + '</button></div>';
  var btns = [].slice.call(box.querySelectorAll("button"));
  function apply(t, save){ d.dataset.theme = t; if (save){ try { localStorage.setItem("hy-theme", t); } catch(e){} } btns.forEach(function(b){ b.setAttribute("aria-checked", b.dataset.t === t ? "true" : "false"); }); }
  btns.forEach(function(b){ b.addEventListener("click", function(){ apply(b.dataset.t, true); }); });
  apply(d.dataset.theme === "light" ? "light" : "dark", false);
  var cbtn = document.getElementById("cbtn"), pop = document.getElementById("cpop");
  var phone = matchMedia("(pointer:coarse)").matches || /iPhone|Android/i.test(navigator.userAgent);
  cbtn.addEventListener("click", function(e){ if (phone){ location.href = "${IPHONE}"; return; } var on = !pop.classList.contains("on"); pop.classList.toggle("on", on); cbtn.setAttribute("aria-expanded", on ? "true" : "false"); e.stopPropagation(); });
  document.addEventListener("click", function(e){ if (!pop.contains(e.target)){ pop.classList.remove("on"); cbtn.setAttribute("aria-expanded", "false"); } });
  addEventListener("keydown", function(e){ if (e.key === "Escape"){ pop.classList.remove("on"); cbtn.setAttribute("aria-expanded", "false"); cbtn.focus(); } });
})();`;
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<script>!function(d){var t;try{t=localStorage.getItem("hy-theme")}catch(e){}d.dataset.theme=t==="light"?"light":"dark"}(document.documentElement)</script>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>PREVIEW Get the app button ideas | Mileset (not live)</title>
<style>
${base.replaceAll("url(/fonts/", "url(../../../home/fonts/")}
${css}
</style>
</head>
<body>
${body}
<script>
${js}
</script>
</body>
</html>
`.replaceAll('src="mark-96.png"', 'src="../../../home/mark-96.png"');
fs.writeFileSync(path.join(here, "look-5-buttons.html"), html);
const mime = {".png": "image/png", ".woff2": "font/woff2"};
const inl = f => `data:${mime[path.extname(f)]};base64,${fs.readFileSync(f).toString("base64")}`;
const sa = html.replace(/(src="|url\()((?:\.\.\/)+home\/[^")]+)/g, (m, a, r) => a + inl(path.resolve(here, r)));
if (/(?:\.\.\/)+home\//.test(sa)) throw new Error("a relative asset is left");
fs.writeFileSync(path.join(here, "look-5-buttons-standalone.html"), sa);
console.log("wrote look-5-buttons.html and look-5-buttons-standalone.html", (sa.length / 1e6).toFixed(2) + " MB");
