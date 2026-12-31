// The website sends part of a video when a browser asks for part of it (api/range.mjs, and the real Worker's website proxy). iPhone Safari opens every
// video by asking for its first two bytes, and won't play it when the whole file comes back.   node tests/video_range.mjs   (needs npm install in api/)
import { rangeOf, withRange } from "../api/range.mjs";
let bad = 0; const t = (ok, name) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name); };
const ten = () => new Response("0123456789", {headers: {"Content-Type": "video/mp4", "Content-Length": "10", ETag: '"a"'}}), ask = (range, o = {}) => withRange(new Request("https://x/v.mp4", {method: o.method || "GET", headers: {...(range ? {Range: range} : {}), ...o.h}}), o.res || ten());
let r = await ask("bytes=0-1"); t(r.status === 206 && r.headers.get("Content-Range") === "bytes 0-1/10" && r.headers.get("Content-Length") === "2" && await r.text() === "01", "the first two bytes: 206");
r = await ask("bytes=4-"); t(r.status === 206 && await r.text() === "456789", "from the middle to the end"); r = await ask("bytes=-3"); t(await r.text() === "789", "the last three");
r = await ask("bytes=8-99"); t(r.headers.get("Content-Range") === "bytes 8-9/10" && await r.text() === "89", "past the end is cut to the end"); r = await ask("bytes=10-"); t(r.status === 416 && r.headers.get("Content-Range") === "bytes */10", "outside the file: 416");
r = await ask(""); t(r.status === 200 && r.headers.get("Accept-Ranges") === "bytes" && await r.text() === "0123456789", "no range: the whole file"); r = await ask("bytes=0-1,4-5"); t(r.status === 200 && await r.text() === "0123456789", "several ranges: the whole file");
r = await ask("bytes=0-1", {h: {"If-Range": '"old"'}}); t(r.status === 200, "a changed file is sent whole"); r = await ask("bytes=0-1", {h: {"If-Range": '"a"'}}); t(r.status === 206, "an unchanged one in parts");
r = await ask("bytes=0-1", {res: new Response("no", {status: 404})}); t(r.status === 404, "a missing file stays missing"); t(rangeOf("bytes=5-2", 10) === null && rangeOf("junk", 10) === null, "nonsense is ignored");
r = await ask("bytes=2-4", {res: new Response("0123456789")}); t(r.status === 206 && r.headers.get("Content-Range") === "bytes 2-4/10" && await r.text() === "234", "a file sent without its size still comes in parts");
/* a big file is passed on, never held: two bytes of 18 MB read one small piece */
{ let read = 0; const big = 18e6, piece = 64e3, file = () => new Response(new ReadableStream({pull(c){ if (read >= big) return c.close(); const n = Math.min(piece, big - read); c.enqueue(new Uint8Array(n).fill(read / piece)); read += n; }}), {headers: {"Content-Length": String(big)}});
  r = await ask("bytes=0-1", {res: file()}); await r.arrayBuffer(); t(read < 5 * piece, "two bytes of a big file read only its start (" + read + ")");
  read = 0; r = await ask("bytes=" + (piece * 3 - 1) + "-" + (piece * 5), {res: file()}); const x = new Uint8Array(await r.arrayBuffer()); t(x.length === piece * 2 + 2 && x[0] === 2 && x[1] === 3 && x[x.length - 2] === 4 && x[x.length - 1] === 5, "a part across several pieces is exact"); }
/* the real Worker, with the site's files answered here */
globalThis.caches ??= {default: {match: async () => undefined, put: async () => {}}};
const W = (await import("../api/worker.js")).default, type = u => /mp4/.test(u) ? "video/mp4" : /html|\/$/.test(u) ? "text/html" : "image/webp";
globalThis.fetch = async u => new Response("0123456789", {headers: {"Content-Type": type(String(u.url || u)), "Content-Length": "10"}});
const env = {DB: {prepare: () => ({bind(){ return this; }, first: async () => null, run: async () => ({}), all: async () => ({results: []})})}}, ctx = {waitUntil(){}, passThroughOnException(){}};
const get = (p, h = {}) => W.fetch(new Request("https://milesetapp.com" + p, {headers: h}), env, ctx);
r = await get("/hero-loop.mp4", {Range: "bytes=0-1"}); t(r.status === 206 && r.headers.get("Content-Range") === "bytes 0-1/10" && !!r.headers.get("Strict-Transport-Security") && await r.text() === "01", "the website: an iPhone gets the two bytes it asked for, with our usual headers");
r = await get("/hero-loop.mp4"); t(r.status === 200 && await r.text() === "0123456789", "the website: other browsers get the whole video");
r = await get("/today.webp", {Range: "bytes=0-1"}); t(r.status === 200 && await r.text() === "0123456789", "pictures are sent as before");
console.log(bad ? bad + " FAILED" : "video ranges: all checks pass"); process.exit(bad ? 1 : 0);
