// Check a PR title and body against the ship gate's format rules BEFORE opening it (CLAUDE.md, "Public changes" and "Bug fixes go live on their own").
// Vesper keeps a PR off Matthew's Approvals list, and the gate keeps a fix from shipping, when these are wrong; this is the same check, run locally.
//   node tools/pr_body_check.mjs --title "Fix: ..." --branch claude/fix-x body.md
//   node tools/pr_body_check.mjs --pr 514          (reads the open PR with gh api; edit only the body to fix it)
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";

export function sentences(t){
  const s = String(t).replace(/`[^`]*`/g, "x").replace(/\b(e\.g|i\.e|vs|etc)\./gi, "$1").replace(/\s+/g, " ").trim();
  return s ? s.split(/(?<=[.!?])\s+(?=[A-Z"'(<])/).filter(x => /\w/.test(x)) : [];
}
export function section(body, name){
  const m = new RegExp("^##\\s+" + name + "\\s*$", "im").exec(body); if (!m) return null;
  const rest = body.slice(m.index + m[0].length), n = /^##\s+/m.exec(rest);
  return (n ? rest.slice(0, n.index) : rest).trim();
}
export function check({title = "", branch = "", body = ""}){
  const out = [], sec = section(body, "For Matthew"), hold = /^\s*NEEDS MATTHEW/i.test(title) || /^\s*NEEDS MATTHEW/i.test(body);
  if (sec == null) out.push("The body needs a section headed exactly '## For Matthew'.");
  else {
    const n = sentences(sec).length;
    if (n < 2 || n > 4) out.push("'## For Matthew' has " + n + " sentences; it needs 2 to 4. Keep quotes, 'Matthew asked' and 'Broken behavior' lines in a separate section.");
    if (/\bundo\b/i.test(sec) === false && !hold) out.push("'## For Matthew' should say how to undo it (say undo <n>, or Rollback in HQ).");
  }
  const fix = /^\s*Fix:/i.test(title);
  if (fix){
    if (!/^claude\/fix-/.test(branch)) out.push("A fix goes on a branch named claude/fix-<name>.");
    if (hold) out.push("A bug fix is not 'NEEDS MATTHEW'.");
    const asked = /Matthew asked:\s*"[^"]{3,}"/.test(body), broken = /Broken behavior:\s*(.{20,})/.exec(body);
    if (!asked && !broken) out.push("A fix needs either: Matthew asked: \"<his words>\"  or  Broken behavior: <what was broken and how it was confirmed>.");
    if (!asked && broken && /new layout|redesign|feature/i.test(broken[1])) out.push("Broken behavior must not use feature or design words (new layout, redesign, feature).");
    if (/NEW_ID|NEWS\b|PREVIEW/.test(body) && /\+.*\b(NEW_ID|NEWS)\b/.test(body)) out.push("A fix touches no NEW_ID / NEWS / PREVIEW line.");
  } else if (/^claude\/fix-/.test(branch)) out.push("A claude/fix- branch should be titled 'Fix: ...'.");
  if (!/^claude\//.test(branch) && branch) out.push("Branch must start with claude/.");
  return out;
}
if (import.meta.url === "file://" + process.argv[1]){
  const a = process.argv.slice(2), get = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : ""; };
  let title = get("--title"), branch = get("--branch"), body = "";
  if (get("--pr")){
    const j = JSON.parse(execFileSync("gh", ["api", "repos/matthewbaconn/hybrid/pulls/" + get("--pr")], {encoding: "utf8"}));
    title = j.title; branch = j.head.ref; body = j.body || "";
  } else { const f = a.filter((x, i) => !x.startsWith("--") && !a[i - 1]?.startsWith("--")).pop(); if (f) body = readFileSync(f, "utf8"); }
  const bad = check({title, branch, body});
  console.log(bad.length ? bad.map(x => "FAIL " + x).join("\n") : "ok   PR format matches the gate's rules");
  process.exit(bad.length ? 1 : 0);
}
