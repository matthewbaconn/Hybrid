// Builds the free printable plan PDFs from tools/plan-pdf/*.html (US Letter, print CSS, no network).
//   npm install --no-save playwright@1.56.1 && npx playwright install chromium && node tools/plan-pdfs.mjs
// Writes home/plans/*.pdf. Pass "--png <dir>" to also save a screenshot of each source page.
import {mkdirSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PLANS = [
  ["hyrox-8-week.html", "mileset-hyrox-8-week-plan.pdf"],
  ["half-10-week-lifters.html", "mileset-half-marathon-10-week-plan-for-lifters.pdf"],
];
const {chromium} = await import("playwright");
const png = process.argv.includes("--png") ? process.argv[process.argv.indexOf("--png") + 1] : null;
mkdirSync(join(ROOT, "home", "plans"), {recursive: true});
if (png) mkdirSync(png, {recursive: true});
const browser = await chromium.launch(process.env.PW_CHROME ? {executablePath: process.env.PW_CHROME} : {});
for (const [src, out] of PLANS) {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(join(ROOT, "tools", "plan-pdf", src)).href);
  await page.emulateMedia({media: "print"});
  await page.pdf({path: join(ROOT, "home", "plans", out), format: "Letter", printBackground: true, preferCSSPageSize: true});
  if (png) await page.screenshot({path: join(png, src.replace(".html", ".png")), fullPage: true});
  console.log("wrote home/plans/" + out);
  await page.close();
}
await browser.close();
