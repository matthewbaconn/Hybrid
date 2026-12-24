"""tools/db_move.py against a pretend Cloudflare: the copy must be exact, and any trouble must leave the app on its first database.
  python3 tests/db_move.py      (run from tests/db_move.mjs)"""
import http.server, json, os, pathlib, sqlite3, subprocess, sys, tempfile, threading
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
D = tempfile.TemporaryDirectory(); W = pathlib.Path(D.name); failed = 0
if len(sys.argv) > 1 and sys.argv[1] == "wrangler":      # stands in for `wrangler d1 export|execute`
    a = sys.argv[3:]; db = sqlite3.connect(os.path.join(os.environ["FAKE"], a[1] + ".db")); db.execute("PRAGMA foreign_keys=ON")
    if a[0] == "export":
        say = os.environ.get("FAKE_LATE")
        if say and a[-1].endswith("again.sql"): db.execute("INSERT INTO events (ts, kind) VALUES ('x', 'late')"); db.commit()
        out = "PRAGMA defer_foreign_keys=TRUE;\nCREATE TABLE _cf_KV (key TEXT PRIMARY KEY, value BLOB) WITHOUT ROWID;\n" + "\n".join(l for l in db.iterdump() if l not in ("BEGIN TRANSACTION;", "COMMIT;"))
        open(a[-1], "w", encoding="utf-8", newline="").write(out)
    else:
        sql = open(a[-1], encoding="utf-8", newline="").read()
        assert max(len(s.encode()) for s in sql.split(";\n")) < 100000, "statement too long"
        if os.environ.get("FAKE_LOSE"): sql = sql.replace("Easy run", "Easy  run", 1)
        db.executescript("BEGIN;" + sql + "COMMIT;")
    sys.exit(0)
def fill(live):      # made-up members, with everything that could trip a copy: quotes, line ends, emoji, long values, odd numbers
    for m in sorted((ROOT / "api/migrations").glob("*.sql")): live.executescript(m.read_text())
    live.execute("PRAGMA foreign_keys=ON")
    nasty = "O'Brien;\n\"plan\" -- 你好 🏃\r\n); DROP TABLE users;"
    for i in range(40): live.execute("INSERT INTO users (id, email, name, pass_hash, salt, created) VALUES (?,?,?,?,?,?)", ("u%02d" % (40 - i), f"m{i}@example.com", nasty if i == 3 else "", "h", "s", "2026-12-24"))
    for i in range(40): live.execute("INSERT INTO profiles VALUES (?,?,?)", ("u%02d" % (i + 1), json.dumps({"x": nasty * (3000 if i == 5 else 1), "n": i}), "t"))
    live.execute("INSERT INTO community_photos (user_id, id, data, updated) VALUES ('u01', 'p1', ?, 't')", ("A" * 300000,))
    for i in range(3000): live.execute("INSERT INTO activities (id, user_id, source, date, type, name, mi, created) VALUES (?,?,?,?,?,?,?,?)", ("a%05d" % (9999 - i), "u%02d" % (i % 40 + 1), "garmin", "2026-12-01", "run", "Easy run", i * 0.1 + 1 / 3, "t"))
    for i in range(300): live.execute("INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('b','out','i',?,'t')", ("x" * 38000,))
    live.execute("DELETE FROM hq_box WHERE id < 50 OR id > 290"); live.execute("INSERT INTO events (ts, kind, detail) VALUES ('t', 'cron', NULL)"); live.commit()
if len(sys.argv) > 1 and sys.argv[1] == "seed":          # for a rehearsal: the same made-up members in a real, separate test database
    sys.path.insert(0, str(ROOT / "tools")); import db_move as M
    if sys.argv[2] not in ("hybrid-freeze-test",): sys.exit("only the test database")
    i = M.find(sys.argv[2])
    if M.ask(i, "SELECT name FROM sqlite_master WHERE name = 'users'"): print("already filled"); sys.exit(0)
    live = sqlite3.connect(W / "seed.db"); fill(live); f = W / "seed.sql"
    with open(f, "w", encoding="utf-8", newline="") as o: later = M.write_copy(live, o)
    M.wrangler("execute", sys.argv[2], "--remote", "--yes", "--file", str(f))
    for t, n, c, v in later: M.ask(i, f"UPDATE {M.q(t)} SET {M.q(c)} = ? WHERE rowid = ?", (v, n))
    print("filled with made-up members"); sys.exit(0)
