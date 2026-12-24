// Builds api/places_data.mjs, the server's own list of cities for the weather (Dec 24, 2026). Data: GeoNames (CC BY 4.0,
// geonames.org), through the npm packages all-the-cities (names, places, population) and cities.json (state and region names).
//   mkdir /tmp/pl && cd /tmp/pl && npm i all-the-cities@3.1.0 cities.json@1.1.67 && node <repo>/tools/places_build.mjs /tmp/pl
// Every town of 1,000 or more in the English-speaking countries, 5,000 or more elsewhere. Places are kept to two decimals (about
// 1 km), the same as a member's saved place. One line a town: name|country|region code|lat|lon|population.
import fs from "node:fs"; import path from "node:path"; import {createRequire} from "node:module"; import {fileURLToPath} from "node:url";
const dir = path.resolve(process.argv[2] || "."), req = createRequire(path.join(dir, "x.js")), cities = req("all-the-cities");
const adm = JSON.parse(fs.readFileSync(path.join(dir, "node_modules/cities.json/admin1.json"), "utf8"));
const NEAR = new Set(["US", "CA", "GB", "IE", "AU", "NZ"]), clean = s => String(s || "").replace(/[|\n\r`\\$]/g, " ").trim();
const best = new Map();   // the same town listed twice in one region: the bigger one stands
for (const c of cities){
  if (c.population < (NEAR.has(c.country) ? 1000 : 5000) || /^PPL[XHWQ]$/.test(c.featureCode)) continue;   // no city quarters, no abandoned towns
  const k = c.name + "|" + c.country + "|" + c.adminCode, was = best.get(k); if (!was || was.population < c.population) best.set(k, c);
}
const rows = [...best.values()].sort((a, b) => b.population - a.population), used = new Set(rows.map(c => c.country + "." + c.adminCode));
const lines = rows.map(c => [clean(c.name), c.country, c.adminCode, +c.loc.coordinates[1].toFixed(2), +c.loc.coordinates[0].toFixed(2), c.population].join("|"));
const regions = adm.filter(a => used.has(a.code)).map(a => a.code + "|" + clean(a.name));
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../api/places_data.mjs");
fs.writeFileSync(out, "// Made by tools/places_build.mjs. City data from GeoNames (geonames.org), CC BY 4.0. Don't edit by hand.\n" +
  "export const REGIONS = `" + regions.join("\n") + "`;\nexport const PLACES = `" + lines.join("\n") + "`;\n");
console.log(lines.length + " towns, " + regions.length + " regions, " + Math.round(fs.statSync(out).size / 1024) + " KB");
