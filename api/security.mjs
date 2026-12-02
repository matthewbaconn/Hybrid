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
export function pageHeaders(h){ for (const [k, v] of Object.entries(PAGE_HEADERS)) h.set(k, v); return h; }

/* Rate-limit keys for sign-in. The IP key (10 a minute) stops one machine; the account key stops many machines
   guessing ONE member's password (10 tries a minute per account, per Cloudflare location). The email is hashed so
   the limiter never holds an address. */
export async function accountKey(kind, email){
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("mileset-limit-v1:" + String(email || "").trim().toLowerCase()));
  return kind + ":" + [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}
