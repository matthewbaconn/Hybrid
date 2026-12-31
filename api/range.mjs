// Part of a file for a browser that asks for part of it ("Range: bytes=0-1"). iPhone Safari asks this way for every video and won't play one from
// a server that sends the whole file back, and nobody can skip ahead in the video without it. Used for the website's .mp4 files (siteProxy in worker.js).
/** The bytes asked for as [first, last], null when the header isn't one plain range (send the whole file), or false when it lies outside the file. */
export function rangeOf(header, size){
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || "").trim()); if (!m || (m[1] === "" && m[2] === "")) return null;
  const a = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]), b = m[1] === "" || m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (m[1] !== "" && m[2] !== "" && Number(m[2]) < Number(m[1])) return null;
  return a >= size || a > b ? false : [a, b];
}
/** Bytes a to b of a stream, passed on as they arrive. The file is never held in memory: many people open the same video at once. */
function part(body, a, b){
  const {readable, writable} = globalThis.FixedLengthStream ? new FixedLengthStream(b - a + 1) : new TransformStream(), r = body.getReader(), w = writable.getWriter();
  (async () => { let at = 0; try { while (at <= b){ const {done, value} = await r.read(); if (done) throw new Error("the file ended early"); const x = Math.max(0, a - at), y = Math.min(value.length, b - at + 1);
    if (y > x) await w.write(value.subarray(x, y)); at += value.length; } await w.close(); } catch (e){ await w.abort(e).catch(() => {}); } finally { await r.cancel().catch(() => {}); } })();   // it also stops when the visitor leaves
  return readable;
}
/** The same reply, cut to the part that was asked for. Anything but a whole file (a 404, a redirect, a part already) comes back as it was. */
export async function withRange(req, res){
  if (res.status !== 200) return res;
  let body = res.body, size = Number(res.headers.get("Content-Length")); const h = new Headers(res.headers), ask = req.headers.get("Range"), only = req.headers.get("If-Range"); h.set("Accept-Ranges", "bytes");
  const parts = req.method === "GET" && ask && !h.get("Content-Encoding") && !(only && only !== h.get("ETag"));
  if (parts && !size){ const all = await res.arrayBuffer(); size = all.byteLength; body = new Response(all).body; }   // the site didn't say how big it is: read it to find out
  const r = parts && size ? rangeOf(ask, size) : null;
  if (r === null) return new Response(body, {status: 200, headers: h});
  if (r === false){ body?.cancel().catch(() => {}); h.set("Content-Range", "bytes */" + size); h.delete("Content-Length"); return new Response(null, {status: 416, headers: h}); }
  h.set("Content-Range", "bytes " + r[0] + "-" + r[1] + "/" + size); h.set("Content-Length", String(r[1] - r[0] + 1));
  return new Response(r[0] === 0 && r[1] === size - 1 ? body : part(body, r[0], r[1]), {status: 206, headers: h});
}
