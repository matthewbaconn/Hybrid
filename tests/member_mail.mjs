// Every automatic member email shares one look (api/mail_look.mjs) and follows Matthew's word rules (Dec 23, 2026).
// Pure: no server, no real mail.  node tests/member_mail.mjs   PREVIEW=<dir> also saves each email as a page.
import fs from "node:fs"; import path from "node:path";
import { comebackContent, lullContent, firstWorkoutContent, nudgeContent, resetContent, smallerFirstContent, updateContent, welcomeContent } from "../api/member_mail.mjs";
import { trialEndContent } from "../api/trial_mail.mjs";
import { weeklyMail } from "../api/weekly_mail.mjs";
import { shot } from "../api/mail_look.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const U = "https://api.example/api/unsubscribe?u=1&s=x", name = "Sam Lee", addr = "1 Test St", RESET = "https://app.example/#reset=abc";
const week = body => ({subject: "Friday", ...weeklyMail({body, card: null, unsub: U, addr, features: [{icon: "fork", title: "Food", line: "Log it.", link: "https://app.milesetapp.com/?m=1#food", kind: "food", fresh: true}]})});
const mails = {
  welcome: welcomeContent({name, fno: null, unsub: U, addr}),
  founding: welcomeContent({name, fno: 82, unsub: U, addr}),
  early: welcomeContent({name, fno: 0, unsub: U, addr}),   // joined before Jan 1, after the 100 founding numbers
  first: firstWorkoutContent({name, when: "Today", title: "Easy run · 3 mi", unsub: U, addr}),
  first2: smallerFirstContent({name, unsub: U, addr}),
  comeback: comebackContent({name, unsub: U, addr}),
  lull: lullContent({name, unsub: U, addr}),
  nudge: nudgeContent({name, unsub: U, addr}),
  trial: trialEndContent({name, endsIso: "2027-01-10T15:00:00Z", tz: "America/New_York", address: addr}),
  reset: resetContent({name, link: RESET}),
  update: {subject: "A quick update", ...updateContent({subject: "A quick update", body: "Hey Sam,\n\nTo switch:\n\n1. One.\n\n2. Two.\n\nThe Mileset Team", unsub: U, addr})},
  weekly: week("Hey Sam,\n\nThanks for training with us this week.\n\nThe Mileset Team"),
};
for (const [k, m] of Object.entries(mails)){
  const words = m.subject + "\n" + m.text, account = k === "trial" || k === "reset", plain = ["welcome", "founding", "early", "first", "first2"].includes(k);
  t(m.subject && m.html && m.text && m.subject.length <= 60, k + ": subject (60 characters at most), html and plain text");
  t(/^<!doctype html>/.test(m.html) && m.html.includes("brand/mileset-mark-192.png") && (plain || />MILESET</.test(m.html)), k + ": the shared look, with the Mileset mark");
  t(!/<svg|<button|display:flex|<style|<script|gradient/.test(m.html), k + ": nothing a mail app drops, no gradients");
  t(!/#BE383E|#B02A30/i.test(m.html) && (k === "trial" || (plain ? !/bgcolor/.test(m.html) : (m.html.match(/bgcolor="#A81F23"/g) || []).length === 1)), k + ": the app's red, one button (none on the billing notice or a plain email)");
  // plain on purpose, so they read like our replies: one link besides the unsubscribe one, no picture but the small mark, and our address in both parts
  if (plain) t((m.html.match(/<a /g) || []).length === 2 && (m.html.match(/<img /g) || []).length === 1 && !/instagram|display:none|border-radius/i.test(m.html) && m.html.includes(addr) && m.text.includes(addr) && m.text.split(/\s+/).length < 140, k + ": plain, short, one link, and the address in html and text");
  t(!/\b(I|I'm|I'll|I've|my)\b/.test(words.replace(/(Build|Open) my plan/g, "")) && !/\bMatthew\b|HYBRD|\u2014|\p{Extended_Pictographic}/u.test(words), k + ": written as we, no dashes or emoji");
  t(k === "reset" || (/The Mileset Team/.test(m.text) && /The Mileset Team/.test(m.html)), k + ": signed The Mileset Team");
  t(account ? !/unsubscribe/i.test(m.html + m.text) : m.html.includes(U.replace("&", "&amp;")) && m.text.includes(U), k + ": " + (account ? "an account email, no unsubscribe" : "unsubscribe link in html and text"));
  t(!/Wahoo|COROS|Polar|Suunto/i.test(words), k + ": names no watch that can't connect directly");
  t([...m.html.matchAll(/<img\b[^>]*src="https:\/\/app\.milesetapp\.com\/([^"]+)"[^>]*>/g)].every(x => fs.existsSync(path.join(root, x[1])) && /\balt="/.test(x[0])), k + ": every picture exists and has alt text");
  t(k === "founding" || k === "early" || !/founding|free for life|\bfree\b(?! trial)/i.test(words), k + ": says nothing about free or founding, so Jan 1 can't make it wrong");
}
for (const [k, w] of [["founding", /You're Founding Member #82\. Mileset is free for you for life/], ["early", /You joined before January 1, so Mileset is free for you for life/]])
  t(w.test(mails[k].text) && w.test(mails[k].html.replace(/&#39;/g, "'")) && !/of 100/.test(mails[k].text + mails[k].html), k + ": free for life is said, with no limit");
t(/run/i.test(mails.welcome.text.split("\n")[2]) && /lift/i.test(mails.welcome.text.split("\n")[2]) && /food/i.test(mails.welcome.text) && /WHOOP, Garmin, Apple Watch, Oura/.test(mails.welcome.text), "welcome leads with running and lifting, then food and recovery devices");
t(mails.first.html.includes("?src=x-nudge-auto&amp;m=1#today") && mails.first.text.includes("?src=x-nudge-auto&m=1#today"), "first workout keeps its tracking tag");
t(/open today's workout/.test(mails.first.text) && !/today's workout/.test(firstWorkoutContent({name, when: "Friday", title: "Lift", unsub: U}).text), "the link only says today when it is today");
t(mails.reset.html.includes(RESET) && mails.reset.text.includes(RESET) && !/app-\w+\.jpg/.test(mails.reset.html), "password reset: its link in both parts, and no picture");
t(/Sunday, January 10/.test(mails.trial.subject) && /in 2 days/.test(trialEndContent({name, endsIso: "x"}).subject), "trial: names the day, or says in 2 days");
t(!/<b>x/.test(welcomeContent({name: "<b>x", fno: null, unsub: U}).html) && !/<i>/.test(firstWorkoutContent({name, when: "Today", title: "<i>", unsub: U}).html), "names and workout titles are escaped");
t((mails.update.html.match(/font-weight:800;color:#A81F23">\d</g) || []).length === 2, "a one-off update shows its numbered lines as steps");
t(["today", "plan", "food", "recovery", "friends"].every(k => shot(k) && fs.existsSync(path.join(root, "brand/email/app-" + k + ".jpg"))) && shot("nope") === "", "every app picture is there");
for (const none of [null, "", "  "]) for (const m of [welcomeContent({name: none, fno: null, unsub: U}), firstWorkoutContent({name: none, when: "Today", title: "Run", unsub: U}), nudgeContent({name: none, unsub: U}), smallerFirstContent({name: none, unsub: U}), comebackContent({name: none, unsub: U}), lullContent({name: none, unsub: U})])
  t(!/, ?there|, *[?]?$/.test(m.subject) && !/<h1[^>]*>[^<]*, there/.test(m.html), "no first name: the subject and heading leave it out (" + m.subject + ")");
t(/^Welcome to Mileset, Sam$/.test(welcomeContent({name: "Sam Lee", fno: null, unsub: U}).subject), "with a first name, the subject uses it");
if (process.env.PREVIEW){ fs.mkdirSync(process.env.PREVIEW, {recursive: true}); for (const [k, m] of Object.entries(mails)) fs.writeFileSync(path.join(process.env.PREVIEW, k + ".html"), m.html); }
console.log(bad ? bad + " failed" : "all member mail checks passed"); process.exit(bad ? 1 : 0);
