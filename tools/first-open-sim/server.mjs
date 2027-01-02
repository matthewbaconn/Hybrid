import http from "node:http"; import {firstOpen} from "../../api/first_open.mjs";
let opens = 0; const env = {DB: {prepare: q => ({bind: () => q}), batch: async qs => { if (/INTO iphone_first_opens/.test(qs[0])) console.log("PUSH new install", ++opens); }}};
http.createServer(async (q, r) => { let b = ""; for await (const c of q) b += c; const p = new URL(q.url, "http://x").pathname, out = p === "/api/guest-step" ? {ok: true, counted: true} : {ok: true};
  console.log(q.method, p, b.slice(0, 80), "| ua", q.headers["user-agent"], "| origin", q.headers.origin || "none", "| cookie", q.headers.cookie || "none");
  const c = q.method === "OPTIONS" ? null : await firstOpen({method: q.method, headers: new Headers(Object.entries(q.headers).map(([k, v]) => [k, String(v)]))}, env, p, out);
  // "Secure" needs https, which this local server doesn't have; the live one does. Everything else in the note is as sent to phones.
  r.writeHead(p === "/api/me" ? 401 : 200, {"Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", ...(c ? {"Set-Cookie": c.replace(" Secure;", "")} : {})}); r.end(JSON.stringify(out)); }).listen(9911, () => console.log("ready"));
