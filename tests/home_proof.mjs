// Homepage proof, spots line and FAQ (first written Dec 6, 2026; rewritten Dec 18, 2026 for the new calm site). Pure file checks, no network, no browser.
// What this guards now: no member count or closed offer on the homepage; member quotes ship empty; the FAQ lives on /get-the-app with 7 questions and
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

// 1. the line under the buttons, and no member count
t(!/api\/founding/.test(H), "the homepage asks for no member count");
t(/<\/div><p class="lnote">Your plan is free, every week to race day\. Pro is optional\.<\/p>/.test(H) && !/data-left|spots left|class="spots"/i.test(H), "under the buttons: the plan is free, Pro is optional");
t(!/\d+\s+athletes have joined/i.test(H) && !/\d+\s+(Founding )?members? (have )?joined/i.test(H), "no hard-coded member count in the HTML");

// 2. member quotes: ships empty, nothing invented
const q = JSON.parse(rd("home/founding/quotes.json"));
t(Array.isArray(q) && q.length === 0, "home/founding/quotes.json is []");
t(NEW.every(f => !/<figure class="mquote"/.test(rd("home/" + f + ".html").replace(/<!--[\s\S]*?-->/g, ""))), "no member quote is shown on any new page (the slot is an empty comment)");

// 3. FAQ: on /get-the-app, 5 items, JSON-LD matches the visible text
const items = [...APP.matchAll(/<details><summary>([^<]+)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)].map(m => ({q: text(m[1]), a: text(m[2])}));
t(items.length === 7, "FAQ on /get-the-app has 7 questions (" + items.length + ")");
const ldBlocks = [...APP.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const faq = ldBlocks.flatMap(b => b["@graph"] || [b]).find(b => b["@type"] === "FAQPage");
const ent = faq ? faq.mainEntity : [];
t(ent.length === 7 && ent.every((e, i) => items[i] && e["@type"] === "Question" && e.name === items[i].q && e.acceptedAnswer["@type"] === "Answer" && e.acceptedAnswer.text === items[i].a), "FAQPage JSON-LD matches the visible questions and answers exactly");
t(NEW.filter(f => f !== "get-the-app").every(f => !/"@type":"FAQPage"/.test(rd("home/" + f + ".html"))), "no other new page carries FAQPage markup without a visible FAQ");
t(!/runna/i.test(items.map(i => i.q + i.a).join(" ")), "the FAQ names no competitor");
t(/^Yes\. The free plan has .*\$12\.99 a month or \$79\.99 a year\.$/.test(items[0].a) && !/first 100|for life/i.test(items.map(i => i.a).join(" ")), "the free answer says what the free plan has and what Pro costs, and no longer makes the closed offer");
t(/<a href="\/privacy\.html">/.test(APP.slice(APP.indexOf('class="faq"'))), "the data answer links to the privacy policy");

// 4. buttons: every button link on the new pages has its own tag; the web-app link keeps the src the growth sprint reads
t(NEW.every(f => [...rd("home/" + f + ".html").matchAll(/<a [^>]*class="[^"]*\b(?:btn|ftry|stk)\b[^"]*"[^>]*>/g)].every(m => /data-src="[a-z-]+"/.test(m[0]))), "every button link on the new pages has a data-src tag");
const app = [...H.matchAll(/href="(https:\/\/app\.milesetapp\.com\/[^"]*)"/g)].map(m => new URL(m[1].replace(/&amp;/g, "&")));
t(app.length >= 1 && app.every(u => /^home-calm/.test(u.searchParams.get("src") || "")), "the web-app link keeps a ?src=home-calm tag");
t((H.match(/href="https:\/\/apps\.apple\.com\/us\/app\/mileset-training-nutrition\/id6845660114" data-src="(hero|final)-appstore"/g) || []).length === 2 && /class="btn quiet" href="https:\/\/app\.milesetapp\.com\/[^"]*" data-src="hero-web" data-web="1">Try it in your browser</.test(H), "the first screen has the App Store badge and Try it in your browser, the last one the badge");
t(!/Claim \d+ of \d+/i.test(H + APP), "no old \"Claim n of n\" box");

// no legal name or city invented in the footer
t(!/<footer[\s\S]*?(LLC|Inc\.|Ltd)/.test(H), "no legal name added to the footer");
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
