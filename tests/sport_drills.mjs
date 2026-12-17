// Drills for your sport (Dec 7, 2026; Matthew: "the soccer players and anything else should get like drills or stuff in their plan,
// im not the biggest soccer fan so dont base everything off of that but just in general").
// A member who picks Other and types their sport (p.cardio "own", p.otherSport) gets, by sport family (HP.sportFamily):
// practice-day steps with a warm-up and optional solo drills, one sport-support session a week in place of one of their sport
// sessions, and lift days tilted toward the sport. Checks:
//   - the typed sport maps to the right family (case-insensitive), unknown sports fall back to "general"
//   - every week has practice steps naming the sport, and exactly one support session when the week has 2+ sport sessions
//     (none when it has only 1, so nobody loses their only session)
//   - the same days and the same minutes on every day as the plan without drills (BASE=<main's plan.js> compares with main itself;
//     without it the test compares with this plan.js with the drills switched off), and plans that aren't own-sport don't change
//   - no running words for sports that don't run; beginners get no sprints, tuck jumps, Nordic curls or hanging work; no fingerboard
//   - lighter weeks drop the optional drills and use the Foundation numbers; practice days are never counted as hard sessions
//   - swapped lifts still have alternatives in the swap sheet; the Garmin export and the calendar feed stay valid
// Run: node tests/sport_drills.mjs   (or BASE=/path/to/main/plan.js node tests/sport_drills.mjs)
import {fileURLToPath} from "node:url";
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm";
const here = path.dirname(fileURLToPath(import.meta.url)), src = fs.readFileSync(path.join(here, "..", "plan.js"), "utf8");
const load = code => { const ctx = {}; vm.runInNewContext(code, ctx); return ctx.HP; };
const HP = load(src);
const offSrc = src.replace('fam = cardio === "own" ? sportFamily(mine0) : null;', "fam = null;");
const BASE = process.env.BASE ? load(fs.readFileSync(process.env.BASE, "utf8")) : load(offSrc);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
t(offSrc !== src, "the drills switch is found (baseline is real)");
const today = "2026-12-07";

// 1. families
const FAM = {"Soccer": "field", "sunday league football": "field", "Rugby": "field", "lacrosse": "field", "Field hockey": "field", "Ultimate frisbee": "field",
  "Basketball": "court", "TENNIS": "court", "pickleball": "court", "Padel": "court", "volleyball": "court", "Badminton": "court", "squash": "court",
  "Ice hockey": "ice", "hockey": "ice", "Boxing": "combat", "MMA": "combat", "BJJ": "combat", "Brazilian jiu-jitsu": "combat", "wrestling": "combat", "Muay Thai": "combat", "kickboxing": "combat",
  "Bouldering": "climb", "rock climbing": "climb", "CrossFit": "func", "F45": "func", "Orangetheory": "func", "bootcamp": "func",
  "Yoga": "mind", "Pilates": "mind", "barre": "mind", "Ballet": "dance", "Zumba": "dance", "hip hop dance": "dance",
  "Skiing": "snow", "snowboarding": "snow", "figure skating": "snow", "Rowing": "paddle", "kayaking": "paddle", "Surfing": "paddle",
  "Golf": "golf", "Hiking": "hike", "rucking": "hike", "Underwater basket weaving": "general", "": "general", "Gymnastics": "general"};
Object.entries(FAM).forEach(([s, f]) => t(HP.sportFamily(s) === f, JSON.stringify(s) + " is " + f));

