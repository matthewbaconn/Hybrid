# Build 13 preview list

Matthew, Dec 23, 2026: new Build 13 features stay off for members, on the web and in the beta, until Apple approves Build 13.
Bug fixes don't wait; they ship as usual.

One list holds all of them: `api/build13.mjs`. While a feature is on it, two accounts have it: Apple's review account
(`not_members` rows with `why = 'review'`) and Matthew's own (so he can try it on TestFlight). Everyone else has nothing.
The list only reads `not_members`. **Never add an account to `not_members` to give it a feature**: that table decides who
counts as a member.

## Put a feature on the list
1. Add its short name to `BUILD13` in `api/build13.mjs`.
2. On the server, before anything it does: `if (!(await B13.ok(env, user.id, "name"))) throw new HttpError(404, "Not found.");`
   Code outside `api/worker.js` gets `B13` passed in (see `b13` in `api/community.mjs`). A name that isn't on the list throws.
3. In the app, draw it only when `me.features.name` is true (`/api/me` sends every name). A feature that lives only in the
   app needs just this step and step 1.
4. No What's new entry while it's held.
5. If it does something in the background or for other people's screens, check there too, not only on its own button.
6. Test both sides: `--var BUILD13_OPEN:name` for on, no variable for held (`tests/auto_share.mjs` does both).
7. Add it to the table below and name it in Apple's review notes.

## Apple's review notes for Build 13 must name every held feature
Apple doesn't allow hidden features. `docs/review-notes.md` must say, for each row below: what it is, where to find it, that the
review account has it now, and that every member gets it when Build 13 is released. The server half has to be live (merged,
still held) before Build 13 is submitted, or the reviewer won't see it.

| Name | Feature | Where the reviewer finds it | In the review notes |
| --- | --- | --- | --- |
| `autoshare` | Share workouts automatically (#852) | Activities > Friends, and your own profile | Yes |
| `raceplan` | Race day plan: a pace for every mile, fuel and race morning | Today > the race name at the top > Race day plan | Yes |
| `nextmeal` | The next meal's size, from what was already eaten | Food, at the bottom of today's calories | Yes |
| `weekreview` | The week in review: what went well, one thing to work on, the week ahead | Today, Sunday evening to Wednesday, after a full week on a plan (if a workout was missed yesterday, More for you) | Yes |
| `effort` | VO2 max estimate, and effort out of 10 on every workout | Progress > More detail > Easy and hard time, and any workout in Activities | Yes |
| `simple` | Simpler screens: Today, Progress, Log a workout, Plan, paces for new runners, "I'm not running yet" at sign-up | Every tab. The sign-up button shows only once the name is open to everyone (nobody is signed in there) | Yes |
| `classes` | Classes: the plan counts a class you go to every week (#858) | Plan > Adjust plan > Classes | Yes |
| `weekswap` | Swap two weeks of a plan | Plan > Adjust plan > Swap two weeks | Yes |
| `dragday` | Drag a day to another day of the week | Plan: press and hold a day, then move your finger | Yes |

## Release, once Apple approves Build 13
Set `BUILD13_OPEN = "all"` in `api/wrangler.toml` (or names, comma-separated, to open some), and add the What's new entries in
the same pull request. Missing or empty means held. Later, take the names and checks out.

## Until #852 is merged
The list lives on its branch, `claude/project-thread-sf9se1`. Another Build 13 branch that needs it takes that branch's
`api/build13.mjs`, the `B13` lines in `api/worker.js` and `BUILD13_OPEN` in `api/wrangler.toml` unchanged, and adds its own name.
