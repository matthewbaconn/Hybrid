// Homepage proof, spots line and FAQ (first written Dec 6, 2026; rewritten Dec 18, 2026 for the new calm site). Pure file checks, no network, no browser.
// What this guards now: the live member count comes from the one /api/founding request (the count line stays hidden until
// the answer arrives, so no stale number is ever shown as fact); member quotes ship empty; the FAQ lives on /get-the-app with 5 questions and
// its FAQPage JSON-LD matches the visible text exactly (and no other page carries FAQPage markup without a visible FAQ); the Join now / button
// links carry their tracking tags; no legal name is invented in the footer.
//   node tests/home_proof.mjs
import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)).replace(/^\/([A-Za-z]:)/, "$1"), "..");
const rd = f => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
const H = rd("home/index.html"), APP = rd("home/get-the-app.html");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const text = s => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const NEW = ["index", "how-it-works", "whats-new", "founder", "get-the-app"];

// 1. offer line and member count: one /api/founding request, no number baked into the HTML as fact
t((H.match(/api\/founding/g) || []).length === 1, "one /api/founding request (member count)");
t(/<p class="spots">Join before January 1 and it's free for life\.<\/p>/.test(H) && !/data-left|spots left/i.test(H), "the offer line reads \"Join before January 1 and it's free for life.\", with no spots count (it would soon say 0 while the offer is still open)");
t(/<p class="proof" hidden><b data-members><\/b> members have joined<\/p>/.test(H) && /l\.hidden = false/.test(H), "the member-count line is hidden and empty until the API answers (no hard-coded member count)");
t(!/\d+\s+athletes have joined/i.test(H) && !/\d+\s+(Founding )?members? (have )?joined/i.test(H), "no hard-coded member count in the HTML");

// 2. member quotes: ships empty, nothing invented
const q = JSON.parse(rd("home/founding/quotes.json"));
t(Array.isArray(q) && q.length === 0, "home/founding/quotes.json is []");
t(NEW.every(f => !/<figure class="mquote"/.test(rd("home/" + f + ".html").replace(/<!--[\s\S]*?-->/g, ""))), "no member quote is shown on any new page (the slot is an empty comment)");

// 3. FAQ: on /get-the-app, 5 items, JSON-LD matches the visible text
const items = [...APP.matchAll(/<details><summary>([^<]+)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)].map(m => ({q: text(m[1]), a: text(m[2])}));
t(items.length === 5, "FAQ on /get-the-app has 5 questions (" + items.length + ")");
const ldBlocks = [...APP.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const faq = ldBlocks.flatMap(b => b["@graph"] || [b]).find(b => b["@type"] === "FAQPage");
const ent = faq ? faq.mainEntity : [];
t(ent.length === 5 && ent.every((e, i) => items[i] && e["@type"] === "Question" && e.name === items[i].q && e.acceptedAnswer["@type"] === "Answer" && e.acceptedAnswer.text === items[i].a), "FAQPage JSON-LD matches the visible questions and answers exactly");
t(NEW.filter(f => f !== "get-the-app").every(f => !/"@type":"FAQPage"/.test(rd("home/" + f + ".html"))), "no other new page carries FAQPage markup without a visible FAQ");
t(!/runna/i.test(items.map(i => i.q + i.a).join(" ")), "the FAQ names no competitor");
t(items.some(i => i.a === "Yes. Join before January 1, 2027 and it's free for life, including anything paid we add later.") && !/first 100/i.test(APP), "the free answer says who is free for life, and nothing on the page limits it to 100 people");
t(/<a href="\/privacy\.html">/.test(APP.slice(APP.indexOf('class="faq"'))), "the data answer links to the privacy policy");

// 4. buttons: every button link on the new pages has its own tag; the web-app link keeps the src the growth sprint reads
t(NEW.every(f => [...rd("home/" + f + ".html").matchAll(/<a [^>]*class="[^"]*\b(?:btn|ftry|stk)\b[^"]*"[^>]*>/g)].every(m => /data-src="[a-z-]+"/.test(m[0]))), "every button link on the new pages has a data-src tag");
const app = [...H.matchAll(/href="(https:\/\/app\.milesetapp\.com\/[^"]*)"/g)].map(m => new URL(m[1].replace(/&amp;/g, "&")));
t(app.length >= 1 && app.every(u => /^home-calm/.test(u.searchParams.get("src") || "")), "the web-app link keeps a ?src=home-calm tag");
t(/class="btn go" href="\/get-the-app" data-src="hero">Join free<\/a>/.test(H) && /iPhone beta/.test(H) && /Web app/.test(H), "the top button says \"Join free\" with the iPhone beta and Web app links beside it");
t(!/Claim \d+ of \d+/i.test(H + APP), "no old \"Claim n of n\" box");

// no legal name or city invented in the footer
t(!/<footer[\s\S]*?(LLC|Inc\.|Ltd)/.test(H), "no legal name added to the footer");
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