def ok(c, m):
    global failed
    print(("ok " if c else "::error::") + "db move: " + m); failed += not c
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, r):
        b = json.dumps({"success": True, "result": r}).encode(); self.send_response(200); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self): self.out([{"name": p.stem, "uuid": "id-" + p.stem} for p in W.glob("*.db")])
    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers["Content-Length"]))); name = self.path.split("/")[-2][3:]
        db = sqlite3.connect(W / (name + ".db")); db.row_factory = sqlite3.Row; r = [dict(x) for x in db.execute(b["sql"], b["params"])]; db.commit(); db.close()
        if b["sql"].startswith("INSERT INTO _db_move"): states.append(b["params"][0])
        self.out([{"results": r}])
states = []
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
def run(*a, **env):
    r = subprocess.run([sys.executable, str(ROOT / "tools/db_move.py"), *a], capture_output=True, text=True, env={**os.environ, "CF_API": "http://127.0.0.1:%d" % srv.server_port, "CLOUDFLARE_API_TOKEN": "t", "CLOUDFLARE_ACCOUNT_ID": "a",
        "WRANGLER": sys.executable + " " + str(HERE / "db_move.py") + " wrangler", "FAKE": str(W), "MOVE_SETTLE": "0", **env})
    return r.returncode, r.stdout + r.stderr
def empty(name): sqlite3.connect(W / (name + ".db")).execute("CREATE TABLE _cf_KV (key TEXT PRIMARY KEY, value BLOB) WITHOUT ROWID")
live = sqlite3.connect(W / "hybrid.db")
fill(live); before = list(live.iterdump())
quiet = lambda o: not any(x in o for x in ("example.com", "Brien", "Easy", "xxxx"))
for n in ("two", "three", "four", "five", "six"): empty(n)
c, o = run("copy", "--src", "hybrid", "--dst", "two"); ok(c == 0 and "is the same" in o and quiet(o) and not states, "a full copy is exact, prints nothing private and leaves the switch alone: " + o.strip().split("\n")[-1])
two = sqlite3.connect(W / "two.db"); strip = lambda d: sorted(x for x in d.iterdump() if "_cf_KV" not in x and "sqlite_sequence" not in x)
ok(strip(two) == strip(live), "checked a second way: both databases write out the same")
two.execute("INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('b','out','i','c','t')"); ok(two.execute("SELECT max(id) FROM hq_box").fetchone()[0] == 301, "numbering carries on where it was"); two.close()
c, o = run("copy", "--src", "hybrid", "--dst", "two"); ok(c == 1 and "isn't empty" in o, "a database that already holds something is refused")
sqlite3.connect(W / "three.db").executescript("CREATE TABLE _db_move_held (post TEXT, part INTEGER, trusted INTEGER, body TEXT, at TEXT); INSERT INTO _db_move_held VALUES ('p', 0, 1, '{}', 't');")
c, o = run("move", "--src", "hybrid", "--dst", "three"); ok(c == 0 and states == ["pause", "new"], "a move pauses, copies and switches, also with a watch delivery waiting: " + o.strip().split("\n")[-1])
c, o = run("move", "--src", "hybrid", "--dst", "three"); ok(c == 1 and states == ["pause", "new"], "a second move is refused and touches nothing")
c, o = run("undo", "--dst", "three"); ok(c == 0 and states[-1] == "old", "undo puts the app back on the first database")
states.clear(); c, o = run("move", "--src", "hybrid", "--dst", "four", FAKE_LOSE="1"); ok(c == 1 and states == ["pause", "old"] and "activities" in o and quiet(o), "one changed letter in the copy: not moved, app open again on the first database")
states.clear(); c, o = run("move", "--src", "hybrid", "--dst", "five", FAKE_LATE="1"); ok(c == 1 and states == ["pause", "old"] and "events" in o, "something written during the copy: not moved")
live.execute("DELETE FROM events WHERE kind='late'"); live.commit()
states.clear(); c, o = run("move", "--src", "hybrid", "--dst", "six", MOVE_PAUSE="61", MOVE_SETTLE="2"); ok(c == 1 and states == ["pause", "old"] and "too long" in o, "too slow to switch safely: not moved")
ok(list(live.iterdump()) == before, "the first database is as it was after all of it")
srv.shutdown(); sys.exit(1 if failed else 0)
