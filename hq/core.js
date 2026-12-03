"use strict";
/* Mileset HQ command floor: data, sync and commands (ui.js draws it).
   Reads: Vesper's public snapshot and encrypted office (vesper/hq-data branch), GitHub's public PR list and
   check runs for this repo, the live member count, and on this device only the owner's own Mileset account.
   Writes: only encrypted envelopes to the HQ mailbox (/api/hq/box). They are sealed on this device with the HQ key
   (AES-256-GCM); the key itself is never sent anywhere. Until the mailbox is live, commands are copied for Telegram. */
const HQ = (() => {
const API = "https://hybrid-api.hybridapp.workers.dev", GH = "https://api.github.com/repos/matthewbaconn/Hybrid";
const RAW = "https://raw.githubusercontent.com/matthewbaconn/Hybrid/vesper/hq-data/";
const CAP = 5;                                             // Matthew's daily cap (Nov 20); the feed's own figure wins when present
const S = {pub: null, priv: null, privErr: "", order: null, orderAt: 0, checks: {}, runs: null, live: null, me: null, meErr: "", tel: null, telAt: 0, telSkew: 0, telOn: null,
           box: {on: null, since: 0, tried: 0}, out: [], reads: [], sig: [], opt: {}, at: 0, busy: false, seen: ""};
const subs = [];
const emit = () => { for (const f of subs) try { f(); } catch(e){ console.error(e); } };
const ls = { get(k, d){ try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch(e){ return d; } },
             set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} } };
S.out = ls.get("hq-out", []).filter(r => Date.now() - r.at < 3 * 864e5).slice(0, 40);
S.opt = ls.get("hq-opt", {});
for (const k of Object.keys(S.opt)) if (k.startsWith("defer:") && !(S.opt[k].v > Date.now())) delete S.opt[k];   // ended defers
{ const c = ls.get("hq-order2", null); if (c && Array.isArray(c.list)){ S.order = c.list; S.orderAt = c.at; } }

// "Open in HQ" from a Telegram approval card: #open=cmd:<command id> or #open=approvals. Read before anything rewrites
// the address. It never carries the key (#111 stays held): the device already holds it.
const OPEN = (location.hash.match(/(?:^#|&)open=([A-Za-z0-9:_-]{1,60})/) || [])[1] || "";
// ---------- the private key: same flow as before (Vesper's private link carries #k=...; kept on this device only) ----------
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const IOS_BROWSER = !standalone && /iphone|ipad|ipod/i.test(navigator.userAgent);
function takeKey(){ const m = location.hash.match(/k=([A-Za-z0-9_-]{40,})/); if (!m) return false;
  try { localStorage.setItem("hq-k", m[1]); } catch(e){}
  // In iPhone Safari the key stays in the address so "Add to Home Screen" installs an app that opens unlocked
  // (older iPhones install the page address, not the manifest). Everywhere else it is wiped from the address.
  if (!IOS_BROWSER) try { history.replaceState(null, "", location.pathname + location.search); } catch(e){} return true; }
takeKey();
const keyStr = () => { try { return localStorage.getItem("hq-k"); } catch(e){ return null; } };
if (IOS_BROWSER){ const k = keyStr(); if (k && !/k=/.test(location.hash)) try { history.replaceState(null, "", location.pathname + location.search + "#k=" + k); } catch(e){} }
addEventListener("hashchange", () => { if (takeKey()){ ck = null; syncNow(true); } });

const b64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const b64u = buf => { let s = ""; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const enc = new TextEncoder(), dec = new TextDecoder();
let ck = null;
async function keys(){ const k = keyStr(); if (!k || !crypto.subtle) return null;
  if (ck && ck.k === k) return ck;
  const key = await crypto.subtle.importKey("raw", b64(k), "AES-GCM", false, ["encrypt", "decrypt"]);
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode("mileset-hq-box-v1:" + k)));
  return ck = {k, key, box: [...h].map(b => b.toString(16).padStart(2, "0")).join("")}; }
async function unseal(blob, aad){ const K = await keys();
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({name: "AES-GCM", iv: b64(blob.iv), additionalData: enc.encode(aad)}, K.key, b64(blob.ct)))); }
async function seal(obj, aad){ const K = await keys(), iv = crypto.getRandomValues(new Uint8Array(12));
  return {iv: b64u(iv), ct: b64u(await crypto.subtle.encrypt({name: "AES-GCM", iv, additionalData: enc.encode(aad)}, K.key, enc.encode(JSON.stringify(obj))))}; }

// ---------- reading ----------
async function get(url, opt){ const r = await fetch(url, {cache: "no-store", ...opt}); if (!r.ok) throw Object.assign(new Error("http " + r.status), {status: r.status}); return r.json(); }
const bucket = s => Math.floor(Date.now() / (s * 1000));
const rawGH = {headers: {Accept: "application/vnd.github.raw+json"}};
async function loadPub(fresh){
  try { S.pub = fresh ? await get(GH + "/contents/hq.json?ref=vesper/hq-data", rawGH).catch(() => get(RAW + "hq.json?t=" + bucket(30))) : await get(RAW + "hq.json?t=" + bucket(60)); S.pubErr = ""; }
  catch(e){ S.pubErr = "Vesper's snapshot isn't reachable right now."; } }
async function loadPriv(fresh){
  if (!(await keys())){ S.privErr = keyStr() ? "This browser can't unlock the office." : "locked"; return; }
  try { const blob = fresh ? await get(GH + "/contents/hq-full.json?ref=vesper/hq-data", rawGH).catch(() => get(RAW + "hq-full.json?t=" + bucket(30))) : await get(RAW + "hq-full.json?t=" + bucket(60));
    const p = await unseal(blob, "mileset-hq-v1"); if (!S.priv || String(p.t) >= String(S.priv.t)){ S.priv = p; } S.privErr = ""; }
  catch(e){ S.privErr = e.status === 404 ? "Vesper hasn't published the private office yet." : e.status ? "The private office isn't reachable right now." : "This device's key is out of date. Ask Vesper for a new HQ link."; } }
