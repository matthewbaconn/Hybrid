# SEO plan for the new site (preview only, nothing live)

**What was built in `static/`:** one real HTML file per address, each with only that page's content, real links, an indexable head
(`robots: index, follow`), its own title, description, canonical, Open Graph and Twitter tags, and the live site's JSON-LD
(Organization, WebSite, WebPage, SoftwareApplication, FAQPage). `look-5.html` is still the click-through preview (noindex).

| Page | Address | Notes |
|---|---|---|
| Home | `/` | Same title, description and canonical as today's homepage. |
| How it works | `/how-it-works` | new |
| What's new | `/whats-new` | new, refreshed every Friday from `whats-new.json` |
| Founder | `/founder` | new |
| Get the app | `/get-the-app` | new, carries the 5 real FAQ answers (matches the FAQPage markup) |
| Ambassadors | `/ambassadors` | **already exists live and holds the application form.** Keep the current page; link the new tab to it. |

**Why real addresses:** the click-through preview switches pages with `#/how` style links. Search engines ignore the part after `#`,
so only the home page would ever be indexed. The `static/` files fix that.

**Keep what ranks today (do not change):** every current address stays: `/fueling-calculator`, `/calorie-calculator-for-runners`,
`/carb-loading-calculator`, `/race-pace-calculator`, `/hyrox-pace-calculator`, `/training-load-check`, the plan and guide pages,
`/privacy.html`, `/terms`, `/support`. All 16 were checked and return 200 today. They are linked from the footer on every page
(a visible "Free tools" row plus a "Training plans and guides" list), so they keep internal links.

**Before go-live:** copy `static/` pages over `home/` (the home page replaces `home/index.html`, keep its 404/robots/sitemap files), add
`sitemap-additions.xml` entries to `sitemap.xml`, copy the media files (`hero-marathon*.mp4`, `hero-poster.webp`, `app-loop.webm`,
`app-loop-poster.webp`, the four `new-*.webp`, `founder.jpg`), add a 301 for nothing (no address is removed), submit the sitemap in
Search Console, and re-check titles. Replace the redesigned FAQ text only if the live FAQ changes (it must match the markup).

**Already done in the preview:** one h1 per page and ordered h2s, alt text on every image, decorative video hidden from screen readers,
internal links in the footer on every page, per-button `src` tags, poster image + lazy video for speed, `llms.txt` untouched.
