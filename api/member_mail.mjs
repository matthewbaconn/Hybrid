// The words of the automatic member emails (rewritten Dec 23, 2026). Only words and layout live here: worker.js decides who
// gets which email and when, and sends it (Resend, hello@milesetapp.com). Written as "we", signed The Mileset Team, short,
// everyday words, running and lifting first, and only features that are live. Each returns {subject, html, text}.
// Nothing here depends on the date: the founding line shows only when worker.js passes the member's own number, and no email
// says Mileset is free, so nothing goes stale when paid plans start on Jan 1. tests/member_mail.mjs
import { APP, box, button, esc, firstName, h1, mailPage, p, shot, sign, steps } from "./mail_look.mjs";
const IG = "https://www.instagram.com/milesetapp/";
const REPLY = "Questions or ideas? Just reply. We read every one.";

/* right after sign-up. fno: their founding number, or null */
export function welcomeContent({name, fno, unsub, addr, assets}){
  const first = firstName(name), subject = "Welcome to Mileset, " + first;
  const intro = "Your running, lifting, food and recovery are now in one place.", start = "Three steps to get set up:";
  const list = [
    ["Build your plan", "Pick a race or a goal and the days you can train. Running and lifting fit into one week. Riding, swimming, triathlon and HYROX work too."],
    ["Connect your watch", "WHOOP, Garmin, Apple Watch, Oura and others bring in your sleep and recovery, so you know when to push and when to go easier."],
    ["Track your food", "Scan a barcode, take a photo or type it in. Mileset shows your calories, protein, carbs and fat, and what's left for the day."]];
  const found = fno ? "You're Founding Member #" + fno + " of 100. Mileset is free for you for life, including everything in Pro. Thank you for being here early." : null;
  const html = mailPage({subject, pre: "Build your plan, connect your watch, track your food.", foot: "You're getting this because you just made a Mileset account.", addr, unsub,
    inner: h1(subject) + p(intro) + (found ? box('<div style="font-size:15px;line-height:1.5;color:#0B0B0D">' + esc(found) + '</div>') : "") + p(start) + steps(list) + button("Open Mileset", APP) + shot("today", assets) +
      p(REPLY).replace("</p>", ' We\'re also on Instagram, <a href="' + IG + '" style="color:#A81F23">@milesetapp</a>.</p>') + sign});
  const text = "Hey " + first + ",\n\nWelcome to Mileset. " + intro + "\n\n" + (found ? found + "\n\n" : "") + start + "\n\n" + list.map(([t, w], i) => (i + 1) + ". " + t + ": " + w).join("\n\n") +
    "\n\nOpen Mileset: " + APP + "\n\n" + REPLY + " We're also on Instagram: " + IG + "\n\nThe Mileset Team\n\nUnsubscribe from updates: " + unsub;
  return {subject, html, text};
}

/* once: they have a plan and no workout yet. when: "Today", "Tomorrow" or a weekday; title: the plan's own session name */
export function firstWorkoutContent({name, when, title, unsub, addr}){
  const first = firstName(name), subject = "Your first workout is ready, " + first, link = "https://app.milesetapp.com/?src=x-nudge-auto&m=1#today";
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

/* once: a week after sign-up with no plan and nothing logged */
export function nudgeContent({name, unsub, addr, assets}){
  const first = firstName(name), subject = "Need a hand with your plan, " + first + "?";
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
