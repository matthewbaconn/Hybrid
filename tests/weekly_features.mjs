// Which features the Friday email shows (Dec 11, 2026, Matthew: "Make sure we are always using the biggest
// changes/features so people will wanna use them"; his rule: always mention food and nutrition tracking). Pure checks
// on api/weekly_features.mjs with a made-up What's new list: biggest first (not newest), one box per kind, a food box
// always, polish and new-member-only entries ranked low, sex-filtered and iPhone-only entries left out, older features
// come back only when they're big and not shown lately, and every link opens a real screen.
//   node tests/weekly_features.mjs
import { parseNews, pickFeatures, scoreFeature, featureLink, featureLine } from "../api/weekly_features.mjs";
let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const E = (icon, title, how, screen, sex, rid) => JSON.stringify([icon, title, how, screen, sex, rid]);
const page = `<script>
const NEWS = [
  ${E("spark", "A cleaner, calmer look", "Every screen has a cleaner design.", null, null, "2026-12-10.3")},
  ${E("timer", "Guided timer for lift days", "Open a lift day and tap Start guided. It calls each set.", "session", null, "2026-12-10.2")},
  ${E("run", "Plans that build up to your peak", "Running plans now climb to a peak you choose. Then taper for race day. Extra words here.", "plan", null, "2026-12-09")},
  ${E("swap", "Skip or move any workout", "Every workout card has Move and Skip.", "plan", null, "2026-12-09")},
  ${E("heart", "Sleep and HRV from your iPhone", "Settings, Devices and apps, Apple Health: tap Add Shortcut.", "set-health", null, "2026-12-08")},
  ${E("heart", "Cycle tracking", "Only for some members.", null, "f", "2026-12-08")},
  ${E("bike", "Connect Wahoo", "Settings, Devices and apps, Wahoo: tap Connect.", "set-watch", null, "2026-12-07")},
  ${E("fork", "Log your first meal", "New here? Tap Log your first meal.", "food", null, "2026-12-06")},
  ${E("fork", "Food has its own tab", "Tap Food in the bar to see what you ate today.", "food", null, "2026-11-20")},
  ${E("moon", "Pause your plan when you're sick or away", "On Today, tap Sick, hurt or away? Pause your plan.", null, null, "2026-11-29")},
  ${E("share", "Old share thing", "Share a picture.", null, null, "2026-11-25")},
  not json,
];
</script>`;
const all = parseNews(page);
t(all.length === 10 && !all.some(f => f.title === "Cycle tracking"), "reads the live list, leaves out entries for one sex only and broken lines (" + all.length + ")");
const p = pickFeatures(all, "2026-12-11");
console.log("     " + JSON.stringify(p.map(x => [x.title, x.kind, x.fresh])));
t(p.length === 3 && p[0].title === "Plans that build up to your peak", "the biggest feature leads, though it's not the newest");
t(p.some(x => x.kind === "food"), "a food box is always one of the three");
t(p.find(x => x.kind === "food").title === "Log your first meal" || p.find(x => x.kind === "food").title === "Food has its own tab", "food: the best food entry there is");
t(new Set(p.map(x => x.kind)).size === p.length, "one box per kind of feature (no two plan boxes)");
t(!p.some(x => /cleaner|iPhone/.test(x.title)), "polish and iPhone-only features are left out of the boxes");
t(p[0].line === "Running plans now climb to a peak you choose. Then taper for race day.", "the big box gets two sentences of Matthew's own words");
t(p[1].line.split(/[.!?]/).filter(Boolean).length === 1 || /\?/.test(p[1].line), "small boxes get one");
t(p.every(x => x.fresh), "this week's features are marked new");
// a week with nothing big: a strong older feature comes back, marked as worth a try, and not one shown lately
const thin = pickFeatures(all, "2026-12-20", {shown: ["Plans that build up to your peak"]});
console.log("     " + JSON.stringify(thin.map(x => [x.title, x.kind, x.fresh])));
t(thin.length >= 2 && thin.every(x => !x.fresh) && !thin.some(x => x.title === "Plans that build up to your peak"), "a quiet week: big older features come back, not ones shown lately");
t(thin.some(x => x.title === "Pause your plan when you're sick or away"), "a quiet week leads with a strong older feature");
t(!thin.some(x => x.title === "Old share thing"), "small older features don't come back");
t(thin.some(x => x.kind === "food"), "a quiet week still has a food box");
// food even when no food entry is recent
const noFood = pickFeatures(all.filter(f => f.title !== "Log your first meal"), "2027-03-01");
t(noFood.some(x => x.title === "Food has its own tab"), "no recent food entry: the newest live one still makes a box");
t(pickFeatures([], "2026-12-11").length === 0 && pickFeatures(all, "2026-11-01").every(x => x.title !== "Plans that build up to your peak"), "empty list: no boxes; nothing from the future");
t(scoreFeature({title: "A tidier Devices and apps", how: "Settings: what you've linked."}).score <= 2, "polish scores low");
t(scoreFeature({title: "Setup guide", how: "Three quick screens for new members. Pick when you start your plan."}).score < scoreFeature({title: "Plans that build up", how: "x"}).score, "new-member-only features rank lower");
t(featureLink("plan") === "https://app.milesetapp.com/?m=1#plan" && featureLink("set-watch") === "https://app.milesetapp.com/?m=1#go=set-watch" && featureLink("progress").endsWith("#training") && featureLink("session").endsWith("#plan") && featureLink("set-health") === "https://app.milesetapp.com/?m=1" && featureLink(null) === "https://app.milesetapp.com/?m=1", "links open a real screen (tabs, the app's own #go list), else the app");
t(featureLine("Training for a race? Pick your day. More.") === "Training for a race? Pick your day.", "a question takes its answer with it");
t(featureLine("x".repeat(300)).length <= 230, "lines are kept short");
// the Founding 100 offer closes Jan 1, 2027 (New York time): a What's new entry about it is never a box in the Friday email after that
const fnd = [{icon: "food", title: "Food plan, Founding 100", how: "Founding 100 spots are free for life until Jan 1.", screen: null, date: "2026-12-29"}];
t(pickFeatures(fnd, "2026-12-31").length === 1 && pickFeatures(fnd, "2027-01-01").length === 0, "a Founding 100 entry stops being a box on Jan 1");
if (bad){ console.log(bad + " failed"); process.exit(1); }
console.log("all weekly feature checks passed");
