// Which features the Friday email shows, and in what order (Matthew, Dec 11, 2026: "Make sure we are always using the
// biggest changes/features so people will wanna use them"; and his standing rule: always mention food and nutrition
// tracking).
// The email leads with one big "hero" box and two smaller boxes. They are picked by how much a feature changes a
// member's training, not by date:
//   - every entry comes from the live app's own What's new list (index.html, NEWS), so only features that are live
//     on the web app are ever shown, in Matthew's own words. Entries for one sex only, and ones that need the iPhone
//     app (Apple Health), are left out until the iPhone app is out to members.
//   - a fixed table of words scores each entry: the plan itself first, then food, workout tools and the coach,
//     devices, progress, sharing; looks and polish ("cleaner", "tidier", light mode) score lowest, and features only
//     for brand-new members are marked down.
//   - this week's entries get a head start. When a week has nothing big, a strong feature from the last 60 days that
//     the email hasn't shown in recent weeks takes its place, marked "Worth a try" rather than "New".
//   - one box per kind of feature, so three boxes never say the same thing.
//   - a food box is always one of the three (the best food entry, new or older; else the newest live food entry).
//     Mileset has no record yet of which features each member uses, so "under-used" means: not in recent emails.
// Pure: no network, no database. tests/weekly_features.mjs
export const POOL_DAYS = 60;
const KINDS = [
  // [kind, score, words]
  ["plan", 10, /\b(plan|plans|peak|paces?|pause|lay out|your week|race day|taper|build up|weather)\b/i],
  ["food", 9, /\b(food|meals?|barcode|protein|macros?|nutrition|calorie|fuel)\b/i],
  ["session", 7, /\b(guided|timer|treadmill|move|skip|drills?|recap|lift days?|sets?)\b/i],
  ["coach", 7, /\b(coach|rough night)\b/i],
  ["device", 6, /\b(connect|garmin|strava|oura|whoop|wahoo|coros|suunto|polar|sync|calendar|devices?)\b/i],
  ["progress", 5, /\b(progress|chart|recovery|readiness|sleep|hrv|grade-adjusted|history)\b/i],
  ["share", 4, /\b(share|partner|invite|export)\b/i],
];
const POLISH = /\b(cleaner|tidier|tidied|smoother|look|light mode|dark|appearance|tab bar|units|sign in|brighter)\b/i;
const NEW_ONLY = /\b(first meal|first workout|new here|new to mileset|just joined|setup guide|after your first week)\b/i;
const NEEDS_IPHONE = /\b(iphone|apple health|shortcut|healthkit)\b/i;
const TABS = new Set(["today", "plan", "activities", "recovery", "food"]);
// the screens a link may open (ASK_SCREENS in index.html and api/worker.js)
const SCREENS = new Set(["fuel", "weather", "weight", "workouts", "meals", "fuelplan", "settings", "set-train", "set-run", "set-profile", "set-acct", "set-watch", "set-notif", "set-hr", "set-help", "t-paces", "t-races", "set-report", "faq"]);
const day = s => String(s || "").slice(0, 10);
const back = (d, n) => new Date(Date.parse(d + "T12:00:00Z") - n * 864e5).toISOString().slice(0, 10);

/** Every entry of the live What's new list in index.html: [{icon, title, how, screen, date}], newest first. Entries for one sex or for the iPhone app only (e[4], e[6]) are left out. */
export function parseNews(src){
  const a = src.indexOf("const NEWS = ["), b = a < 0 ? -1 : src.indexOf("\n];", a), out = [];
  if (b < 0) return out;
  for (const line of src.slice(a, b).split("\n").slice(1)){
    let e; try { e = JSON.parse(line.trim().replace(/,$/, "")); } catch(x){ continue; }
    if (!Array.isArray(e) || typeof e[1] !== "string" || typeof e[2] !== "string" || e[4] || e[6] || typeof e[5] !== "string") continue;
    out.push({icon: typeof e[0] === "string" ? e[0] : "spark", title: e[1].slice(0, 80), how: e[2].slice(0, 400), screen: typeof e[3] === "string" ? e[3] : null, date: day(e[5])});
  }
  return out;
}

/** How big a feature is for a member's training, and what kind it is. */
export function scoreFeature(f){
  const words = f.title + " " + f.how;
  let kind = "other", score = 0;
  for (const [k, s, re] of KINDS) if (re.test(f.title) && s > score){ kind = k; score = s; }
  if (!score) for (const [k, s, re] of KINDS) if (re.test(words) && s - 1 > score){ kind = k; score = s - 1; }   // a match in the how-to counts a bit less
  if (POLISH.test(f.title)) score = Math.min(score, 2);
  if (NEW_ONLY.test(words)) score -= 3;
  return {kind, score};
}

/** Where the box's Open link goes in the app. */
export function featureLink(screen, app){
  const base = app || "https://app.milesetapp.com/?m=1";
  if (screen === "progress") return base + "#training";
  if (screen === "session") return base + "#plan";
  if (TABS.has(screen)) return base + "#" + screen;
  if (SCREENS.has(screen)) return base + "#go=" + screen;
  return base;
}

