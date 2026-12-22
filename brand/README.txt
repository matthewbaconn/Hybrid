Official partner logos shown in the app and on the website (Dec 5, 2026). Only integrations that are LIVE get a logo (Strava, Garmin, WHOOP, Oura, Wahoo, Apple Health).
Logos are footnotes: the Works-with row, the 56px card tile. Workout sources are plain text ("Thursday · Garmin"),
which Garmin accepts ("Garmin [device model]", or just "Garmin"): https://developer.garmin.com/downloads/brand/Garmin-Developer-API-Brand-Guidelines.pdf, "Title-level or primary displays" and "Secondary screens".
Strava: every tap that opens Strava's sign-in is Strava's own "Connect with Strava" button, in the small sheet a row's Connect opens (Dec 21, 2026, for Strava's app review; it was
left out Dec 5 to 21). Its guideline 1.1 (https://developers.strava.com/guidelines/, revised Sep 29 2025)
reads "All apps that choose to use the Connect with Strava button for OAuth must link to https://www.strava.com/oauth/authorize ..." or
to https://www.strava.com/oauth/mobile/authorize (the server sends the second one). "Compatible with Strava" stays in the Works-with rows.
Every file below is the company's own file, unmodified (the Apple Health icon is only scaled down). Never redraw, recolor or trace one.
index.html: BRAND_LOGOS (card tiles) and worksWith() use these; tests/brand.mjs checks them.

strava-connect.svg                 "Connect with Strava" button, orange, 237x48 (the Connect Strava sheet from Settings, Log a workout and set-up, and the Apple Watch steps; only where a tap opens Strava's sign-in)
  https://developers.strava.com/downloads/1.1-Connect-with-Strava-Buttons.zip  (the orange SVG; unchanged, the same file the app shipped Dec 3 to 5)
  Guideline: https://developers.strava.com/guidelines/ 1.1 (48px high at 1x, never modified, recolored or animated)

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
garmin-connect-tile-480.png        Garmin Connect app tile, 480px (Dec 21, replaces our scaled-down copy), unchanged
  https://developer.garmin.com/brand-guidelines/connect/  (gc-app-tile_480.png, one of the page's own tile files)
  Guideline: same page and https://developer.garmin.com/brand-guidelines/api-brand-guidelines/ "Authenticating applications" (full name "Garmin Connect" with
  the tile). "Minimum height 88px": 88px in the brand's sheet. In the list it is 56 points, which is 112 or 168 real pixels on an iPhone; the page gives no
  separate size for lists. "By downloading any files from this page, you agree to the Garmin Confidentiality Agreement & Terms of Use."

whoop-wordmark-white.svg           WHOOP wordmark, white (Works-with row; min width 100px)
  https://developer.whoop.com/assets/files/WHOOP%20-%20Logos-771dd7bce35d93f93653f2ae3225916a.zip  ("Logo/Wordmark/WHOOP Logo White.svg"),
  from https://developer.whoop.com/docs/developing/design-guidelines
  Guideline: WHOOP Brand & Design Guidelines PDF linked there (use white or black only, 100px min width, keep clear space, say "Data by"/"Imported from"/"Powered by")
whoop-puck-white.svg               WHOOP Puck, white (card tile, dark theme; 36px, over the 30px minimum)
  same zip ("Logo/Puck/WHOOP Puck White.svg"), same guideline (the Puck is the icon for app/mobile icons and small scale)
whoop-puck-black.svg               WHOOP Puck, black (card tile, light theme; Dec 7, so no black square shows round the white Puck on a light card)
  https://developer.whoop.com/assets/files/WHOOP%20-%20Logos-771dd7bce35d93f93653f2ae3225916a.zip  ("Logo/Puck/WHOOP Puck Black.svg", unchanged)

compatible-strava-stack-white.svg  "Compatible with Strava", stacked, white (Strava's tile in Devices and apps and onboarding, whole, on black)
  https://developers.strava.com/downloads/1.2-Strava-API-Logos.zip  (api_logo_cptblWith_strava_stack_white.svg, unchanged)
  Guideline: https://developers.strava.com/guidelines/ ("Never modify, alter or animate Strava logos"; no part of one as our own app's icon). No minimum size is given.

apple-health-icon.png              Apple's Health icon, 1920px scaled to 288px, unmasked (Devices and apps, onboarding)
  https://developer.apple.com/design/resources/  (Icon-Apple-Health.dmg, "Icon-Apple-Health@2x.png")
  Guideline: https://developer.apple.com/design/human-interface-guidelines/healthkit (allowed in a list of health apps, name beside it; no mask, border or
  effect, not placed on another graphic, no smaller than the other icons; clear space a tenth of its height). The icon is white,
  so in Light the cards it sits on are cream instead of white.

oura-white.svg                     Oura wordmark (ŌURA), white (Works-with row in the app; 16-17px high = 51-54px wide, over Oura's 50px digital minimum)
  https://ouraring.bynder.com/share/FAE07896-FC86-47E4-8F3D38865E57E1FD/  (Oura's public "External Oura Brand Assets" collection,
  "Oura_Logo_White", Original SVG, downloaded Dec 7, 2026, byte-for-byte unchanged)
  Guideline: https://static.ouraring.com/pdfs/Oura_BrandGuidelines_v1.pdf (the API Brand Guidelines: white logo on dark backgrounds,
  never recolor, stretch, outline, add effects or add elements; keep clear space round the wordmark; minimum 50px wide on screen)
