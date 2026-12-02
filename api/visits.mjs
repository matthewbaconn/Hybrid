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
export const SITE_PAGES = new Set(["/", "/5k-plan-for-beginners", "/ambassadors", "/calorie-calculator-for-runners", "/carb-loading-calculator", "/fueling-calculator",
  "/half-marathon-plan-for-lifters", "/hyrox-pace-calculator", "/hyrox-training-plan", "/links",
  "/marathon-plan-that-adapts-to-sleep", "/marathon-plan-with-lifting", "/race-pace-calculator", "/running-and-strength-training-plan", "/runna-alternative-with-food-tracking",
  "/strava-plus-nutrition", "/terms", "/train-together", "/training-app-with-food-tracking", "/training-load-check",
  "/triathlon-training-plan", "/privacy", "app:/"]);
export function isSitePage(p){ return SITE_PAGES.has(p) || /^\/founding\/[a-z0-9][a-z0-9-]{0,59}$/.test(String(p || "")); }

// ctx (Dec 1, optional): {asn, org, page}. page === false means the path isn't one of the site's pages.
export function visitKind(ua, purpose, own, ctx){
  if (own) return "own";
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