async function loadOrder(){
  try { const L = await get(GH + "/pulls?state=all&sort=updated&direction=desc&per_page=40");
    S.order = L.map(p => ({n: p.number, t: p.title, url: p.html_url, ref: (p.head && p.head.ref) || "", sha: (p.head && p.head.sha) || "", draft: !!p.draft, open: p.state === "open", c: p.created_at, m: p.merged_at, b: String(p.body || "").slice(0, 700)}));
    S.orderAt = Date.now(); S.orderErr = false; ls.set("hq-order2", {at: S.orderAt, list: S.order}); }
  catch(e){ S.orderErr = true; } }
async function loadRuns(){ try { const j = await get(GH + "/actions/runs?branch=main&per_page=30");
    S.runs = (j.workflow_runs || []).map(w => ({name: w.name, st: w.conclusion || w.status, at: w.updated_at || w.created_at, url: w.html_url, title: w.display_title || ""})); } catch(e){} }
async function loadChecks(pr){ if (!pr || !pr.sha) return null; const c = S.checks[pr.sha]; if (c && Date.now() - c.at < 10 * 60e3) return c;
  try { const j = await get(GH + "/commits/" + pr.sha + "/check-runs"); const runs = (j.check_runs || []).map(r => ({name: r.name, st: r.status === "completed" ? r.conclusion : "running"}));
    S.checks[pr.sha] = {at: Date.now(), runs, ok: runs.length ? runs.every(r => ["success", "neutral", "skipped"].includes(r.st)) : null, bad: runs.some(r => ["failure", "timed_out", "cancelled"].includes(r.st))}; emit(); }
  catch(e){} return S.checks[pr.sha] || null; }
async function loadLive(){ try { S.live = await get(API + "/api/founding"); S.liveAt = Date.now(); } catch(e){} }
// The owner's own Mileset account, read on this device only (same browser sign-in as the app). Never sent to Vesper.
async function loadMe(){ let t = null; try { t = localStorage.getItem("hp-token"); } catch(e){}
  if (!t){ S.me = null; S.meErr = "signin"; return; }
  try { S.me = await get(API + "/api/me", {headers: {Authorization: "Bearer " + t}}); S.meErr = ""; if (S.me && S.me.owner) markOwn(); } catch(e){ S.meErr = e.status === 401 ? "signin" : "offline"; } }

// Dec 1 (Matthew: "make sure you're not tracking my visits"): once HQ opens with the owner's key, this browser is marked
// as one of ours (the same ?count=off switch, re-sent weekly), so the website never counts Matthew's phone or laptop.
function markOwn(){ try { if (!/(^|\.)(milesetapp|hybrdrunning)\.com$/.test(location.hostname)) return;
  if (Date.now() - (+ls.get("hq-own-at", 0) || 0) < 7 * 864e5) return; ls.set("hq-own-at", Date.now());
  fetch("/?count=off", {cache: "no-store", credentials: "same-origin", redirect: "manual"}).catch(() => {}); } catch(e){} }

// ---------- HQ v2 (Nov 29): the whole live state in one read (/api/hq-state, api/hq_state.mjs) ----------
// Counts from the Mileset database, Vesper's sealed heartbeat and office (opened here, on this device, with the key)
// and GitHub's public lists, all in one answer. If it isn't live yet, every older read below still runs as before.
async function loadState(){ const K = await keys(); if (!K || S.hsOn === false && Date.now() - (S.hsTried || 0) < 10 * 60e3) return;
  try { const j = await get(API + "/api/hq-state?box=" + K.box); S.hs = j; S.hsAt = Date.now(); S.hsOn = true; markOwn();
    if (j.now) S.telSkew = Date.parse(j.now) - Date.now();
    const V = j.vesper || {};
    if (V.tel && (!S.telId || V.tel.id >= S.telId)) try { S.tel = await unseal(V.tel, "mileset-hq-tel-v1"); S.telId = V.tel.id; S.telAt = Date.now(); S.telOn = true; } catch(e){}
    if (V.state) try { const p = await unseal(V.state, "mileset-hq-v1"); if (!S.priv || String(p.t) >= String(S.priv.t)){ S.priv = p; S.privErr = ""; S.privLive = Date.now(); } } catch(e){}
    const G = j.github; if (G && G.ok){ S.order = G.pulls; S.orderAt = Date.now(); S.orderErr = false; ls.set("hq-order2", {at: S.orderAt, list: S.order}); S.runs = G.runs; S.ghVia = "state"; }
    else S.ghVia = ""; }
  catch(e){ if (e.status === 404 || e.status === 405 || e.status === 400){ S.hsOn = false; S.hsTried = Date.now(); } } }
const ghFresh = () => S.ghVia === "state" && Date.now() - (S.hsAt || 0) < 3 * 60e3;   // hq-state already brought GitHub's lists

// ---------- telemetry: Vesper's sealed heartbeat (spend vs the cap, relay, gate). Read-only, no AI, $0 ----------
async function loadTel(){ const K = await keys(); if (!K || S.telOn === false && Date.now() - (S.telTried || 0) < 10 * 60e3) return;
  try { const j = await get(API + "/api/hq/tel/" + K.box); S.telOn = true; S.telSkew = j.now ? Date.parse(j.now) - Date.now() : 0;
    if (j.tel && (!S.telId || j.tel.id >= S.telId)){ S.tel = await unseal(j.tel, "mileset-hq-tel-v1"); S.telId = j.tel.id; S.telAt = Date.now(); } }
  catch(e){ if (e.status === 404 || e.status === 405){ S.telOn = false; S.telTried = Date.now(); } } }
/** seconds since Vesper's last heartbeat, by the server's clock (null = no heartbeat yet) */
const relayAge = () => S.tel && S.tel.at ? Math.max(0, (Date.now() + S.telSkew) / 1000 - S.tel.at) : null;

