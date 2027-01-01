// A workout left open on a sleeping phone never saves hours nobody trained (Dec 30, 2026). A sleeping phone stops the app's clock: before, a
// 25 minute run looked at five hours later was saved as 310 minutes, and a strength workout forgotten overnight as 14 hours.
// The real app and server on a throwaway database: what's saved is read back.   Run: node tests/left_open.mjs
import {kit} from "./path_kit.mjs";
const D = "2027-01-05", L = "2027-01-06";
const {p, t, act, open, shut, wait, rows, raw, forward, step, end, has, ORIGIN} = await kit({wall: true, ios: true, now: D + "T15:00:00Z", settings: {ai: false}, profile: {goal: "half", raceDate: "2027-04-18", weekly: 20, longest: 7, days: [1, 3, 4, 6], longDay: 6, lifts: 2, liftDays: [0, 2], prDist: "none", weight: 170, heightIn: 70, age: 30, sex: "m", daily: "some", pv: 6, start: "2026-12-07", built: "2026-12-07", rwFit: 1}});
await open();
const acts = () => rows("activities").map(x => [x.type, x.date, x.minutes, x.mi].join("|")), ran = () => rows("activities").map(x => x.minutes)[0];
const reopen = async ms => { await p.goto("about:blank"); await forward(ms); await p.goto(ORIGIN + "/"); await p.waitForSelector("#tabbar"); await wait(1500); };
const clean = async () => { raw.exec("DELETE FROM activities; DELETE FROM done; DELETE FROM lift_logs"); await reopen(0); await shut(); };
let plain = 0;
await step("a run on time", async () => { await act({act: "play", key: D + "-0"}); await wait(300); for (let i = 0; i < 90 && await has("#player"); i++) await forward(60e3); await wait(900); plain = ran(); t(plain > 10 && plain < 90, "a run watched to its end saves its own time", acts()); await clean(); });
await step("a run, phone asleep", async () => { await act({act: "play", key: D + "-0"}); await forward(5 * 60e3); await forward(5 * 3600e3); await wait(900); t(!await has("#player") && Math.abs(ran() - plain) <= 1, "the phone slept for five hours: the run's own " + plain + " minutes, not 305", acts()); t(rows("done").length === 1, "and it's checked off"); await clean(); });
await step("a run, closed", async () => { await act({act: "play", key: D + "-0"}); await forward(5 * 60e3); await reopen(4 * 3600e3); await p.locator('#plres [data-r="go"]').click(); await wait(1500); t(!await has("#player") && Math.abs(ran() - plain) <= 1, "closed for four hours, then Keep going: the same", acts()); await clean(); });
await step("strength, phone asleep", async () => { await p.goto("about:blank"); await forward(24 * 3600e3 - 10 * 3600e3); await p.goto(ORIGIN + "/"); await wait(1800); await shut(); await act({act: "gtstart", key: L + "-0"}); await wait(300); for (let i = 0; i < 12; i++) await forward(60e3);
  await forward(20 * 60e3); t(await has("#gtimer"), "a 20 minute break is just a break");
  await forward(5 * 3600e3); await wait(500); const m = await p.locator("#gtres").innerText().catch(() => ""); t(/3[1-3] min/.test(m) && !await has("#gtimer"), "asleep for five hours: it says how long you trained and asks", m.replace(/\s+/g, " "));
  await p.locator('#gtres [data-r="save"]').click(); await wait(900); t(rows("activities").length === 1 && ran() >= 31 && ran() <= 33, "saved with the time trained, not five hours more", acts()); await clean(); });
await end();
