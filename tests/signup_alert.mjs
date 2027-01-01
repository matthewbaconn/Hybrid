// Matthew's sign-up alert (Dec 11, Matthew: "I am NOT receiving notifications from the mileset app when new members sign up";
// 7:34 PM: "I don't wanna have to go through an email. I want a notification on my phone", "I am talking about the webapp").
// Checks the alert is a web-app push to his own account with the first name, Eastern time and source, never an email
// address, and that no email alert goes out. Run: node tests/signup_alert.mjs
import "../hq/srcname.js"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0; const ok = (c, m, d) => { if (c) console.log("ok   " + m); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); } };
const w = fs.readFileSync(path.join(ROOT, "api/worker.js"), "utf8");
const src = w.slice(w.indexOf("const SIGNUP_HEARD"), w.indexOf("async function tellOwnerSignup"));
ok(src.length > 100, "found the alert text builder");
const f = new Function(src + "; return signupAlertText;")();
const at = Date.parse("2026-12-12T00:12:37Z");
const a = f("Cody Smith", "direct", "instagram", 42, at, "web");
ok(a.title === "Cody joined on the web app" && !/Smith/.test(a.title + a.body), "first name only, and the web app", a.title);
ok(a.body === "They said they found us through Instagram. 7:12 PM · 42 members now", "what they told us, the time in Eastern and the member count", a.body);
const b = f("", "ambassador-jo", "", 7, at, "iphone");
ok(b.title === "New member #7 joined on the iPhone app" && /^Came from our ambassador Jo\./.test(b.body), "no name: 'New member #N'; the iPhone app is named", b);
ok(f("   ", "direct", "", 59, at, "web").title === "New member #59 joined on the web app", "a blank name reads 'New member #59', never 'Someone'");
ok(f("jo@x.test", "direct", "", 12, at).title === "New member #12 joined", "an email typed as the name is never shown, and with no answer it says neither app");
// where from, in plain words (Jan 1, 2027)
const where = {ig_bio: "Came from our Instagram bio link.", ig_dm_1226: "Came from our Instagram message.", ig: "Came from our Instagram.", "home-calm-app-web-after-top": "Came from our website, home page.", "cmp-runna": "Came from our website, Runna comparison.",
  "calc-pace": "Came from our website, pace calculator.", start_jan: "Came from our website, start page.", meta_launch_ad: "Came from our Instagram or Facebook ad.", reddit_socialsat_1216: "Came from Reddit.", intervals_forum: "Came from Intervals.icu (forum).", perplexity: "Came from Perplexity.",
  "invite-profile": "Invited by a friend.", amb_charlie: "Came from our ambassador Charlie.", cr_1231_charlie: "Came from our creator Charlie.", creator_maya: "Came from our creator Maya.", club1223_scv: "Came from the SCV run club.", "x-nudge-auto": "Came from one of our emails.", fb_bio: "Came from Facebook (bio link).",
  direct: "We don't know where from.", "": "We don't know where from."};
for (const [k, want] of Object.entries(where)){ const got = f("Ana", k, "skip", 3, at, "web").body.split(" 7:12 PM")[0]; ok(got === want, (k || "no link") + " reads \"" + want + "\"", got); }
ok(/^We don't know where from: they picked "Other"\./.test(f("Ana", "direct", "other", 3, at, "web").body) && /through a search\./.test(f("Ana", "direct", "search", 3, at, "web").body), "\"Other\" with nothing typed says so");
ok(/^Invited by Chloe\./.test(f("Ana", "invite-today", "friend", 3, at, "web", "", "Chloe").body), "an invite names the member who sent it");
ok(/found us through "my physio"\./.test(f("Ana", "direct", "other", 3, at, "web", "my physio").body) && !/@/.test(f("Ana", "direct", "other", 3, at, "web", "jo@x.test").body), "a typed answer is quoted, never an email address");
ok(["a_b_c", "toString", "__proto__", "x_1", "zz-9_9", "pr1222_sustain"].every(k => !/_|undefined|function/.test(f("Ana", k, "", 3, at).body)), "an unknown tag never shows an underscore or code");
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
ok(/tellOwnerSignup\(env, name, src, heard, on, b\.heard_note, id\)/.test(w), "the sign-up passes the source, not the email");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const cp = html.slice(html.indexOf("async function checkPush"), html.indexOf("function notifHtml"));
ok(/pushState\.on && token\) api\("POST", "\/api\/push\/subscribe", \{subscription: sub\.toJSON\(\)\}\)\.catch/.test(cp), "opening the app re-sends this phone's subscription, quietly");
console.log(fails ? fails + " sign-up alert check(s) failed" : "sign-up alert: all checks pass"); process.exit(fails ? 1 : 0);
