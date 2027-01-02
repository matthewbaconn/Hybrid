// TEST-ONLY fixture: the `srch` block Vesper's search worker puts in HQ's sealed office (vesper/search.py hq_block).
// Shared by tests/hq_search.mjs and tests/hq_v2.mjs. Made-up numbers and searches; never published.
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const days = (n, f) => Array.from({length: n}, (_, i) => [day(i - n), ...f(i)]);
export const SRCH = {t: day(0), src: "Google Search Console via Windsor.ai, last 30 days", sites: [
  {key: "milesetapp.com", kind: "Website", tracked: true, clicks: 2, impr: 86, pos: 51.0, ctr: 0.0233, page: 6, first: day(-11), wk: {clicks: [2, 0], impr: [84, 2], pos: [51.3, 37.5]},
   recent: {from: day(-7), to: day(-1), queries: [["mileset", 1.1, 9, 2, 1.3, 12], ["hyrox calculator", 52.1, 19, 0, null, 0], ["race pace calculator", 8.4, 21, 0, 14, 9], ["running workout plan", 61.8, 5, 0, 7.9, 690], ["old search", null, 0, 0, 6.8, 40]],
    pages: [["/run-or-lift-first", 8.4, 67, 0]]},
   look: [{kind: "drop", about: "running workout plan", text: "\"running workout plan\" dropped. We were 8th from Dec 2 to 23 and about 60th from Dec 24 to 30."}, {kind: "chance", about: "/run-or-lift-first", text: "\"Run or lift first\" was seen 67 times from Dec 24 to 30, around 8th place, and nobody clicked. A clearer title could change that."}],
   days: days(10, i => [i === 7 ? 2 : 0, i * 2, i ? 40 + i : null]), queries: [["hyrox calculator", 52.1, 19, 0, "/hyrox-pace-calculator"], ["mileset", 4.6, 9, 2, "/"]],
   pages: [["/hyrox-pace-calculator", 51.0, 51, 0], ["/", 6.2, 12, 2]], opps: [{kind: "near_top", path: "/race-pace-calculator", pos: 12.4, impr: 6, q: "race pace calculator", why: "Close to page 1 for race pace searches."}], note: ""},
  {key: "app.milesetapp.com", kind: "The app", tracked: true, clicks: 0, impr: 0, pos: null, ctr: null, page: null, first: null, wk: {clicks: [0, 0], impr: [0, 0], pos: [null, null]}, days: [], queries: [], pages: [], opps: [], note: ""},
  {key: "hybrdrunning.com", kind: "Old website", tracked: true, clicks: 2, impr: 63, pos: 34.5, ctr: 0.0317, page: 4, first: day(-17), wk: {clicks: [1, 1], impr: [30, 20], pos: [30.0, 36.0]},
   days: days(10, i => [i === 3 ? 1 : 0, 3, 34]), queries: [["5k plan for beginners", 35.0, 16, 0, "/5k-plan-for-beginners"]], pages: [["/5k-plan-for-beginners", 35.0, 16, 0]], opps: [],
   note: "Every page here now sends people to the same page on milesetapp.com, so Google is moving these results over."},
  {key: "app.hybrdrunning.com", kind: "Old app", tracked: false, clicks: 0, impr: 0, pos: null, ctr: null, page: null, first: null, wk: {clicks: [0, 0], impr: [0, 0], pos: [null, null]}, days: [], queries: [], pages: [], opps: [],
   note: "Not in Google Search Console yet, so its ranking can't be read."}],
  ideas: [{id: "hyrox-calc-title", site: "milesetapp.com", path: "/hyrox-pace-calculator", state: "idea", why: "\"hyrox calculator\" brings 19 of this page's 51 showings, on page 6.",
           now_title: "HYROX Pace Calculator · Mileset", new_title: "HYROX Calculator: Race Time, Run Pace and Station Splits (Free) · Mileset",
           now_desc: "Work out your HYROX pace.", new_desc: "Free HYROX calculator: enter your goal time and get run pace and every station split."}],
  tried: [{id: "home-title", site: "milesetapp.com", path: "/", what: "new title", since: day(-20), verdict: "better", before: {pos: 9.0, ctr: 0.0}, after: {pos: 6.2, ctr: 0.16}}]};
