// Visitor kinds (Matthew, Nov 17, 2026: privacy-safe diagnostic). Sorts a page load into ONE broad label so we can see
// what drives the visit counts (tests, agents, robots, tools, phones, computers). Only the label is ever stored:
// never the user agent itself, an IP address, a cookie or anything that tells one visitor from another.
// Tested by tests/visits.mjs. Order matters: the first match wins.
// Dec 1 (Matthew: "make sure you're not tracking my visits or bot visits. It should be real people that actually go on
// my website"): our own scripts and the Vesper server are tagged at the source (their user agents carry "Mileset" or
// "Vesper") and land in "test"; loads from cloud networks and loads of pages the site doesn't have get their own labels.
export const VISIT_KINDS = [
  ["test", /playwright|milesettest|mileset|vesper|headlesschrome|lighthouse/i],                    // our own tests, checks and servers
  ["agent", /claude|anthropic|chatgpt|openai|perplexity|electron\//i],                             // AI agents and app browsers
  ["bot", /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|slack/i], // search robots, link previews
  ["tool", /curl|wget|python|httpx|node-fetch|undici|^node$|axios|go-http|java\/|okhttp|monitor|uptime|pingdom|postman/i], // scripts
  ["in-app", /instagram|fban|fbav|tiktok|musical_ly|snapchat/i],                                   // in-app browsers (social links)
  ["mobile", /iphone|ipad|ipod|android|mobile/i],
  ["desktop", /windows|macintosh|x11|cros|linux/i],
];
// The only kinds that count as a real person's visit. Everything else is still kept as a raw diagnostic count.
export const REAL_KINDS = ["in-app", "mobile", "desktop"];
// "own" (Nov 29): a page load from one of the team's own browsers (Matthew's devices, Stark), switched on once per
// browser with ?count=off (and, from Dec 1, automatically wherever Matthew opens HQ or signs in to the app as the owner).
// "cloud" (Dec 1): a browser-looking load from a data center (AWS, Google Cloud, Azure, DigitalOcean, ...): our own
// cloud browsers and agents, GitHub's test machines and most scanners. People browse from home and phone networks.
// "scan" (Dec 1): a browser-looking load of a page the site doesn't have (/wp-json, /phpinfo, /login): vulnerability scanners.
export const KIND_LABELS = ["none", "prefetch", ...VISIT_KINDS.map(k => k[0]), "other", "own", "cloud", "scan"];

// Data-center networks, by the network number Cloudflare gives every request (request.cf.asn). Only the network is
// read, never the address. Deliberately NOT listed: Cloudflare (WARP), Akamai's 36183 and Fastly, which carry Apple's
// iCloud Private Relay, so iPhone owners using it still count as people.
export const CLOUD_ASNS = new Set([
  16509, 14618, 8987,          // Amazon Web Services
  15169, 396982, 19527,        // Google / Google Cloud
  8075, 8068,                  // Microsoft Azure (GitHub's test machines)
  14061,                       // DigitalOcean
  24940, 213230,               // Hetzner
  16276,                       // OVH
  63949,                       // Linode / Akamai Connected Cloud
  20473,                       // Vultr
  31898,                       // Oracle Cloud
  45102, 37963,                // Alibaba Cloud
  132203, 45090,               // Tencent Cloud
  51167,                       // Contabo
  12876,                       // Scaleway
  60781, 28753, 16265,         // Leaseweb
  9009,                        // M247
  212238, 60068,               // Datacamp / CDN77
  36352,                       // ColoCrossing
  53667,                       // FranTech / BuyVM
  47583,                       // Hostinger
  8560,                        // IONOS
  40021, 46562, 62240,         // Contabo US, Performive, Clouvider
]);
const CLOUD_ORG = /hosting|data ?cent(er|re)|digitalocean|hetzner|\bovh|linode|vultr|choopa|contabo|scaleway|leaseweb|m247|datacamp|colocrossing|hostinger|ionos/i;
export function isCloud(asn, org){
  if (CLOUD_ASNS.has(Number(asn))) return true;
  return CLOUD_ORG.test(String(org || ""));
}

// The website's real pages (home/*.html) and the app's front door. A path that isn't one of these is never a visit.
// tests/visits.mjs fails if a page is added to home/ without being listed here, or listed without a file.
export const SITE_PAGES = new Set(["/", "/how-it-works", "/pricing", "/devices", "/mileset-vs-bevel", "/whats-new", "/founder", "/get-the-app", "/5k-plan-for-beginners", "/ambassadors", "/calorie-calculator-for-runners", "/carb-loading-calculator", "/fueling-calculator",
  "/half-marathon-plan-for-lifters", "/hyrox-pace-calculator", "/hyrox-training-plan", "/links",
  "/marathon-plan-that-adapts-to-sleep", "/marathon-plan-with-lifting", "/race-pace-calculator", "/running-and-strength-training-plan", "/runna-alternative-with-food-tracking",
  "/run-clubs", "/strava-plus-nutrition", "/support", "/terms", "/train-together", "/training-app-with-food-tracking", "/training-load-check",
  "/triathlon-training-plan", "/privacy",
  "/hybrid-training-plan", "/strength-training-for-runners", "/run-or-lift-first", "/how-long-to-train-for-hyrox", "/lose-weight-marathon-training", "/running-and-lifting-app",   // Dec 18 guide pages
  "/app-store",   // the ads' App Store link: made by the Worker, no file in home/ (api/app_store_link.mjs)
  "app:/"]);
export function isSitePage(p){ return SITE_PAGES.has(p) || /^\/founding\/[a-z0-9][a-z0-9-]{0,59}$/.test(String(p || "")); }

// ctx (Dec 1, optional): {asn, org, page}. page === false means the path isn't one of the site's pages.
// ctx.auto (Dec 6): the load carries one of our automation markers (isAutomation below), so it is ours, whatever it looks like.
export function visitKind(ua, purpose, own, ctx){
  if (own) return "own";
  if (ctx && ctx.auto) return "test";
  if (/prefetch|prerender/i.test(String(purpose || ""))) return "prefetch";
  const s = String(ua || "");
  if (!s) return "none";
  let kind = "other";
  for (const [k, re] of VISIT_KINDS) if (re.test(s)){ kind = k; break; }
  if (REAL_KINDS.includes(kind) || kind === "other"){
    if (ctx && ctx.page === false) return "scan";
    if (ctx && isCloud(ctx.asn, ctx.org)) return "cloud";
  }
  return kind;
}
export const isRealKind = k => REAL_KINDS.includes(k);

// ---------- Real visitors (Dec 6, 2026, Matthew: "make the site visit count show real people only ... Count unique
// visitors per day, not page loads") ----------
// Our own automation marks itself in one of two ways, and either one keeps a load out of every count:
//   1. its user agent contains "Mileset" or "Vesper" (VISIT_KINDS "test" above: "Playwright MilesetTest", "MilesetVesper/1.0",
//      "MilesetCheck/1"), or it is a headless browser ("HeadlessChrome", "Playwright", "Lighthouse");
//   2. it sends the header  X-Mileset-Automation: <anything>  (for a real browser driven by a worker, such as Stark's or
//      the Mac's, where changing the user agent isn't practical). A headless Chrome that hides it in the user agent but
//      still says so in its Sec-CH-UA brand list is caught too.
export const AUTOMATION_HEADER = "X-Mileset-Automation";
export function isAutomation(headers){
  try {
    if (!headers || typeof headers.get !== "function") return false;
    if (headers.get(AUTOMATION_HEADER) != null) return true;
    return /headless/i.test(headers.get("Sec-CH-UA") || "");
  } catch(e){ return false; }
}

// One unique visitor per browser per day: the first real page load of the day sets  ms_seen=<today's date>  and is
// counted; later loads that day carry the cookie and are page views only. The cookie holds the date and nothing else,
// the same value for every visitor that day, so it can't tell one person from another; it expires after two days.
export const SEEN_COOKIE = "ms_seen";
export function seenToday(cookieHeader, day){
  const m = new RegExp("(?:^|;\\s*)" + SEEN_COOKIE + "=([0-9-]{10})(?:;|$)").exec(String(cookieHeader || ""));
  return !!m && m[1] === day;
}
export const seenCookie = day => SEEN_COOKIE + "=" + day + "; Max-Age=172800; Path=/; Secure; HttpOnly; SameSite=Lax";

// Where a visitor came from: ONE label from this fixed list, never the tag, the referring address or anything typed.
// Order: ad signals (click ids, a paid utm_medium, an ad tag), then the ?src= / utm_source tag, then the referring
// site's domain, then an in-app browser (Instagram, Facebook, TikTok), else direct.
export const VISIT_SOURCES = ["google", "instagram", "facebook", "tiktok", "reddit", "ads", "email", "search", "ai", "friends", "site", "other", "direct"];
const TAG_SOURCES = [
  // Dec 9 fix: a paid ad's own tag (?src=ig_intro_ad, any <channel>_<name>_ad, the same rule as index.html startPlan) was
  // counted as an organic Instagram or Facebook visit
  ["ads", /^(meta_?ad|ads?\b|ads?[-_]|paid|ppc|cpc)|^[a-z0-9]+(_[a-z0-9]+)*_ad$/],
  ["email", /^(em|email|mail|newsletter|weekly|member|resend)(\b|[-_]|$)/],
  ["instagram", /^(ig|insta|instagram|cp)(\b|[-_]|$)/],
  ["facebook", /^(fb|facebook|meta)(\b|[-_]|$)/],
  ["tiktok", /^(tiktok|tt)(\b|[-_]|$)/],
  ["reddit", /^reddit/],
  ["google", /^(google|gsc|seo)(\b|[-_]|$)/],
  ["friends", /^(said|ref|invite|together|friends?|groupchat|gc|club|amb|ambassador|creator|cr|share)(\b|[-_]|$)/],
  ["site", /^(home|site|links|calc|load|race|hyrox|fuel|carb|pace|health)(\b|[-_]|$)/],
];
const REF_SOURCES = [   // matched against the referring domain only (no path ever reaches here)
  ["email", /(^|\.)(mail\.google\.com|outlook\.(live|office)\.com|mail\.yahoo\.com|mail\.aol\.com|mail\.proton\.me)$/],
  ["ai", /(^|\.)(chatgpt\.com|chat\.openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|you\.com)$/],
  ["google", /(^|\.)google\.[a-z.]{2,6}$|^com\.google\.android\.googlequicksearchbox$/],
  ["instagram", /(^|\.)instagram\.com$/],
  ["facebook", /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/],
  ["tiktok", /(^|\.)tiktok\.com$/],
  ["reddit", /(^|\.)reddit\.com$/],
  ["search", /(^|\.)(bing\.com|duckduckgo\.com|yahoo\.com|ecosia\.org|search\.brave\.com|yandex\.[a-z]+|baidu\.com|startpage\.com|qwant\.com)$/],
  ["site", /(^|\.)(milesetapp\.com|hybrdrunning\.com|hybridrunnin\.com|mileset-site\.pages\.dev)$/],
];
export function visitSource(params, referer, ua){
  const q = k => { try { return String((params && params.get(k)) || "").toLowerCase().trim(); } catch(e){ return ""; } };
  const tag = q("src") || q("utm_source"), medium = q("utm_medium");
  if (q("gclid") || q("gbraid") || q("wbraid") || q("msclkid") || q("ttclid") || /^(cpc|ppc|paid|paid[-_]?social|ads?|display|cpm)$/.test(medium)) return "ads";
  if (medium === "email" || medium === "newsletter") return "email";
  if (tag) for (const [s, re] of TAG_SOURCES) if (re.test(tag)) return s;
  let host = "";
  try { const r = String(referer || ""); host = r ? (r.startsWith("android-app://") ? r.slice(14).split("/")[0] : new URL(r).hostname).toLowerCase() : ""; } catch(e){ host = ""; }
  if (host){ for (const [s, re] of REF_SOURCES) if (re.test(host)) return s; }
  if (tag || host) return "other";
  const u = String(ua || "");
  if (/instagram/i.test(u)) return "instagram";
  if (/fban|fbav/i.test(u)) return "facebook";
  if (/tiktok|musical_ly/i.test(u)) return "tiktok";
  return "direct";
}
