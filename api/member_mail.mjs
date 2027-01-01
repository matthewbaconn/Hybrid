// The words of the automatic member emails (rewritten Dec 23, 2026). Only words and layout live here: worker.js decides who
// gets which email and when, and sends it (Resend, hello@milesetapp.com). Written as "we", signed The Mileset Team, short,
// everyday words, running and lifting first, and only features that are live. Each returns {subject, html, text}.
// Nothing here depends on the date: the founding line shows only when worker.js passes a number (0 = no founding number), and no email
// says Mileset is free, so nothing goes stale when paid plans start on Jan 1. tests/member_mail.mjs
import { APP, button, esc, firstName, withName, h1, mailPage, note, noteLink, p, plainPage, plainText, shot, sign, steps } from "./mail_look.mjs";
/* One plain email from its parts: paragraphs, and one [before, link words, link, after]. Short on purpose: these read like our replies. */
function plainMail({name, subject, parts, foot, unsub, addr}){
  const hey = "Hey" + (String(name || "").trim() ? " " + firstName(name) : "") + ",";
  const html = plainPage({subject, foot, addr, unsub, inner: note(hey) + parts.map(x => Array.isArray(x) ? noteLink(...x) : note(x)).join("")});
  const text = plainText({foot, addr, unsub, paras: [hey, ...parts.map(x => Array.isArray(x) ? x[0] + x[1] + (x[3] || "") + "\n" + x[2] : x)]});
  return {subject, html, text};
}

/* right after sign-up. fno: their founding number, 0 = joined before Jan 1, 2027 without one (free for life too), or null */
export function welcomeContent({name, fno, unsub, addr}){
  const found = fno == null ? null : (fno ? "You're Founding Member #" + fno + ". " : "You joined before January 1, so ") + "Mileset is free for you for life, including everything in Pro. Thank you for being here early.";
  return plainMail({name, unsub, addr, subject: withName("Welcome to Mileset", name), foot: "You're getting this because you just made a Mileset account.", parts: [
    "Welcome to Mileset. Your running, lifting, food and recovery are now in one place.", ...(found ? [found] : []),
    ["The best place to start is your plan. Pick a race or a goal and the days you can train, and your running and lifting are laid out for the week. It takes about two minutes: ", "build your plan", APP, "."],
    "After that, connect your watch or ring (WHOOP, Garmin, Apple Watch, Oura and others) to see your recovery, and log your next meal with a photo.",
    "What are you training for? Reply and tell us. We read every reply."]});
}

/* once: they have a plan and no workout yet. when: "Today", "Tomorrow" or a weekday; title: the plan's own session name */
export function firstWorkoutContent({name, when, title, unsub, addr}){
  const day = /^(Today|Tomorrow)$/.test(when) ? when.toLowerCase() : "on " + when;
  return plainMail({name, unsub, addr, subject: withName("Your first workout is ready", name), foot: "You're getting this once, because you built a Mileset plan.", parts: [
    "Your plan is ready, and your first workout is " + day + ": " + title + ".",
    ["You can see the steps here: ", when === "Today" ? "open today's workout" : "open Mileset", "https://app.milesetapp.com/?src=x-nudge-auto&m=1#today", "."],
    "It doesn't have to be perfect. If the day doesn't work, tap Move it and pick another. When you finish, tap Done. Workouts from a connected watch check off on their own.",
    "Something in the way? Reply and tell us. We read every reply."]});
}

/* the two gentle ones: a paragraph list, one button to the plan, a closing line. Words agreed Dec 23 (the member email plan) */
function planMail({name, unsub, addr, subject, head, pre, foot, src, before, after}){
  const first = firstName(name), link = "https://app.milesetapp.com/?src=" + src + "&m=1#plan";
  const html = mailPage({subject, pre, foot, addr, unsub, inner: h1(head) + p("Hey " + first + ",\n" + before[0]) + before.slice(1).map(x => p(x)).join("") + button("Open my plan", link) + after.map(x => p(x)).join("") + sign});
  const text = "Hey " + first + ",\n\n" + before.join("\n\n") + "\n\nOpen my plan: " + link + "\n\n" + after.join("\n\n") + "\n\nThe Mileset Team\n\nUnsubscribe from updates: " + unsub;
  return {subject, html, text};
}
/* once: about a week after the first-workout email, still no workout */
export const smallerFirstContent = ({name, unsub, addr}) => plainMail({name, unsub, addr, subject: withName("Want a smaller first workout", name, "?"),
  foot: "You're getting this once, because you built a Mileset plan.", parts: [
    "Your plan is still here, and there's nothing to catch up on. If the first workout looks like a lot, pick the shortest one this week. Twenty easy minutes of running, lifting, riding or swimming counts.",
    ["You can pick one here: ", "open your plan", "https://app.milesetapp.com/?src=x-nudge2-auto&m=1#plan", "."],
    "Not ready to train yet? Start with food, and take a photo of your next meal.",
    "Was something confusing or missing? Reply with one line. We read every reply. This is the last reminder we'll send about your first workout."]});
