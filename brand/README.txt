Official partner logos shown in the app and on the website (Dec 5, 2026). Only integrations that are LIVE get a logo (Strava, Garmin, WHOOP; Oura is live but text-only).
Every file below is the company's own file, unmodified (the Garmin tile is only scaled down). Never redraw, recolor or trace one.
index.html: BRAND_LOGOS (card tiles), BRAND_MARK (inline source marks) and worksWith() use these; tests/brand.mjs checks them.

strava-connect.svg                 "Connect with Strava" button, orange, 1x (48px high)
  https://developers.strava.com/downloads/1.1-Connect-with-Strava-Buttons.zip  (btn_strava_connect_with_orange.svg)
  Guideline: https://developers.strava.com/guidelines/ 1.1 (links to strava.com/oauth/authorize; 48px at 1x, never altered)
compatible-strava-orange.svg       "Compatible with Strava", horizontal, orange (Linked card)
  https://developers.strava.com/downloads/1.2-Strava-API-Logos.zip  (api_logo_cptblWith_strava_horiz_orange.svg)
  Guideline: https://developers.strava.com/guidelines/ 1.2 and 2 (near, separate from and not bigger than the Mileset name)
compatible-strava-white-stack.svg  "Compatible with Strava", stacked, white (dark backgrounds, Works with row)
  https://developers.strava.com/downloads/1.2-Strava-API-Logos.zip  (api_logo_cptblWith_strava_stack_white.svg)
  Guideline: https://developers.strava.com/guidelines/ 1.2 and 2
powered-by-strava-white.svg        "Powered by Strava", horizontal, white (source mark next to a synced workout)
  https://developers.strava.com/downloads/1.2-Strava-API-Logos.zip  (api_logo_pwrdBy_strava_horiz_white.svg)
  Guideline: https://developers.strava.com/guidelines/ 1.2 and 4

garmin-tag-on-black.png            Garmin tag, white logo on its own black background (dark UI, Connect button, source mark)
  https://static.garmincdn.com/gdc/style-guide/Garmin-Tag.zip  ("Garmin Tag-black-low-res.png"), from https://creative.garmin.com/styleguide/brand/
  Guideline: https://developer.garmin.com/brand-guidelines/api-brand-guidelines/ (Garmin tag logo + "Garmin [device model]" attribution;
  never altered, never an avatar/badge, only where Garmin data is present)
garmin-tag-on-white.png            Garmin tag, black logo on its own white background (the light "Linked" badge)
  https://static.garmincdn.com/gdc/style-guide/Garmin-Tag.zip  ("Garmin Tag-white-low-res.png"), same guideline
garmin-connect-tile.png            Garmin Connect app tile, scaled from 4267px to 176px (2x of 88)
  https://developer.garmin.com/downloads/brand/Garmin-Connect-Branding-Assets.zip  (Garmin_Connect_app_1024x1024-02.png)
  Guideline: https://developer.garmin.com/brand-guidelines/connect/ and API Brand Guidelines "Authenticating applications"
  (full name "Garmin Connect" with the tile)

whoop-wordmark-white.svg           WHOOP wordmark, white (Works-with row, Connect button, "Data by" source mark; min width 100px)
  https://developer.whoop.com/assets/files/WHOOP%20-%20Logos-771dd7bce35d93f93653f2ae3225916a.zip  ("Logo/Wordmark/WHOOP Logo White.svg"),
  from https://developer.whoop.com/docs/developing/design-guidelines
  Guideline: WHOOP Brand & Design Guidelines PDF linked there (use white or black only, 100px min width, keep clear space, say "Data by"/"Imported from"/"Powered by")
whoop-puck-white.svg               WHOOP Puck, white (card tile on black; min width 30px)
  same zip ("Logo/Puck/WHOOP Puck White.svg"), same guideline (the Puck is the icon for app/mobile icons and small scale)

Not here on purpose:
  Oura: its logo is only in Oura's brand portal (https://ouraring.bynder.com/share/FAE07896-FC86-47E4-8F3D38865E57E1FD/) and the
  API Brand Guidelines PDF (https://static.ouraring.com/pdfs/Oura_BrandGuidelines_v1.pdf, which the API agreement points to), with no
  public download link. Oura stays text-only until someone downloads the white wordmark from the portal: save it as brand/oura-white.svg,
  then add "oura" to BRAND_MARK and worksWith() in index.html.
  Apple Health: "Works with Apple Health" and the Health icon are licensed to HealthKit apps only; Mileset uses an iPhone Shortcut, so no Apple logo.
  Polar, Suunto, Wahoo (built, waiting on keys): no logo until they are live. COROS and Zwift (only via Strava): no logo.
