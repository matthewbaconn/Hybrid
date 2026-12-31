// Dec 14 security review: App Store receipts and notifications are signed by Apple's real chain, whose root (Apple Root
// CA - G3) is a P-384 key. The old check only knew P-256, so every real receipt failed. This builds Apple-shaped chains
// (P-384 root, intermediate with Apple's WWDR marker, P-256 leaf with Apple's receipt marker) and checks that they pass,
// and that look-alikes without Apple's markers, wrong roots and tampering fail.   Pure, no network: node tests/apple_chain.mjs
import {verifyAppleJws} from "../api/billing.mjs";
import {chain, jws} from "./apple_chain_kit.mjs";

let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const passes = async (j, env) => { try { await verifyAppleJws(j, env); return true; } catch { return false; } };
const tx = {productId: "mileset_monthly", transactionId: "t1", originalTransactionId: "o1"};

for (const midCurve of ["P-256", "P-384"]){
  const c = chain({midCurve}), env = {APPLE_TEST_ROOT_SHA256: c.pin, APPLE_TEST_SHAPE: "1"};
  ok(await passes(jws(c, tx), env), "Apple-shaped chain with a P-384 root and " + midCurve + " intermediate verifies");
  ok(!(await passes(jws(c, tx).slice(0, -4) + "AAAA", env)), midCurve + ": a tampered signature fails");
  ok(!(await passes(jws(c, tx), {APPLE_TEST_SHAPE: "1"})), midCurve + ": the same chain fails against Apple's real root pin");
}
{
  const c = chain({leafMarks: []}), env = {APPLE_TEST_ROOT_SHA256: c.pin, APPLE_TEST_SHAPE: "1"};
  ok(!(await passes(jws(c, tx), env)), "a leaf without Apple's receipt-signing marker fails");
}
{
  const c = chain({midMarks: []}), env = {APPLE_TEST_ROOT_SHA256: c.pin, APPLE_TEST_SHAPE: "1"};
  ok(!(await passes(jws(c, tx), env)), "an intermediate without Apple's WWDR marker fails");
}
{
  const c = chain(), env = {APPLE_TEST_ROOT_SHA256: c.pin, APPLE_TEST_SHAPE: "1"};
  ok(!(await passes(jws(c, tx, [c.x5c[0], c.x5c[2]]), env)), "a chain that skips the intermediate fails");
  const other = chain();
  ok(!(await passes(jws(c, tx, [c.x5c[0], other.x5c[1], c.x5c[2]]), env)), "an intermediate the root didn't sign fails");
}
{
  const c = chain({rootCurve: "P-256"}), env = {APPLE_TEST_ROOT_SHA256: c.pin};
  ok(await passes(jws(c, tx), env), "older all-P-256 test chains still verify");
}
console.log(failed ? failed + " failed" : "all Apple chain checks pass");
process.exit(failed ? 1 : 0);
