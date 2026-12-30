// The "your free trial ends in 2 days" email (paywall redesign, Dec 14, 2026; new look Dec 23). Only the words and layout
// live here, so a test copy can be made from exactly what members get. Sent by trialEndReminders in worker.js (Resend,
// hello@). It's a billing notice sent once, so it has no unsubscribe link and sells nothing.
import { firstName, h1, mailPage, p, rows, sign } from "./mail_look.mjs";
export function trialEndContent({name, endsIso, tz, address = ""}){
  let day = "in 2 days";
  try { const d = new Date(endsIso); if (!isNaN(d)) day = "on " + d.toLocaleDateString("en-US", {weekday: "long", month: "long", day: "numeric", timeZone: tz || "America/New_York"}); } catch(e){}
  const subject = "Your Mileset free trial ends " + day, hey = "Hey " + firstName(name) + ",";
  const lead = "Your free trial of Mileset Pro ends " + day + ". After that, Apple renews it on the plan you picked.";
  const list = [["To keep Pro", "You don't need to do anything."],
    ["To cancel", "On your iPhone, open Settings, tap your name, then Subscriptions."],
    ["Already cancelled?", "You keep Pro until your trial ends, and you won't be charged."]];
  const ask = "Questions about your plan? Reply and tell us. We read every reply.";
  const html = mailPage({subject, pre: "What happens next, and how to cancel if you want to.", foot: "You're getting this once, because you started a free trial of Mileset Pro.", addr: address,
    inner: h1("Your free trial ends " + day) + p(hey + "\n" + lead) + rows(list) + p(ask) + sign});
  const text = [hey, lead, ...list.map(([t, w]) => t + (/\?$/.test(t) ? " " : ": ") + w), ask, "The Mileset Team"].join("\n\n");
  return {subject, html, text};
}
