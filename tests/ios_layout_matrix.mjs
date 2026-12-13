// Usage: node tests/ios_layout_matrix.mjs <simulator App.app> <results dir> <simulator UDID>...
// Build App with npm run ios:sync and xcodebuild -scheme App -configuration Release for iOS Simulator.
// Use dedicated simulators: this installs a fixture copy and changes the simulator's native text size.
import {execFileSync} from "node:child_process";
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";

const args = process.argv.slice(2);
const gestureApp = args[0] === "--gesture-app";
const [appPath, output, ...devices] = gestureApp ? args.slice(1) : args;
if (!appPath || !output || (!gestureApp && !devices.length)) {
  throw new Error("Usage: node tests/ios_layout_matrix.mjs <simulator App.app> <results dir> <simulator UDID>...\n" +
    "       node tests/ios_layout_matrix.mjs --gesture-app <simulator App.app> <output App.app>");

}
const bundleId = "com.milesetapp.app";
const work = await mkdtemp(join(tmpdir(), "mileset-ios-layout-"));
const app = gestureApp ? resolve(output) : join(work, "App.app");
const simctl = (...args) => execFileSync("xcrun", ["simctl", ...args], {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}).trim();
const localText = file => readFile(new URL(file, import.meta.url), "utf8");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const sizes = (process.env.MILESET_TEST_TEXT_SIZES || "large,accessibility-extra-extra-extra-large").split(",");
let failures = 0;
if (!gestureApp) await mkdir(output, {recursive: true});
try {
  await cp(resolve(appPath), app, {recursive: true});
  const index = join(app, "public/index.html");
  const html = await readFile(index, "utf8");
  const marker = '<script src="plan.js"></script>';
  if (!html.includes(marker)) throw new Error("Cannot insert the iOS test fixture");
  const fixture = await localText("./ios_layout_fixture.js");
  let instrumented = html.replace(marker, () => marker + '\n<script>' + fixture + '</script>');
  if (!gestureApp) {
    const appEnd = '\n})();\n</script>\n<script>setTimeout(() => document.documentElement.classList.add("mo-done")';
    if (!instrumented.includes(appEnd)) throw new Error("Cannot insert checks in the app scope");
    const checks = await localText("./ios_layout_checks.js");
    instrumented = instrumented.replace(appEnd, () => '\n' + checks + appEnd);
  }
  await writeFile(index, instrumented);
  execFileSync("codesign", ["--force", "--sign", "-", app], {stdio: "inherit"});

  for (const device of devices) {
    const {devices: booted} = JSON.parse(simctl("list", "devices", "booted", "-j"));
    const launchedForTest = !Object.values(booted).flat().some(simulator => simulator.udid === device);
    simctl("bootstatus", device, "-b");
    const originalSize = simctl("ui", device, "content_size");
    try {
      simctl("install", device, app);
      const container = simctl("get_app_container", device, bundleId, "data");
      const resultPath = join(container, "Library/Caches/mileset-ios-layout-results.json");
      for (const size of sizes) {
        await rm(resultPath, {force: true});
        simctl("ui", device, "content_size", size);
        simctl("launch", "--terminate-running-process", device, bundleId);
        let result;
        for (let elapsed = 0; elapsed < 90000 && !result; elapsed += 500) {
          await sleep(500);
          const json = await readFile(resultPath, "utf8").catch(error => {
            if (error.code !== "ENOENT") throw error;
          });
          if (json) result = JSON.parse(json);
        }
        if (!result) throw new Error(device + " " + size + " timed out waiting for the native app");
        const path = join(output, device + "-" + size + ".json");
        await writeFile(path, JSON.stringify(result, null, 2) + "\n");
        const failed = result.cases.filter(test => test.errors.length);
        const textScale = {
          "extra-small": 0.94, small: 0.97, "extra-large": 1.06,
          "extra-extra-large": 1.12, "extra-extra-extra-large": 1.18
        };
        const expectedScale = textScale[size] ?? (size.startsWith("accessibility-") ? 1.24 : 1);
        const fontIssue = !result.rootFont || Math.abs(result.rootFont - 16 * expectedScale) > 0.1 ||
          Math.abs(result.bodyFont - 15 * expectedScale) > 0.1;
        failures += failed.length + result.errors.length + Number(fontIssue);
        console.log(`${device} ${result.width}×${result.height} ${size}: ${result.cases.length} cases, ${failed.length} failed, ${result.errors.length} errors, font ${result.rootFont}px`);
        if (fontIssue) console.error("iOS text size did not set the expected root font");
        for (const test of failed) console.error(test.name + ": " + test.errors.join(", "));
        for (const error of result.errors) console.error(error);
      }
    } finally {
      try { simctl("terminate", device, bundleId); } catch {}
      simctl("ui", device, "content_size", originalSize);
      if (launchedForTest) simctl("shutdown", device);
    }
  }
} finally {
  await rm(work, {recursive: true, force: true});
}
process.exitCode = failures ? 1 : 0;
