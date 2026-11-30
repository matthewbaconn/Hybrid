# Partner Founding pages

Every partner run club or gym gets its own Founding page on the website, built from one template, with its own
tagged link. Sign-ups through it are stored under that tag, and HQ shows them per partner.

| Piece | Where |
|---|---|
| The partner list | `home/founding/partners.json` |
| The one template | `tools/partner-page.template.html` |
| The script | `tools/partner-pages.mjs` (`add`, `build`, `list`, `check`) |
| A partner's page | `https://milesetapp.com/founding/<slug>` (file `home/founding/<slug>.html`, generated) |
| A partner's tag | `club_<slug>` or `gym_<slug>`, carried as `?src=` on every app link on its page |
| The numbers | HQ > Growth & Money > **Partner clubs and gyms**: signed up, trained, trained rate. Raw counts are in `/api/hq-state` `sources["club_<slug>"]` |

## Adding a partner (outreach)

Only once the club or gym has said yes: the page says the partner shares Mileset with its members.

```
node tools/partner-pages.mjs add --kind club --name "Treasure Coast Running" --city "Vero Beach, FL" --agreed 2026-11-29
```

`--kind` is `club` or `gym`; `--agreed` is the day they said yes; `--slug` and `--city` are optional. It prints the
links to hand the partner:

- **Share link** (post this in the club's group or chat): `https://milesetapp.com/founding/<slug>?src=club_<slug>`
- **Direct app link** (for a QR code or a bio): `https://app.milesetapp.com/?src=club_<slug>`

Then open a `claude/partner-<slug>` pull request with `home/founding/partners.json` and the new page. It only changes the
website, so the hourly ship gate merges it with no SHIP IT, and the page is live a few minutes after that.

Names only: never a person's email or phone in the data file (the repo is public). The script refuses markup, email
addresses and phone numbers in a name.

## Changing the page

Edit `tools/partner-page.template.html` (or the kind-specific first card in `tools/partner-pages.mjs`), then run
`node tools/partner-pages.mjs build` and commit every regenerated page. Every line on the page must be true of Mileset
today. `node tests/partner_pages.mjs` checks the pages, the tags and HQ's partner table.

The page reuses the live Founding 100 countdown (`/api/founding`, the same `#fspots` card as the home page) and the
site's first-touch source script (tests/src_persist.mjs), so a visitor who first arrived from another tagged link keeps
that first tag.
