import { logoOn } from "./logo_switch.mjs";
// One look for every email Mileset sends a member (Dec 23, 2026, Matthew: "let's make sure all of those are rewritten and
// refined to the best of their ability for our app and all are updated looks"). It matches the app: cream page, white
// card, the icon's red (#A81F23) on one round button, plain words. Tables and inline styles only, so Gmail, Apple Mail and
// Outlook all show it. The words live in member_mail.mjs, trial_mail.mjs and weekly_mail.mjs. tests/member_mail.mjs
export const RED = "#A81F23";
const INK = "#0B0B0D", BODY = "#3A3733", MUTED = "#6B655C", PAGE = "#F6F2EB", LINE = "#E6DFD3";
export const F = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
export const BRAND = "https://app.milesetapp.com/brand/", APP = "https://app.milesetapp.com/?m=1";
export const esc = x => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const firstName = name => String(name || "").trim().split(/\s+/)[0] || "there";
/* a subject or heading with their first name, or without one: never "Welcome to Mileset, there" */
export const withName = (words, name, end = "") => words + (String(name || "").trim() ? ", " + firstName(name) : "") + end;
/* where a member's reply goes. hello@ is forwarded to the same Gmail inbox we read, so members never see that address */
export const REPLY_TO = "hello@milesetapp.com";
const linkify = t => t.replace(/https?:\/\/[^\s<]+/g, u => '<a href="' + u + '" style="color:' + RED + '">' + u + '</a>');

/* every member email opens with the current Mileset mark (stroked bolt, Nov 14 brand) and the MILESET wordmark, like the app
   header. tests/brand.mjs fails on any retired logo. */
export const MAIL_HEAD = '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:24px"><tr><td style="padding-right:10px"><img src="' + BRAND + 'mileset-mark-192.png" width="36" height="36" alt="Mileset" style="display:block;border-radius:9px;border:0"></td>' +
  '<td style="' + F + 'font-weight:800;font-size:15px;letter-spacing:.12em;color:' + INK + '">MILESET</td></tr></table>';
/* from January 1: the new logo, the M above MILESET and never beside it (Boss, Dec 28). The picture itself changes at the same moment (logo_switch.mjs) */
// ?v=2: Gmail keeps its own copy of a picture by its address, so the new ones need a new one
export const MAIL_HEAD_NEW = '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:24px"><tr><td align="center" style="padding-bottom:8px"><img src="' + BRAND + 'mileset-mark-192.png?v=2" width="40" height="40" alt="Mileset" style="display:block;border-radius:9px;border:0"></td></tr>' +
  '<tr><td align="center" style="' + F + 'font-weight:800;font-size:14px;line-height:1;letter-spacing:.12em;color:' + INK + '">MILESET</td></tr></table>';
export const mailHead = at => logoOn(at) ? MAIL_HEAD_NEW : MAIL_HEAD;
const newShots = h => logoOn() ? h.replace(/(\/brand\/email\/app-\w+\.jpg)"/g, '$1?v=2"') : h;

export const h1 = t => '<h1 style="' + F + 'font-size:27px;line-height:1.18;font-weight:800;letter-spacing:-.02em;color:' + INK + ';margin:0 0 12px">' + esc(t) + '</h1>';
export const p = (t, css) => '<p style="' + F + 'font-size:16px;line-height:1.55;color:' + BODY + ';margin:0 0 16px;' + (css || "") + '">' + linkify(esc(t)).replace(/\n/g, "<br>") + '</p>';
export const button = (label, href) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td align="center" bgcolor="' + RED + '" style="border-radius:999px">' +
  '<a href="' + esc(href) + '" style="' + F + 'display:block;padding:15px 20px;font-size:16px;font-weight:700;color:#fff;text-decoration:none;border-radius:999px">' + esc(label) + '</a></td></tr></table>';
/** A soft cream box: anything worth setting apart from the text. inner is html. */
export const box = inner => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + PAGE + ';border-radius:16px;margin:0 0 20px"><tr><td style="padding:16px 18px;' + F + '">' + inner + '</td></tr></table>';
/** Numbered steps: [[title, words]]. */
export const steps = list => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 12px">' + list.map(([t, w], i) =>
  '<tr><td width="30" valign="top" style="' + F + 'padding:0 0 16px;font-size:17px;line-height:1.4;font-weight:800;color:' + RED + '">' + (i + 1) + '</td><td valign="top" style="' + F + 'padding:0 0 16px;font-size:15px;line-height:1.5;color:' + BODY + '">' +
  (t ? '<b style="font-size:16px;color:' + INK + '">' + esc(t) + '</b><br>' : "") + linkify(esc(w)) + '</td></tr>').join("") + '</table>';
