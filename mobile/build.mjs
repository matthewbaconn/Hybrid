import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const out = new URL('./www/', import.meta.url);
const root = new URL('../', import.meta.url);
await rm(out, { recursive: true, force: true });
await mkdir(out);
for (const path of ['units.js', 'plan.js', 'vendor', 'privacy.html', 'manifest.webmanifest',
  'favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'splash', 'home/fonts']) {
  await cp(new URL(path, root), new URL(path, out), { recursive: true });
}
await mkdir(new URL('brand/', out));
for (const file of await readdir(new URL('brand/', root), { withFileTypes: true })) {
  if (file.isFile() && /\.(svg|png|jpg)$/.test(file.name)) {
    await cp(new URL('brand/' + file.name, root), new URL('brand/' + file.name, out));
  }
}
let html = await readFile(new URL('index.html', root), 'utf8');
if (process.env.MILESET_API_ORIGIN) {
  const api = new URL(process.env.MILESET_API_ORIGIN);
  if (api.protocol !== 'https:' || api.origin !== process.env.MILESET_API_ORIGIN) {
    throw new Error('MILESET_API_ORIGIN must be an HTTPS origin without a path.');
  }
  const declaration = 'const API = "https://hybrid-api.hybridapp.workers.dev";';
  if (!html.includes(declaration)) throw new Error('Cannot locate the API declaration in index.html.');
  html = html.replace(declaration, 'const API = ' + JSON.stringify(api.origin) + ';');
}
await writeFile(new URL('index.html', out), html.replace('<script src="units.js">', '<script src="ios.js"></script><script src="units.js">')
  .replace(/^.*<link[^>]+href="https:\/\/fonts\.g(?:oogleapis|static)\.com.*$/gm, '')
  .replace('</head>', '<link rel="stylesheet" href="ios.css"></head>'));
await cp(new URL('./ios.css', import.meta.url), new URL('ios.css', out));
await build({ entryPoints: ['ios.js'], bundle: true, format: 'iife', target: 'safari15', outfile: 'www/ios.js' });

