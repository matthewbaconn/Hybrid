// Microsoft Clarity (Dec 1, 2026, Matthew: "Add Clarity"): free session recordings and heatmaps on the public website,
// to see why visits to milesetapp.com don't turn into sign-ups. Website only, never the app (app.milesetapp.com).
// - The project ID comes from the CLARITY_ID var in api/wrangler.toml. Empty or anything that isn't a plain Clarity ID
//   means OFF: no tag at all, so this is safe to deploy before the ID exists.
// - Our own browsers never get the tag: the ms_own cookie set by ?count=off (#175) keeps Matthew's, Stark's and Claude's
//   visits out of the recordings the same way it keeps them out of the visit counts.
// - The tag is added by the Worker as the page passes through, so the website files themselves don't change.
import {siteKind} from "./domains.mjs";

const ID_RE = /^[a-z0-9]{6,20}$/;   // Clarity project IDs are short lowercase letters and digits

/** The Clarity ID from the Worker's settings, or "" when it's unset or doesn't look like a real ID. */
export function clarityId(env){
  const id = String((env && env.CLARITY_ID) || "").trim().toLowerCase();
  return ID_RE.test(id) ? id : "";
}

/** The <script> to add to this page, or "" when it shouldn't get one. */
export function clarityTag({id, host, method, status, contentType, own}){
  if (!id || !ID_RE.test(id)) return "";                 // off until the ID is set
  if (siteKind(host) !== "site") return "";              // the public website only, never the app
  if (own) return "";                                    // the team's own browsers (ms_own cookie) are never recorded
  if (method !== "GET" || status !== 200 || !/text\/html/i.test(contentType || "")) return "";
  return '<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};' +
    't=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];' +
    'y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","' + id + '");</script>';
}

/** The page with the tag added just before </head> (once), or unchanged when there's no tag or no </head>. */
export function addClarity(html, tag){
  if (!tag) return html;
  const i = html.search(/<\/head\s*>/i);
  return i < 0 ? html : html.slice(0, i) + tag + html.slice(i);
}
