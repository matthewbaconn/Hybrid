// iPhone text size zoom check (Dec 13, 2026): a tester's phone with bigger text settings came out crammed and cut off.
// The iPhone app zooms the whole page with the phone's Text Size (MilesetViewController.swift, applyTextSize), and zooming
// makes the page narrower in CSS pixels. With Display Zoom on top it went down to 258 wide, below the smallest screen the
// layouts are checked for (320, tests/iphone_layout_matrix.mjs and tests/iphone_fit.mjs). This reads the zoom table and the
// width floor straight from the Swift file, works out the page width for every iPhone width (normal and Display Zoom) at
// every Text Size, and fails if any is under 320 or if the floor or the cap went missing.
// Run: node tests/ios_text_zoom.mjs
import fs from "node:fs";
import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname);
const swift = fs.readFileSync(path.join(here, "..", "ios", "App", "App", "MilesetViewController.swift"), "utf8");
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "::error::") + m); if (!c) failed++; };

const floorM = swift.match(/static let minPageWidth: CGFloat = (\d+(?:\.\d+)?)/);
ok(!!floorM, "Swift keeps a minimum page width (minPageWidth)");
const floor = floorM ? +floorM[1] : 0;
ok(floor >= 320 && floor <= 375, "minimum page width " + floor + " is between 320 and 375");
ok(/let most = max\(1\.0, width \/ MilesetViewController\.minPageWidth\)/.test(swift) && /min\(wanted, most\)/.test(swift),
  "zoom is capped by the phone's width / minPageWidth");
ok(/rounded\(\.down\)/.test(swift), "zoom rounds down, so rounding can't push the page under the floor");
ok(/viewDidLayoutSubviews\(\)[\s\S]{0,80}applyTextSize\(\)/.test(swift), "zoom is re-checked once the view has its real width");

const zooms = [...swift.matchAll(/wanted = (\d+(?:\.\d+)?)/g)].map(m => +m[1]);
ok(zooms.length >= 7 && Math.max(...zooms) <= 1.3, "zoom table read (" + zooms.join(", ") + ")");

// every iPhone width in points: normal sizes, plus Display Zoom (which gives 320 or 375)
const widths = [320, 375, 390, 393, 402, 414, 428, 430, 440];
let worst = Infinity, worstAt = "";
for (const w of widths) for (const want of zooms){
  const most = Math.max(1, w / floor);
  const zoom = Math.floor(Math.min(want, most) * 100) / 100;
  const page = w / zoom;
  if (page < worst){ worst = page; worstAt = w + "pt at " + want; }
}
ok(worst >= 320, "narrowest page is " + worst.toFixed(1) + " CSS px (" + worstAt + "), never under 320");
// the old code (no floor) would have gone to 320 / 1.24
ok(320 / Math.max(...zooms) < 320, "without the floor a Display Zoom phone would be " + (320 / Math.max(...zooms)).toFixed(0) + " px wide (the bug)");

if (failed){ console.log(failed + " failed"); process.exit(1); }
console.log("ALL PASS");