/** The first sentence of the how-to (two for the hero), kept short. Matthew's own words, nothing added. */
export function featureLine(how, sentences){
  const parts = String(how).replace(/\s+/g, " ").trim().match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [];
  let line = "";
  let want = sentences || 1;
  for (const p of parts){
    if (want <= 0) break;
    const next = (line + " " + p.trim()).trim(); if (line && next.length > 230) break;
    line = next; if (!/\?$/.test(p.trim())) want--;   // a question ("Training for a race?") takes its answer with it
  }
  if (line.length > 230) line = line.slice(0, 227).replace(/\s+\S*$/, "") + "...";
  return line;
}

/**
 * The boxes for this week's email. entries: parseNews(...). today: "YYYY-MM-DD". shown: titles the email showed in recent
 * weeks. skip: entries to leave out (already emailed some other way). Returns up to 3: [{icon, title, line, link, kind,
 * fresh}] with the hero first, or [] when the list is empty.
 */
export function pickFeatures(entries, today, {shown = [], skip = null, app} = {}){
  const from = back(today, 7), oldest = back(today, POOL_DAYS), seen = new Set(shown.map(s => String(s).toLowerCase())), byTitle = new Map();
  if (today >= "2027-01-01") entries = entries.filter(f => !f || !/Founding 100|free for life/i.test(f.title + " " + f.how));   // the offer closed: the Friday email stops mentioning it that day too
  for (const f of entries){
    if (!f || f.date > today || f.date <= oldest || NEEDS_IPHONE.test(f.title + " " + f.how) || (skip && skip(f))) continue;
    const k = f.title.toLowerCase(); if (byTitle.has(k) && byTitle.get(k).date >= f.date) continue;   // the same entry twice: the newest
    byTitle.set(k, f);
  }
  const cands = [];
  for (const f of byTitle.values()){
    const fresh = f.date > from, {kind, score} = scoreFeature(f);
    if (fresh ? score < 3 : score < 7 || seen.has(f.title.toLowerCase())) continue;   // older features only if they're big and not shown lately
    cands.push({...f, kind, score, fresh, rank: score + (fresh ? 4 : 0)});
  }
  cands.sort((a, b) => b.rank - a.rank || (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));
  const picks = [], kinds = new Set();
  for (const c of cands){ if (picks.length === 3) break; if (!kinds.has(c.kind)){ picks.push(c); kinds.add(c.kind); } }
  // always a food box (Matthew's rule: always mention food and nutrition tracking). The best food feature in the pool,
  // or else the newest live one, takes the third box.
  if (!kinds.has("food")){
    let food = cands.find(c => c.kind === "food");
    if (!food){
      const f = entries.find(e => e && e.date <= today && !NEEDS_IPHONE.test(e.title + " " + e.how) && !(skip && skip(e)) && scoreFeature(e).kind === "food" && scoreFeature(e).score >= 3);
      if (f) food = {...f, kind: "food", score: scoreFeature(f).score, fresh: f.date > from, rank: 0};
    }
    if (food){ if (picks.length === 3) picks[2] = food; else picks.push(food); }
  }
  return picks.map((c, i) => ({icon: c.icon, title: c.title, line: featureLine(c.how, i === 0 ? 2 : 1), link: featureLink(c.screen, app), kind: c.kind, fresh: c.fresh}));
}

// A Friday Matthew picked the features for himself: fixed words and boxes, no AI and no picking for that date.
//   - Dec 25, 2026 (Dec 23, Matthew: "Yes, lead with those"): the new look, then Friends, then run clubs, all live since Dec 22.
// subject and headline: plain words. message: goes before the founding, reply and Instagram lines (weeklyTemplate). shot: the
// app picture in that box (mail_look.mjs). news: its title in the What's new list, so later Fridays don't show it again.
const EDITIONS = {
  "2026-12-25": {
    subject: "Mileset has a new look",
    cards: [
      {icon: "gauge", title: "Time for a new look", shot: "today", kind: "look", screen: "today", headline: "A new look, friends and run clubs",
        line: "Everything you use is still here, and it's easier to read. Today shows your recovery, your workout and the food you have left in one place."},
      {icon: "share", title: "Train with friends", news: "Friends", shot: "friends", kind: "share", screen: "activities",
        line: "In Activities, tap Friends to invite someone. Cheer on their workouts, comment or plan a run together. Yours stay private until you share one."},
      {icon: "run", title: "Start a run club", news: "Run clubs", kind: "club", screen: "activities",
        line: "Invite people with a link or QR code, set a weekly meetup and see the club's miles for the week. It's in Friends."}],
  },
};
/** The Friday Matthew picked himself, or null: {subject, cards}. */
export function editionFor(date, app){
  const e = Object.hasOwn(EDITIONS, date) ? EDITIONS[date] : null;
  return e ? {subject: e.subject, cards: e.cards.map(({screen, ...c}) => ({...c, link: featureLink(screen, app), fresh: true}))} : null;
}
