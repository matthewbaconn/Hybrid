// Apple-shaped certificate chains and signed App Store messages for tests: a P-384 root, an intermediate with Apple's WWDR marker and a
// leaf with Apple's receipt marker, all made up on the spot. Used by tests/apple_chain.mjs and tests/store_hooks.mjs.
import crypto from "node:crypto";
const derLen = n => n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]);
const tlv = (tag, ...p) => { const b = Buffer.concat(p.map(x => Buffer.isBuffer(x) ? x : Buffer.from(x))); return Buffer.concat([Buffer.from([tag]), derLen(b.length), b]); };
const seq = (...p) => tlv(0x30, ...p), set = (...p) => tlv(0x31, ...p);
const int = n => tlv(0x02, Buffer.from([n]));
const oid = hex => tlv(0x06, Buffer.from(hex, "hex"));
const SHA256 = oid("2a8648ce3d040302"), SHA384 = oid("2a8648ce3d040303");
const LEAF_MARK = "2a864886f76364060b01", WWDR_MARK = "2a864886f76364060201";   // 1.2.840.113635.100.6.11.1 and .6.2.1
const dn = cn => seq(set(seq(oid("550403"), tlv(0x0c, Buffer.from(cn)))));
const validity = seq(tlv(0x17, Buffer.from("260101000000Z")), tlv(0x17, Buffer.from("300101000000Z")));
const ext = marks => marks.length ? tlv(0xa3, seq(...marks.map(m => seq(oid(m), tlv(0x04, Buffer.from([0x05, 0x00])))))) : Buffer.alloc(0);
const derInt = b => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; const s = b.subarray(i); return tlv(0x02, s[0] & 0x80 ? Buffer.concat([Buffer.from([0]), s]) : s); };
function cert(cn, pub, issuer, issuerKey, issuerCurve, serial, marks){
  const alg = issuerCurve === "P-384" ? SHA384 : SHA256, hash = issuerCurve === "P-384" ? "sha384" : "sha256";
  const tbs = seq(tlv(0xa0, int(2)), int(serial), seq(alg), dn(issuer), validity, dn(cn), pub.export({type: "spki", format: "der"}), ext(marks));
  const sig = crypto.sign(hash, tbs, {key: issuerKey, dsaEncoding: "ieee-p1363"}), h = sig.length / 2;
  return seq(tbs, seq(alg), tlv(0x03, Buffer.concat([Buffer.from([0]), seq(derInt(sig.subarray(0, h)), derInt(sig.subarray(h)))])));
}
const kp = c => crypto.generateKeyPairSync("ec", {namedCurve: c});
export function chain({rootCurve = "P-384", midCurve = "P-256", leafMarks = [LEAF_MARK], midMarks = [WWDR_MARK]} = {}){
  const root = kp(rootCurve), mid = kp(midCurve), leaf = kp("P-256");
  const rootDer = cert("Root", root.publicKey, "Root", root.privateKey, rootCurve, 1, []);
  const midDer = cert("WWDR", mid.publicKey, "Root", root.privateKey, rootCurve, 2, midMarks);
  const leafDer = cert("Leaf", leaf.publicKey, "WWDR", mid.privateKey, midCurve, 3, leafMarks);
  return {x5c: [leafDer, midDer, rootDer].map(d => d.toString("base64")), pin: crypto.createHash("sha256").update(rootDer).digest("hex"), leafKey: leaf.privateKey};
}
export function jws(c, payload, x5c = c.x5c){
  const head = Buffer.from(JSON.stringify({alg: "ES256", x5c})).toString("base64url"), body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return head + "." + body + "." + crypto.sign("sha256", Buffer.from(head + "." + body), {key: c.leafKey, dsaEncoding: "ieee-p1363"}).toString("base64url");
}
