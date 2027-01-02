// milesetapp.com/app-store?src=<tag> (Boss, Jan 1, 2027): the link for ads that must open the App Store directly. Pure, no network.
//   iPhone: a small page that opens Mileset in the App Store at once, with the tag as Apple's campaign name (ct), so App Store Connect
//           shows downloads per ad. It isn't a bare redirect because Instagram's browser sometimes ignores App Store links, and a bare
//           redirect would then leave an empty screen. If the page is still there after 1.5 seconds its button appears, and
//           /store-help.js (the website's own "App Store didn't open?" box) answers a tap that does nothing either.
//   Everything else: /get-the-app, with every query part kept, like /join.
// A visit is counted in api/worker.js countView: the page, the source group, and one beta_click event under the tag.
// Kept out of Google: noindex, and not in the sitemap. tests/app_store_ads.mjs
const HOST = "milesetapp.com", APP = "https://apps.apple.com/app/apple-store/id6845660114", PROVIDER = "129968825";

/** The tag from the link, or "" unless it is only letters, numbers and underscores (Apple takes 30 characters). */
export function storeTag(src){ const t = String(src || "").trim().toLowerCase(); return /^[a-z0-9_]{1,30}$/.test(t) ? t : ""; }
export const storeUrl = src => { const t = storeTag(src); return APP + (t ? "?pt=" + PROVIDER + "&ct=" + t + "&mt=8" : ""); };

/** What /app-store answers: {redirect} or {html}, or null for every other address. */
export function appStoreLink(host, pathname, search, ua){
  if (host !== HOST || !/^\/app-store\/?$/i.test(pathname)) return null;
  if (!/iPhone|iPod/.test(ua || "")) return {redirect: "https://" + HOST + "/get-the-app" + (search || "")};
  return {html: page(storeUrl(new URLSearchParams(search || "").get("src")))};
}

function page(url){
  return '<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<title>Mileset on the App Store</title><meta name="robots" content="noindex"><meta name="theme-color" content="#0A0A0B"><style>' +
    'body{margin:0;min-height:100vh;min-height:100svh;display:flex;align-items:center;justify-content:center;background:#0A0A0B;color:#F5F6FA;font:17px/1.5 -apple-system,BlinkMacSystemFont,sans-serif;text-align:center}' +
    'main{width:100%;max-width:400px;box-sizing:border-box;padding:32px 24px}img{width:84px;height:84px;border-radius:20px}h1{margin:18px 0 0;font-size:26px;line-height:1.2;letter-spacing:-.02em}' +
    '.late{animation:late 0s 1.5s both}@keyframes late{from{visibility:hidden}to{visibility:visible}}' +
    'a{display:block;margin:24px 0 16px;padding:17px 20px;border-radius:999px;background:#A81F23;color:#fff;font-size:18px;font-weight:600;line-height:1.2;text-decoration:none}p{margin:0;color:#B4B8C4}' +
    '</style></head><body><main><img src="/icon.png" alt="" width="84" height="84"><h1>Mileset for iPhone</h1>' +
    '<div class="late"><a href="' + url.replace(/&/g, "&amp;") + '">Open the App Store</a>' +
    '<p>Nothing happens? Tap <b>\u2022\u2022\u2022</b> at the top and choose to open this page in your browser.</p></div></main>' +
    // the help file comes in afterwards: leaving for the App Store cancels whatever is still loading
    '<script>location.href=' + JSON.stringify(url) + ';setTimeout(function(){var s=document.createElement("script");s.src="/store-help.js";document.body.appendChild(s)},1000)</script></body></html>';
}
