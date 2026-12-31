// The Mileset logo, one copy (Dec 28, 2026; Boss: "Yes, Daniel's logo"). Every shape below is Daniel's own vector file, only moved to start
// at 0,0 and rounded to two decimals; tests/brand.mjs checks that the app, the share pictures and the iPhone widget draw exactly this.
// Never redraw it, outline it or give the M and the medal different colours. Sources (Google Drive "Mileset", read Dec 28):
//   MARK, TILE  "Mileset Logo - Red - Vector.ai" and "Mileset - Horizontal - App and Wordmark.ai"
//   WORD        the letters of "Mileset - Horizontal - App and Wordmark.ai"
// Icons and logo files are written from here by tools/site_icons.mjs.
export const RED = "#A81F23";
export const MARK_W = 354.77, MARK_H = 266.04;
export const MARK = "M334.66 0L278.17 0C267.97 0 258.16 3.91 250.77 10.93L177.38 75.47L104.75 11.05C97.34 3.96 87.48 0 77.23 0L20.27 0L0 266.04L43.03 266.04C63.41 266.04 80.52 250.7 82.73 230.44L95.95 109.45L59.13 59.49L151.36 140.36C137.29 149.05 127.91 164.61 127.91 182.36C127.91 209.61 150 231.7 177.25 231.7C204.5 231.7 226.59 209.61 226.59 182.36C226.59 164.66 217.27 149.14 203.27 140.44L295.64 59.33L258.65 109.52L272.01 230.49C274.24 250.72 291.34 266.04 311.7 266.04L354.77 266.04Z";
export const WORD_W = 598.13, WORD_H = 79.14;
export const WORD = [
  "M74.28 1.9L49.81 25.75L24.38 1.9L0 1.9L0 77.24L24.38 77.24L24.38 40.52L49.72 65.55L59.66 55.4L74.29 40.52L74.29 77.24L99.19 77.24L99.19 1.9Z",
  "M119.42 1.9L146.65 1.9L146.65 77.24L119.42 77.24Z",
  "M168.02 1.9L195.25 1.9L195.25 55.4L235.77 55.4L235.77 77.24L168.02 77.24Z",
  "M320.35 75.13C317.41 70.37 315.28 64.63 313.93 57.93L280.43 57.93L280.43 48.86L312.63 48.86C312.35 45.67 312.2 42.31 312.2 38.76C312.2 36.49 312.27 34.3 312.39 32.19L280.43 32.19L280.43 23.74L313.27 23.74C314.71 14.54 317.62 7.26 321.99 1.9L253.83 1.9L253.83 77.24L321.76 77.24C321.28 76.57 320.8 75.87 320.35 75.13Z",
  "M405.84 38.2C401.45 34.54 394.15 31.87 383.95 30.18L366.85 27.33C364.39 26.91 362.73 26.42 361.89 25.85C361.05 25.29 360.62 24.45 360.62 23.32C360.62 21.78 361.59 20.6 363.53 19.79C365.46 18.98 368.22 18.57 371.81 18.57C375.4 18.57 378.16 19.14 380.09 20.26C380.91 20.73 381.63 21.35 382.26 21.93C382.99 22.6 383.94 22.98 384.93 22.98L410.22 22.98C408.18 7.91 395.73 0 372.87 0C360.77 0 351.27 2.13 344.37 6.38C337.48 10.64 334.03 16.53 334.03 24.06C334.03 30.67 336.53 35.98 341.53 39.99C346.52 44 354.22 46.82 364.63 48.44L378.25 50.55C380.92 50.97 382.8 51.53 383.89 52.23C384.98 52.94 385.53 53.85 385.53 54.98C385.53 58.71 381.2 60.57 372.55 60.57C365.66 60.57 361.29 58.46 359.46 54.22C358.83 52.77 357.42 51.81 355.84 51.81L332.03 51.81C333.64 70.04 347.12 79.14 372.44 79.14C399.11 79.14 412.44 70.77 412.44 54.03C412.44 47.13 410.24 41.86 405.84 38.2Z",
  "M432.39 1.9L500.56 1.9L500.56 23.74L458.98 23.74L458.98 32.19L498.45 32.19L498.45 48.86L458.98 48.86L458.98 57.93L500.56 57.93L500.56 77.24L432.39 77.24Z",
  "M544.21 23.74L517.51 23.74L517.51 1.9L598.13 1.9L598.13 23.74L571.43 23.74L571.43 77.24L544.21 77.24Z",
];
// Daniel's tile: the M is 64.4% of the tile's width, the corner radius 12.9%
export const TILE_FILL = .6441, TILE_R = .129;
export const markG = (S, {w = TILE_FILL * S, ink = "#fff", dx = 0, dy = 0} = {}) =>
  `<path fill="${ink}" transform="translate(${((S - w) / 2 + dx).toFixed(3)} ${((S - w * MARK_H / MARK_W) / 2 + dy).toFixed(3)}) scale(${(w / MARK_W).toFixed(6)})" d="${MARK}"/>`;
/** A square icon: round = corner radius in px, disc = a circle, bg = null for a see-through one. */
export const iconSvg = (S, {fill = TILE_FILL, round = 0, disc = false, bg = RED, ink = "#fff"} = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">` +
  (!bg ? "" : disc ? `<circle cx="${S / 2}" cy="${S / 2}" r="${S / 2}" fill="${bg}"/>` : `<rect width="${S}" height="${S}"${round ? ` rx="${round}"` : ""} fill="${bg}"/>`) + markG(S, {w: fill * S, ink}) + `</svg>`;
export const markSvg = ink => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_W} ${MARK_H}"><path fill="${ink}" d="${MARK}"/></svg>`;
export const wordSvg = ink => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WORD_W} ${WORD_H}"><path fill="${ink}" d="${WORD.join("")}"/></svg>`;
/** The M over MILESET, as in Daniel's stacked file (the M is 33% of the word's width). */
export const stackSvg = ink => { const k = .33 * WORD_W / MARK_W, h = MARK_H * k; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WORD_W} ${(h + 54.6 + WORD_H).toFixed(2)}"><g fill="${ink}"><path transform="translate(${((WORD_W - MARK_W * k) / 2).toFixed(2)} 0) scale(${k.toFixed(5)})" d="${MARK}"/><path transform="translate(0 ${(h + 54.6).toFixed(2)})" d="${WORD.join("")}"/></g></svg>`; };