oura-logomark-white.png            Oura logomark (the Ō), white, transparent (card tile on Oura Black #151619, with padding as clear space)
  https://ouraring.bynder.com/share/FAE07896-FC86-47E4-8F3D38865E57E1FD/  ("Logomark-oura-white@2x", Original PNG 789x959, unchanged), same guideline

wahoo-white-on-black.jpg           Wahoo wordmark, white on its own black field (card tile, dark theme; whole file, uncropped)
  https://wahoo.widencollective.com/portals/tzof9c0s/WahooFitnessMediaKit  ("Wahoo Logos": "Wahoo White On Black RGB Logo.jpg", unchanged;
  Matthew downloaded the kit and accepted its Digital Asset Library terms himself on Dec 7, 2026)
  Rules: those terms (assets "must be used in full", never "cropped, altered, manipulated, added to, or deformed") and the Wahoo API
  Agreement, https://www.wahoofitness.com/wahoo-api-agreement "Attribution and Publicity" (use "the links and logos Wahoo gives to you
  and in the format set out in Wahoo's Media Kit"; "you must not use Wahoo Data or Wahoo Marks in any advertisements without Wahoo's
  express written consent"). So: the Wahoo card tile only, never the Connects-to row, the website or ads. No size or clear-space rules
  are published; the files' own margins are kept. Wahoo was asked in writing on Dec 7 (wahooapi@wahoofitness.com); follow any reply.
wahoo-black.png                    Wahoo wordmark, black on transparent (card tile, light theme; whole file, uncropped)
  https://wahoo.widencollective.com/portals/tzof9c0s/WahooFitnessMediaKit  ("WahooOnly_BlackOnWhite_TransBkgd_Logo.png", unchanged), same rules

Not here on purpose:
  Apple Health: works-with-apple-health.svg is Apple's "Works with Apple Health" badge, the on-screen English file
    (SVG_onscreen/ENGLISH/Apple_Health_badge_US-UK_blk_sRGB.svg) from https://developer.apple.com/licensing-trademarks/works-with-apple-health/,
    unchanged. Matthew accepted Apple's Developer Artwork License Agreement for it on Dec 15, 2026 (Mileset uses HealthKit in the
    iPhone app). Rules: resize only; 30px minimum height on screen; clear space a quarter of its height; smaller than the headline;
    one badge; never on social media.
    In Devices and apps the Health icon is used instead (Dec 21).
  A letter in our own font on the same black tile, never a drawing of the brand's mark, until the company says yes (rules read Dec 21, 2026;
  COROS, Zwift and Suunto were asked by email that day). When a yes comes: add the file here and its line in BRAND_LOGOS (index.html).
  COROS: https://coros.com/terms section 6, no use of its marks without prior written consent.
  Polar: https://www.polar.com/en/legal/polar-api-agreement 7.3 and 7.4, naming Polar is fine, its logo follows Polar's brand
    guidelines or written consent; those guidelines have not been read yet.
  Zwift: its 2022 logo guide (https://news.zwift.com/en-WW/assets/240366/) ties partner use to Zwift's approval; ask brand@zwift.com.
  Suunto: https://brand.suunto.com/ offers its logo (never altered, clear space the height of the O) but says nothing about partner apps.

