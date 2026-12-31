// The website sends part of a video when a browser asks for part of it (api/range.mjs, and the real Worker's website proxy). iPhone Safari opens every
// video by asking for its first two bytes, and won't play it when the whole file comes back.   node tests/video_range.mjs   (needs npm install in api/)
import { rangeOf, withRange } from "../api/range.mjs";
let bad = 0; const t = (ok, name) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name); };
const ten = () => new Response("0123456789", {headers: {"Content-Type": "video/mp4", ETag: '"a"'}}), ask = (range, o = {}) => withRange(new Request("https://x/v.mp4", {method: o.method || "GET", headers: {...(range ? {Range: range} : {}), ...o.h}}), o.res || ten());
let r = await ask("bytes=0-1"); t(r.status === 206 && r.headers.get("Content-Range") === "bytes 0-1/10" && r.headers.get("Content-Length") === "2" && await r.text() === "01", "the first two bytes: 206");
r = await ask("bytes=4-"); t(r.status === 206 && await r.text() === "456789", "from the middle to the end"); r = await ask("bytes=-3"); t(await r.text() === "789", "the last three");
r = await ask("bytes=8-99"); t(r.headers.get("Content-Range") === "bytes 8-9/10" && await r.text() === "89", "past the end is cut to the end"); r = await ask("bytes=10-"); t(r.status === 416 && r.headers.get("Content-Range") === "bytes */10", "outside the file: 416");
r = await ask(""); t(r.status === 200 && r.headers.get("Accept-Ranges") === "bytes" && await r.text() === "0123456789", "no range: the whole file"); r = await ask("bytes=0-1,4-5"); t(r.status === 200 && await r.text() === "0123456789", "several ranges: the whole file");
r = await ask("bytes=0-1", {h: {"If-Range": '"old"'}}); t(r.status === 200, "a changed file is sent whole"); r = await ask("bytes=0-1", {h: {"If-Range": '"a"'}}); t(r.status === 206, "an unchanged one in parts");
r = await ask("bytes=0-1", {res: new Response("no", {status: 404})}); t(r.status === 404, "a missing file stays missing"); t(rangeOf("bytes=5-2", 10) === null && rangeOf("junk", 10) === null, "nonsense is ignored");
/* the real Worker, with the site's files answered here */
globalThis.caches ??= {default: {match: async () => undefined, put: async () => {}}};
const W = (await import("../api/worker.js")).default, type = u => /mp4/.test(u) ? "video/mp4" : /html|\/$/.test(u) ? "text/html" : "image/webp";
globalThis.fetch = async u => new Response("0123456789", {headers: {"Content-Type": type(String(u.url || u))}});
const env = {DB: {prepare: () => ({bind(){ return this; }, first: async () => null, run: async () => ({}), all: async () => ({results: []})})}}, ctx = {waitUntil(){}, passThroughOnException(){}};
const get = (p, h = {}) => W.fetch(new Request("https://milesetapp.com" + p, {headers: h}), env, ctx);
r = await get("/hero-loop.mp4", {Range: "bytes=0-1"}); t(r.status === 206 && r.headers.get("Content-Range") === "bytes 0-1/10" && !!r.headers.get("Strict-Transport-Security") && await r.text() === "01", "the website: an iPhone gets the two bytes it asked for, with our usual headers");
r = await get("/hero-loop.mp4"); t(r.status === 200 && await r.text() === "0123456789", "the website: other browsers get the whole video");
r = await get("/today.webp", {Range: "bytes=0-1"}); t(r.status === 200 && await r.text() === "0123456789", "pictures are sent as before");
console.log(bad ? bad + " FAILED" : "video ranges: all checks pass"); process.exit(bad ? 1 : 0);
