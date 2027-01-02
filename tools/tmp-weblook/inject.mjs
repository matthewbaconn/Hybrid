// node inject.mjs <page.html> <dark|light> <phases>: the made-up member, a mocked server, and the walk (driver.js)
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../.."), [file, theme, phases] = process.argv.slice(2);
process.env.SWEEP = "0"; process.env.OUT = "/tmp/wl-none"; const {member, srv} = await import("../build11_audit_shots.mjs"); srv.close();
const open = fs.readFileSync(path.join(root, "api/wrangler.toml"), "utf8").match(/BUILD13_OPEN = "([^"]*)"/)[1].split(",");
let s = fs.readFileSync(file, "utf8");
const i = s.search(/\}\)\(\);\r?\n<\/script>\s*<script>setTimeout/); if (i < 0) throw new Error("no place for the hook");
s = s.slice(0, i) + "window.__t = {ev: s => eval(s), SCR_T, setTab: (t, x) => setTab(t, x), close: () => closeMenu(), render: () => render(), get scr(){ return scr; }, set scr(v){ scr = v; }, go: s => go(s)};\n" + s.slice(i);
s = s.replace("<head>", () => "<head><script>(" + fs.readFileSync(path.join(here, "driver.js"), "utf8") + ")(" + JSON.stringify({theme, phases, open, me: member()}).replace(/</g, "\\u003c") + ")</script>");
fs.writeFileSync(file, s);