// 2. plans
const prof = (sport, o) => ({goal: "everyday", cardio: "own", otherSport: sport, bodyGoal: "maintain", fitLevel: "some", liftExp: "Some", lifts: 2, days: [0, 1, 2, 3, 5, 6], longDay: 5, weekly: 0, ...(o || {})});
const SPORTS = ["Soccer", "Rugby", "Basketball", "Tennis", "Ice hockey", "Boxing", "BJJ", "Bouldering", "CrossFit", "Yoga", "Ballet", "Skiing", "Kayaking", "Golf", "Hiking", "Underwater basket weaving"];
const RUN_WORDS = /\b(run|runs|running|runner|jog|jogging|mi|mile|miles|sprint|sprints|stride|strides|pace per mile)\b/i;
const NO_RUN = new Set(["combat", "climb", "func", "mind", "dance", "snow", "paddle", "golf", "hike", "general"]);
const txt = s => s.title + " " + s.steps.map(x => x[0]).join(" ");
const shape = pl => pl.weeks.map(w => w.days.map(d => d.sessions.map(s => s.min || 0).join("+")).join("|"));
for (const sport of SPORTS) for (const lvl of ["some", "new"]) {
  const o = lvl === "new" ? {fitLevel: "new", liftExp: "New"} : {}, p = prof(sport, o), pl = HP.buildPlan(p, today), base = BASE.buildPlan(p, today), fam = HP.sportFamily(sport), tag = sport + (lvl === "new" ? " (beginner)" : "");
  t(JSON.stringify(shape(pl)) === JSON.stringify(shape(base)), tag + ": same days and minutes as without drills, all " + pl.weeks.length + " weeks");
  t(pl.weeks.every((w, i) => w.hours === base.weeks[i].hours), tag + ": weekly hours unchanged");
  const all = pl.weeks.flatMap(w => w.days.flatMap(d => d.sessions));
  const per = pl.weeks.map(w => w.days.flatMap(d => d.sessions)), prac = all.filter(s => s.drill === "practice"), sup = all.filter(s => s.drill === "support");
  t(per.every(ss => ss.filter(s => s.drill === "support").length === 1), tag + ": exactly one sport-support session every week");
  t(per.every(ss => ss.filter(s => s.drill === "practice").length >= 1), tag + ": practice days every week");
  t(prac.every(s => s.steps[1][0] === "Your " + sport + " " + s.steps[1][0].slice(("Your " + sport + " ").length) && /^Warm-up|^Arrive/.test(s.steps[0][0]) && s.title.indexOf(sport + " ·") === 0), tag + ": practice days: a warm-up, then your " + sport + ", title kept");
  t(prac.filter(s => !/Lighter week/.test(txt(s))).every(s => /^Optional, 10(–15)? min on your own: /.test(s.steps[2][0])), tag + ": an optional solo block on normal weeks");
  t(prac.filter(s => /Lighter week/.test(txt(s))).length > 0 && prac.filter(s => /Lighter week/.test(txt(s))).every(s => !/Optional/.test(txt(s))), tag + ": lighter weeks drop the optional block");
  t(prac.every(s => !HP.isHard(s)), tag + ": practice days are never counted as hard sessions");
  const drillsSeen = new Set(prac.map(s => s.steps[2] && s.steps[2][0]).filter(Boolean)), supSeen = new Set(sup.map(s => s.steps.map(x => x[0]).join("|")));
  t(drillsSeen.size >= 3 && supSeen.size >= 2, tag + ": drills progress through the phases (" + drillsSeen.size + " drill blocks, " + supSeen.size + " support versions)");
  if (NO_RUN.has(fam)) t(all.filter(s => s.type !== "lift").every(s => !RUN_WORDS.test(txt(s))), tag + ": no running words");
  if (lvl === "new") t(all.every(s => !/sprints|effort 7–8|tuck jumps|box jumps|Nordic|hanging knee|Skater hops/.test(txt(s))), tag + ": beginner gets no sprints, max efforts, deep jumps or Nordic curls");
  t(all.every(s => !/hangboard|fingerboard/i.test(txt(s)) || /^No fingerboard/m.test(s.steps.map(x => x[0]).join("\n"))), tag + ": no fingerboard work prescribed");
  // swapped lifts keep alternatives in the swap sheet
  const swapped = all.filter(s => s.type === "lift" && s.focus);
  const exName = st => String(st).replace(/\s+\d+\s*[×x].*$/, "").trim();
  t(swapped.every(s => s.steps.every(x => HP.exAlts(exName(x[0])).list.length > 0) && new RegExp("Tilted for " + sport).test(s.why)), tag + ": every swapped exercise has alternatives, and the why says so (" + swapped.length + " lift sessions tilted)");
  // Garmin export of a practice and a support session
  const g = [prac[0], sup[0]].map(s => HP.garminWorkout(pl, s, {}, false, today));
  t(g.every((x, i) => x && x.sport === "CARDIO_TRAINING" && x.workoutName.length <= 80 && x.segments[0].steps.length === 1 && x.segments[0].steps[0].durationValue === [prac[0], sup[0]][i].min * 60 && x.segments[0].steps[0].description.length <= 512), tag + ": Garmin gets a valid timed cardio workout");
  // calendar feed
  const ics = HP.calIcs(pl, {from: pl.weeks[1].start, days: 14, stamp: "2026-12-07T12:00:00Z"});
  const lines = ics.text.split("\r\n"), n = pl.weeks[1].days.concat(pl.weeks[2].days).reduce((a, d) => a + d.sessions.length, 0);
  t(lines[0] === "BEGIN:VCALENDAR" && lines.filter(l => l === "BEGIN:VEVENT").length === n && lines.filter(l => l === "END:VEVENT").length === n && lines.every(l => Buffer.byteLength(l) <= 75) && ics.text.endsWith("END:VCALENDAR\r\n"), tag + ": calendar feed valid, " + n + " events");
}
// beginner climber: the no-fingerboard line; experienced climber: no fingerboard at all
const clN = HP.buildPlan(prof("Bouldering", {fitLevel: "new", liftExp: "New"}), today).weeks[0].days.flatMap(d => d.sessions).find(s => s.drill === "support");
t(/No fingerboard for now/.test(txt(clN)), "beginner climber is told to leave the fingerboard for now");
// soccer week: Nordic curls and Copenhagen planks on the lift days; ball mastery for soccer, generic ball skills for rugby
const soc = HP.buildPlan(prof("Soccer"), today), socAll = soc.weeks.flatMap(w => w.days.flatMap(d => d.sessions));
t(socAll.some(s => /Nordic hamstring curl/.test(txt(s))) && socAll.some(s => /Copenhagen plank/.test(txt(s))), "soccer lift days get Nordic curls and Copenhagen planks");
t(socAll.some(s => /Ball mastery|First touch|One-touch/.test(txt(s))), "soccer gets ball mastery and first-touch drills");
t(!HP.buildPlan(prof("Rugby"), today).weeks.flatMap(w => w.days.flatMap(d => d.sessions)).some(s => /Ball mastery|both feet/.test(txt(s))), "rugby doesn't get soccer footwork");
t(socAll.filter(s => s.drill === "support").every(s => /^Speed & agility/.test(s.title)), "soccer's support session is speed & agility");
const nord = soc.weeks.map(w => (w.days.flatMap(d => d.sessions).find(s => /Nordic/.test(txt(s))) || {steps: []}).steps.map(x => x[0]).find(x => /Nordic/.test(x)));
t(nord[0] === "Nordic hamstring curl 3 × 3, lower slowly" && nord.some(x => /3 × 5/.test(x || "")) && nord[3] && /^2 ×/.test(nord[3].replace("Nordic hamstring curl ", "")), "Nordic curls progress 3, 4, 5 reps and drop a set in a lighter week");
const box = HP.buildPlan(prof("Boxing"), today).weeks.flatMap(w => w.days.flatMap(d => d.sessions)).filter(s => s.drill === "support");
t(box.every(s => /^Rounds conditioning/.test(s.title) && /× 3 min rounds|× 2 min rounds/.test(txt(s))), "boxing's support session is rounds");
const bb = HP.buildPlan(prof("Basketball"), today).weeks.flatMap(w => w.days.flatMap(d => d.sessions));
t(bb.some(s => /Single-leg calf raise|Lateral lunge|Face pull/.test(txt(s)) && s.type === "lift"), "basketball lift days get calves, side-to-side legs or shoulder work");
// the support session sits away from the main (longer) session when it can
const away = soc.weeks.slice(0, 12).every(w => { const ix = (pred) => w.days.findIndex(d => d.sessions.some(pred)); const lead = w.days.findIndex(d => d.sessions.some(s => s.drill === "practice" && s.min === Math.max(...w.days.flatMap(x => x.sessions).filter(y => y.drill).map(y => y.min)))); const su = ix(s => s.drill === "support"); return su > -1 && lead > -1 && su !== lead; });
t(away, "support never replaces the main sport session");
// one sport session a week: kept, no support session
const one = HP.buildPlan(prof("Soccer", {days: [1, 3, 5], lifts: 2}), today);
t(one.weeks.every(w => { const ss = w.days.flatMap(d => d.sessions); return ss.filter(s => s.drill === "support").length === 0 && ss.filter(s => s.drill === "practice").length === 1; }), "only one sport session a week: it stays, no support session");
// own week (ticked days): support lands on a ticked cardio day, days and minutes unchanged
const ow = prof("Tennis", {ownWeek: true, liftDays: [1, 3], cardioDays: [0, 2, 5]}), owP = HP.buildPlan(ow, today), owB = BASE.buildPlan(ow, today);
t(JSON.stringify(shape(owP)) === JSON.stringify(shape(owB)) && owP.weeks.every(w => w.days.every((d, i) => d.sessions.every(s => s.drill !== "support" || [0, 2, 5].includes(i)))), "own week: support on a ticked cardio day, same days and minutes");
// plans that aren't own-sport don't change at all
for (const p of [{...prof(""), cardio: "walk"}, {...prof(""), cardio: "run", fitLevel: "regular"}, {...prof(""), cardio: "mix", bodyGoal: "lose"}, {goal: "10k", raceDate: "2027-03-07", days: [0, 2, 4, 6], longDay: 6, weekly: 20, longest: 8, lifts: 2},
  {goal: "hyrox", raceDate: "2027-03-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 15, longest: 6, lifts: 2}])
  t(JSON.stringify(HP.buildPlan(p, today)) === JSON.stringify(BASE.buildPlan(p, today)), (p.cardio || p.goal) + " plan is exactly as before");
// Plan day label (Dec 7 follow-up): a support session shows its own name, not the cardio type's "Circuit"; practice days say "Your sport";
// a real circuit keeps "Circuit". Uses the label helpers from index.html itself.
const html = fs.readFileSync(path.join(here, "..", "index.html"), "utf8"), grab = re => (html.match(re) || [""])[0];
const lab = new Function(grab(/const TYPE = \{[^\n]*\};/) + "\n" + grab(/const typeLab = [^\n]*/) + "\n" + grab(/const dayLab = [^\n]*/) + "\nreturn {typeLab, dayLab, TYPE};")();
const supOf = sport => HP.buildPlan(prof(sport), today).weeks[5].days.find(d => d.sessions.some(s => s.drill === "support"));
for (const [sport, want] of [["Soccer", "Speed & agility"], ["Boxing", "Rounds"], ["CrossFit", "Easy cardio + mobility"], ["Basketball", "Speed & agility"], ["Bouldering", "Climber's strength"]]){
  const d = supOf(sport), s = d.sessions.find(x => x.drill === "support");
  t(lab.dayLab(d, "cardio") === want && lab.typeLab(s) === want && s.title.indexOf(want === "Rounds" ? "Rounds conditioning" : want) === 0, sport + ": the Plan day label and the session chip say " + want + ", not Circuit");
}
const pd = HP.buildPlan(prof("Soccer"), today).weeks[5].days.find(d => d.sessions.some(s => s.drill === "practice"));
t(lab.dayLab(pd, "cardio") === "Your sport", "a practice day's label is Your sport");
const circ = HP.buildPlan({...prof(""), cardio: "walk", bodyGoal: "lose", fitLevel: "some", days: [0, 1, 2, 3, 4, 5]}, today).weeks.flatMap(w => w.days).find(d => d.sessions.some(s => /^Circuit/.test(s.title)));
t(circ && lab.dayLab(circ, "cardio") === "Circuit" && lab.typeLab(circ.sessions.find(s => /^Circuit/.test(s.title))) === "Circuit", "a real circuit still says Circuit");
t(Object.keys(HP.SUPPORT_LABEL).length === 11 && SPORTS.every(sp => HP.buildPlan(prof(sp), today).weeks.flatMap(w => w.days.flatMap(d => d.sessions)).filter(s => s.drill === "support").every(s => s.label === HP.SUPPORT_LABEL[s.title.split(" ·")[0]])), "every support session carries its label");
// a blank sport name still builds
const blank = HP.buildPlan(prof(""), today).weeks[0].days.flatMap(d => d.sessions).find(s => s.drill === "practice");
t(blank && /^Your own session/.test(blank.steps[1][0]), "no sport typed: general drills, still builds");
console.log(bad ? bad + " FAILED" : "all passed"); process.exit(bad ? 1 : 0);
