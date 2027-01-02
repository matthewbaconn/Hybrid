// The words of the automatic member emails (rewritten Dec 23, 2026). Only words and layout live here: worker.js decides who
// gets which email and when, and sends it (Resend, hello@milesetapp.com). Written as "we", signed The Mileset Team, short,
// everyday words, running and lifting first, and only features that are live. Each returns {subject, html, text}.
// Nothing here depends on the date: the founding line shows only when worker.js passes a number (0 = no founding number), and no email
// says Mileset is free, so nothing goes stale when paid plans start on Jan 1. tests/member_mail.mjs
import { APP, box, button, esc, firstName, withName, h1, mailPage, p, shot, sign, steps } from "./mail_look.mjs";
const IG = "https://www.instagram.com/milesetapp/";
const REPLY = "Questions or ideas? Just reply. We read every one.";

/* right after sign-up. fno: their founding number, 0 = joined before Jan 1, 2027 without one (free for life too), or null */
export function welcomeContent({name, fno, unsub, addr, assets}){
  const first = firstName(name), subject = withName("Welcome to Mileset", name);
  const intro = "Your running, lifting, food and recovery are now in one place.", start = "Three steps to get set up:";
  const list = [
    ["Build your plan", "Pick a race or a goal and the days you can train. Running and lifting fit into one week. Riding, swimming, triathlon and HYROX work too."],
    ["Connect your watch", "WHOOP, Garmin, Apple Watch, Oura and others bring in your sleep and recovery, so you know when to push and when to go easier."],
    ["Track your food", "Scan a barcode, take a photo or type it in. Mileset shows your calories, protein, carbs and fat, and what's left for the day."]];
  const found = fno == null ? null : (fno ? "You're Founding Member #" + fno + ". " : "You joined before January 1, so ") + "Mileset is free for you for life, including everything in Pro. Thank you for being here early.";
  const html = mailPage({subject, pre: "Build your plan, connect your watch, track your food.", foot: "You're getting this because you just made a Mileset account.", addr, unsub,
    inner: h1(subject) + p(intro) + (found ? box('<div style="font-size:15px;line-height:1.5;color:#0B0B0D">' + esc(found) + '</div>') : "") + p(start) + steps(list) + button("Open Mileset", APP) + shot("today", assets) +
      p(REPLY).replace("</p>", ' We\'re also on Instagram, <a href="' + IG + '" style="color:#A81F23">@milesetapp</a>.</p>') + sign});
  const text = "Hey " + first + ",\n\nWelcome to Mileset. " + intro + "\n\n" + (found ? found + "\n\n" : "") + start + "\n\n" + list.map(([t, w], i) => (i + 1) + ". " + t + ": " + w).join("\n\n") +
    "\n\nOpen Mileset: " + APP + "\n\n" + REPLY + " We're also on Instagram: " + IG + "\n\nThe Mileset Team\n\nUnsubscribe from updates: " + unsub;
  return {subject, html, text};
}

/* once: they have a plan and no workout yet. when: "Today", "Tomorrow" or a weekday; title: the plan's own session name */
export function firstWorkoutContent({name, when, title, unsub, addr}){
  const first = firstName(name), subject = withName("Your first workout is ready", name), link = "https://app.milesetapp.com/?src=x-nudge-auto&m=1#today";
  const cta = when === "Today" ? "Open today's workout" : "Open Mileset";
  const paras = ["Your Mileset plan is ready. The first workout is the one that gets it moving, and it doesn't have to be perfect.",
    "Open it for the steps. Can't do it that day? Tap Move it and pick a day that works.",
    "When you finish, tap Done on Today. Workouts from a connected watch check off on their own.",
    "Something in the way? Reply and tell us. We read every reply."];
  const card = box('<div style="font-size:13px;line-height:1.4;font-weight:600;color:#A81F23">' + esc(when) + '</div><div style="font-size:21px;line-height:1.25;font-weight:800;letter-spacing:-.01em;color:#0B0B0D;padding-top:2px">' + esc(title) + '</div>');
  const html = mailPage({subject, pre: when + ": " + title, foot: "You're getting this once, because you built a Mileset plan.", addr, unsub,
    inner: h1("Your first workout is ready") + p("Hey " + first + ",\n" + paras[0]) + card + p(paras[1]) + p(paras[2]) + button(cta, link) + p(paras[3]) + sign});
  const text = "Hey " + first + ",\n\n" + paras[0] + "\n\n" + when + ": " + title + ".\n\n" + paras.slice(1).join("\n\n") + "\n\n" + cta + ": " + link + "\n\nThe Mileset Team\n\nUnsubscribe from updates: " + unsub;
  return {subject, html, text};
}

/* the two gentle ones: a paragraph list, one button to the plan, a closing line. Words agreed Dec 23 (the member email plan) */
function planMail({name, unsub, addr, subject, head, pre, foot, src, before, after}){
  const first = firstName(name), link = "https://app.milesetapp.com/?src=" + src + "&m=1#plan";
  const html = mailPage({subject, pre, foot, addr, unsub, inner: h1(head) + p("Hey " + first + ",\n" + before[0]) + before.slice(1).map(x => p(x)).join("") + button("Open my plan", link) + after.map(x => p(x)).join("") + sign});
  const text = "Hey " + first + ",\n\n" + before.join("\n\n") + "\n\nOpen my plan: " + link + "\n\n" + after.join("\n\n") + "\n\nThe Mileset Team\n\nUnsubscribe from updates: " + unsub;
  return {subject, html, text};
}
/* once: about a week after the first-workout email, still no workout */
export const smallerFirstContent = ({name, unsub, addr}) => planMail({name, unsub, addr, src: "x-nudge2-auto",
  subject: withName("Want a smaller first workout", name, "?"), head: "Want a smaller first workout?", pre: "Twenty easy minutes counts.",
  foot: "You're getting this once, because you built a Mileset plan.",
  before: ["Your plan is still here, and there's nothing to catch up on.",
    "If the first workout looks like a lot, pick the shortest one this week. Twenty easy minutes of running, lifting, riding or swimming counts. Tap Done when you finish."],
  after: ["Not ready to train yet? Start with food. Snap a photo of your next meal and see your calories, protein, carbs and fat.",
    "Wear a watch or a ring? Connect Garmin, WHOOP, Oura or Apple Health, and your workouts and recovery come in on their own.",
    "Was something confusing or missing? Reply with one line. We read every reply.",
    "This is the last reminder we'll send about your first workout."]});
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

/* written by hand in HQ, to one member or a group (Jan 1, 2027): a plain note, no heading and no button. The greeting and the signature
   are added here, unless he opened with his own hello or signed it himself. */
export function noteContent({name, subject, message, unsub, addr}){
  const paras = String(message).trim().split(/\n{2,}/).map(x => x.trim()).filter(Boolean);
  if (paras.length > 1 && /^((best|thanks|thank you|cheers),?\s+)?(the )?mileset( team)?\.?$/i.test(paras[paras.length - 1])) paras.pop();
  if (!/^(hey|hi|hello|dear|good (morning|afternoon|evening))\b/i.test(paras[0])) paras.unshift("Hey " + firstName(name) + ",");
  const html = mailPage({subject, foot: "You're getting this because you have a Mileset account.", addr, unsub, inner: paras.map(x => p(x)).join("") + sign});
  return {subject, html, text: paras.join("\n\n") + "\n\nThe Mileset Team\n\n" + (addr ? addr + "\n" : "") + "Unsubscribe from updates: " + unsub};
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
