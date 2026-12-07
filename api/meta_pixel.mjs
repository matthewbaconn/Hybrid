// Meta Pixel (Dec 7, 2026, Matthew: "add the Meta Pixel to milesetapp.com so our ads can optimize for sign-ups").
// The Worker adds the standard base code (init + one PageView) to the public website's pages as they pass through, the
// same way Clarity is added (api/clarity.mjs), so the website files themselves don't change. The app adds its own copy
// for signed-out visitors only and fires CompleteRegistration once after the server confirms a new account (index.html,
// grep "Meta Pixel"). Tested by tests/meta_pixel.mjs.
// - No personal data: init gets the pixel ID only (no email, name, phone or member ID), and automatic configuration is
//   switched off before init (fbq('set','autoConfig',false,id)) so the pixel doesn't read buttons or form fields.
//   fbq.disableConfigLoading stops the script fetching the dataset's remote settings, which is what switches on automatic
//   advanced matching (hashing what a visitor types into forms, seen in testing as signals/pdl/query calls while an email
//   was typed into the sign-up form), automatic events and other plug-ins. Advanced matching is off in Events Manager too.
// - One PageView per page load: fbq.disablePushState stops the pixel firing extra PageViews on history changes.
// - Async and once: the script tag is async and the stub returns early if fbq already exists.
// - The ID comes from META_PIXEL_ID in api/wrangler.toml. Empty or anything that isn't all digits means OFF: no tag.
// - Our own browsers (the ms_own cookie from ?me=1 / ?count=off) and /embed/ pages never get it.
// - Privacy (Dec 7, Matthew: "do what you think is best"): no pixel for visitors in the EU/EEA, the UK or Switzerland, whose
//   laws need consent first (we have no consent banner), and none for browsers sending Global Privacy Control. The Worker
//   checks the visitor's country (Cloudflare), and the code itself checks GPC and a European time zone (the app has no
//   country, so it uses the same time-zone check: PX_SKIP_JS, kept in step with index.html px).
import {siteKind} from "./domains.mjs";

const ID_RE = /^[0-9]{10,20}$/;   // Meta pixel / dataset IDs are long all-digit numbers
/** EU/EEA, UK, Switzerland and the Crown dependencies: no pixel (consent would be needed first). */
export const PX_SKIP_COUNTRIES = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH GG JE IM GI".split(" "));
/** Browser-side check, true = don't load: Global Privacy Control on, or a European time zone (Iceland, Canaries, Madeira,
 *  Azores, Faroes and Svalbard included). Over-blocks a little (e.g. Europe/Istanbul), never under-blocks the EU. */
export const PX_SKIP_JS = "navigator.globalPrivacyControl||/^(Europe\\/|Atlantic\\/(Reykjavik|Canary|Madeira|Azores|Faroe)|Arctic\\/)/.test((Intl.DateTimeFormat().resolvedOptions().timeZone)||'')";

/** The pixel ID from the Worker's settings, or "" when it's unset or doesn't look like a real ID. */
export function pixelId(env){
  const id = String((env && env.META_PIXEL_ID) || "").trim();
  return ID_RE.test(id) ? id : "";
}

/** The base code for this ID: stub + async fbevents.js, auto config off, init with no user data, and optionally one PageView. */
export function pixelBase(id, pageView){
  if (!ID_RE.test(String(id || ""))) return "";
  return "if(!(" + PX_SKIP_JS + ")){!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};" +
    "if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;" +
    "s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');" +
    "fbq.disablePushState=true;fbq.disableConfigLoading=true;fbq('set','autoConfig',false,'" + id + "');fbq('init','" + id + "');" + (pageView ? "fbq('track','PageView');" : "") + "}";
}

/** The <script> to add to this website page, or "" when it shouldn't get one. */
export function pixelTag({id, host, method, status, contentType, own, embed, country}){
  if (!id || !ID_RE.test(id)) return "";                 // off until the ID is set
  if (siteKind(host) !== "site") return "";              // the public website; the app loads its own copy (signed-out only)
  if (own || embed) return "";                           // never our own browsers, never pages framed on other sites
  if (PX_SKIP_COUNTRIES.has(String(country || "").toUpperCase())) return "";   // EU/EEA, UK, Switzerland: no consent banner, so no pixel
  if (method !== "GET" || status !== 200 || !/text\/html/i.test(contentType || "")) return "";
  return "<script>" + pixelBase(id, true) + "</script>";
}