// ---------- command tiers (the server decides; this mirrors it so the screen can say what will happen) ----------
const READ_TEXT = [/^(status|brief me|briefing|what'?s going on|catch me up)$/, /^((ship )?queue|the queue|what'?s queued)$/, /^(spend|spending|budget status|how much (have i|did we|has vesper) spen[dt]( today)?)$/,
  /^((system )?health|is (the )?site up)$/, /^(logs?|quiet failures|recent log)$/, /^((ship )?gate|ship gate status)$/];
const heldNums = () => { const h2 = (S.priv && S.priv.hq2) || {}; return (h2.holds || [111]).map(Number); };
function heldRefs(cmd){ const n = new Set(); if (cmd.n != null && isFinite(+cmd.n)) n.add(+cmd.n); for (const m of String((cmd.text || "") + " " + (cmd.title || "")).matchAll(/#?\b(\d{2,5})\b/g)) n.add(+m[1]);
  const h = new Set(heldNums()); return [...n].filter(x => h.has(x)); }
function tier(cmd){ if (heldRefs(cmd).length) return 2; if (cmd.t === "read" || cmd.t === "defer") return 1;
  if (cmd.t === "text"){ const t = String(cmd.text || "").trim().toLowerCase().replace(/[?.! ]+$/, ""); if (READ_TEXT.some(r => r.test(t))) return 1; } return 2; }
/** the over-budget pause: from the heartbeat when there is one, else from the office */
function pauseState(){ const sp = S.tel && S.tel.spend; if (sp) return {paused: !!sp.paused, reason: sp.reason || ""};
  const h = ((S.priv || {}).hq2 || {}).spend || {}; return {paused: !!(h.throttled || h.critical), reason: h.throttled ? "spend hold" : h.critical ? "critical only" : ""}; }
const safeWhenPaused = cmd => cmd.t === "hold" || cmd.t === "focus" || cmd.t === "block" || cmd.t === "agenda" || (cmd.t === "budget" && ["pause", "resume", "cap"].includes(cmd.op));   // his agenda costs $0   // the way out of a pause always works
const blocked = cmd => tier(cmd) === 2 && pauseState().paused && !safeWhenPaused(cmd);
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const FINAL = ["completed", "rejected", "failed"];

// ---------- the mailbox: encrypted envelopes both ways ----------
async function boxPoll(){
  if (S.box.on === false && Date.now() - S.box.tried < 10 * 60e3) return;
  const K = await keys(); if (!K) return;
  try { const j = await get(API + "/api/hq/box/" + K.box + "?since=" + S.box.since); S.box.on = true;
    for (const row of j.rows || []){ S.box.since = Math.max(S.box.since, row.id || 0);
      try { if (row.d === "state"){ const p = await unseal(row, "mileset-hq-v1"); if (!S.priv || String(p.t) >= String(S.priv.t)){ S.priv = p; S.privErr = ""; S.privLive = Date.now(); } }
            else if (row.d === "out") gotAck(await unseal(row, "mileset-hq-ack-v1"), row.id); } catch(e){} } }
  catch(e){ if (e.status === 404 || e.status === 405){ S.box.on = false; S.box.tried = Date.now(); } }
  for (const r of [...S.out, ...S.reads]) if (r.st === "offline") post(r);
}
// Offline queue (Nov 20 10:53pm): a command sent with no signal keeps its UUID and sealed envelope on this device
// (localStorage) and goes out the moment the phone is back online: the same id, so Vesper runs it once.
addEventListener("online", () => { for (const r of S.out) if (r.st === "offline") post(r).then(() => { ls.set("hq-out", S.out.map(x => ({...x, env: x.st === "offline" ? x.env : undefined}))); emit(); }); });
const offlineCount = () => S.out.filter(r => r.st === "offline").length;
/** A tab's own Tier 1 read (members, member, pipeline): sealed like any command, answered by Vesper's plain code
 *  ($0, no AI). The answer lives in memory only: member names and emails are never written to this device's storage.
 *  The same read within 90 s reuses the last answer. */
async function ask(cmd, fresh){ const key = JSON.stringify(cmd), old = S.reads.find(r => r.key === key && r.st !== "failed" && r.st !== "offline");
  if (old && !fresh && Date.now() - old.at < 90e3) return old;
  if (S.box.on === false || !(await keys())) return null;
  const id = uuid(), rec = {id, key, at: Date.now(), label: "read " + (cmd.q || ""), st: "sending", tier: 1, silent: true};
  rec.cmd = {command_id: id, id, ts: rec.at, origin: "hq", ...cmd}; S.reads.unshift(rec); S.reads = S.reads.slice(0, 24);
  emit(); await post(rec); if (rec.st === "manual") rec.st = "failed"; emit(); tick(); return rec; }
/** A status from Vesper about one command: awaiting_telegram_approval, running, completed, rejected or failed. */
function gotAck(a, rowId){ const id = a.command_id || a.id, r = S.out.find(x => x.id === id) || S.reads.find(x => x.id === id) || S.sig.find(x => x.id === id); if (!r || FINAL.includes(r.st)) return;
  if (rowId && r.row && rowId <= r.row) return; r.row = rowId || r.row;
  const st = a.status || (a.ok === false ? "failed" : "completed"), was = r.st;
  r.st = st; r.say = String(a.say || r.say || ""); r.ackAt = Date.now(); if (a.result) r.result = a.result; if (a.cost != null) r.cost = +a.cost; if (a.why) r.why = a.why; if (a.tier) r.tier = a.tier;
  if (r.silent){ emit(); return; }                 // a tab's own read (roster, member, pipeline): no toast, never stored on the device
  if (!r.mem) ls.set("hq-out", S.out); if (st === was) return;
  if (r.mem){ emit(); toast(r.say || (st === "completed" ? "Done: " + r.label : r.label), st === "completed" ? "ok" : "warn"); return; }   // Approvals: Vesper's own words
  if (st === "awaiting_telegram_approval") toast("Approve it in Telegram" + (r.cost ? " (about " + money(r.cost) + ")" : "") + ": " + r.label, "warn");
  else if (st === "completed" && !r.result) toast("Done: " + (r.say || r.label), "ok");
  else if (st === "rejected" || st === "failed") toast((st === "rejected" ? "Not run: " : "Failed: ") + (r.say || r.label), "warn");
  if ((st === "rejected" || st === "failed") && r.cmd){ const c = r.cmd;            // the screen changed before Vesper answered: undo it
    for (const k of [c.t === "ship" && "ship:" + c.n, (c.t === "hold" || c.t === "unhold") && "hold:" + c.n, c.t === "greenlight" && "green:" + c.n, c.t === "focus" && "mode"]) if (k) delete S.opt[k];
    ls.set("hq-opt", S.opt); } }
const phrase = c => c.t === "ship" ? "SHIP IT " + c.n : c.t === "hold" ? "hold " + c.n : c.t === "unhold" ? "release hold " + c.n : c.t === "install" ? "install " + c.n
  : c.t === "greenlight" ? "greenlight " + c.n : c.t === "focus" ? ({normal: "resume", class: "ghost protocol 3 hours", paused: "pause"})[c.mode] : c.t === "defer" ? "remind me tomorrow: " + c.title : String(c.text || "");
async function post(rec){
  const K = await keys(); if (!K){ rec.st = "locked"; return; }
  if (S.box.on === false){ rec.st = "manual"; if (!rec.mem) copy(phrase(rec.cmd)); return; }
  try { rec.env = rec.env || await seal(rec.cmd, "mileset-hq-cmd-v1");        // a retry resends the same sealed command and id
    const r = await fetch(API + "/api/hq/box/" + K.box, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({d: "in", cid: rec.id, ...rec.env})});
    if (r.status === 404 || r.status === 405){ S.box.on = false; S.box.tried = Date.now(); rec.st = "manual"; if (!rec.mem) copy(phrase(rec.cmd)); }
    else if (!r.ok) throw new Error("http " + r.status); else { if (rec.st === "sending" || rec.st === "offline") rec.st = "queued"; S.box.on = true; fastUntil = Date.now() + 120e3; } }
  catch(e){ rec.st = "offline"; } }
/** Send Vesper a command. The screen updates at once (optimistic); Vesper's confirmation follows. */
async function send(cmd, label){
  if (blocked(cmd)){ toast("Paused: today's spend cap is reached, so changes from HQ wait. Hold still works; lift the pause in Telegram.", "warn"); return null; }
  const id = uuid(), rec = {id, at: Date.now(), label: label || phrase(cmd), st: "sending", tier: tier(cmd)};
  const face = await faceFor(cmd, id, rec.at); if (face === null) return null;
  rec.cmd = {command_id: id, id, ts: rec.at, origin: "hq", ...cmd, ...face}; S.out.unshift(rec); S.out = S.out.slice(0, 40);   // "id" too: the Vesper installed before tiers still answers
  if (cmd.t === "focus") opt("mode", cmd.mode); if (cmd.t === "ship") opt("ship:" + cmd.n, 1); if (cmd.t === "hold") opt("hold:" + cmd.n, 1); if (cmd.t === "unhold") opt("hold:" + cmd.n, 0);
  if (cmd.t === "defer") opt("defer:" + cmd.key, Date.now() + 864e5); if (cmd.t === "greenlight") opt("green:" + cmd.n, 1);
  emit(); await post(rec); ls.set("hq-out", S.out.map(r => ({...r, env: r.st === "offline" ? r.env : undefined}))); emit();
  if (rec.st === "manual") toast("Copied \"" + phrase(rec.cmd) + "\". Paste it to Vesper in Telegram: HQ's command link isn't switched on yet.", "warn");
  else if (rec.st === "offline") toast("You're offline. I'll send it the moment you're back.", "warn");
  else if (rec.st === "locked") toast("Open HQ from Vesper's private link first.", "warn");
  tick(); return rec; }
function opt(k, v){ S.opt[k] = {v, at: Date.now()}; ls.set("hq-opt", S.opt); }
// A screen change waits 30 min for Vesper's confirmation; a "Defer a day" keeps its own end time (Nov 21: deferred cards
// came back after 30 min because defers shared the 30-minute limit).
const optv = k => { const o = S.opt[k]; if (!o) return undefined; if (k.startsWith("defer:")) return o.v > Date.now() ? o.v : undefined;
  return Date.now() - o.at < 30 * 60e3 ? o.v : undefined; };
function copy(t){ try { navigator.clipboard.writeText(t).catch(() => {}); } catch(e){} }
let toastFn = () => {}; const toast = (t, kind) => toastFn(t, kind);

// ---------- Approvals with Face ID (Nov 29): HQ can say yes, but only with his face or finger ----------
// Stark drives his signed-in Chrome, which holds the HQ key, so the key alone must never approve anything. An approval,
// a new passkey, removing one, or a new key for Vesper carries a passkey assertion (WebAuthn, user verification
// required) over a challenge naming this command's id, its time, the operation and every item with its exact head.
// Vesper checks it against the passkeys it holds (vesper/passkey.py). These commands live in memory only: never written
// to this device's storage, never queued offline, never copied for Telegram (a key's value is dropped once it is sent).
const faceIdHere = () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
/** Dec 2 (Matthew, 8:54pm: "can we set it up so on my windows desktop I can approve all"): what this device calls its
 *  passkey check, so the buttons say Windows Hello on his PC and Face ID on his iPhone. Same passkey rules either way. */
const DEV = (() => { const u = navigator.userAgent || "", touchMac = /Macintosh/.test(u) && navigator.maxTouchPoints > 1;
  if (/iPhone|iPod/.test(u)) return {kind: "phone", name: "iPhone", check: "Face ID"};
  if (/iPad/.test(u) || touchMac) return {kind: "tablet", name: "iPad", check: "Face ID"};
  if (/Windows/.test(u)) return {kind: "desktop", name: "Windows PC", check: "Windows Hello"};
  if (/Macintosh/.test(u)) return {kind: "desktop", name: "Mac", check: "Touch ID"};
  if (/Android/.test(u)) return {kind: "phone", name: "Android phone", check: "your fingerprint"};
  return {kind: "desktop", name: "This computer", check: "your passkey"}; })();
const sha256 = async x => new Uint8Array(await crypto.subtle.digest("SHA-256", typeof x === "string" ? enc.encode(x) : x));
const hex = b => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
/** Dec 1 (Matthew, 2:49pm: "It's not letting me approve on my phone"): an iPhone only shows Face ID when it is asked
 *  inside the tap itself. Hashing with crypto.subtle waits on the browser, so the challenge is hashed here, in plain JS,
 *  and navigator.credentials.get runs before anything else is awaited. Same bytes as crypto.subtle (tested). */
function sha256Sync(x){ const m = typeof x === "string" ? enc.encode(x) : new Uint8Array(x), K = sha256Sync.K || (sha256Sync.K = (() => {
    const k = [], p = []; for (let n = 2; p.length < 64; n++){ if (p.every(q => n % q)) p.push(n); }
    for (const q of p) k.push((Math.cbrt(q) % 1) * 4294967296 >>> 0); return k; })());
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const L = m.length, n = ((L + 9 + 63) >> 6) << 6, b = new Uint8Array(n); b.set(m); b[L] = 0x80;
  const dv = new DataView(b.buffer); dv.setUint32(n - 8, Math.floor(L / 536870912)); dv.setUint32(n - 4, (L * 8) >>> 0);
  const w = new Uint32Array(64), r = (v, c) => (v >>> c) | (v << (32 - c));
  for (let o = 0; o < n; o += 64){
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) w[i] = (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) >>> 0;
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++){ const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0; }
    [a, bb, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) >>> 0; }); }
  const out = new Uint8Array(32), od = new DataView(out.buffer); H.forEach((v, i) => od.setUint32(i * 4, v)); return out; }
