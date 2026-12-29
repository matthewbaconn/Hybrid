#!/usr/bin/env python3
"""Copy one of the app's databases into a fresh one, prove the copy is exact, and flip the app's switch (Dec 24, 2026).

  python3 tools/db_move.py copy   --src A --dst B            copy A into the empty B and compare; the app's switch isn't touched
  python3 tools/db_move.py move   --src hybrid --dst B       pause the app, copy, compare, switch the app to B. Any trouble: the app
                                                             goes back to A, where nothing has changed
  python3 tools/db_move.py undo   --dst B                    the app uses the first database again (what was saved since is only in B)
  python3 tools/db_move.py state  --dst B                    which one is in use

Why: api/db_move.mjs. Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. This repo's logs are PUBLIC: only table names,
counts, sizes and seconds are printed, never a value. The first database is only ever read; nothing here deletes anything.
Tested by tests/db_move.py."""
import argparse, datetime, json, os, re, shlex, sqlite3, subprocess, sys, tempfile, time, urllib.error, urllib.request

API = os.environ.get("CF_API", "https://api.cloudflare.com/client/v4")
WRANGLER = shlex.split(os.environ.get("WRANGLER", "npx wrangler"))
SETTLE = float(os.environ.get("MOVE_SETTLE", "45"))      # the servers look at the switch every 10 s; requests under way finish
PAUSE = float(os.environ.get("MOVE_PAUSE", "600"))       # the app opens again by itself after this long, whatever happens here
SAFE = 60                                                # never switch over with less than this left of the pause
BIG = 60000                                              # longer values travel on their own (one statement may hold 100 KB)
OURS = "_db_move"
HELD = "_db_move_held"                                   # watch deliveries kept during the pause (api/db_move.mjs): not part of the copy
q = lambda name: '"' + name.replace('"', '""') + '"'


class Stop(Exception):
    pass


def say(*a):
    print(*a, flush=True)


def call(path, body=None, method=None, tries=4):
    """Cloudflare's API. Only for calls that may safely be sent twice."""
    for i in range(tries):
        req = urllib.request.Request(API + "/accounts/" + os.environ["CLOUDFLARE_ACCOUNT_ID"] + "/d1/database" + path,
                                     data=None if body is None else json.dumps(body).encode(), method=method,
                                     headers={"Authorization": "Bearer " + os.environ["CLOUDFLARE_API_TOKEN"], "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                out = json.load(r)
            if out.get("success"):
                return out["result"]
            code = "refused"
        except urllib.error.HTTPError as e:
            code = "HTTP %d" % e.code
            if e.code < 500 and e.code != 429:
                raise Stop("Cloudflare said no: " + code)
        except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError):
            code = "no answer"
        time.sleep(min(2 ** i, 8))
    raise Stop("Cloudflare: " + code)


def find(name):
    ids = [d["uuid"] for d in call("?per_page=100") if d["name"] == name]
    if len(ids) != 1:
        raise Stop(f"there are {len(ids)} databases called {name}")
    return ids[0]


def ask(db, sql, params=()):
    return call(f"/{db}/query", {"sql": sql, "params": list(params)})[0]["results"]


def wrangler(*args):
    """In an empty folder, so it goes by the database's name and never by the app's own settings file."""
    with tempfile.TemporaryDirectory() as d:
        r = subprocess.run(WRANGLER + ["d1", *args], cwd=d, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env={**os.environ, "CI": "1"})
    if r.returncode:
        raise Stop("wrangler d1 " + args[0] + " failed (its words aren't shown here: they can quote a row)")


# ---- the first database, read into a plain SQLite file ----
def restore(sql_file, db_file):
    text = "".join(l for l in open(sql_file, encoding="utf-8", newline="") if not re.match(r"(CREATE TABLE|INSERT INTO) [\"']?_cf_", l))
    db = sqlite3.connect(db_file)
    try:
        db.executescript(text)
    except sqlite3.Error as e:
        raise Stop("the export couldn't be read back: " + type(e).__name__)
    return db


def export(name, folder, tag):
    f = os.path.join(folder, tag + ".sql")
    wrangler("export", name, "--remote", "--output", f)
    if not os.path.exists(f) or not os.path.getsize(f):
        raise Stop("the export is empty")
    return restore(f, os.path.join(folder, tag + ".sqlite"))


def tables(db):
    return [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' "
                                     "AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT IN (?, ?) ORDER BY name", (OURS, HELD))]


def in_order(db):
    """A table after every table it points at, so no row arrives before the member it belongs to."""
    names, out = tables(db), []
    left = {t: {r[2] for r in db.execute(f"PRAGMA foreign_key_list({q(t)})")} - {t} for t in names}
    while left:
        free = [t for t in names if t in left and not (left[t] & set(left))]
        if not free:
            raise Stop("tables point at each other: " + ", ".join(sorted(left)))
        out += free
        for t in free:
            del left[t]
    return out


