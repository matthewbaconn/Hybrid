"use strict";
/* HQ > Members > Email (Boss, Jan 1, 2027: "an easier way to message people ... a way to send them a email"). One full screen, three
   steps: write, see it exactly as it arrives, send. A group always gets one more question with the number of people. The server
   (api/hq_mail.mjs) takes only the owner's own Mileset sign-in, decides who may get it, and refuses if the number has changed.
   What he types stays in memory: never written to this device. */
(() => {
const {plain} = HQ;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const $ = (s, r = document) => r.querySelector(s), many = n => n + " " + (+n === 1 ? "person" : "people");
const W = {on: false, step: "", to: null, subject: "", message: "", key: "", see: null, sure: false, busy: false, err: "", done: null, from: null};
const newKey = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, "0")).join("");
const WHY = {unsubscribed: "unsubscribed", bounced: "their address bounced or blocked us", today: "already has an email today", gone: "no longer a member"};
const api = (path, body) => HQ.members.api("POST", "/api/admin/write/" + path, body, HQ.members.token());
const keep = () => { const s = $("#wr-s"), m = $("#wr-m"); if (s) W.subject = s.value; if (m) W.message = m.value; };
const draft = () => ({ids: W.to.ids, subject: W.subject, message: W.message});

/** x: {ids, name} for one member, or {ids, name, group: true} for a group; subject: words to start from */
function open(x){ const same = W.to && W.to.ids.join() === x.ids.join() && !W.done;   // the same people again: what he typed is still there
  if (!same) Object.assign(W, {subject: x.subject || "", message: "", key: newKey()});
  Object.assign(W, {on: true, to: x, step: "write", see: null, sure: false, busy: false, err: "", done: null, from: document.activeElement}); draw(); const f = $("#wr-s"); if (f) (f.value ? $("#wr-m") : f).focus(); }
function close(){ if (W.busy) return; keep(); W.on = false; const el = $("#wr-sheet"), f = W.from; W.from = null; if (el){ el.hidden = true; el.innerHTML = ""; }
  if (!$("#mb-sheet") || $("#mb-sheet").hidden) document.documentElement.classList.remove("lb-lock"); if (f && f.isConnected) f.focus({preventScroll: true}); }

function out(S){ const by = {}; for (const o of S.out) (by[o.why] = by[o.why] || []).push(o.name); return Object.entries(by); }
function write(){ const g = W.to.group, hi = W.to.name.trim().split(/\s+/)[0];
  return `<div class="wr-b"><label class="mb-fld"><span>Subject</span><input id="wr-s" type="text" maxlength="120" autocomplete="off" value="${esc(W.subject)}"></label>
    <label class="mb-fld"><span>Message</span><textarea id="wr-m" rows="9" maxlength="8000">${esc(W.message)}</textarea></label>
    <p class="wr-n">It opens with "Hey ${g ? "(first name)" : esc(hi)}," and is signed The Mileset Team. Replies come to your inbox.</p><p class="wr-n" id="wr-i"${/\bI('m|'ll|'ve|'d)?\b/.test(W.message) ? "" : " hidden"}>Mileset emails say "we" instead of "I".</p>
    ${W.err ? `<p class="mb-err" role="alert">${esc(W.err)}</p>` : ""}<button type="button" class="btn yes wr-go" data-wr="see"${W.busy ? " disabled" : ""}>${W.busy ? "Checking…" : "See it first"}</button></div>`; }