const challengeText = (cid, ts, op, lines) => ["mileset-hq-approve-v1", String(cid), String(Math.trunc(ts)), String(op), ...lines.map(String)].join("\n");
/** the six digits HQ and Vesper's one-time Telegram card both show for a new passkey (same as passkey.code_of) */
async function codeOf(spki){ const h = await sha256(spki), v = (h[0] * 16777216 + h[1] * 65536 + h[2] * 256 + h[3]) % 1e6, s = String(v).padStart(6, "0");
  return s.slice(0, 3) + " " + s.slice(3); }
/** Nov 30: this phone remembers the passkeys it made for HQ, and Face ID asks only for one Vesper actually holds (S.pkIds,
 *  the first 16 characters of each id from the Approvals list). Repeated setup tries leave extra "Mileset HQ approvals"
 *  passkeys in iCloud Keychain, and without this the phone could offer one Vesper never added. */
const myKeys = () => ls.get("hq-pk", []).filter(id => typeof id === "string" && (S.pkIds || []).includes(id.slice(0, 16)));
self.__hqDev = {DEV, myKeys};          // added to HQ after it is built (kept off the export line #227 also edits)
/** Dec 3 (Matthew: "my phone won't let me approve, it tells me the passkey isn't working"): his iPhone holds several
 *  "Mileset HQ approvals" passkeys from earlier setup tries, all with the same name. When this browser hadn't remembered
 *  which one it made (another address, the Home Screen app vs Safari, or storage Safari cleared), HQ asked Face ID for
 *  any passkey, the phone offered an old one, and Vesper refused it. Now HQ asks only for the passkeys Vesper holds for
 *  this address (full ids from the sealed heartbeat), stops before sending if the phone still picks one Vesper doesn't
 *  know, and remembers the one that works so the next tap goes straight to it. */
