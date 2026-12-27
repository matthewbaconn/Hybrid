import * as webPush from "@block65/webcrypto-web-push";
import { pushJSON } from "./push_json.mjs";

const encoder = new TextEncoder();
// aes128gcm header, record delimiter and authentication tag.
const WEB_LIMIT = 4096 - 86 - 1 - 16;

export function webPushData(msg){
  const payload = {url: "./#today", ...msg};
  return pushJSON(payload, payload, WEB_LIMIT);
}

export async function postWebPush(msg, topic, sub, vapid, record413, send = fetch){
  const data = webPushData(msg);
  const payload = await webPush.buildPushPayload({data, options: {ttl: 6 * 3600, urgency: "high", topic}}, sub, vapid);
  const response = await send(sub.endpoint, payload);
  // v2 pads even a short message to 4096 bytes. Only retry a definite refusal,
  // and only when removing that padding will make the request smaller.
  if (response.status !== 413) return response;
  const bytes = encoder.encode(data);
  if (bytes.length >= WEB_LIMIT) return response;
  await record413();
  await response.body?.cancel();
  const body = await webPush.encryptNotification(sub, bytes, {pad: false});
  return send(sub.endpoint, {...payload, body, headers: {...payload.headers, "content-length": String(body.byteLength)}});
}

/** How a web push answer is logged. An expired or unsubscribed endpoint (404/410) is routine housekeeping, not a failed push
 *  (Dec 14 did the same for iPhone tokens); the 413 retry logs a failure only if the retry is refused as well. */
export function pushOutcome(status, ok){
  if (status === 404 || status === 410) return {remove: true, ok: true, detail: "expired subscription removed (" + status + ")"};
  if (ok) return {remove: false, ok: true, detail: null};
  return {remove: false, ok: false, detail: "HTTP " + status};
}
