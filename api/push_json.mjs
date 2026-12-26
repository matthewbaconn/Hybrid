// On its own, with no packages, so api/apns.mjs (and the weather code that uses its token signing) loads without the web push library.
const encoder = new TextEncoder();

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
