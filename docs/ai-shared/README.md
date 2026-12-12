# For AI assistants working on this repo (Claude + ChatGPT)

Claude is the primary assistant for Mileset. ChatGPT is a backup that works only on tasks explicitly handed to it.
This repo is **public**: no secrets, keys, member names, emails or member data ever go in it.

## Code and architecture: read these (they're the source of truth)
- [`CLAUDE.md`](../../CLAUDE.md): what Mileset is, the stack ("Stack and where things live"), hard rules, how releases work.
- [`HQ_CONTEXT.md`](../../HQ_CONTEXT.md): how the owner's HQ command center fits together.
- [`IOS-README.md`](../../IOS-README.md): the iPhone app (Capacitor) and how it's built.
- [`docs/feature-audit.md`](../feature-audit.md): every feature, and what devices connect.
- [`docs/BRANCH-PROTECTION.md`](../BRANCH-PROTECTION.md): why `main` only changes through tested pull requests.

Quick map: `index.html` is the whole app (search it, never read it whole), `plan.js` holds plan and calorie logic,
`api/worker.js` is the Cloudflare Worker API with a D1 database (`api/migrations/`, add-only), `home/` is the website,
`hq/` is HQ, `tests/` holds the checks. Merging to `main` deploys.

## Pull requests from ChatGPT
- Never push to `main`. Use a branch named `claude/chatgpt-<short-name>` (the ship gate only tests `claude/` branches).
- Title starts with `ChatGPT:`.
- Body has a `## For Matthew` section of 2 to 4 plain sentences that says how to undo it. Check it first:
  `node tools/pr_body_check.mjs --title "ChatGPT: ..." --branch claude/chatgpt-x body.md`.
- After any app change, bump `APP_VERSION` in `index.html` and `CACHE` in `sw.js`.
- Tests and the ship gate decide what merges. Don't merge it yourself and don't edit workflows, `CODEOWNERS` or tests
  to get a green check.

## Everything else
Business plans, active tasks, the claim board and handoff log are in the owner's private repo
(matthewbaconn/vesper-relay, `docs/ai-shared/`). Claim a task there before starting it.
