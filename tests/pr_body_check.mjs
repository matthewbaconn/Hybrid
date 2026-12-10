// The PR format checker agrees with the gate's rules (tools/pr_body_check.mjs).
import {check, sentences} from "../tools/pr_body_check.mjs";
let bad = 0; const t = (ok, n) => { console.log((ok ? "ok   " : "FAIL ") + n); if (!ok) bad++; };
const good = "## For Matthew\nOne change. It shows on Today. Members see a card. To undo it, say undo 9.\n\n## Why\nx";
t(sentences("A. B. C.").length === 3 && sentences("Use `a.b` here. Done.").length === 2, "sentence counter");
t(!check({title: "Add card", branch: "claude/card", body: good}).length, "a 4-sentence For Matthew passes");
t(check({title: "Add card", branch: "claude/card", body: good.replace("It shows", "Look at: Today. It shows")}).some(x => /5 sentences/.test(x)), "5 sentences fail (the #514 and #516 problem)");
t(check({title: "Add card", branch: "claude/card", body: "no section"}).length === 1, "missing section fails");
t(check({title: "Fix: x", branch: "claude/fix-x", body: good}).some(x => /Broken behavior/.test(x)), "a fix without Matthew asked / Broken behavior fails");
t(!check({title: "Fix: x", branch: "claude/fix-x", body: good + "\nBroken behavior: lift sessions returned nothing, confirmed by listing session types."}).length, "a fix with Broken behavior passes");
t(check({title: "Fix: x", branch: "claude/x", body: good + '\nMatthew asked: "fix it"'}).some(x => /claude\/fix-/.test(x)), "a fix off a claude/fix- branch fails");
export default bad;
