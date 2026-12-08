// Homepage proof section (Dec 6, 2026; Matthew: "build the homepage proof section too"). Pure file checks, no network, no browser.
// The press link is there; the live member count is filled by JS from the API (no number written in the HTML); the member
// quotes block ships empty (quotes.json is []); the FAQ has 5 questions and its FAQPage JSON-LD matches the visible text;
// the footer button has its own ?src= tag and the tags the growth sprint measures (home, home-nav, home-end, home-goal) are untouched.
//   node tests/home_proof.mjs
import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)).replace(/^\/([A-Za-z]:)/, "$1"), "..");
const H = fs.readFileSync(path.join(root, "home/index.html"), "utf8").replace(/\r\n/g, "\n");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const text = s => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

// 1. press line
const press = H.match(/<p class="press"><a href="([^"]+)"([^>]*)>([^<]+)<\/a><\/p>/);
t(!!press && press[1] === "https://the5krunner.com/2026/12/05/mileset-run-lift-training-plan-garmin/" && /target="_blank"/.test(press[2]) && /rel="noopener"/.test(press[2]) && press[3] === "As featured in The 5K Runner", "press line links to The 5K Runner, new tab, noopener");
t(H.indexOf('class="press"') > H.indexOf('id="herogo"') && H.indexOf('class="press"') < H.indexOf('class="ww"'), "press line sits under the hero button");

// 2. live proof line: filled from the one /api/founding fetch, hidden by default, no hard-coded count
t((H.match(/api\/founding/g) || []).length === 1, "one /api/founding request (the spots line and the proof line share it)");
const proof = H.match(/<p class="proof" id="fproof" hidden><strong id="fnum"><\/strong>([^<]*)<\/p>/);
t(!!proof && /^ athletes have joined as Founding members$/.test(proof[1]), "proof line is hidden, its number empty in the HTML");
t(!/\d+\s+athletes have joined/i.test(H) && !/\d+\s+(Founding )?members? (have )?joined/i.test(H), "no hard-coded member count in the HTML");
t(/n >= 5/.test(H) && /Number\(j\.max\) - Number\(j\.left\)/.test(H), "count is max - left, shown from 5 up only");

// 3. member quotes: ships empty
const q = JSON.parse(fs.readFileSync(path.join(root, "home/founding/quotes.json"), "utf8"));
t(Array.isArray(q) && q.length === 0, "home/founding/quotes.json is []");
t(/id="quotes"[^>]*\bhidden\b/.test(H) && /list\.length < 2\) return/.test(H) && /q\.textContent = x\.quote/.test(H) && !/innerHTML/.test(H.slice(H.indexOf("/founding/quotes.json"), H.indexOf("/founding/quotes.json") + 1500)), "quotes block is hidden, needs 2 or more, text only");

// 4. FAQ: 5 items, JSON-LD matches the visible text
const items = [...H.matchAll(/<details><summary>([^<]+)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)].map(m => ({q: text(m[1]), a: text(m[2])}));
t(items.length === 5, "FAQ has 5 questions (" + items.length + ")");
const ldBlocks = [...H.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const faq = ldBlocks.find(b => b["@type"] === "FAQPage");
const ent = faq ? faq.mainEntity : [];
t(ent.length === 5 && ent.every((e, i) => e["@type"] === "Question" && e.name === items[i].q && e.acceptedAnswer["@type"] === "Answer" && e.acceptedAnswer.text === items[i].a), "FAQPage JSON-LD matches the visible questions and answers exactly");
t(!/runna/i.test(items.map(i => i.q + i.a).join(" ")), "the FAQ names no competitor");
t(items.some(i => /Founding|first 100/.test(i.a) && /Jan 1, 2027/.test(i.a)), "the free answer states the Founding 100 terms");
t(/<a href="\/privacy\.html">/.test(H.slice(H.indexOf('id="faq"'))), "the data answer links to the privacy policy");

// 5. buttons: footer has its own tag; the tags the growth sprint grades are unchanged
const hrefs = [...H.matchAll(/href="(https:\/\/app\.milesetapp\.com\/[^"]*)"/g)].map(m => m[1].replace(/&amp;/g, "&"));
const tags = hrefs.map(h => new URL(h).searchParams.get("src"));
t(hrefs.some(h => /src=home-footer-cta&go=plan/.test(h)) && /home-footer-cta&amp;go=plan">Build my free plan<\/a>/.test(H), "footer button is \"Build my free plan\" with ?src=home-footer-cta");
t(/src=home-nav&amp;go=plan"><span class="long">Build my free plan/.test(H) && tags.includes("home") && tags.includes("home-end") && tags.includes("home-nav"), "nav keeps src=home-nav; hero keeps src=home; final CTA keeps src=home-end");
t(!H.includes(">Open the app<"), "no \"Open the app\" button left on the homepage");
t(tags.filter(x => x === "home-goal").length >= 12, "the goal buttons keep src=home-goal");

// no legal name or city invented in the footer
t(!/<footer[\s\S]*?(LLC|Inc\.|Ltd)/.test(H), "no legal name added to the footer");
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
