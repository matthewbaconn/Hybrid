// The word filter for names people type for others to see (community profile, club name, nickname, workout name).
// Apple's guideline 1.2 asks for one. The lists are base64 only so this public file isn't a page of slurs.
//   HARD: refused anywhere in the text, even glued to other letters.   SOFT: refused as a word of its own.
const un = s => atob(s).split(" ");
const HARD = un("bmlnZ2VyIG5pZ2dhIGZhZ2dvdCByZXRhcmQgdHJhbm55IHdldGJhY2sgY3VudCBmdWNrIGJpdGNoIHdob3JlIHBvcm4gaGl0bGVyIHJhcGlzdCBwZWRvcGhpbGUga2tr");
const SOFT = un("ZmFnIHNwaWMgY2hpbmsga2lrZSBnb29rIGNvb24gc2hpdCBkaWNrIGNvY2sgcHVzc3kgYXNzIGFzc2hvbGUgc2x1dCByYXBlIG5hemkgc2V4IHRpdHMgcGVuaXMgdmFnaW5hIGN1bSBqaXp6IGRpbGRvIGJhc3RhcmQgdHdhdCB3YW5rZXIgcGVkbyBmdWsgZnVja2luZyBmdWNrZXIgaGVpbA==");
const OK = ["scunthorpe"];
// names nobody but Mileset may use
const RESERVED = ["mileset", "vesper", "admin", "administrator", "support", "moderator", "official", "staff", "founder"];
/* key(s): the caller's "looks the same" form (nickKey in worker.js: accents, look-alike letters, 0/o, 1/i/l, 5/s). The lists go
   through the same form, so "sh1t" and "shit" compare equal. */
export function badWords(text, key){
  const raw = String(text || "").toLowerCase(), all = key(raw.split(/\s+/).filter(w => !OK.includes(w)).join(" "));
  if (HARD.some(w => all.includes(key(w)))) return true;
  const soft = new Set(SOFT.map(key)), words = raw.split(/[^\p{L}\p{N}@$|]+|_/u).map(w => key(w.replace(/@/g, "a").replace(/\$/g, "s"))).filter(Boolean);
  if (words.some(w => soft.has(w))) return true;
  // letters spaced out: "s h i t"
  return words.length > 2 && words.every(w => w.length === 1) && soft.has(words.join(""));
}
export const reservedName = (text, key) => { const k = key(text); return RESERVED.some(w => k === key(w) || k.startsWith(key("mileset"))); };
