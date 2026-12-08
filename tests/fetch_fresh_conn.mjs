// Dec 7: loaded into tests/webhooks.mjs and each test it runs (node --import). Every fetch to a local test server
// (127.0.0.1 / localhost) asks for a fresh connection ("Connection: close") instead of reusing an idle one.
// Why: these tests block for seconds at a time on `wrangler d1 execute`. If a reused connection sat idle for about as long
// as the local server keeps idle connections open (~10 s), the server can close it just as the next request goes out, and
// that request dies with "fetch failed: other side closed" before it ever reaches the API. Running the tests a few at a
// time makes those waits longer, so it would happen more often. Nothing else about any request changes.
const realFetch = globalThis.fetch;
const local = u => { try { return /^(127\.0\.0\.1|localhost)$/.test(new URL(String(u)).hostname); } catch(e){ return false; } };
globalThis.fetch = (input, init) => {
  const url = typeof input === "object" && input && "url" in input ? input.url : input;
  if (!local(url)) return realFetch(input, init);
  const headers = new Headers(init && init.headers !== undefined ? init.headers : typeof input === "object" && input && input.headers ? input.headers : undefined);
  if (!headers.has("connection")) headers.set("connection", "close");
  return realFetch(input, {...(init || {}), headers});
};
