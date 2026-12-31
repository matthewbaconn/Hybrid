// Every page of the website names its tab icon and Home Screen icon, with the new logo's version number, so a browser that saved the old icon asks for
// the new one, and Google finds it on the homepage (Boss, Dec 31, 2026: Chrome still showed the old bolt).   node tests/site_icons.mjs
import fs from "node:fs"; import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), sw = path.join(ROOT, "api/logo_switch.mjs");
const { logoHtml } = fs.existsSync(sw) ? await import(sw) : { logoHtml: h => h };   // the January 1 switch, while it exists
let bad = 0; const t = (ok, name) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name); };
const pages = [...fs.readdirSync(path.join(ROOT, "home")).filter(f => /\.html$/.test(f) && !/^google/.test(f)).map(f => "home/" + f), "privacy.html"];
const want = [/<link rel="icon" href="\/favicon\.ico\?v=4"/g, /<link rel="icon" href="\/favicon\.svg\?v=4"/g, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png\?v=3"/g];
const wrong = pages.filter(f => { const head = logoHtml(fs.readFileSync(path.join(ROOT, f), "utf8")).split("</head>")[0]; return want.some(r => (head.match(r) || []).length !== 1); });
/* before midnight no page may already use the new number, or a browser would save the old icon under it */
const early = fs.existsSync(sw) ? pages.filter(f => want.some(r => r.test(fs.readFileSync(path.join(ROOT, f), "utf8")) || (r.lastIndex = 0))) : [];
t(!early.length, "no page uses the new number before the switch " + early);
t(!wrong.length && pages.length >= 34, pages.length + " pages name the new icons once each " + wrong);
for (const f of ["home/favicon.ico", "home/favicon.svg", "apple-touch-icon.png"]) t(fs.existsSync(path.join(ROOT, f)), f + " exists");
console.log(bad ? bad + " failed" : "site icons: all checks pass"); process.exit(bad ? 1 : 0);
