// Security headers and sign-in throttles (Dec 1, 2026 security review; Matthew: "Is my app and everything protected
// from people trying to hack it?"). Pure helpers so tests/security.mjs can check them with plain node.

/* Headers every website and app page gets from the Worker (site() in worker.js).
   - Strict-Transport-Security: a browser that has visited once only ever talks to us over HTTPS, so nobody on cafe
     Wi-Fi can downgrade the next visit to plain HTTP. One year, these hosts only (no subdomain or preload pledge).
   - Content-Security-Policy: no other site may frame us (as before), no plug-ins (<object>/<embed>), and a page can't
     be re-pointed at another site's scripts with a <base> tag. Scripts, styles and images are not restricted here: the
     app and site use inline scripts and the site loads Clarity, so a script list would break pages.
   - Permissions-Policy: the microphone, payments and USB are switched off; nothing in Mileset uses them. Location and
     the camera stay available to our own pages (run tracking, weather, food and barcode photos). */
export const PAGE_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "microphone=(), payment=(), usb=()"
};
/* Embeddable pages (Dec 6): only /embed/<name> on the public website may be framed by other sites (the HYROX pace
   calculator iframe). Same headers as every page except no X-Frame-Options and frame-ancestors * . The path is matched
   strictly: lowercase letters, digits and hyphens, one segment, optional trailing slash. Nothing else (no /embed, no
   /embed/a/b, no dots, no encoded slashes, no upper case) ever gets framing. */
export const EMBED_HEADERS = {...PAGE_HEADERS, "Content-Security-Policy": "frame-ancestors *; object-src 'none'; base-uri 'self'"};
delete EMBED_HEADERS["X-Frame-Options"];
export function isEmbedPath(pathname){ return /^\/embed\/[a-z0-9-]+\/?$/.test(String(pathname || "")); }
/* opts.embed: true only when the caller has checked isEmbedPath AND that the host is the public website (not app., not hq). */
export function pageHeaders(h, opts){
  if (opts && opts.embed === true){ h.delete("X-Frame-Options"); h.delete("Set-Cookie"); for (const [k, v] of Object.entries(EMBED_HEADERS)) h.set(k, v); return h; }
  for (const [k, v] of Object.entries(PAGE_HEADERS)) h.set(k, v); return h;
}

/* Rate-limit keys for sign-in. The IP key (10 a minute) stops one machine; the account key stops many machines
   guessing ONE member's password (10 tries a minute per account, per Cloudflare location). The email is hashed so
   the limiter never holds an address. */
export async function accountKey(kind, email){
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("mileset-limit-v1:" + String(email || "").trim().toLowerCase()));
  return kind + ":" + [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}
