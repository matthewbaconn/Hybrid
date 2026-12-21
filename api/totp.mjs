// Pure WebCrypto RFC 6238 TOTP (SHA-1, 6 digits, 30s) + common/breached password check for Mileset

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

// Local common / breached password blocklist (kept free, zero external calls).
// Allows realistic automated test passwords while blocking top leaked/trivial patterns >=10 chars.
const COMMON_PASSWORDS = new Set([
  "1234567890", "1234567891", "123456789a", "0123456789", "0987654321",
  "1111111111", "0000000000", "2222222222", "1212121212", "1q2w3e4r5t",
  "qwerty1234", "qwertyuiop", "asdfghjkl1", "zxcvbnm123", "passw0rd12",
  "password1!", "password12", "password1234", "password01", "letmein123",
  "welcome123", "admin12345", "iloveyou12", "sunshine12", "princess12",
  "football12", "baseball12", "dragon1234", "monkey1234", "trustno123",
  "mileset123", "milesetapp", "milesetrun", "hybrid1234", "marathon12"
]);

export function checkNewPassword(pw, email = ""){
  const s = String(pw || "");
  if (s.length < 10 || s.length > 200){
    return "Use a password of at least 10 characters.";
  }
  const low = s.toLowerCase().trim();
  if (COMMON_PASSWORDS.has(low) || /^(.)\1+$/.test(s)){
    return "That password is too common or easy to guess. Pick a stronger passphrase.";
  }
  if (!/[A-Z]/.test(s)){
    return "Include at least one capital letter.";
  }
  if (!/[^A-Za-z0-9\s]/.test(s)){
    return "Include at least one special character.";
  }
  const em = String(email || "").trim().toLowerCase();
  const local = em.split("@")[0];
  if (em && (low === em || (local && local.length >= 4 && low === local))){
    return "Don't use your email address as your password.";
  }
  return null;
}

export function b32Encode(bytes){
  let bits = 0, val = 0, out = "";
  for (const b of bytes){
    val = (val << 8) | b;
    bits += 8;
    while (bits >= 5){
      out += B32[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}

export function b32Decode(str){
  const clean = String(str || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, val = 0;
  const out = [];
  for (const ch of clean){
    const idx = B32.indexOf(ch);
    if (idx < 0) continue;
    val = (val << 5) | idx;
    bits += 5;
    if (bits >= 8){
      out.push((val >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function generateTotpSecret(){
  return b32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

export function otpauthUri(email, secret){
  const label = encodeURIComponent("Mileset:" + String(email || "").trim().toLowerCase());
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=Mileset&algorithm=SHA1&digits=6&period=30`;
}

export async function totpAt(secretB32, counter){
  const keyBytes = b32Decode(secretB32);
  if (keyBytes.length < 10) return null;
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const msg = new Uint8Array(8);
  let c = BigInt(counter);
  for (let i = 7; i >= 0; i--){ msg[i] = Number(c & 0xffn); c >>= 8n; }
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const off = sig[sig.length - 1] & 0x0f;
  const code = ((sig[off] & 0x7f) << 24) | ((sig[off + 1] & 0xff) << 16) | ((sig[off + 2] & 0xff) << 8) | (sig[off + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export async function verifyTotp(secretB32, code, nowMs = Date.now()){
  const clean = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const step = Math.floor(nowMs / 30_000);
  for (const d of [-1, 0, 1]){
    const expected = await totpAt(secretB32, step + d);
    if (expected && safeStrEq(expected, clean)) return true;
  }
  return false;
}

function safeStrEq(a, b){
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function generateBackupCodes(count = 8){
  const alpha = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const out = [];
  for (let i = 0; i < count; i++){
    const b = crypto.getRandomValues(new Uint8Array(8));
    let s = "";
    for (let j = 0; j < 8; j++) s += alpha[b[j] % alpha.length];
    out.push(s.slice(0, 4) + "-" + s.slice(4));
  }
  return out;
}