const srvKeys = () => { const P = (S.tel && S.tel.apv && Array.isArray(S.tel.apv.pk)) ? S.tel.apv.pk : [];
  return P.filter(p => p && typeof p.full === "string" && /^[A-Za-z0-9_-]{16,1400}$/.test(p.full)); };
const keyErr = (name, msg) => { const e = new Error(msg); e.name = name; return e; };
async function faceId(challenge, o){ const phone = !!(o && o.phone), srv = srvKeys(), here = srv.filter(p => !p.rp || p.rp === location.hostname);
  if (!phone && srv.length && !here.length) throw keyErr("OtherHost", (srv.find(p => p.rp) || {}).rp || "");
  const mine = phone ? [] : myKeys(), allow = mine.length ? mine : here.map(p => p.full);
  // o.phone (Dec 2): sign with a passkey on his phone over the browser's QR code (WebAuthn hybrid), for adding a computer
  const c = await navigator.credentials.get({publicKey: {challenge, rpId: location.hostname, userVerification: "required", timeout: phone ? 180000 : 60000,
    ...(!phone && allow.length ? {allowCredentials: allow.map(id => ({type: "public-key", id: b64(id)}))} : {}), ...(phone ? {hints: ["hybrid"]} : {})}});
  if (o && o.not && c.id === o.not) throw keyErr("SameDevice", "this device");
  const known = (S.pkIds || []).length ? (S.pkIds || []).includes(String(c.id).slice(0, 16)) : true;
  if (!known) throw keyErr("UnknownKey", "not a key Vesper holds");
  if ((S.pkIds || []).length && !phone) ls.set("hq-pk", [...ls.get("hq-pk", []).filter(x => x !== c.id), c.id].slice(-6));   // the one that works, first next time
  const r = c.response; return {id: c.id, cdj: b64u(r.clientDataJSON), ad: b64u(r.authenticatorData), sig: b64u(r.signature)}; }
/** Dec 1 (security review): a change sent from HQ carries his Face ID over that exact command, so the HQ key alone,
 *  which Stark's browser also holds, can't act as him (vesper/hqbox.py face_check). Reads don't ask; ship and install
 *  already get a Face ID card; hold only stops things. pkw is the command as text, exactly what Face ID signs.
 *  Resolves to the fields to add ({} when none are needed), or null when Face ID was cancelled or isn't possible here. */
