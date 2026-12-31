// Does the App Store still have the old look (version 1.0)? Asked by the website's homepage only (/api/founding?store=1), so the small line under the
// launch video, "The new look reaches the iPhone app in its next update.", goes by itself once 1.1 is out. (Boss, Dec 31, 2026: not there once Apple approves.)
// Only a clear "1.0" from Apple says yes. An error, a slow answer, another app or a version we can't read says no: the line stays away.
let memo = {at: 0, v: false};
export const isOld = version => /^1\.0(\.\d+)*$/.test(String(version || ""));
export async function oldLook(env, id, now = Date.now()){
  if (now - memo.at < 3e5) return memo.v;   // Apple is asked at most every 5 minutes per server
  let v = false;
  try {
    const r = await fetch((env.APP_LOOKUP_URL || "https://itunes.apple.com/lookup") + "?country=us&bundleId=" + encodeURIComponent(id) + "&t=" + Math.floor(now / 3e5), {cf: {cacheTtl: 0}, signal: AbortSignal.timeout(2000)});
    if (r.ok) v = ((await r.json()).results || []).some(a => a && a.bundleId === id && isOld(a.version));
  } catch(e){}
  memo = {at: now, v}; return v;
}
