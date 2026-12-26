import assert from "node:assert/strict";
import {test} from "node:test";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {webPushData, postWebPush, pushOutcome} from "../api/push_payload.mjs";
import {apnsRequest} from "../api/apns.mjs";

const {encryptNotification} = createRequire(new URL("../api/package.json", import.meta.url))("@block65/webcrypto-web-push");
const pair = await crypto.subtle.generateKey({name:"ECDH", namedCurve:"P-256"}, true, ["deriveBits"]);
const sub = {keys: {p256dh: Buffer.from(await crypto.subtle.exportKey("raw", pair.publicKey)).toString("base64url"),
  auth: Buffer.alloc(16).toString("base64url")}};
const msg = {title:"Café", body:"Ready 🏃", tag:"run", url:"./#recap=1"};
const long = {...msg, body:'🏃é "go"\n'.repeat(1000)};
const apple = m => apnsRequest({}, {token:"fake"}, m, "fake").init.body;

function check(alert){
  assert.equal(alert.title, msg.title);
  assert.ok(alert.body.endsWith("…"));
  assert.ok(alert.body.isWellFormed());
  assert.ok(alert.body.length > 1 && long.body.startsWith(alert.body.slice(0,-1)));
}

test("ordinary JSON stays byte identical", () => {
  assert.equal(webPushData(msg), JSON.stringify({url:"./#today", ...msg}));
  assert.equal(apple(msg), JSON.stringify({aps:{alert:{title:msg.title, body:msg.body}, sound:"default", "thread-id":msg.tag}, url:msg.url}));
});

test("a 413 is recorded and retried once without padding", async () => {
  const key = await crypto.subtle.generateKey({name:"ECDSA", namedCurve:"P-256"}, true, ["sign","verify"]);
  const vapid = {subject:"mailto:test@example.org", privateKey:(await crypto.subtle.exportKey("jwk", key.privateKey)).d,
    publicKey:Buffer.from(await crypto.subtle.exportKey("raw", key.publicKey)).toString("base64url")};
  for (const statuses of [[201], [500], [413,201], [413,413]]){
    const sizes = [];
    let recorded = 0;
    const result = await postWebPush(msg, "topic", {...sub, endpoint:"https://example.org/push"}, vapid, () => recorded++, async (_, init) => {
      assert.equal(Number(init.headers["content-length"]), init.body.byteLength);
      sizes.push(init.body.byteLength);
      return new Response(null, {status:statuses[sizes.length - 1]});
    });
    assert.equal(result.status, statuses.at(-1));
    assert.equal(recorded, statuses.length - 1);
    assert.deepEqual(sizes, statuses.length === 1 ? [4096] : [4096, Buffer.byteLength(webPushData(msg)) + 103]);
  }
});

test("web push fits after encryption", async () => {
  const original = Buffer.from(JSON.stringify({url:"./#today", ...long}));
  assert.ok(original.byteLength + 103 > 4096);
  await assert.rejects(encryptNotification(sub, original), /maximum is 3993/);
  const data = webPushData(long);
  const encrypted = await encryptNotification(sub, Buffer.from(data));
  assert.ok(encrypted.byteLength <= 4096);
  const parsed = JSON.parse(data);
  check(parsed);
  assert.equal(parsed.url, msg.url);
  assert.equal(parsed.tag, msg.tag);
});

test("APNs includes its wrapper in the byte budget", () => {
  const data = apple(long);
  assert.ok(Buffer.byteLength(data) <= 4096, Buffer.byteLength(data) + " bytes");
  const parsed = JSON.parse(data);
  check(parsed.aps.alert);
  assert.equal(parsed.url, msg.url);
  assert.equal(parsed.aps["thread-id"], msg.tag);
});

test("an expired subscription is housekeeping, not a failed push", () => {
  for (const st of [404, 410]) assert.deepEqual(pushOutcome(st, false), {remove: true, ok: true, detail: "expired subscription removed (" + st + ")"});
  assert.deepEqual(pushOutcome(201, true), {remove: false, ok: true, detail: null});
  for (const st of [400, 403, 413, 429, 500]) assert.deepEqual(pushOutcome(st, false), {remove: false, ok: false, detail: "HTTP " + st});
  // the worker must log through it: no push event is ever logged failed for a removal or for a recovered 413
  const w = readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
  assert.ok(!/logEvent\(env, "push", false, "expired subscription/.test(w));
  assert.ok(!/logEvent\(env, "push", false, "HTTP 413"\)/.test(w));
});