/* once: trained in the first weeks, then 3 to 9 days quiet (Dec 29, 2026, day-7 retention) */
export const lullContent = ({name, unsub, addr}) => planMail({name, unsub, addr, src: "x-lull-auto",
  subject: withName("Your next workout is small", name), head: "Your next workout is small", pre: "One short workout keeps the week going.",
  foot: "You're getting this once, because you've started training with Mileset.",
  before: ["You've started, and that was the hard part. A few days have gone by since your last workout. That's normal, and nothing is lost.",
    "Open Plan and pick the shortest workout this week. Twenty easy minutes counts. Tap Done when you finish, and your week picks up from there."],
  after: ["Short on time or sore? Press and hold a day on Plan to mark time off, and nothing counts as missed.",
    "Logging one meal is another easy way back in. Snap a photo and see your calories, protein, carbs and fat.",
    "Was something confusing or in the way? Reply with one line. We read every reply."]});
/* trained before, then quiet: at most once in 60 days */
export const comebackContent = ({name, unsub, addr}) => planMail({name, unsub, addr, src: "x-comeback-auto",
  subject: withName("Ready when you are", name), head: "Ready when you are", pre: "Everything you logged is still here.",
  foot: "You're getting this because you've trained with Mileset before.",
  before: ["It's been a little while since your last workout. Everything you logged is still here.",
    "Don't try to make up what you missed. Open Plan, pick the shortest workout this week and start there."],
  after: ["Were you sick, hurt or away? Press and hold a day on Plan to mark time off, and nothing counts as missed.",
    "Logging one meal is a good way back in too. If you've connected Garmin, WHOOP, Oura or Apple Health, check your recovery first and take it easy if it's low.",
    "Training for something new? Reply and tell us, and we'll help you set it up."]});

/* once: a week after sign-up with no plan and nothing logged */
export function nudgeContent({name, unsub, addr, assets}){
  const first = firstName(name), subject = withName("Need a hand with your plan", name, "?");
  const paras = ["You joined Mileset last week and haven't built a plan yet. No pressure. We just want to be sure nothing got in the way.",
    "It takes about two minutes. Pick a race or a goal, choose the days you can train, and your running and lifting are laid out for the week. Riding, swimming, triathlon and HYROX work too.",
    "Was something confusing or not working? Reply and tell us what you're training for, and we'll help. We read every reply."];
  const html = mailPage({subject, pre: "It takes about two minutes, and we can help.", foot: "You're getting this once, because you made a Mileset account a week ago.", addr, unsub,
    inner: h1("Your plan is two minutes away") + p("Hey " + first + ",\n" + paras[0]) + p(paras[1]) + button("Build my plan", APP) + shot("plan", assets) + p(paras[2]) + sign});
  const text = "Hey " + first + ",\n\n" + paras.slice(0, 2).join("\n\n") + "\n\nBuild my plan: " + APP + "\n\n" + paras[2] + "\n\nThe Mileset Team\n\nUnsubscribe from updates: " + unsub;
  return {subject, html, text};
}

/* asked for in the app: plain on purpose, no picture, no unsubscribe (it's an account email) */
export function resetContent({name, link}){
  const subject = "Reset your Mileset password", hi = name ? "Hi " + firstName(name) + "," : "Hi,";
  const html = mailPage({subject, pre: "The link works once and expires in 30 minutes.", foot: "You're getting this because someone asked to reset the password for this Mileset account.",
    inner: h1("Choose a new password") + p(hi + "\nTap the button to pick a new password. The link works once and expires in 30 minutes.") + button("Choose a new password", link) +
      p("If you didn't ask for this, ignore this email. Your password stays the same.", "font-size:14px;margin:0")});
  const text = hi + "\n\nOpen this link to pick a new password (works once, expires in 30 minutes):\n" + link + "\n\nIf you didn't ask for this, ignore this email.";
  return {subject, html, text};
}

/* a one-off update to every member (mail/outbox.json). body: plain text; a paragraph that starts "1. " becomes a step */
export function updateContent({subject, body, unsub, addr}){
  const paras = String(body).trim().split(/\n{2,}/), signed = /^The Mileset Team$/.test(paras[paras.length - 1].trim());
  if (signed) paras.pop();
  let inner = h1(subject), run = [];
  const flush = () => { if (run.length) inner += steps(run); run = []; };
  for (const t of paras){ const s = /^\d+\. ([\s\S]+)$/.exec(t); if (s) run.push([null, s[1]]); else { flush(); inner += p(t); } }
  flush();
  const html = mailPage({subject, foot: "You're getting this because you have a Mileset account.", addr, unsub, unsubLabel: "Unsubscribe", inner: inner + button("Open Mileset", APP) + (signed ? sign : "")});
  const text = body + "\n\nOpen Mileset: " + APP + "\n\n" + (addr ? addr + "\n" : "") + "Unsubscribe: " + unsub;
  return {html, text};
}
