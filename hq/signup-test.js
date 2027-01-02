// HQ alert for the daily sign-up test (Matthew, Dec 1, 2026: a daily synthetic sign-up through milesetapp.com that
// "alerts in HQ, never Telegram, if any step breaks"). The test is .github/workflows/signup-test.yml running
// tests/signup_flow.mjs every morning. This file reads that workflow's latest finished run on main from GitHub's public
// API (no key; the repo is public) at most every 15 minutes, and on a failure reads the run's "Sign-up test" annotation
// to name the step that broke. hq/v2.js adds what HQ_SIGNUP_TEST() returns to the alerts at the top of HQ.
// Self-healing (Matthew, Dec 3: "Whenever something like this shows up, fix it"): every failed run is already handed to
// a Claude worker by Vesper's watchdog (vesper-relay vesper/sentinel.py), which opens a fix PR. On a failure HQ also
// reads the open Hybrid PRs and, when one is the fix (branch or title about the sign-up test), says "Being fixed in #n"
// so the alert shows it's handled, not just that something broke.
// Kept in its own file so it doesn't touch the rest of HQ. Pure part: signupAlerts(state, now), tested in
// tests/hq_signup_alert.mjs.
(function(root){
  const GH = "https://api.github.com/repos/matthewbaconn/Hybrid", WF = "signup-test.yml", KEY = "hq-signup-test";
  const EVERY = 15 * 60e3, LATE_H = 26, BAD = /^(failure|timed_out|startup_failure)$/;

  // a PR that fixes the sign-up test: its branch or title names it (claude/fix-signup-test, "Fix: daily sign-up test ...")
  const FIXES = pr => /sign-?up[-_ ]?(test|flow)/i.test(String((pr.head && pr.head.ref) || "") + " " + String(pr.title || ""));

  // state: {checked, run: {id, c, at, url} | null, why, fix: {n, title} | null}. Returns HQ alerts ({h, text}); none while it passes.
  function signupAlerts(st, now){
    const run = st && st.run;
    if (!run) return [];                                           // workflow not live yet, or GitHub unreachable
    if (BAD.test(run.c || "")){
      const why = String(st.why || "").replace(/\s+/g, " ").trim().slice(0, 220);
      return [{h: "bad", text: "Sign-up looks broken: today's test sign-up through milesetapp.com failed" +
        (why ? " at " + why.replace(/\.$/, "") + "." : ". The step that broke is in the \"Daily sign-up test\" run on GitHub.") +
        " New visitors may not be able to create an account." +
        (st.fix && st.fix.n ? " Being fixed in #" + st.fix.n + (st.fix.title ? " (" + String(st.fix.title).replace(/\s+/g, " ").trim().slice(0, 90) + ")" : "") + "."
          : " A worker has been asked to fix it; its fix shows here once it's open.")}];
    }
    const age = (now - Date.parse(run.at || "")) / 36e5;
    if (age > LATE_H) return [{h: "warn", text: "The daily sign-up test hasn't run for " + Math.floor(age) + " hours, so HQ can't confirm sign-up still works."}];
    return [];
  }

  const ls = {get(){ try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch(e){ return null; } },
              set(v){ try { localStorage.setItem(KEY, JSON.stringify(v)); } catch(e){} }};
  let st = typeof localStorage !== "undefined" ? ls.get() : null, busy = false;
  const get = async p => { const r = await fetch(GH + p, {headers: {Accept: "application/vnd.github+json"}, cache: "no-store"});
    if (!r.ok) throw new Error("github " + r.status); return r.json(); };

  async function refresh(){
    if (busy || (st && Date.now() - (st.checked || 0) < EVERY)) return;
    busy = true;
    try {
      const j = await get("/actions/workflows/" + WF + "/runs?branch=main&status=completed&exclude_pull_requests=true&per_page=1");
      const w = (j.workflow_runs || [])[0];
      const next = {checked: Date.now(), run: w ? {id: w.id, c: w.conclusion || "", at: w.updated_at || w.created_at, url: w.html_url} : null, why: "", fix: null};
      if (w && BAD.test(w.conclusion || "")){
        if (st && st.run && st.run.id === w.id && st.why) next.why = st.why;          // this run's step was already read
        else try {
          const jobs = (await get("/actions/runs/" + w.id + "/jobs")).jobs || [];
          const job = jobs.find(x => BAD.test(x.conclusion || "")) || jobs[0];
          if (job){ const an = await get("/check-runs/" + job.id + "/annotations");
            const a = (an || []).find(x => x.title === "Sign-up test"); if (a) next.why = String(a.message || "").slice(0, 240); }
        } catch(e){}
        try {                                                                     // is a worker's fix already open?
          const pr = ((await get("/pulls?state=open&per_page=50")) || []).find(FIXES);
          if (pr) next.fix = {n: pr.number, title: String(pr.title || "").slice(0, 120)};
        } catch(e){}
      }
      st = next; ls.set(st);
    } catch(e){ st = Object.assign({}, st || {run: null}, {checked: Date.now()}); ls.set(st); }   // keep the last answer, try again later
    busy = false;
  }

  root.HQ_SIGNUP_TEST = () => { refresh(); return signupAlerts(st, Date.now()); };
  root.HQ_SIGNUP_TEST.last = () => { refresh(); return st && st.run ? {st: st.run.c, at: st.run.at} : null; };   // the newest finished run, for the App page
  root.HQ_SIGNUP_TEST.signupAlerts = signupAlerts;
})(typeof window !== "undefined" ? window : globalThis);