const FACE_FREE = ["ship", "install", "hold"], FACE_META = ["command_id", "id", "ts", "origin", "pk", "pkw"];
const faceText = cmd => JSON.stringify(Object.fromEntries(Object.keys(cmd).filter(k => !FACE_META.includes(k) && cmd[k] !== undefined).sort().map(k => [k, cmd[k]])));
// Dec 2: the challenge is hashed with sha256Sync and nothing is awaited before Face ID, so an iPhone asks inside the tap.
async function faceFor(cmd, id, ts){
  if (tier(cmd) !== 2 || FACE_FREE.includes(cmd.t)) return {};
  if (!faceIdHere()){ toast("Changes from HQ need Face ID, and this browser can't do it. Open HQ in Safari on your iPhone.", "warn"); return null; }
  const pkw = faceText(cmd);
  try { return {pkw, pk: await faceId(sha256Sync(challengeText(id, ts, "cmd", [pkw])))}; }
  catch(e){ const n = (e && e.name) || "Error"; S.faceErr = {at: Date.now(), name: n, why: faceWhy(e)};
    toast(n === "NotAllowedError" ? "Face ID was cancelled. Nothing was sent." : "Face ID didn't work here (" + S.faceErr.why + "). Nothing was sent.", "warn"); return null; } }
/** Send one Approvals command. op = what Face ID signs (approve | enroll | remove | addkey), or "" for one that needs
 *  none (decline, and the first passkey, which Vesper confirms with one Telegram card). Resolves to the record or null. */
// Dec 1: every check before Face ID is synchronous, so Face ID is asked inside his tap (an iPhone drops it otherwise).
// S.faceErr keeps the last reason Face ID didn't run, in plain words, for the Approvals tab to show.
const FACE_WHY = {NotAllowedError: DEV.check + " was cancelled, timed out, or this " + (DEV.kind === "desktop" ? "computer" : "phone") + " has no HQ passkey for this address",
  SecurityError: "this address isn't one HQ's passkeys are for", InvalidStateError: "this device's passkey isn't usable here",
  AbortError: DEV.check + " was interrupted", NotSupportedError: "this browser can't do passkeys",
  SameDevice: "that was this computer's own " + DEV.check + ", which Vesper doesn't know yet. Choose your iPhone (scan the code) instead",
  UnknownKey: "this " + (DEV.kind === "desktop" ? "computer" : "phone") + " offered an old HQ passkey Vesper doesn't have. Tap Approve again; HQ now asks only for the one Vesper knows",
  OtherHost: "your " + DEV.check + " for HQ was set up on the other HQ address. Open HQ there, or use Add this device here"};
const faceWhy = e => { const n = (e && e.name) || "Error";
  if (n === "OtherHost" && /^[a-z0-9.-]+$/.test(String(e.message || ""))) return "your " + DEV.check + " for HQ was set up on " + e.message + ". Open HQ at " + e.message + "/hq, or use Add this device here";
  return FACE_WHY[n] || "the browser said " + n; };
const NO_FACE = () => DEV.kind === "desktop" ? "This browser can't do passkeys for HQ. Use Chrome or Edge on Windows, or Safari on a Mac." : "This browser can't do Face ID for HQ. Open HQ in Safari on your iPhone.";
/** fo: faceId options ({phone, not}) for a computer's first passkey, signed by his phone. rec.faced once the check passed. */
async function sendSigned(cmd, label, op, lines, fo){
  if (!keyStr() || !crypto.subtle){ toast("Open HQ from Vesper's private link first.", "warn"); return null; }
  if (S.box.on === false){ toast("HQ's command link is off right now, so this still goes through Telegram.", "warn"); return null; }
  if (navigator.onLine === false){ toast("You're offline. Approvals aren't queued: try again when you're back.", "warn"); return null; }
  const id = uuid(), ts = Date.now(), rec = {id, at: ts, label, st: "sending", tier: 2, mem: true, op: op || cmd.t};
  let pk = null;
  if (op){ if (!faceIdHere()){ S.faceErr = {at: Date.now(), why: "this browser can't do passkeys"}; toast(NO_FACE(), "warn"); return null; }
    try { pk = await faceId(sha256Sync(challengeText(id, ts, op, lines || [])), fo); S.faceErr = null; }
    catch(e){ const n = (e && e.name) || "Error"; S.faceErr = {at: Date.now(), name: n, why: faceWhy(e)};
      toast(n === "NotAllowedError" ? DEV.check + " didn't finish. Nothing was sent." : DEV.check + " didn't work here (" + S.faceErr.why + "). Nothing was sent.", "warn"); emit(); return null; } }
  rec.faced = !!pk;
  if (!(await keys())){ toast("Open HQ from Vesper's private link first.", "warn"); return null; }
  rec.cmd = {command_id: id, id, ts, origin: "hq", ...cmd, ...(pk ? {pk} : {})};
  S.sig.unshift(rec); S.sig = S.sig.slice(0, 20); emit();
  await post(rec);
  if (rec.cmd.value != null) rec.cmd = {...rec.cmd, value: undefined};          // a key's value never stays on this device
  rec.env = undefined;
  if (rec.st === "offline" || rec.st === "manual" || rec.st === "locked"){ rec.st = "failed"; toast("That didn't reach Vesper. Nothing was approved; try again.", "warn"); }
  emit(); tick(); return rec; }
/** Make a passkey on this device for HQ's own site (Face ID, Touch ID or the device PIN). {rec, code} or null.
 *  The first one is confirmed by one Telegram card showing the same code, or by his typed "faceid <code>" to Vesper in
 *  Telegram (Nov 30); a later one needs Face ID from one already set up. */
