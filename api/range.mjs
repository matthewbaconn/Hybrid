// Part of a file for a browser that asks for part of it ("Range: bytes=0-1"). iPhone Safari asks this way for every video and won't play one from
// a server that sends the whole file back, and nobody can skip ahead in the video without it. Used for the website's .mp4 files (siteProxy in worker.js).
/** The bytes asked for as [first, last], null when the header isn't one plain range (send the whole file), or false when it lies outside the file. */
export function rangeOf(header, size){
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || "").trim()); if (!m || (m[1] === "" && m[2] === "")) return null;
  const a = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]), b = m[1] === "" || m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (m[1] !== "" && m[2] !== "" && Number(m[2]) < Number(m[1])) return null;
  return a >= size || a > b ? false : [a, b];
}
/** The same reply, cut to the part that was asked for. Anything but a whole file (a 404, a redirect, a part already) comes back as it was. */
export async function withRange(req, res){
  if (res.status !== 200) return res;
  const h = new Headers(res.headers); h.set("Accept-Ranges", "bytes");
  const ask = req.headers.get("Range"), only = req.headers.get("If-Range");
  if (req.method !== "GET" || !ask || (only && only !== h.get("ETag"))) return new Response(res.body, {status: 200, headers: h});
  const all = await res.arrayBuffer(), r = rangeOf(ask, all.byteLength);
  if (r === null) return new Response(all, {status: 200, headers: h});
  h.delete("Content-Encoding");
  if (r === false){ h.set("Content-Range", "bytes */" + all.byteLength); h.delete("Content-Length"); return new Response(null, {status: 416, headers: h}); }
  h.set("Content-Range", "bytes " + r[0] + "-" + r[1] + "/" + all.byteLength); h.set("Content-Length", String(r[1] - r[0] + 1));
  return new Response(all.slice(r[0], r[1] + 1), {status: 206, headers: h});
}
