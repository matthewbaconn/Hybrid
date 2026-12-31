// "You asked, we built it" (Dec 30, 2026): the one line in the Friday email. Pure checks, no live data.
//   node tests/you_asked.mjs
import "../plan.js";
import "../units.js";
import {ASKED, askedFor} from "../api/you_asked.mjs";
import {weeklyMail} from "../api/weekly_mail.mjs";
import {challengeMail, monthMail} from "../api/friday_specials.mjs";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const A = {live: "2027-02-01", line: "Thing A."}, B = {live: "2027-02-03", line: "Thing B."}, F = {live: "2027-02-05", line: "Thing F."}, list = [B, A];
t(askedFor("2027-02-05", {list: []}) === null, "nothing on the list: no line");
t(askedFor("2027-02-05", {list}) === "Thing B.", "two in one week: only the newest");
t(askedFor("2027-01-29", {list}) === null && askedFor("2027-02-12", {list}) === null, "not before it's live, and not the week after");
t(askedFor("2027-02-12", {list: [F]}) === "Thing F." && askedFor("2027-02-12", {list: [F], shown: ["Thing F."]}) === null, "live on a Friday after that day's email: shown the next Friday, never twice");
t(ASKED.every(a => /^20\d\d-\d\d-\d\d$/.test(a.live) && /^[A-Z].{10,118}[.]$/.test(a.line) && !/[\u2013\u2014]|\p{Extended_Pictographic}|https?:/u.test(a.line)), "every entry has a day and one short plain sentence");
const line = "You can <b>try</b> it.", o = {name: "Sam", unsub: "https://x.test/u", addr: "1 Test St"};
const usual = asked => weeklyMail({body: "Hey Sam,\n\nClosing words.\n\nThe Mileset Team", features: [], asked, ...o});
const month = asked => monthMail({...o, asked, date: "2027-01-29", mine: {workouts: 2, food: 0, run: 0, ride: 0}, dist: x => x + " miles"});
for (const [name, mail] of [["usual", usual], ["challenge", asked => challengeMail({...o, asked})], ["month", month]]){
  const w = mail(line), n = mail(null);
  t((w.html.match(/You asked, we built it:/g) || []).length === 1 && w.text.split("You asked, we built it: " + line).length === 2 && !/<b>try/.test(w.html), name + " email: the line is there once, escaped, in both versions");
  t(!/You asked|undefined|null/.test(n.html + n.text) && mail(undefined).html === n.html, name + " email: without one, nothing changes");
}
if (bad){ console.log(bad + " failed"); process.exit(1); }
console.log("all you asked checks passed");