/** Label and words in rows, a thin line between them: [[label, words]]. */
export const rows = list => box('<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + list.map(([t, w], i) => '<tr><td style="' + F + 'font-size:15px;line-height:1.5;color:' + BODY + ';padding:' + (i ? "12px" : "0") + ' 0 ' + (i < list.length - 1 ? "12px;border-bottom:1px solid " + LINE : "0") + '">' +
  '<b style="color:' + INK + '">' + esc(t) + '</b><br>' + esc(w) + '</td></tr>').join("") + '</table>');
// Real screens of the app (Build 12), light, 1040 x 1080. Retake them when a screen's look changes: brand/email/README.md
const SHOTS = {
  today: "The Today screen: recovery, this week's sessions, food left and today's workout",
  plan: "The Plan screen: a week of running and strength",
  food: "The Food screen: calories left, protein, carbs and fat",
  recovery: "The Recovery screen: a readiness score with sleep and heart rate variability",
  friends: "The Friends screen: an invite to run together",
};
export const shot = (key, assets) => SHOTS[key] ? '<img src="' + (assets || BRAND + "email/") + "app-" + key + '.jpg" width="520" alt="' + SHOTS[key] + '" style="display:block;width:100%;max-width:520px;height:auto;border:0;border-radius:16px;margin:0 0 20px">' : "";
export const sign = '<p style="' + F + 'font-size:16px;line-height:1.55;color:' + INK + ';font-weight:700;margin:0">The Mileset Team</p>';

/** The whole email. pre: the short line inboxes show after the subject. inner: html. foot: why they got it. unsub: link or none. */
export function mailPage({subject, pre, inner, foot, addr, unsub, unsubLabel = "Unsubscribe from updates"}){
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>' + esc(subject || "Mileset") + '</title></head>' +
    '<body style="margin:0;padding:0;background:' + PAGE + '">' + (pre ? '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + esc(pre) + '</div>' : "") +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="' + PAGE + '" style="background:' + PAGE + '"><tr><td align="center" style="padding:20px 12px 28px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:568px;text-align:left"><tr><td bgcolor="#FFFFFF" style="background:#fff;border-radius:20px;padding:26px 24px 28px">' + mailHead() + newShots(inner) + '</td></tr>' +
    '<tr><td align="center" style="' + F + 'font-size:12px;line-height:1.6;color:' + MUTED + ';padding:18px 16px 0">' + esc(foot) + (addr ? '<br>' + esc(addr) + '.' : "") +
    (unsub ? '<br><a href="' + esc(unsub) + '" style="color:' + MUTED + '">' + unsubLabel + '</a>' : "") + '</td></tr></table></td></tr></table></body></html>';
}

/* The plain version, for the short one-person emails (welcome, first workout): laid out like our replies, so it reads as a note and not as
   a promotion. White page, no card, no button, no picture but the small mark under the name. The footer keeps what the law and our rules ask for. */
export const note = t => p(t, "font-size:15px;margin:0 0 14px;color:#333333");
/** A paragraph with one ordinary text link: words before it, the link's own words, words after. */
export const noteLink = (before, label, href, after = "") => note(before).replace("</p>", '<a href="' + esc(href) + '" style="color:' + RED + ';text-decoration:underline">' + esc(label) + '</a>' + esc(after) + '</p>');
export function plainPage({subject, inner, foot, addr, unsub}){
  const mark = '<img src="' + BRAND + 'mileset-mark-192.png' + (logoOn() ? "?v=2" : "") + '" width="32" height="32" alt="Mileset" style="display:block;border:0">';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(subject) + '</title></head><body style="margin:0;padding:0;background:#ffffff">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="left" style="padding:24px 20px"><div style="max-width:600px">' + inner + note("Best,\nThe Mileset Team").replace("margin:0 0 14px", "margin:0 0 8px") + mark +
    '<p style="' + F + 'font-size:12px;line-height:1.6;color:' + MUTED + ';margin:24px 0 0">' + esc(foot) + (addr ? "<br>" + esc(addr) + "." : "") + '<br><a href="' + esc(unsub) + '" style="color:' + MUTED + '">Unsubscribe from updates</a></p></div></td></tr></table></body></html>';
}
/** The plain text half of a plain email, with the same footer. */
export const plainText = ({paras, foot, addr, unsub}) => paras.join("\n\n") + "\n\nBest,\nThe Mileset Team\n\n" + foot + (addr ? "\n" + addr + "." : "") + "\nUnsubscribe from updates: " + unsub;
