// The "your free trial ends in 2 days" email (paywall redesign, Dec 14, 2026). Only the words and layout live here, so a
// test copy can be made from exactly what members get. Sent by trialEndReminders in worker.js (Resend, hello@).
// It's a billing notice sent once, so it has no unsubscribe link; "head" is worker.js's MAIL_HEAD (the Mileset mark).
export function trialEndContent({name, endsIso, tz, head = "", address = ""}){
  const first = String(name || "").trim().split(/\s+/)[0] || "there", esc2 = x => String(x).replace(/[<>&"]/g, "");
  let day = "in 2 days";
  try { const d = new Date(endsIso); if (!isNaN(d)) day = "on " + d.toLocaleDateString("en-US", {weekday: "long", month: "long", day: "numeric", timeZone: tz || "America/New_York"}); } catch(e){}
  const paras = ["Hey " + first + ",",
    "Your free trial of Mileset Pro ends " + day + ". After that, Apple renews it on the plan you picked.",
    "You don't need to do anything to keep Pro. To cancel, open Settings on your iPhone, tap your name, then Subscriptions. If you've already cancelled, you keep Pro until then and won't be charged.",
    "Questions about your plan? Reply and tell me. I read every reply."];
  const html = '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111;font-size:16px;line-height:1.55">' + head +
    paras.map(t => '<p style="margin:0 0 14px">' + esc2(t) + '</p>').join("") +
    '<p style="margin:0">Matthew<br><span style="color:#666">Mileset</span></p>' +
    '<p style="font-size:12px;color:#888;margin-top:28px">You\'re getting this once, because you started a free trial of Mileset Pro.' + (address ? ' ' + esc2(address) + '.' : '') + '</p></div>';
  const text = paras.join("\n\n") + "\n\nMatthew\nMileset";
  return {subject: "Your Mileset free trial ends " + day, html, text};
}
