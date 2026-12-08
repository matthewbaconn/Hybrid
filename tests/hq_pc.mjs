// Vesper's side of the owner passcode answer (vesper/hqbox.py pc_text + vesper/passcode.py), for HQ's browser tests.
// HQ (hq/core.js pcAnswer) never sends the passcode: it sends pc = {m, r}, HMAC-SHA256 of the command's text under
// PBKDF2-SHA256(passcode, salt). These helpers make a throwaway test salt set and check an answer the way Vesper does.
// TEST-ONLY; nothing here is published.
import crypto from "node:crypto";
const TAG = "mileset-hq-approve-v1";
const FIELDS = ["act", "budget", "day", "end", "id", "key", "mode", "n", "name", "op", "start", "text", "title", "uid", "v", "val", "what", "who"];
/** a fresh test salt set, as Vesper publishes it (fewer rounds than live, still within what HQ accepts) */
export const testKdf = () => ({alg: "PBKDF2-SHA256", it: 100000, vs: crypto.randomBytes(16).toString("base64"), rs: crypto.randomBytes(16).toString("base64")});
export function pcText(c){ let lines;
  if (c.t === "approve") lines = (Array.isArray(c.signs) ? c.signs : []).map(String).sort();
  else if (c.t === "decline") lines = (Array.isArray(c.ids) ? c.ids : []).slice(0, 50).map(String).sort();   // Dec 4: = hqbox.py approvals_cmd decline
  else if (c.t === "addkey") lines = [String(c.name || "").trim().toUpperCase() + "|" + crypto.createHash("sha256").update(String(c.value)).digest("hex")];
  else lines = FIELDS.filter(k => typeof c[k] === "string" || (typeof c[k] === "number" && Number.isFinite(c[k]))).map(k => k + "=" + c[k]).sort();
  return [TAG, String(c.command_id || c.id || ""), String(Math.trunc(+c.ts || 0)), String(c.t || "")].concat(lines).join("\n"); }
const cache = new Map();
const key = (pw, salt, it) => { const k = JSON.stringify([pw, salt, it]);
  if (!cache.has(k)) cache.set(k, crypto.pbkdf2Sync(Buffer.from(pw.normalize("NFKC")), Buffer.from(salt, "base64"), it, 32, "sha256")); return cache.get(k); };
const mac = (k, t) => crypto.createHmac("sha256", k).update(t).digest("hex");
/** the answer HQ should send for command c with passcode pw */
export const pcFor = (c, pw, kdf) => { const t = pcText(c); return {m: mac(key(pw, kdf.vs, kdf.it), t), r: mac(key(pw, kdf.rs, kdf.it), t), k: kdf.vs}; };
/** true when c carries a well-formed answer made with pw (both halves), and no passcode itself */
export const pcIs = (c, pw, kdf) => { if (!c || "pw" in c || !c.pc || typeof c.pc.m !== "string" || typeof c.pc.r !== "string") return false;
  const want = pcFor(c, pw, kdf); return c.pc.m === want.m && c.pc.r === want.r && c.pc.k === want.k; };
/** "" when the command carries no answer at all, "bad" when malformed, else the answer's m */
export const pcShape = c => !c || !c.pc ? "" : (typeof c.pc.m === "string" && /^[0-9a-f]{64}$/.test(c.pc.m) && typeof c.pc.r === "string" && /^[0-9a-f]{64}$/.test(c.pc.r)) ? c.pc.m : "bad";
