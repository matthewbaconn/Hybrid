Official partner logos shown in the app and on the website (Dec 5, 2026). Only integrations that are LIVE get a logo (Strava, Garmin, WHOOP; Oura is live but text-only).
Logos are footnotes: the Works-with row, the 36px card tile, the Strava Connect button. Workout sources are plain text ("Thursday · Garmin"),
which Garmin accepts ("Garmin [device model]", or just "Garmin"): https://developer.garmin.com/downloads/brand/Garmin-Developer-API-Brand-Guidelines.pdf, "Title-level or primary displays" and "Secondary screens".
Strava: Mileset does not use the "Connect with Strava" button artwork. Its guideline 1.1 (https://developers.strava.com/guidelines/, revised Sep 29 2025)
reads "All apps that choose to use the Connect with Strava button for OAuth must link to https://www.strava.com/oauth/authorize ...", so the
button is optional; the app uses its own compact Connect button (data-act="stconnect"). Only "Compatible with Strava" is shown.
Every file below is the company's own file, unmodified (the Garmin tile is only scaled down). Never redraw, recolor or trace one.
index.html: BRAND_LOGOS (card tiles) and worksWith() use these; tests/brand.mjs checks them.

compatible-strava-white.svg        "Compatible with Strava", horizontal, white (Works-with row; Linked card; ~13-17px high, never larger than the Mileset name)
  https://developers.strava.com/downloads/1.2-Strava-API-Logos.zip  (api_logo_cptblWith_strava_horiz_white.svg)
  Guideline: https://developers.strava.com/guidelines/ 1.2 and 2 (near, separate from and not bigger than the Mileset name)

compatible-strava-orange.svg       "Compatible with Strava", horizontal, orange (used by home/strava-plus-nutrition.html)
  https://developers.strava.com/downloads/1.2-Strava-API-Logos.zip  (api_logo_cptblWith_strava_horiz_orange.svg)
  Guideline: https://developers.strava.com/guidelines/ 1.2 and 2

garmin-tag-on-black.png            Garmin tag, white logo on its own black background (Works-with row only; its black field is dropped with mix-blend-mode: screen)
  https://static.garmincdn.com/gdc/style-guide/Garmin-Tag.zip  ("Garmin Tag-black-low-res.png"), from https://creative.garmin.com/styleguide/brand/
  Guideline: https://developer.garmin.com/brand-guidelines/api-brand-guidelines/ (Garmin tag logo + "Garmin [device model]" attribution;
  never altered, never an avatar/badge, only where Garmin data is present)
garmin-connect-tile.png            Garmin Connect app tile, scaled from 4267px to 176px (2x of 88)
  https://developer.garmin.com/downloads/brand/Garmin-Connect-Branding-Assets.zip  (Garmin_Connect_app_1024x1024-02.png)
  Guideline: https://developer.garmin.com/brand-guidelines/connect/ and API Brand Guidelines "Authenticating applications"
  (full name "Garmin Connect" with the tile)

whoop-wordmark-white.svg           WHOOP wordmark, white (Works-with row; min width 100px)
  https://developer.whoop.com/assets/files/WHOOP%20-%20Logos-771dd7bce35d93f93653f2ae3225916a.zip  ("Logo/Wordmark/WHOOP Logo White.svg"),
  from https://developer.whoop.com/docs/developing/design-guidelines
  Guideline: WHOOP Brand & Design Guidelines PDF linked there (use white or black only, 100px min width, keep clear space, say "Data by"/"Imported from"/"Powered by")
whoop-puck-white.svg               WHOOP Puck, white (card tile on black; min width 30px)
  same zip ("Logo/Puck/WHOOP Puck White.svg"), same guideline (the Puck is the icon for app/mobile icons and small scale)

Not here on purpose:
  Oura: its logo is only in Oura's brand portal (https://ouraring.bynder.com/share/FAE07896-FC86-47E4-8F3D38865E57E1FD/) and the
  API Brand Guidelines PDF (https://static.ouraring.com/pdfs/Oura_BrandGuidelines_v1.pdf, which the API agreement points to), with no
  public download link. Oura stays text-only until someone downloads the white wordmark from the portal: save it as brand/oura-white.svg,
  then use it in worksWith() in index.html.
  Apple Health: "Works with Apple Health" and the Health icon are licensed to HealthKit apps only; Mileset uses an iPhone Shortcut, so no Apple logo.
  Polar, Suunto (built, waiting on keys): no logo until they are live. COROS and Zwift (only via Strava): no logo.
  Wahoo (checked Dec 7, 2026): keeps the plain bike tile, no logo, until Wahoo says yes in writing. Its logos are in the Wahoo
  Fitness Media Kit (https://wahoo.widencollective.com/portals/tzof9c0s/WahooFitnessMediaKit, "Wahoo Logos", 6 files), behind its
  "Wahoo Digital Asset Library Terms and Conditions": the license is "solely for the purpose of marketing and promoting Wahoo's
  products", assets may not be "cropped, altered, manipulated, added to, or deformed ... without the written consent of the Wahoo
  Marketing Department", and "If you are uncertain as to where or how a particular image may be used, you must contact Wahoo prior
  to any use." The Wahoo API Agreement (https://www.wahoofitness.com/wahoo-api-agreement, "Attribution and Publicity") says to use
  "the links and logos Wahoo gives to you and in the format set out in Wahoo's Media Kit" and "you must not use Wahoo Data or Wahoo
  Marks in any advertisements without Wahoo's express written consent." Neither publishes size, clear-space or light/dark rules.
  Ask wahooapi@wahoofitness.com before adding a Wahoo logo anywhere.
