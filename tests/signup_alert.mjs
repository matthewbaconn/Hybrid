// Matthew's sign-up alert (Dec 11, Matthew: "I am NOT receiving notifications from the mileset app when new members sign up";
// 7:34 PM: "I don't wanna have to go through an email. I want a notification on my phone", "I am talking about the webapp").
// Checks the alert is a web-app push to his own account with the first name, Eastern time and source, never an email
// address, and that no email alert goes out. Run: node tests/signup_alert.mjs
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0; const ok = (c, m, d) => { if (c) console.log("ok   " + m); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); } };
const w = fs.readFileSync(path.join(ROOT, "api/worker.js"), "utf8");
const src = w.slice(w.indexOf("const SIGNUP_HEARD"), w.indexOf("async function tellOwnerSignup"));
ok(src.length > 100, "found the alert text builder");
const f = new Function(src + "; return signupAlertText;")();
const at = Date.parse("2026-12-12T00:12:37Z");
const a = f("Cody Smith", "direct", "instagram", 42, at);
ok(a.title === "New sign-up: Cody" && !/Smith/.test(a.title + a.body), "first name only", a.title);
ok(/^7:12 PM · /.test(a.body), "time is shown in Eastern", a.body);
ok(/said Instagram/.test(a.body) && /42 members now/.test(a.body), "where they heard about it and the member count", a.body);
const b = f("", "ambassador-jo", "", 7, at);
ok(b.title === "New sign-up: New member #7" && /link: ambassador-jo/.test(b.body), "no name: 'New member #N' and a link tag still read plainly", b.body);
ok(f("   ", "direct", "", 59, at).title === "New sign-up: New member #59", "a blank name reads 'New member #59', never 'Someone'");
ok(f("jo@x.test", "direct", "", 12, at).title === "New sign-up: New member #12", "an email typed as the name is never shown");
ok(/came straight to the site/.test(f("Ana", "direct", "skip", 3, at).body), "a skipped answer with no tag reads plainly");
// iPhone app or web app (Dec 31, Boss: "will i get notified when people get the app versus the webapp?")
ok(f("Cody", "direct", "instagram", 114, at, "iphone").body === "7:12 PM · iPhone app · said Instagram · 114 members now", "an iPhone sign-up says iPhone app", f("Cody", "direct", "instagram", 114, at, "iphone").body);
ok(/^7:12 PM · web app · /.test(f("Cody", "direct", "", 114, at, "web").body), "a website sign-up says web app");
ok(!/iPhone|web app/.test(a.body), "with no answer it says neither, never a guess");
for (const x of [a, b]) ok(!/@/.test(x.title + x.body), "no email address anywhere in the alert");
const fn = w.slice(w.indexOf("async function tellOwnerSignup"), w.indexOf("/* Founding members:"));
ok(!/email/i.test(fn) && !/sendMail/.test(fn), "no email alert, and the alert code never touches the member's email");
ok(/pushTo\(env, own, \{[^}]*tag: ownTag\("signup"\)/.test(fn), "pushes to Matthew's own account with its own tag");
ok(/"push sent to " \+ n/.test(fn), "the event log says how many of his devices it reached");
const pt = w.slice(w.indexOf("async function pushTo"), w.indexOf("async function once("));
const payload = fs.readFileSync(path.join(ROOT, "api/push_payload.mjs"), "utf8");
const send = payload.slice(payload.indexOf("async function postWebPush"));
ok(/await postWebPush\(msg, topic,/.test(pt) && /urgency: "high"/.test(send) &&
  !/urgency: "normal"/.test(pt + send), "pushes go out as high urgency, so Apple doesn't hold them for later");
ok(/tellOwnerSignup\(env, name, src, heard, on\)/.test(w), "the sign-up passes the source, not the email");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const cp = html.slice(html.indexOf("async function checkPush"), html.indexOf("function notifHtml"));
ok(/pushState\.on && token\) api\("POST", "\/api\/push\/subscribe", \{subscription: sub\.toJSON\(\)\}\)\.catch/.test(cp), "opening the app re-sends this phone's subscription, quietly");
console.log(fails ? fails + " sign-up alert check(s) failed" : "sign-up alert: all checks pass"); process.exit(fails ? 1 : 0);
