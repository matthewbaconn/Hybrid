// Matthew's sign-up alert (Dec 11, Matthew: "I am NOT receiving notifications from the mileset app when new members sign up").
// The server sent every alert, but Gmail filed the HTML notice under Updates (no phone ping) and it carried the member's email.
// Checks the alert is a short plain-text email with the first name, Eastern time and source, and never an email address.
// Run: node tests/signup_alert.mjs
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0; const ok = (c, m, d) => { if (c) console.log("ok   " + m); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); } };
const w = fs.readFileSync(path.join(ROOT, "api/worker.js"), "utf8");
const src = w.slice(w.indexOf("const SIGNUP_HEARD"), w.indexOf("async function tellOwnerSignup"));
ok(src.length > 100, "found the alert text builder");
const f = new Function(src + "; return signupAlertText;")();
const at = Date.parse("2026-12-12T00:12:37Z");
const a = f("Cody Smith", "direct", "instagram", 42, at);
ok(a.subject === "New sign-up: Cody", "subject has the first name only", a.subject);
ok(/Cody just signed up/.test(a.text) && !/Smith/.test(a.text + a.push), "first name only, no last name", a.text);
ok(/Fri, Dec 11, 7:12 PM ET/.test(a.text), "time is shown in Eastern", a.text);
ok(/said Instagram/.test(a.text) && /said Instagram/.test(a.push), "where they heard about it", a.push);
ok(/Members now: 42/.test(a.text) && /42 members now/.test(a.push), "member count", a.push);
const b = f("", "ambassador-jo", "", 7, at);
ok(b.subject === "New sign-up: Someone" && /link: ambassador-jo/.test(b.text), "no name and a link tag still read plainly", b.text);
ok(/came straight to the site/.test(f("Ana", "direct", "skip", 3, at).text), "a skipped answer with no tag reads plainly");
const fn = w.slice(w.indexOf("async function tellOwnerSignup"), w.indexOf("/* Founding members:"));
ok(!/email/i.test(fn.replace(/env\.OWNER_NOTIFY|milesetapp@gmail\.com/g, "")), "the alert code never touches the member's email");
ok(!/html:/.test(fn) && /text: a\.text/.test(fn), "plain text email (no HTML template), so Gmail treats it like a personal note");
ok(/pushTo\(env, own, \{[^}]*tag: ownTag\("signup"\)/.test(fn), "still pushes to Matthew's phone with its own tag");
ok(/tellOwnerSignup\(env, name, src, heard\)/.test(w), "the sign-up passes the source, not the email");
for (const x of [a, b]) ok(!/@/.test(x.text + x.push + x.subject), "no email address anywhere in the alert");
console.log(fails ? fails + " sign-up alert check(s) failed" : "sign-up alert: all checks pass"); process.exit(fails ? 1 : 0);