def columns(db, t):
    """The columns to copy, with the hidden row number first unless a column already is it."""
    info = db.execute(f"PRAGMA table_xinfo({q(t)})").fetchall()
    if any(c[6] for c in info):
        raise Stop(t + " has a computed column: this copy doesn't know those")
    pk = [c for c in info if c[5]]
    alias = len(pk) == 1 and pk[0][2].upper() == "INTEGER"
    return ([] if alias else ["rowid"]) + [c[1] for c in info]


def literal(v):
    if v is None:
        return "NULL"
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        if v != v or v in (float("inf"), float("-inf")):
            raise Stop("a number that can't be written down")
        return repr(v)
    if isinstance(v, bytes):
        return "X'" + v.hex() + "'"
    return "'" + v.replace("'", "''") + "'"


def travels_alone(v):
    return isinstance(v, str) and (len(v.encode("utf-8")) > BIG or "\0" in v)


def write_copy(db, f):
    """The whole database as one SQL file. Returns the long values, which follow one by one: (table, rowid, column, value)."""
    later = []
    f.write("PRAGMA defer_foreign_keys=TRUE;\n")
    order = in_order(db)
    for t in order:
        f.write(db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (t,)).fetchone()[0] + ";\n")
    for t in order:
        cols = columns(db, t)
        head = f"INSERT INTO {q(t)} ({', '.join('rowid' if c == 'rowid' else q(c) for c in cols)}) VALUES "
        rowid = ["rowid"] if cols[0] != "rowid" else []
        buf, size = [], 0
        for row in db.execute(f"SELECT {', '.join(rowid + ['rowid' if c == 'rowid' else q(c) for c in cols])} FROM {q(t)} ORDER BY rowid"):
            n, vals = row[0], list(row[1:] if rowid else row)
            for i, v in enumerate(vals):
                if isinstance(v, bytes) and len(v) * 2 > BIG:
                    raise Stop(t + " holds a long binary value: this copy doesn't know those")
                if travels_alone(v):
                    later.append((t, n, cols[i], v))
                    vals[i] = "moving:%d" % len(later)          # filled in below; different every time, for columns that must be unique
            s = "(" + ", ".join(map(literal, vals)) + ")"
            n = len(s.encode("utf-8"))
            if n > 95000:
                raise Stop(t + " has a row too long for one statement")
            if buf and (size + n > BIG or len(buf) >= 200):
                f.write(head + ",\n".join(buf) + ";\n")
                buf, size = [], 0
            buf.append(s)
            size += n
        if buf:
            f.write(head + ",\n".join(buf) + ";\n")
    if db.execute("SELECT 1 FROM sqlite_master WHERE name='sqlite_sequence'").fetchone():
        f.write("DELETE FROM sqlite_sequence;\n")
        for name, seq in db.execute("SELECT name, seq FROM sqlite_sequence WHERE name <> ? ORDER BY name", (OURS,)):
            f.write(f"INSERT INTO sqlite_sequence (name, seq) VALUES ({literal(name)}, {literal(seq)});\n")
    for (s,) in db.execute("SELECT sql FROM sqlite_master WHERE type IN ('index','view','trigger') AND sql IS NOT NULL AND tbl_name <> ? "
                           "ORDER BY CASE type WHEN 'index' THEN 1 WHEN 'view' THEN 2 ELSE 3 END, rowid", (OURS,)):
        f.write(s + ";\n")
    return later


def differences(a, b):
    """Every table, row, hidden row number, value and kind of value, plus every table, index, view and counter."""
    out = []
    norm = lambda s: re.sub(r"\s+", " ", re.sub(r"(?i)^(create (table|view|(unique )?index|trigger)) if not exists", r"\1", s or "")).strip()
    parts = lambda db: sorted((t, n, norm(s)) for t, n, s in db.execute("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' "
                                                                       "AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND tbl_name NOT IN (?, ?)", (OURS, HELD)))
    if parts(a) != parts(b):
        out.append("the tables or indexes themselves: " + ", ".join(sorted({x[1] for x in set(parts(a)) ^ set(parts(b))})))
    seq = lambda db: sorted(db.execute("SELECT name, seq FROM sqlite_sequence WHERE name <> ?", (OURS,))) if db.execute("SELECT 1 FROM sqlite_master WHERE name='sqlite_sequence'").fetchone() else []
    if seq(a) != seq(b):
        out.append("the row counters")
    have = set(tables(b))
    for t in tables(a):
        if t not in have:
            continue
        sel = f"SELECT {', '.join('rowid' if c == 'rowid' else q(c) for c in columns(a, t))} FROM {q(t)} ORDER BY rowid"
        x, y = a.execute(sel), b.execute(sel)
        while True:
            r, s = x.fetchone(), y.fetchone()
            if r != s or (r and [type(v) for v in r] != [type(v) for v in s]):
                out.append(t)
                break
            if r is None:
                break
    return out


