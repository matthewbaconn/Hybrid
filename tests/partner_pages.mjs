// Partner Founding pages (tools/partner-pages.mjs) and HQ's partner table (hq/v2.js partnerRows). No browser, no network:
//   node tests/partner_pages.mjs
// Checks: the live data file is valid and every page is up to date; adding a club or gym writes one page whose every
// app link carries ?src=club_<slug> / gym_<slug> (a tag the app and API keep whole); bad entries are refused (no
// "agreed" date, markup, an email or phone in a name, a duplicate slug); a removed partner's page goes, other pages stay;
// the page reuses the date-based offer and the first-touch source script; HQ joins the partner list to the
// per-source counts, shows partners that brought nobody yet and ignores every other source.
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOOL = path.join(root, "tools", "partner-pages.mjs");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const run = (args, env = {}) => { try { return {code: 0, out: execFileSync("node", [TOOL, ...args], {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: {...process.env, ...env}})}; }
  catch(e){ return {code: e.status, out: String(e.stdout || "") + String(e.stderr || "")}; } };

// 1. the real data file
t(run(["check"]).code === 0, "home/founding/partners.json is valid and every partner page is up to date");

// 2. adding partners in a throwaway folder
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "partners-")), E = {PARTNERS_DIR: dir, PARTNERS_TODAY: "2026-11-29"};
let r = run(["add", "--kind", "club", "--name", "Treasure Coast Running", "--city", "Vero Beach, FL", "--agreed", "2026-11-29"], E);
t(r.code === 0 && /club_treasure-coast-running/.test(r.out) && /https:\/\/milesetapp\.com\/founding\/treasure-coast-running\?src=club_treasure-coast-running/.test(r.out), "add a run club: prints its tag and share link");
r = run(["add", "--kind", "gym", "--name", "Iron & Oak Fitness", "--agreed", "2026-11-28"], E);
t(r.code === 0 && /gym_iron-and-oak-fitness/.test(r.out), "add a gym: the slug comes from the name");
const club = fs.readFileSync(path.join(dir, "treasure-coast-running.html"), "utf8"), gym = fs.readFileSync(path.join(dir, "iron-and-oak-fitness.html"), "utf8");
const appLinks = h => [...h.matchAll(/href="(https:\/\/app\.milesetapp\.com\/[^"]*)"/g)].map(m => m[1].replace(/&amp;/g, "&"));
t(appLinks(club).length >= 3 && appLinks(club).every(u => new URL(u).searchParams.get("src") === "club_treasure-coast-running"), "every app link on the club page carries ?src=club_<slug>");
t(appLinks(gym).length >= 3 && appLinks(gym).every(u => new URL(u).searchParams.get("src") === "gym_iron-and-oak-fitness"), "every app link on the gym page carries ?src=gym_<slug>");
for (const tag of ["club_treasure-coast-running", "gym_iron-and-oak-fitness"])   // the app (index.html) and the API (worker.js) keep a tag only if it fits this
  t(/^[a-z0-9_-]{1,48}$/.test(tag), "tag " + tag + " is one the app and the API keep as is");