async function enroll(name, already){
  if (!faceIdHere()){ toast(NO_FACE(), "warn"); return null; }
  let c;
  try { c = await navigator.credentials.create({publicKey: {rp: {id: location.hostname, name: "Mileset HQ"},
      user: {id: crypto.getRandomValues(new Uint8Array(16)), name: "Mileset HQ approvals (" + String(name || DEV.name).slice(0, 30) + ", " + new Date().toLocaleDateString() + ")",
        displayName: "Mileset HQ approvals (" + String(name || DEV.name).slice(0, 30) + ", " + new Date().toLocaleDateString() + ")"},   // Dec 3: tell old setup tries apart
      challenge: crypto.getRandomValues(new Uint8Array(32)), pubKeyCredParams: [{type: "public-key", alg: -7}, {type: "public-key", alg: -257}],
      authenticatorSelection: {authenticatorAttachment: "platform", residentKey: "required", requireResidentKey: true, userVerification: "required"}, attestation: "none", timeout: 60000}}); }
  catch(e){ toast(e && e.name === "NotAllowedError" ? DEV.check + " setup was cancelled." : "This device couldn't make a passkey for HQ.", "warn"); return null; }
  const R = c.response, raw = R.getPublicKey && R.getPublicKey();
  if (!raw){ toast("This browser is too old to set up " + DEV.check + " for HQ. Update it and try again.", "warn"); return null; }
  // Dec 2: a computer that holds no passkey Vesper knows (his Windows PC) is added with his phone: the browser shows a QR
  // code, he scans it with his iPhone and Face ID signs this exact new key. Its own new key can't vouch for itself.
  const viaPhone = !!already && !myKeys().length && DEV.kind === "desktop";   // a phone or iPad signs with its own synced passkey, as before
  ls.set("hq-pk", [...ls.get("hq-pk", []).filter(x => x !== c.id), c.id].slice(-6));
  const spki = new Uint8Array(raw), cred = {id: c.id, spki: b64u(spki), alg: R.getPublicKeyAlgorithm(), rp: location.hostname, name: String(name || "My device").slice(0, 40)};
  const lines = [c.id + "|" + hex(sha256Sync(spki))];                       // plain JS hash, so the check follows the tap at once
  if (viaPhone) toast("Now scan the QR code with your iPhone's camera and use Face ID there. That signs this computer in.", "ok");
  const rec = already ? await sendSigned({t: "passkey", op: "enroll", cred}, "Add " + cred.name + " for approvals", "enroll", lines, viaPhone ? {phone: true, not: c.id} : undefined)
                      : await sendSigned({t: "passkey", op: "enroll", cred}, "Set up Face ID approvals", "", []);
  const code = await codeOf(spki);
  if (rec) rec.code = code;
  return rec ? {rec, code} : null; }

// ---------- sync engine: fast while you're looking, silent when you're not ----------
const due = {}, every = (k, ms) => { if (Date.now() - (due[k] || 0) >= ms){ due[k] = Date.now(); return true; } return false; };
let timer = null, fastUntil = 0;
async function tick(force){
  if (document.visibilityState !== "visible" && !force) return;
  if (S.busy) return; S.busy = true; emit();
  const jobs = [];
  if (force || every("hs", 30e3)) jobs.push(loadState());
  if (force || every("box", Date.now() < fastUntil ? 3e3 : 10e3)) jobs.push(boxPoll());
  if (force || every("live", 15e3)) jobs.push(loadLive());
  if (force || every("tel", 10e3)) jobs.push(loadTel());
  if (force || every("pub", 60e3)) jobs.push(loadPub(force === "user"));
  if (force || every("priv", S.privLive && Date.now() - S.privLive < 3 * 60e3 ? 5 * 60e3 : 60e3)) jobs.push(loadPriv(force === "user"));
  if ((force === "user" || every("order", 5 * 60e3)) && !ghFresh()) jobs.push(loadOrder());
  if ((force === "user" || every("runs", 10 * 60e3)) && !ghFresh()) jobs.push(loadRuns());
  if (force || every("me", 5 * 60e3)) jobs.push(loadMe());
  await Promise.allSettled(jobs);
  if (jobs.length && (S.pub || S.priv || S.live)) S.at = Date.now();
  S.busy = false; emit(); }
function start(){ stop(); timer = setInterval(tick, 3000); }
function stop(){ if (timer){ clearInterval(timer); timer = null; } }
function syncNow(user){ for (const k in due) if (user || ["hs", "box", "live", "pub", "priv", "tel"].includes(k)) due[k] = 0; start(); return tick(user ? "user" : true); }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") syncNow(); else stop(); });
addEventListener("focus", () => { if (!timer) syncNow(); }); addEventListener("pageshow", e => { if (e.persisted) syncNow(); }); addEventListener("online", () => syncNow());
addEventListener("pagehide", stop);

// ---------- plain words ----------
const ROLE = {"ceo-shift": "CEO Shift", "dev-lead": "Dev Lead", "growth-sprint": "Growth Sprint", "product-lead": "Product Lead", instagram: "Social", audit: "Nightly audit",
  worker: "Ship gate", graphics: "Sunday Graphics", "friday-review": "Friday review", scorecard: "Scorecard", "monday-email": "Monday member email", drill: "Recovery drill"};
function plain(s){ let t = String(s || "");
  for (const k in ROLE) t = t.replace(new RegExp("\\b" + k + "\\b", "g"), ROLE[k]);
  return t.replace(/\b(?:https?:\/\/)\S+/g, "").replace(/\b[\w.-]+\/[\w./-]+\.(?:json|md|py|js|mjs|yml|html|jsonl|csv)\b/g, "").replace(/\b[\w-]+\.(?:json|md|py|mjs|yml|jsonl)\b/g, "")
    .replace(/\b(?:claude|upgrade|vesper|fix)\/[\w./-]+/g, "").replace(/\b[0-9a-f]{7,40}\b/g, "").replace(/\bvesper-relay #(\d+)/gi, "Vesper upgrade #$1").replace(/\b(?:Hybrid|PR) ?#(\d+)/g, "app change #$1")
    .replace(/\be2e\b/gi, "phone test").replace(/\bselftest\b/gi, "self-check").replace(/\bCI\b/g, "automatic checks").replace(/\bmay-run\b/g, "start check").replace(/\brunlog\b/gi, "run log")
    .replace(/\bPRs?\b/g, m => m === "PRs" ? "changes" : "change").replace(/\bmerged\b/gi, "shipped").replace(/\(\s*\)/g, "").replace(/\s+([,.;:])/g, "$1").replace(/[ \t]{2,}/g, " ").replace(/^[\s,;:·-]+|[\s,;:·-]+$/g, ""); }
function ago(t){ const ms = Date.now() - (typeof t === "number" ? t : Date.parse(t)); if (!isFinite(ms)) return "";
  const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + "s ago" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : s < 172800 ? "yesterday" : Math.round(s / 86400) + " days ago"; }
function when(t){ const d = new Date(t); if (isNaN(d)) return ""; const now = new Date(), day = d.toDateString() === now.toDateString() ? "" : d.toDateString() === new Date(Date.now() + 864e5).toDateString() ? "tomorrow " : d.toLocaleDateString([], {weekday: "short"}) + " ";
  return day + d.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}).toLowerCase().replace(" ", ""); }