def copy(src, dst, folder):
    """Copy src into the empty dst. Returns src as it was read, already compared with what dst holds."""
    t0 = time.time()
    dst_id = find(dst)
    there = [r["name"] for r in ask(dst_id, "SELECT name FROM sqlite_master WHERE type='table' AND substr(name,1,4) <> '_cf_' AND substr(name,1,7) <> 'sqlite_' AND name NOT IN ('" + OURS + "', '" + HELD + "')")]
    if there:
        raise Stop(f"{dst} isn't empty ({len(there)} tables), so nothing was copied")
    a = export(src, folder, "first")
    names = tables(a)
    say(f"read {src}: {len(names)} tables, {sum(a.execute(f'SELECT COUNT(*) FROM {q(t)}').fetchone()[0] for t in names)} rows ({time.time() - t0:.0f} s)")
    f = os.path.join(folder, "copy.sql")
    with open(f, "w", encoding="utf-8", newline="") as out:
        later = write_copy(a, out)
    wrangler("execute", dst, "--remote", "--yes", "--file", f)
    for t, n, c, v in later:
        ask(dst_id, f"UPDATE {q(t)} SET {q(c)} = ? WHERE rowid = ?", (v, n))
    say(f"wrote {dst}, {len(later)} long values one by one ({time.time() - t0:.0f} s)")
    bad = differences(a, export(dst, folder, "second"))
    if bad:
        raise Stop("the copy differs in: " + "; ".join(bad))
    say(f"compared: every row in all {len(names)} tables is the same ({time.time() - t0:.0f} s)")
    return a


# ---- the switch (api/db_move.mjs reads it) ----
def set_state(dst_id, state, seconds=0):
    until = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=seconds)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    ask(dst_id, f"CREATE TABLE IF NOT EXISTS {OURS} (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL, until TEXT NOT NULL)")
    ask(dst_id, f"INSERT INTO {OURS} (id, state, until) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET state = excluded.state, until = excluded.until", (state, until))
    if get_state(dst_id) != state:
        raise Stop("the switch didn't take")


def get_state(dst_id):
    if not ask(dst_id, f"SELECT name FROM sqlite_master WHERE name = '{OURS}'"):
        return "old"
    r = ask(dst_id, f"SELECT state FROM {OURS} WHERE id = 1")
    return r[0]["state"] if r else "old"


def move(src, dst, folder):
    dst_id = find(dst)
    if get_state(dst_id) != "old":
        raise Stop("the app isn't on the first database now, so there is nothing to move")
    t0 = time.time()
    try:
        set_state(dst_id, "pause", PAUSE)
        say("the app is paused")
        time.sleep(SETTLE)
        a = copy(src, dst, folder)
        late = differences(a, export(src, folder, "again"))
        if late:
            raise Stop("something was still written to the first database during the copy: " + "; ".join(late))
        if time.time() - t0 > PAUSE - SAFE:
            raise Stop("it took too long to switch safely")
        set_state(dst_id, "new")
    except BaseException as e:
        say("::error::not moved: " + (str(e) if isinstance(e, Stop) else type(e).__name__))
        set_state(dst_id, "old")
        say(f"the app is open again on the first database, which nothing was written to ({time.time() - t0:.0f} s)")
        return 1
    say(f"moved: the app uses {dst}, after a pause of {time.time() - t0:.0f} s")
    return 0


def main():
    p = argparse.ArgumentParser()
    p.add_argument("what", choices=["copy", "move", "undo", "state"])
    p.add_argument("--src")
    p.add_argument("--dst", required=True)
    a = p.parse_args()
    if a.what in ("copy", "move") and (not a.src or a.src == a.dst):
        p.error("needs --src, another database than --dst")
    os.umask(0o077)
    try:
        if a.what in ("move", "undo") and a.dst == "hybrid-2" and 'binding = "DB_NEW"' not in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "api", "wrangler.toml")).read():
            raise Stop("the app is settled on the new database and no longer asks this switch, so nothing was changed")
        with tempfile.TemporaryDirectory() as folder:
            if a.what == "copy":
                copy(a.src, a.dst, folder)
            elif a.what == "move":
                return move(a.src, a.dst, folder)
            elif a.what == "undo":
                set_state(find(a.dst), "old")
                say("the app uses the first database again")
            else:
                say("in use: " + get_state(find(a.dst)))
    except Stop as e:
        say("::error::" + str(e))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