function look(){ const S = W.see, g = W.to.group, L = out(S);
  const left = g ? L.map(([why, n]) => `<p class="wr-n">${esc(many(n.length))} left out: ${esc(WHY[why] || "can't get it")}.</p>`).join("") : "";
  const names = g && S.n ? `<details class="wr-who"><summary>Who gets it</summary><p>${S.to.map(esc).join(", ")}</p></details>` : "";
  const warn = S.warn.map(w => `<p class="em-w">${esc(w)}</p>`).join(""), err = W.err ? `<p class="mb-err" role="alert">${esc(W.err)}</p>` : "";
  if (!S.n) return `<div class="wr-b"><p class="wr-no">${g ? "Nobody in this group can get an email right now." : `${esc(W.to.name)} can't get this: ${esc(WHY[(S.out[0] || {}).why] || "they can't get emails")}.`}</p>${left}${err}<button type="button" class="btn" data-wr="edit">Back</button></div>`;
  const send = !g ? `<button type="button" class="btn yes" data-wr="send"${W.busy ? " disabled" : ""}>${W.busy ? "Sending…" : S.warn.length ? "Send anyway" : "Send"}</button>`
    : W.sure ? `<button type="button" class="btn yes" data-wr="send"${W.busy ? " disabled" : ""}>${W.busy ? "Sending…" : "Yes, send to " + many(S.n)}</button>` : `<button type="button" class="btn yes" data-wr="sure">Send to ${many(S.n)}</button>`;
  return `<iframe title="The email as it arrives" sandbox="" referrerpolicy="no-referrer"></iframe><div class="wr-f">${W.sure ? `<p class="mb-ask">Send this email to <b>${many(S.n)}</b>? It can't be taken back.</p>` : left + names}${warn}${err}<div class="wr-a"><button type="button" class="btn" data-wr="${W.sure ? "unsure" : "edit"}"${W.busy ? " disabled" : ""}>${W.sure ? "Cancel" : "Edit"}</button>${send}</div></div>`; }
function after(){ const r = W.done, bad = r.failed + r.unsure;
  return `<div class="wr-b"><p class="wr-no">${r.sent ? `Sent to ${W.to.group ? esc(many(r.sent)) : esc(W.to.name)}.` : "It wasn't sent."}</p>${r.failed ? `<p class="wr-n">${esc(many(r.failed))} didn't get it: our email service refused those.</p>` : ""}${
    r.unsure ? `<p class="wr-n">Our email service didn't answer for ${esc(many(r.unsure))}, so it may have arrived. Look under Growth > Emails before you write again.</p>` : ""}${bad ? "" : `<p class="wr-n">It shows on ${W.to.group ? "each member's" : "their"} page under Emails.</p>`}<button type="button" class="btn yes" data-wr="close">Done</button></div>`; }
function draw(){ if (!W.on) return; let el = $("#wr-sheet");
  if (!el){ el = document.createElement("div"); el.id = "wr-sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "wr-t"); document.body.appendChild(el); }
  const top = W.step === "see" ? W.subject.trim() : W.step === "done" ? "Email" : "New email";
  el.innerHTML = `<header><button type="button" class="em-bk" data-wr="close"${W.busy ? " disabled" : ""}>${W.step === "done" ? "Close" : "Cancel"}</button><h2 id="wr-t" tabindex="-1">${esc(top)}</h2><p>To ${esc(W.to.name)}${W.step !== "see" && W.to.group ? " · " + esc(many(W.to.ids.length)) : W.step === "see" && W.to.group ? " · " + esc(many(W.see.n)) : ""} · From hello@milesetapp.com</p></header>${W.step === "write" ? write() : W.step === "see" ? look() : after()}`;
  const f = $("iframe", el); if (f) f.srcdoc = W.see.html;
  el.hidden = false; document.documentElement.classList.add("lb-lock"); }
const said = e => e.status === 401 || e.status === 403 ? "Your Mileset sign-in ended. Close this and sign in again under Members." : e.status ? plain(e.message) : "";
async function act(what){ if (what === "close") return close(); if (W.busy) return;
  keep(); W.err = "";
  if (what === "edit"){ W.step = "write"; W.see = null; W.sure = false; draw(); return $("#wr-m").focus(); }
  if (what === "sure" || what === "unsure"){ W.sure = what === "sure"; draw(); return $("#wr-sheet .wr-a .btn").focus(); }
  if (what === "see"){ if (!W.subject.trim() || W.message.trim().length < 5){ W.err = !W.subject.trim() ? "Add a subject." : "Write a message."; return draw(); }
    W.busy = true; draw(); try { W.see = await api("preview", draft()); W.step = "see"; } catch(e){ W.err = said(e) || "Couldn't reach Mileset. Check the connection and try again."; }
    W.busy = false; draw(); return $("#wr-t").focus({preventScroll: true}); }
  if (what === "send" && W.see && (!W.to.group || W.sure)){ W.busy = true; draw();
    try { const r = await api("send", {...draft(), key: W.key, n: W.see.n});
      if (r.again){ W.see = r.again; W.sure = false; W.err = "Who can get this just changed, so nothing was sent. Look again, then send."; }
      else if (!r.sent && !r.unsure){ W.key = newKey(); W.sure = false; W.err = "Our email service refused it, so nothing was sent. What you wrote is still here. Try again in a minute."; }
      else { W.done = r; W.step = "done"; if (r.sent && HQ.members.mailed) HQ.members.mailed(); } }
    catch(e){ W.err = said(e) || "The answer didn't come back. Press Send again: the same email can't go out twice."; }
    W.busy = false; draw(); $("#wr-t").focus({preventScroll: true}); } }
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-wr]"); if (b) act(b.dataset.wr); });
document.addEventListener("input", e => { if (/^wr-[sm]$/.test(e.target.id)){ const x = $("#wr-sheet .mb-err"); if (x) x.remove(); W.err = ""; } if (e.target.id === "wr-m") $("#wr-i").hidden = !/\bI('m|'ll|'ve|'d)?\b/.test(e.target.value.replace(/’/g, "'")); });
document.addEventListener("keydown", e => { if (!W.on) return; if (e.key === "Escape"){ e.preventDefault(); e.stopImmediatePropagation(); return close(); }
  if (e.key === "Tab"){ e.stopImmediatePropagation(); const f = [...document.querySelectorAll("#wr-sheet button:not([disabled]), #wr-sheet input, #wr-sheet textarea, #wr-sheet summary, #wr-sheet iframe")], a = document.activeElement; if (!f.length) return;
    if (!a.closest("#wr-sheet") || (!e.shiftKey && a === f[f.length - 1])){ e.preventDefault(); f[0].focus(); } else if (e.shiftKey && (a === f[0] || a.id === "wr-t")){ e.preventDefault(); f[f.length - 1].focus(); } } }, true);
HQ.write = {open};
})();
