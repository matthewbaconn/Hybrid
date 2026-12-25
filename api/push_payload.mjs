import * as webPush from "@block65/webcrypto-web-push";

const encoder = new TextEncoder();
// aes128gcm header, record delimiter and authentication tag.
const WEB_LIMIT = 4096 - 86 - 1 - 16;

// Measure the actual JSON, including escaped quotes, control characters and platform fields.
// alert belongs to the freshly built payload, never the caller's message.
export function pushJSON(payload, alert, limit){
  const json = JSON.stringify(payload);
  if (encoder.encode(json).length <= limit) return json;
  const payloadBody = String(alert.body || "");
  let prefix = "";
  alert.body = "…";
  let remaining = limit - encoder.encode(JSON.stringify(payload)).length;
  if (remaining < 0) throw new RangeError("Push metadata exceeds payload limit");
  for (const char of payloadBody){
    remaining -= encoder.encode(JSON.stringify(char)).length - 2; // exclude surrounding quotes
    if (remaining < 0) break;
    prefix += char;
  }
  alert.body = prefix.trimEnd() + "…";
  return JSON.stringify(payload);
}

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