const money = n => "$" + (Math.round((+n || 0) * 100) / 100).toFixed(2);

// ---------- the model the screen draws ----------
const isHeld = p => !/^claude\//.test(p.ref) || /^\s*NEEDS MATTHEW/i.test(p.b || "");   // the ship gate takes every claude/ change except ones marked for his OK
const isFix = p => /^fix\b/i.test(p.t);
function model(){
  const P = S.priv || {}, pub = S.pub || {}, h2 = P.hq2 || {}, o = P.o || {}, x = P.x || {};
  const desks = {}; for (const d of P.d || []) desks[d.id] = d;
  for (const r of pub.r || []) if (!desks[r[0]]) desks[r[0]] = {id: r[0], s: r[1], last: r[2], next: r[3], runs: r[4], sum: "", pubOnly: true};
  const mode = optv("mode") || h2.mode || "normal";
  // pull requests and the ship gate's order
  const L = S.order || [], open = L.filter(p => p.open), mine = new Set((h2.holds || []).map(Number));
  const heldByYou = p => optv("hold:" + p.n) === 1 || (mine.has(p.n) && optv("hold:" + p.n) !== 0);
  const approved = p => optv("ship:" + p.n) === 1 || (h2.approved || []).map(Number).includes(p.n);
  const queue = open.filter(p => !p.draft && !heldByYou(p) && (!isHeld(p) || approved(p))).sort((a, b) => (isFix(b) - isFix(a)) || (a.c < b.c ? -1 : 1));
  const needs = open.filter(p => !p.draft && isHeld(p) && !approved(p) && !heldByYou(p));
  const yours = open.filter(p => !p.draft && heldByYou(p)), drafts = open.filter(p => p.draft);
  const shipped = L.filter(p => p.m && Date.now() - Date.parse(p.m) < 2 * 864e5).sort((a, b) => a.m < b.m ? 1 : -1).slice(0, 8);
  const gate = desks.worker || {}, nextRun = gate.next && Date.parse(gate.next) > Date.now() - 60e3 ? Date.parse(gate.next) : null;
  // what needs his call
  const calls = [];
  for (const p of needs) calls.push({key: "pr:" + p.n, kind: "pr", n: p.n, title: plain(p.t), why: plain(String(p.b).replace(/^\s*NEEDS MATTHEW:?\s*/i, "").split(/\n\s*\n/)[0]).slice(0, 220), url: p.url});
  for (const a of P.a || []){ if (a.k === "pr" && a.repo === "Hybrid"){ if (calls.some(c => c.n === a.n) || !needs.some(p => p.n === a.n)) continue; }
    calls.push({key: (a.k || "x") + ":" + (a.repo || "") + (a.n || String(a.title || "").replace(/\d+/g, "#")), kind: a.k === "pr" ? (a.repo === "Hybrid" ? "pr" : "upgrade") : "ask", n: a.n, title: plain(a.title), why: plain(a.why || ""), url: a.url}); }
  const live = calls.filter(c => !(optv("defer:" + c.key) > Date.now()) && optv("ship:" + c.n) !== 1 && optv("hold:" + c.n) !== 1);
  // spend
  const m = P.money || {}, sp = o.spend || {}, T = (S.tel && S.tel.spend) || null, capDay = T ? +T.cap : +(h2.spend && h2.spend.daily_cap) || CAP;
  const today = T ? +T.today : m.today != null ? +m.today : sp.spent != null ? +sp.spent : null;
  const spend = {known: today != null, today, cap: capDay, limit: T ? +T.limit : m.today_cap != null ? +m.today_cap : sp.cap != null ? +sp.cap : null, month: T ? T.month : m.month, monthCap: T ? T.month_cap : m.month_cap, from: m.from,
    byModel: sp.by_model || null, byJob: sp.by_job || null, runs: sp.runs, hold: T ? T.reason === "spend hold" : !!(h2.spend && h2.spend.throttled), critical: T ? T.reason === "critical only" : !!(h2.spend && h2.spend.critical), live: !!T};
  spend.pct = spend.known ? Math.min(100, Math.round(100 * today / capDay)) : 0;
  const quiet = h2.quiet || null, health = x.health || null;
  const incidents = ((P.inc || {}).rows || []).filter(r => r[2] !== "closed");
  const ok = pub.ok !== false && !incidents.some(r => r[1] === "critical");
  return {P, pub, h2, o, x, desks, mode, queue, needs, yours, drafts, shipped, nextRun, calls: live, spend, quiet, health, incidents, ok, locked: !S.priv,
          feed: (P.f || []).slice(0, 60), me: P.me || null, hs: S.hs || null}; }

return {S, API, CAP, ROLE, IOS_BROWSER, OPEN, offlineCount, keyStr, model, send, ask, sendSigned, faceText, faceFor, enroll, faceIdHere, challengeText, codeOf, sha256, sha256Sync, hex, phrase, plain, ago, when, money, syncNow, loadChecks, ls, optv, tier, blocked, pauseState, relayAge, FINAL,
        on: f => subs.push(f), setToast: f => { toastFn = f; }, toast: (t, k) => toast(t, k), start: () => { start(); return tick(true); }, isFix, isHeld};
})();
HQ.DEV = self.__hqDev.DEV; HQ.myKeys = self.__hqDev.myKeys; delete self.__hqDev;
