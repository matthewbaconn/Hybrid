// The new logo on the website, the web app's icons and pictures, and our emails, from January 1, 2027 at midnight New York time (Boss, Dec 29, 2026: "make
// everything change to the new logo Jan 1st"). By date alone, because a release can land up to two hours late, and because link previews, tab icons and emails
// are read by services that don't run our pages' scripts. Pure, no network. Tests: tests/logo_switch.mjs. See it on your computer: node tools/logo_preview.mjs
//
//   files   /newlogo/ holds the new copy of each picture (and of share.js and home/theme.js), at the same path as the old one. From the moment
//           it starts, the Worker reads those instead. Before it, nobody is sent there.
//   pages   the website's top bar becomes only the word MILESET (Boss, Dec 28: "Just the word"), and tab icons get a new version number.
//   emails  mail_look.mjs puts the M above the word.
//   app     index.html switches by itself (window.NL), in the web app only. The iPhone app never reads any of this: it carries its own copy.
//
// This is scaffolding. Once it's on, move /newlogo/ over the old files, write the top bar into the pages and delete this file. Until then a picture changed at
// its old path (home/today.webp, say) would not show: change the copy in /newlogo/ too. The test names every such file.
export const LOGO_START = Date.parse("2027-01-01T05:00:00Z");
export const logoOn = (at = Date.now()) => at >= LOGO_START;

export const NEW_FILES = new Set([
  "/apple-touch-icon.png", "/brand/email/app-food.jpg", "/brand/email/app-friends.jpg", "/brand/email/app-plan.jpg", "/brand/email/app-recovery.jpg",
  "/brand/email/app-today.jpg", "/brand/mileset-mark-192.png", "/brand/mileset-profile-1024.png", "/brand/new-look-food-dark.webp",
  "/brand/new-look-food-light.webp", "/brand/new-look-friends-dark.webp", "/brand/new-look-friends-light.webp", "/brand/new-look-plan-dark.webp",
  "/brand/new-look-plan-light.webp", "/brand/new-look-today-dark.webp", "/brand/new-look-today-light.webp", "/favicon.ico", "/favicon.svg",
  "/home/club-light.webp", "/home/club.webp", "/home/clubinvite-light.webp", "/home/clubinvite.webp", "/home/connects.webp", "/home/email/logo.png", "/home/favicon-192.png",
  "/home/favicon.ico", "/home/favicon.svg", "/home/fuel-light.webp", "/home/fuel.jpg", "/home/fuel.webp", "/home/icon.png", "/home/mark-96.png",
  "/home/new-easyweek.webp", "/home/new-friends.webp", "/home/new-goals.webp", "/home/new-lowday.webp", "/home/og-clubs.jpg", "/home/og-compare.jpg",
  "/home/og-devices.jpg", "/home/og-fuel.jpg", "/home/og-home.jpg", "/home/og-plan.jpg", "/home/og-recovery.jpg", "/home/plan-light.webp",
  "/home/plan.jpg", "/home/plan.webp", "/home/plans/mileset-half-marathon-10-week-plan-for-lifters.pdf", "/home/plans/mileset-hyrox-8-week-plan.pdf",
  "/home/recovery-light.webp", "/home/recovery.jpg", "/home/recovery.webp", "/home/theme.js", "/home/today-light.webp", "/home/today.jpg",
  "/home/today.webp", "/home/together-light.webp", "/home/together.webp", "/hq/apple-touch-icon.png", "/hq/classic/apple-touch-icon.png",
  "/hq/classic/icon-192.png", "/hq/classic/icon-512.png", "/hq/icon-192.png", "/hq/icon-512.png", "/hq/next/apple-touch-icon.png",
  "/hq/next/icon-192.png", "/hq/next/icon-512.png", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/manifest.webmanifest", "/share.js",
  "/splash/launch-1125x2436.png", "/splash/launch-1170x2532.png", "/splash/launch-1179x2556.png", "/splash/launch-1206x2622.png",
  "/splash/launch-1242x2208.png", "/splash/launch-1242x2688.png", "/splash/launch-1260x2736.png", "/splash/launch-1284x2778.png",
  "/splash/launch-1290x2796.png", "/splash/launch-1320x2868.png", "/splash/launch-640x1136.png", "/splash/launch-750x1334.png",
  "/splash/launch-828x1792.png"
]);
/** Where a file of the site is read from: path is its place in the repo ("/home/icon.png"). */
export const logoPath = (path, at) => logoOn(at) && NEW_FILES.has(path) ? "/newlogo" + path : path;