t(!/\{\{|\}\}/.test(club + gym), "no template slot left unfilled");
t(/Iron &amp; Oak Fitness/.test(gym) && !/Iron & Oak/.test(gym), "names are escaped");
t(/Treasure Coast Running · Vero Beach, FL/.test(club) && !/Vero Beach/.test(gym), "the city shows only when given");
t(/Your club runs count\./.test(club) && /Strength days that don&#39;t wreck your runs\./.test(gym), "the first card fits a club or a gym");
t(/Mileset has a free plan\. Mileset Pro is/.test(club) && !/free for life|before January 1|\/api\/founding/i.test(club), "says what is free and what Pro costs, not the closed offer");
t(/ms-src/.test(club) && /first one wins/.test(club), "keeps the site's first-touch source script");
t(/<meta name="robots" content="noindex">/.test(club) && /<link rel="canonical" href="https:\/\/milesetapp\.com\/founding\/treasure-coast-running">/.test(club), "noindex, with its own canonical address");
t(/AI coaching for running, triathlon, HYROX, swimming and cycling, plus food tracking and nutrition guidance, in one app/.test(club), "leads with the positioning: AI coaching for the sports the plans cover, plus food tracking and nutrition guidance");
t(!/@(?!media)[a-z0-9.-]+\.[a-z]{2,}/i.test(club.replace(/milesetapp@gmail\.com/g, "")), "no email address on the page apart from Mileset's own contact");

// 3. what gets refused
const refuse = (args, why) => { const x = run(["add", ...args], E); t(x.code === 1 && /Not added/.test(x.out), "refused: " + why); };
refuse(["--kind", "club", "--name", "Saturday Milers"], "no --agreed date (only add a partner after they said yes)");
refuse(["--kind", "team", "--name", "Saturday Milers", "--agreed", "2026-11-29"], "kind other than club or gym");
refuse(["--kind", "club", "--name", "Saturday <script>", "--agreed", "2026-11-29"], "markup in a name");
refuse(["--kind", "club", "--name", "Coach Sam sam@example.com", "--agreed", "2026-11-29"], "an email address in a name");
refuse(["--kind", "club", "--name", "Run 772 555 0100", "--agreed", "2026-11-29"], "a phone number in a name");
refuse(["--kind", "club", "--name", "Treasure Coast Running", "--agreed", "2026-11-29"], "a slug that's already used");
t(JSON.parse(fs.readFileSync(path.join(dir, "partners.json"), "utf8")).partners.length === 2, "a refused add changes nothing");
t(run(["check"], E).code === 0, "check passes after adds");

// 4. removing one partner: its page goes, a hand-made page in the folder stays
fs.writeFileSync(path.join(dir, "hand-made.html"), "<!doctype html><p>not generated</p>");
const J = JSON.parse(fs.readFileSync(path.join(dir, "partners.json"), "utf8")); J.partners = J.partners.filter(p => p.kind !== "gym"); fs.writeFileSync(path.join(dir, "partners.json"), JSON.stringify(J));
t(run(["check"], E).code === 1, "check fails while a removed partner's page is still there");
run(["build"], E);
t(!fs.existsSync(path.join(dir, "iron-and-oak-fitness.html")) && fs.existsSync(path.join(dir, "treasure-coast-running.html")) && fs.existsSync(path.join(dir, "hand-made.html")), "build removes only the generated page of a removed partner");
fs.writeFileSync(path.join(dir, "treasure-coast-running.html"), club.replace("Three steps.", "Edited by hand."));
t(run(["check"], E).code === 1, "check catches a page edited by hand");
fs.rmSync(dir, {recursive: true, force: true});

// 5. HQ: the partner table's rows (pulled out of hq/v2.js and run as is)
const v2 = fs.readFileSync(path.join(root, "hq", "v2.js"), "utf8"), m = v2.match(/function partnerRows\([\s\S]*?\n  return \[\.\.\.R\.values\(\)\][^\n]*\n/);
t(!!m, "hq/v2.js has partnerRows");
if (m){
  const partnerRows = new Function(m[0] + "; return partnerRows;")();
  const list = [{slug: "treasure-coast-running", kind: "club", name: "Treasure Coast Running"}, {slug: "iron-oak", kind: "gym", name: "Iron & Oak"}, {slug: "quiet-club", kind: "club", name: "Quiet Club"}];
  const src = {"club_treasure-coast-running": {signed_up: 4, trained: 1, w2_7d: 0}, "gym_iron-oak": {signed_up: 3, trained: 2, w2_7d: 1},
    "club_saturday-milers": {signed_up: 1, trained: 0}, ig: {signed_up: 9, trained: 5}, "said-club-run": {signed_up: 2, trained: 1}, home: {signed_up: 5, trained: 3}};
  const R = partnerRows(src, list);
  t(R.length === 4, "one row per partner page plus any club_/gym_ tag seen in sign-ups; other sources left out");
  t(R[0].name === "Iron & Oak" && R[0].s === 3 && R[0].t === 2 && R[0].kind === "Gym", "sorted by members who trained, with sign-ups and trained per partner");
  t(R.some(x => x.name === "Quiet Club" && x.s === 0 && x.t === 0), "a partner that brought nobody yet still shows, at 0");
  t(R.some(x => x.tag === "club_saturday-milers" && x.name === "Saturday Milers" && x.s === 1), "a tagged sign-up with no page yet shows under a name from its tag");
  t(partnerRows({}, []).length === 0 && partnerRows(null, list).length === 3, "no partners and no numbers: empty; numbers not in yet: partners at 0");
}
t(/\$\{vSources\(\)\}\$\{vPartners\(\)\}/.test(v2) && /fetch\("\/home\/founding\/partners\.json"/.test(v2), "HQ's Growth tab shows the partner table, from the same data file the pages come from");

console.log(bad ? `\n${bad} check(s) failed` : "\nall partner page checks pass");
process.exit(bad ? 1 : 0);
