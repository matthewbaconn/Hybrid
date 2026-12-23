// Race week (the member email plan, Dec 23, 2026): one email four days before the race on the member's plan, 9 AM their time. A send day that
// would be a Friday moves to Thursday, a weekend to Monday. Once per race. Not on time off, not after two weeks without opening the
// app, and not for the race date setup fills in by itself (12 weeks out) when it was never changed.
// It goes first: while one is due within a week, other one-person emails to that member wait (raceAhead). worker.js sends it (softMails).
// Pure apart from raceAhead. tests/race_mail.mjs
import { button, firstName, withName, h1, mailPage, p, sign } from "./mail_look.mjs";
export const RACE_FROM = "2027-01-26";
const add = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const wd = d => new Date(d + "T12:00:00Z").getUTCDay();
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !isNaN(Date.parse(d + "T12:00:00Z"));

/** The day the email goes out for a race on this date. */
export function raceSendDay(race){ const d = add(race, -4), w = wd(d); return w === 5 ? add(d, -1) : w === 6 ? add(d, 2) : w === 0 ? add(d, 1) : d; }
/** Setup fills in a race date 12 weeks from today. No race picked by name and still that date = nobody chose it. */
export function filledIn(prof, joined){
  if (prof.raceName) return false;
  return [String(joined || "").slice(0, 10), prof.built].some(b => isDate(b) && Math.abs(Date.parse(prof.raceDate + "T12:00:00Z") - Date.parse(add(b, 84) + "T12:00:00Z")) <= 864e5);
}
const NAMES = {"5k": "5K", "10k": "10K", half: "half marathon", marathon: "marathon", "50k": "50K", hyrox: "HYROX race", tri_sprint: "triathlon", tri_olympic: "triathlon", tri_half: "triathlon", tri_full: "triathlon", swim: "swim", bike: "ride"};
const LONG = new Set(["marathon", "50k", "tri_half", "tri_full"]);
/** The race this email is about, {date, send, name, long}, or null. prof: the member's saved plan settings. */
export function raceOf(prof, joined){
  if (!prof || !isDate(prof.raceDate) || !NAMES[prof.goal] || filledIn(prof, joined)) return null;
  const send = raceSendDay(prof.raceDate); return send < RACE_FROM ? null : {date: prof.raceDate, send, name: NAMES[prof.goal], long: LONG.has(prof.goal)};
}
/** Members whose race email could go out from `day` to 7 days on, and hasn't. real: SQL (worker.js REAL). quiet: opened the app since. id: only them. */
export async function raceRows(env, {day, real, quiet, id = null}, limit = 200){
  const rows = (await env.DB.prepare("SELECT u.id, u.name, u.email, u.no_mail, u.created, u.last_seen, p.data FROM users u JOIN profiles p ON p.user_id = u.id WHERE " + real + " AND u.no_mail = 0 AND (?4 IS NULL OR u.id = ?4) " +
    "AND json_extract(p.data, '$.raceDate') >= ?1 AND json_extract(p.data, '$.raceDate') <= ?2 AND max(u.created, COALESCE(u.last_seen, '')) >= ?3 " +
    "AND NOT EXISTS (SELECT 1 FROM lifecycle_mail l WHERE l.user_id = u.id AND l.kind = 'race_' || json_extract(p.data, '$.raceDate')) ORDER BY 1 LIMIT " + limit).bind(day, add(day, 13), quiet, id).all()).results || [];
  return rows.map(({data, ...u}) => { let race = null; try { race = raceOf(JSON.parse(data), u.created); } catch(e){} return {...u, race}; }).filter(u => u.race && u.race.send >= day);
}
/** Is this member's race email due today or in the next 7 days? Then other one-person emails wait. */
export async function raceAhead(env, id, {day, real, quiet}){
  if (day < add(RACE_FROM, -7)) return false;
  return (await raceRows(env, {day, real, quiet, id})).some(u => u.race.send <= add(day, 7));
}

export function raceContent({name, race, unsub, addr}){
  const first = firstName(name), subject = withName("It's race week", name), link = "https://app.milesetapp.com/?src=x-race-auto&m=1#plan";
  const on = DAYS[wd(race.date)] + ", " + MONTHS[+race.date.slice(5, 7) - 1] + " " + +race.date.slice(8);
  const lead = "Your " + race.name + " is on " + on + ". This week is about getting to the start line fresh.";
  const parts = [["Your plan:", "it's lighter on purpose. Do what's there, and don't squeeze in anything you missed."],
    ["Your food:", "stick with meals you know, and keep logging them so you don't come up short. Try nothing new on race day." + (race.long ? " Eat a bit more rice, pasta and bread in the last three days, so you start with full energy." : "")],
    ["Your recovery:", "sleep is the best thing you can do this week. If you've connected Garmin, WHOOP, Oura or Apple Health, check your recovery each morning and take it easy if it's low."]];
  const move = "Did your race move, or is it off? Change the date in your plan, and your weeks will move with it.", bye = "Good luck from all of us. Reply and tell us how it goes.";
  const html = mailPage({subject, pre: "Your " + race.name + " is on " + on + ".", foot: "You're getting this because there's a race on your Mileset plan.", addr, unsub,
    inner: h1("It's race week") + p("Hey " + first + ",\n" + lead) + parts.map(([t, w]) => p(t + " " + w).replace(t, '<b style="color:#0B0B0D">' + t + "</b>")).join("") + p(move) + button("See my race week", link) + p(bye) + sign});
  const text = "Hey " + first + ",\n\n" + lead + "\n\n" + parts.map(x => x.join(" ")).join("\n\n") + "\n\n" + move + "\n\nSee my race week: " + link + "\n\n" + bye + "\n\nThe Mileset Team\n\nUnsubscribe from updates: " + unsub;
  return {subject, html, text};
}