const WORD = '<svg width="113" height="15" style="display:block;flex:none;width:auto;height:15px" viewBox="0 0 598.13 79.14" fill="currentColor" aria-hidden="true"><path d="M74.28 1.9L49.81 25.75L24.38 1.9L0 1.9L0 77.24L24.38 77.24L24.38 40.52L49.72 65.55L59.66 55.4L74.29 40.52L74.29 77.24L99.19 77.24L99.19 1.9ZM119.42 1.9L146.65 1.9L146.65 77.24L119.42 77.24ZM168.02 1.9L195.25 1.9L195.25 55.4L235.77 55.4L235.77 77.24L168.02 77.24ZM320.35 75.13C317.41 70.37 315.28 64.63 313.93 57.93L280.43 57.93L280.43 48.86L312.63 48.86C312.35 45.67 312.2 42.31 312.2 38.76C312.2 36.49 312.27 34.3 312.39 32.19L280.43 32.19L280.43 23.74L313.27 23.74C314.71 14.54 317.62 7.26 321.99 1.9L253.83 1.9L253.83 77.24L321.76 77.24C321.28 76.57 320.8 75.87 320.35 75.13ZM405.84 38.2C401.45 34.54 394.15 31.87 383.95 30.18L366.85 27.33C364.39 26.91 362.73 26.42 361.89 25.85C361.05 25.29 360.62 24.45 360.62 23.32C360.62 21.78 361.59 20.6 363.53 19.79C365.46 18.98 368.22 18.57 371.81 18.57C375.4 18.57 378.16 19.14 380.09 20.26C380.91 20.73 381.63 21.35 382.26 21.93C382.99 22.6 383.94 22.98 384.93 22.98L410.22 22.98C408.18 7.91 395.73 0 372.87 0C360.77 0 351.27 2.13 344.37 6.38C337.48 10.64 334.03 16.53 334.03 24.06C334.03 30.67 336.53 35.98 341.53 39.99C346.52 44 354.22 46.82 364.63 48.44L378.25 50.55C380.92 50.97 382.8 51.53 383.89 52.23C384.98 52.94 385.53 53.85 385.53 54.98C385.53 58.71 381.2 60.57 372.55 60.57C365.66 60.57 361.29 58.46 359.46 54.22C358.83 52.77 357.42 51.81 355.84 51.81L332.03 51.81C333.64 70.04 347.12 79.14 372.44 79.14C399.11 79.14 412.44 70.77 412.44 54.03C412.44 47.13 410.24 41.86 405.84 38.2ZM432.39 1.9L500.56 1.9L500.56 23.74L458.98 23.74L458.98 32.19L498.45 32.19L498.45 48.86L458.98 48.86L458.98 57.93L500.56 57.93L500.56 77.24L432.39 77.24ZM544.21 23.74L517.51 23.74L517.51 1.9L598.13 1.9L598.13 23.74L571.43 23.74L571.43 77.24L544.21 77.24Z"/></svg>';
const LINK = /<a class="(mark|brand)" href="\/"[^>]*>(?:<img src="\/?(?:mark-96|icon)\.png"[^>]*><span(?: class="bw")?>(?:Mileset|MILESET)<\/span>|<span><\/span>Mileset)<\/a>/g;
/** A website page with the new top bar and tab icons. A page without the old top bar comes back with only its tab icons changed. */
export const logoHtml = html => html
  .replace(LINK, (_, c) => '<a class="' + c + '" href="/" aria-label="Mileset home">' + WORD + "</a>")
  .replace(/(favicon\.(?:ico|svg))\?v=\d/g, "$1?v=4").replace(/(apple-touch-icon\.png)\?v=\d/g, "$1?v=3")
  .replace(/(\/og-[a-z]+\.jpg)"/g, "$1?v=2\"")   // link previews: Facebook, iMessage and others keep a picture by its address
  .replace("</head>", "<style>a.mark,a.brand{min-height:30px}</style></head>");   // the word is only 15px high: keep the tap area the old picture gave it
