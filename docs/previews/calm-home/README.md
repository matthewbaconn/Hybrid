# Calm homepage previews (not live)

Four looks for a calmer milesetapp.com: one header (How it works, Ambassadors, Get the app, plus a sign-up button), each
tab its own short page (hash routes, one page at a time), two paths only (sign up or get the iPhone app), and no
comparison pages in the menu or on the homepage (those pages are untouched).

- `look-1.html` Stage, `look-2.html` Split, `look-3.html` Rail, `look-4.html` Index. Open one in a browser; pages are `#/`, `#/how`, `#/ambassadors`, `#/app`.
- `shots/look-<n>-<page>-<iphone|desktop>.png`: iPhone width (390) and desktop (1440), every look and page.
- `build.mjs` writes the four files from `home/index.html`'s fonts and real app screenshots; `shoot.mjs` takes the pictures.
- Preview only: nothing under `home/` changed, no merge.

## Look 1 variations (same Stage direction)
`look-1a.html` Quiet (lighter type, more air, screens crossfade, apps as one line), `look-1b.html` Tilt (big type, pill switch with a sliding marker, phone follows the pointer, apps as chips), `look-1c.html` Deck (screens stacked like a deck, page dots, apps grid with what each brings), `look-1d.html` Pulse (screens change on their own every 6 s until touched, progress line under the tab, apps with an underline sweep). Screenshots in `shots/look-1<a-d>-...`. Run `LOOKS=1a,1b,1c,1d node shoot.mjs` to retake them.
