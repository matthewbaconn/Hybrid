"use strict";
/* HQ > Home > Today, called Launch day until after January 1 (Boss, Dec 31, 2026: "can we add something in the hq for stuff for the app from the app that any
   developer would wanna see on launch day"). Today so far: people, money, health, limits and versions, from one read of our own
   database (/api/hq/launch, api/hq_launch.mjs), read again every minute while the page is open. Counts only. A number that
   couldn't be read shows as "Unknown", never as zero, and what nobody sends us is named at the bottom. tests/hq_launch.mjs */
(() => {
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const EVERY = 60e3, D = {d: null, at: 0, tried: 0, busy: false, err: "", ms: null};
const many = (n, w) => n + " " + w + (+n === 1 ? "" : "s"), usd = c => "$" + (c / 100).toFixed(2), known = v => v != null;
const clock = t => new Date(t).toLocaleTimeString("en-US", {timeZone: "America/New_York", hour: "numeric", minute: "2-digit"}).replace(/\u202f/g, " ");
const sum = o => Object.values(o || {}).reduce((a, b) => a + b, 0), split = x => x.n ? [x.iphone && x.iphone + " iPhone", x.web && x.web + " website"].filter(Boolean).join(", ") : "";
async function load(){ if (D.busy || Date.now() - D.tried < EVERY - 5e3) return; 
  D.busy = true; D.tried = Date.now(); const t0 = performance.now();
  try { const j = await HQ.read("/api/hq/launch"); if (!j) throw new Error("no key"); D.d = j; D.ms = Math.round(performance.now() - t0); D.at = Date.now(); D.err = ""; }
  catch(e){ D.err = e.status === 404 || e.status === 400 ? "The server doesn't send these numbers yet." : e.status === 429 ? "Asked too often. It tries again in a minute." : "Mileset's server didn't answer. It tries again in a minute."; }
  D.busy = false; if (HQ.v2) HQ.v2.redraw(); }

// Why a sign-up or log-in was refused: the fixed words from refusedWhy() in api/hq_launch.mjs. Our own tests are left out there.
const NOT_IN = {bad_email: "Not a valid email", pw_short: "Password too short", pw_simple: "Password needs a capital letter or a symbol", pw_common: "Password too easy to guess", terms: "18+ and terms box not ticked", used: "Email already has an account",
  wrong: "Wrong email or password", bad_code: "Wrong or old sign-in code", provider: "Google or Apple sign-in didn't finish", often: "Too many tries", unclear: "Reason not known"};
const LINK = {garmin: "Garmin", strava: "Strava", oura: "Oura", whoop: "WHOOP", polar: "Polar", suunto: "Suunto", wahoo: "Wahoo", coros: "COROS"};
/** What needs a look now, worst first: [how bad, words]. Nothing in here is a guess: each line is one of the counts below. */
function look(d){ const L = [], h = d.health, m = d.money, a = d.ai, add = (k, t) => L.push([k, t]);
  if (m.no_pro) add("bad", many(m.no_pro, "person").replace("persons", "people") + " paid or started a free week and " + (m.no_pro === 1 ? "doesn't" : "don't") + " have Pro.");
  if (h && h.door_errors) add("bad", "Sign-up or log-in broke " + many(h.door_errors, "time") + " today.");
  if (a && a.stopped && a.stopped.cap) add("bad", "AI reached today's limit and is off until 7 PM Eastern.");
  else if (a && a.today_usd >= a.cap_usd * .8) add("warn", "AI has used " + Math.round(a.today_usd / a.cap_usd * 100) + "% of today's limit.");
  if (h && h.server_errors_hour) add("warn", many(h.server_errors_hour, "server error") + " in the last hour.");
  if (d.cron_last_ok && Date.parse(d.now) - Date.parse(d.cron_last_ok) > 45 * 60e3) add("warn", "The server's 15-minute job last worked at " + clock(d.cron_last_ok) + ".");
  if (h && h.mail_failed) add("warn", many(h.mail_failed, "email") + " didn't send today.");
  if (h && h.door_slow) add("warn", "Sign-up or log-in was slow " + many(h.door_slow, "time") + " today.");
  if (!d.people || !h || !a || !m.trials || !m.paid || !known(m.no_pro)) add("warn", "Some numbers couldn't be read this time. They show as Unknown.");
  return L; }

const row = (k, v, note, h) => `<li${h ? ` data-h="${h}"` : ""}><span>${esc(k)}</span><b>${esc(known(v) ? v : "Unknown")}</b>${note ? `<i>${esc(note)}</i>` : ""}</li>`;
const card = (id, title, rows) => `<section class="card ld" id="${id}"><h2>${title}</h2><ul>${rows.filter(Boolean).join("")}</ul></section>`;
const css = `<style>.ld h2{margin:0 0 6px}.ld ul{list-style:none;margin:0;padding:0}.ld li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 14px;padding:10px 0;border-top:1px solid var(--line);font-size:15px;line-height:1.35}
.ld li:first-child{border-top:0}.ld li b{font-weight:700;font-variant-numeric:tabular-nums;text-align:right}.ld li i{grid-column:1/-1;font-style:normal;font-size:13px;color:var(--mut);overflow-wrap:anywhere}.ld li[data-h=bad] b{color:var(--bad)}.ld li[data-h=warn] b{color:var(--warn)}
#launch p{margin:0}#launch .ld-s{display:flex;gap:10px;font-size:15px;line-height:1.4;padding:3px 0}#launch .ld-s i{flex:none;width:9px;height:9px;margin-top:6px;border-radius:50%;background:var(--ok)}#launch .ld-s[data-h=bad] i{background:var(--bad)}#launch .ld-s[data-h=warn] i{background:var(--warn)}
#launch .ld-at{margin-top:8px;font-size:13px;color:var(--mut)}.ld-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:14px;align-items:start}.ld-grid .card{margin:0}.ld-k{margin-top:14px}#ld-missing p{margin:0 0 8px;font-size:14px;line-height:1.45;color:var(--mut)}#ld-missing p:last-child{margin:0}
@media (max-width:900px){.ld-grid{grid-template-columns:minmax(0,1fr)}}</style>`;

function view(){
  if (!HQ.keyStr()) return `<section class="card" id="launch"><p class="sub">Unlock HQ to see today's numbers.</p></section>`;
  setTimeout(load, 0); const d = D.d;
  if (!d) return css + `<section class="card" id="launch"><p class="sub">${esc(D.err || "Loading today's numbers…")}</p></section>`;
  const L = look(d), p = d.people, m = d.money, h = d.health, a = d.ai, y = p && p.yesterday, pctA = a && a.cap_usd ? Math.round(a.today_usd / a.cap_usd * 100) : null;
  const src = p && p.sources && HQ.v2 && globalThis.MilesetSrc ? Object.entries(Object.entries(p.sources).reduce((o, [k, n]) => { const s = MilesetSrc.from(k).name; o[s] = (o[s] || 0) + n; return o; }, {})).sort((x, z) => z[1] - x[1]) : null;
  const top = src && src.slice(0, 4).map(([k, n]) => k + " " + n).join(", ") + (src.length > 4 ? ", other " + src.slice(4).reduce((t, x) => t + x[1], 0) : "");
  const unk = p && known(p.iphone) && known(p.web) ? Math.max(0, p.signups - p.iphone - p.web) : 0;
  const no = h && h.refused, noNote = o => Object.entries(o || {}).sort((x, z) => z[1] - x[1]).map(([k, n]) => (NOT_IN[k] || NOT_IN.unclear) + " " + n).join(", ");
  const of = (n, t) => t ? Math.round(n / t * 100) + "% of today's sign-ups" : "";
  return css + `<section class="card" id="launch"><h2 style="margin:0 0 6px">Needs a look</h2>${
      L.length ? L.map(([k, t]) => `<p class="ld-s" data-h="${k}"><i></i><span>${esc(t)}</span></p>`).join("") : `<p class="ld-s" data-h="ok"><i></i><span>Nothing needs a look right now.</span></p>`}
      <p class="ld-at">Since midnight Eastern, read at ${esc(clock(d.now))}. Updates every minute.${D.err ? " " + esc(D.err) : ""}</p></section>
    <div class="ld-k">${HQ.home.kpis([
      {label: "Sign-ups today", val: p ? p.signups : "Unknown", meta: p ? p.hour + " in the last hour" : ""},
      {label: "Free weeks started", val: m.trials ? m.trials.n : "Unknown", meta: m.trials ? split(m.trials) || "Today" : ""},
      {label: "Server errors", val: h ? h.server_errors : "Unknown", meta: h ? h.server_errors_hour + " in the last hour" : "", ...(h && h.server_errors_hour ? {h: "warn"} : {})},
      {label: "AI limit used", val: pctA == null ? "Unknown" : pctA + "%", meta: "Starts again at 7 PM", pct: pctA, ...(pctA >= 100 ? {h: "bad"} : pctA >= 80 ? {h: "warn"} : {})}])}</div>
    <div class="ld-grid">${
    card("ld-people", "People", p ? [row("Signed up", p.signups, y ? y.by_now + " by this time yesterday, " + y.whole + " all day" : ""), top ? row("Came from", src.length === 1 ? "1 place" : src.length + " places", top) : "",
      row("Made a plan", p.plan, of(p.plan, p.signups)), row("Did a first workout", p.workout, of(p.workout, p.signups))] : [row("Signed up", null)])
    }${card("ld-money", "Money", [row("Free weeks started", m.trials && m.trials.n, m.trials && split(m.trials)), row("Payments", m.paid && m.paid.n, m.paid && m.paid.n ? usd(m.paid.cents) + " before fees, " + split(m.paid) : ""),
      m.paid && m.paid.refunds ? row("Refunds", m.paid.refunds) : "", row("Paid without Pro", m.no_pro, m.checked ? "Last checked " + clock(m.checked) : "Not checked with Stripe yet", m.no_pro ? "bad" : "")])
    }${card("ld-health", "Health", h ? [row("Server errors", h.server_errors, h.routes.map(([k, n]) => k + " " + n).join(", "), h.server_errors ? "warn" : ""),
      row("This page's load time", D.ms == null ? null : D.ms + " ms", "How long this page took to load its numbers on your phone or computer. Distance and signal count. Our database took " + d.db_ms + " ms."), row("Slow sign-ups, log-ins or app opens", h.slow, h.slow ? "Took over 6 seconds" : "", h.slow ? "warn" : ""),
      row("App errors on the website", h.app_errors_web, "", h.app_errors_web ? "warn" : ""), h.iphone_errors_on ? row("App errors on iPhone", h.app_errors_iphone, "Not crashes", h.app_errors_iphone ? "warn" : "") : "",
      row("Sign-ups turned away", sum(no.signup), noNote(h.refused_why && h.refused_why.signup)), row("Log-ins turned away", sum(no.login), noNote(h.refused_why && h.refused_why.login)),
      row("Watch connections that failed", sum(h.links), Object.entries(h.links).map(([k, n]) => (LINK[k] || k) + " " + n).join(", ") || (h.links_ok ? h.links_ok + " worked" : ""), sum(h.links) ? "warn" : ""),
      row("Emails that didn't send", h.mail_failed, h.welcome_ok + " welcome emails sent", h.mail_failed ? "warn" : ""), row("Notifications that didn't send", h.push_failed, "", h.push_failed ? "warn" : "")] : [row("Server errors", null)])
    }${card("ld-limits", "Limits", a ? [row("AI allowance", usd(a.today_usd * 100) + " of " + usd(a.cap_usd * 100), "Our own estimate. Starts again at 7 PM Eastern.", pctA >= 100 ? "bad" : pctA >= 80 ? "warn" : ""),
      a.stopped ? row("AI answers refused", a.stopped.cap + a.stopped.person + a.stopped.busy, [[a.stopped.cap, "the day's limit"], [a.stopped.person, "one person's own limit"], [a.stopped.busy, "too many at once"]].filter(x => x[0]).map(x => x[0] + " " + x[1]).join(", "), a.stopped.cap ? "bad" : "") : row("AI answers refused", null),
      h ? row("Database too busy", h.db_busy, "", h.db_busy ? "warn" : "") : ""] : [row("AI allowance", null)])
    }${card("ld-version", "iPhone and website", p ? [row("Signed up in the iPhone app", p.iphone), row("Signed up on the website", p.web), unk ? row("Not recorded", unk, "Signed up before this page started counting") : "",
      ...(d.iphone_builds || []).map(([b, n], i) => row("iPhone build " + b, n, (i ? "An older version" : "The newest in use") + ", members in the last 7 days"))] : [row("Signed up in the iPhone app", null)])
    }<section class="card" id="ld-missing"><h2 style="margin:0 0 8px">Not tracked here</h2><p>iPhone crashes are only in App Store Connect, and arrive there late. App Store downloads come a day late, so they're on the App page.</p><p>Failed charges are on Money, once Stripe or Apple tells us. A free week that starts today is first charged seven days later.</p></section></div>`; }
setInterval(() => { if (document.visibilityState === "visible" && document.querySelector("#launch,#hlook")) load(); }, 5e3);
/** For Home (Boss, Dec 31): what needs a look now, and today's sign-ups and first workouts. null until the first read lands. */
const looks = () => { if (HQ.keyStr()) setTimeout(load, 0); return D.d ? look(D.d) : null; }, today = () => D.d && D.d.people;
HQ.launch = {view, load, looks, today};
})();
