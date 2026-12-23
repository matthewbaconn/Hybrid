#!/usr/bin/env python3
"""Leave Strava's data out of the encrypted backup (Dec 21, 2026; .github/workflows/d1-backup.yml).

Strava's API Policy 6.2 allows keeping Strava data for 7 days and the backups are kept for 30, so the dump loses, before
it is encrypted: workouts that came from Strava, the coach notes on them, and the Strava links (a restored copy asks
those members to connect Strava again; their workouts are then read again from Strava). Everything else stays as it is,
statement for statement. What members typed (strava_own) is theirs and stays.

  python3 tools/backup_strip.py in.sql out.sql      prints counts only, never a row

Undo: remove the "strip" step from d1-backup.yml and the nightly dump is whole again; older dumps are never rewritten.
"""
import re, sqlite3, sys

INS = re.compile(r'\s*INSERT INTO ["\']?([A-Za-z0-9_]+)["\']?')


def statements(text):
    buf = ""
    for line in text.splitlines(keepends=True):
        buf += line
        if sqlite3.complete_statement(buf):
            yield buf
            buf = ""
    if buf.strip():
        yield buf


def strip(text):
    full = sqlite3.connect(":memory:")
    full.executescript(text)
    left = full.execute
    want = {"activities": left("SELECT COUNT(*) FROM activities WHERE source = 'strava'").fetchone()[0],
            "reviews": left("SELECT COUNT(*) FROM reviews WHERE activity_id IN (SELECT id FROM activities WHERE source = 'strava')").fetchone()[0],
            "strava_links": left("SELECT COUNT(*) FROM strava_links").fetchone()[0]}
    total = {t: left(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in want}
    ids = {r[0] for r in left("SELECT id FROM activities WHERE source = 'strava'")}
    # one empty copy of each table: a row's own INSERT is run there to read its columns, whatever their order or quoting
    scratch = sqlite3.connect(":memory:", isolation_level=None)
    for t in want:
        scratch.execute(left("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", (t,)).fetchone()[0])
    out, gone = [], dict.fromkeys(want, 0)
    for s in statements(text):
        m = INS.match(s)
        t = m.group(1) if m else ""
        if t in want:
            scratch.execute(f"DELETE FROM {t}")
            scratch.executescript(s)
            if t == "activities":
                hit = [src == "strava" for (src,) in scratch.execute("SELECT source FROM activities")]
            elif t == "reviews":
                hit = [a in ids for (a,) in scratch.execute("SELECT activity_id FROM reviews")]
            else:
                hit = [True for _ in scratch.execute("SELECT 1 FROM strava_links")]
            if hit and all(hit):
                gone[t] += len(hit)
                continue
            if any(hit):
                raise SystemExit(f"::error::a statement mixes Strava and other rows in {t}; nothing was written")
        out.append(s)
    text2 = "".join(out)
    # prove it: the stripped dump restores, has no Strava row left, and lost nothing else
    chk = sqlite3.connect(":memory:")
    chk.executescript(text2)
    n = lambda q: chk.execute(q).fetchone()[0]
    ok = gone == want and n("SELECT COUNT(*) FROM activities WHERE source = 'strava'") == 0 and n("SELECT COUNT(*) FROM strava_links") == 0
    ok = ok and all(n(f"SELECT COUNT(*) FROM {t}") == total[t] - want[t] for t in want)
    tables = [r[0] for r in left("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%'")]
    ok = ok and all(n(f'SELECT COUNT(*) FROM "{t}"') == left(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0] for t in tables if t not in want)
    if not ok:
        raise SystemExit("::error::the dump without Strava rows doesn't add up; nothing was written")
    return text2, gone


if __name__ == "__main__":
    body, gone = strip(open(sys.argv[1], encoding="utf-8", newline="").read())
    with open(sys.argv[2], "w", encoding="utf-8", newline="") as f:
        f.write(body)
    print("left out of the backup: " + ", ".join(f"{n} {t}" for t, n in gone.items()) + " (Strava, policy 6.2)")
