# Calm homepage previews (not live)

Four looks for a calmer milesetapp.com: one header (How it works, Ambassadors, Get the app, plus a sign-up button), each
tab its own short page (hash routes, one page at a time), two paths only (sign up or get the iPhone app), and no
comparison pages in the menu or on the homepage (those pages are untouched).

- `look-1.html` Stage, `look-2.html` Split, `look-3.html` Rail, `look-4.html` Index. Open one in a browser; pages are `#/`, `#/how`, `#/ambassadors`, `#/app`.
- `shots/look-<n>-<page>-<iphone|desktop>.png`: iPhone width (390) and desktop (1440), every look and page.
- `build.mjs` writes the four files from `home/index.html`'s fonts and real app screenshots; `shoot.mjs` takes the pictures.
- Preview only: nothing under `home/` changed, no merge.
