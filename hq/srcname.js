"use strict";
/* Where a member came from, in plain words (Boss, Dec 22: "I want the tags to be simplified. And not like underscore
   something. It should just say where they actually came from"). The link tag itself (users.src) never changes, so
   tracking works as before; this only names it. One copy, used by HQ (a script tag) and by the API (api/worker.js bundles
   it for the owner's member list). api.yml deploys on api/** only, so change a name here together with a line in api/.
     from(tag, {ref, creator, said, note}) -> {name: "Instagram", detail: "Bio link"}
   name is short and the same for every tag of that kind, so counts add up; detail is optional. Neither ever shows a raw tag. */
(() => {
const own = o => Object.assign(Object.create(null), o);   // plain lookups: a tag like "constructor" is only a tag
const SAID = own({ad: "Meta ads", instagram: "Instagram", tiktok: "TikTok", friend: "A friend", matthew: "Matthew", search: "Google search", gym: "A coach or gym", club: "A run club", creator: "A creator", other: "Somewhere else"});
const PART = own({bio: "Bio link", dm: "Message", reel: "Reel", reels: "Reel", story: "Story", stories: "Story", post: "Post", carousel: "Post", comment: "Comment"});
const UP = own({ai: "AI", hyrox: "HYROX", scv: "SCV", "5k": "5K", "10k": "10K", pdf: "PDF", qr: "QR", ios: "iPhone", jan: "January", cal: "calorie", carbload: "carb loading", tri: "triathlon"});
const NAMES = own({reddit: "Reddit", macrumors: "MacRumors", producthunt: "Product Hunt", hackernews: "Hacker News", hn: "Hacker News", intervals: "Intervals.icu", threads: "Threads", youtube: "YouTube", yt: "YouTube",
  tiktok: "TikTok", tt: "TikTok", facebook: "Facebook", fb: "Facebook", instagram: "Instagram", insta: "Instagram", ig: "Instagram", twitter: "X", linkedin: "LinkedIn", pinterest: "Pinterest", discord: "Discord", strava: "Strava",
  google: "Google search", bing: "Bing search", duckduckgo: "DuckDuckGo", search: "Google search", chatgpt: "ChatGPT", openai: "ChatGPT", perplexity: "Perplexity", claude: "Claude", gemini: "Gemini", appstore: "App Store", testflight: "TestFlight"});
const META_AD = /^(meta([_-]|$)|x-scale-|ads?$|said-ad$)|[_-]ad$/;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : "";
// "socialsat_1216" -> "Socialsat": no underscores, dates, version numbers or random ids
const tidy = (s, title) => { const w = String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter(x => x && !/^\d{3,}$/.test(x) && !/^v\d+$/.test(x) && !(/^[a-f0-9]{4,}$/.test(x) && /\d/.test(x)));
  return cap(w.map((x, i) => UP[x] || (title || !i ? cap(x) : x)).join(" ")); };
const site = detail => ({name: "Mileset website", detail});
function from(tag, x){ x = x || {}; const k = String(tag == null ? "" : tag).trim().toLowerCase(), out = (name, detail) => ({name, detail: detail || ""}); let m;
  const said = SAID[x.said] ? x.said : "";
  if (x.creator) return out(String(x.creator), "Creator");
  if (x.ref) return out("Friend's invite", "From " + x.ref);
  if (!k || /^(unknown|none|direct)$/.test(k)) return said ? out(SAID[said], said === "other" && x.note ? String(x.note) : "They told us") : out("Direct visit", "No link recorded");
  if ((m = k.match(/^said-([a-z]+)/))) return out(SAID[m[1]] || "Somewhere else", "They told us");
  if (META_AD.test(k)) return out("Meta ads", tidy(k.replace(/^(meta|x-scale|ig|fb)(?=[_-])|[_-]ad$/g, "")));
  if ((m = k.match(/^(?:creator|cr)_(?:\d+_)?(.+)$/))) return out(tidy(m[1], true) || "A creator", "Creator");
  if ((m = k.match(/^(?:ambassador|amb)[_-](.+)$/))) return out(tidy(m[1], true) || "An ambassador", "Ambassador");
  if ((m = k.match(/^(club|gym)\d*_(.+)$/))) return out(m[2].split(/[-_]+/).map(w => UP[w] || cap(w)).join(" "), m[1] === "gym" ? "Gym" : "Run club");
  if ((m = k.match(/^member_invite_([a-z0-9]+)/))) return out("Friend's invite", "From " + cap(m[1]));
  if (/^(invite|referral|refer|ref|together|friend)([_-]|$)/.test(k)) return out("Friend's invite");
  if (/^(x-nudge|email|mail|weekly|newsletter|nudge)([_-]|$)/.test(k)) return out("Email", /nudge/.test(k) ? "Reminder" : "");
  if (/^outreach([_-]|$)/.test(k)) return out("Email", "Outreach");
  if (k === "x" || /^x[_-]/.test(k)) return out("X", tidy(k.slice(2)));
  if (k === "seo") return out("Google search");
  if ((m = k.match(/^cmp-(.+)$/))) return site(tidy(m[1], true) + " comparison");
  if ((m = k.match(/^calc(?:-(.+))?$/))) return site(m[1] && tidy(m[1]) ? cap(tidy(m[1])) + " calculator" : "Calculator");
  if ((m = k.match(/^pdf_(.+)$/))) return site(tidy(m[1]) + " PDF");
  if ((m = k.match(/^seo-(.+)$/))) return site(tidy(m[1]) + " article");
  if ((m = k.match(/^web_(.+)$/))) return site(tidy(m[1]) + " page");
  if (/^(home|site|website)([_-]|$)/.test(k)) return site("Home page");
  if (/^(links|start|embed|ios-banner|5k|10k|half|marathon|road|tri|hyrox|hyroxplan|pace|sleep|load|founding|homework)([_-]|$)/.test(k)) return site(({links: "Links page", start: "Start page", embed: "Shared calculator", ios: "iPhone banner", hyroxplan: "HYROX plan page"})[k.split(/[_-]/)[0]] || tidy(k) + " page");
  if (/^run-?club([_-]|$)/.test(k)) return out("A run club");
  const p = k.split(/[_-]+/), n = NAMES[p[0]];
  if (n) return out(n, n === "Intervals.icu" ? "Forum" : p.slice(1).map(w => PART[w]).find(Boolean) || "");
  return out(tidy(k) || "Another link"); }
// a name for one tag in a list of several under the same source ("Bio link", "Firstuser hook")
const part = k => { const r = from(k); return r.detail || tidy(String(k).split(/[_-]+/).slice(1).join("-")) || "General link"; };
globalThis.MilesetSrc = {from, part, SAID};
})();
