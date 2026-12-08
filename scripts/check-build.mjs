import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const manifest = JSON.parse(readFileSync(join(dist, 'manifest.webmanifest'), 'utf8'));
const sw = readFileSync(join(dist, 'sw.js'), 'utf8');

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

if (/\s(?:src|href)=["']\//.test(html)) fail('index.html has a root-absolute path. GitHub Pages needs relative paths.');
if (!html.includes('apple-touch-icon')) fail('index.html is missing the apple-touch-icon.');
if (!html.includes('manifest')) fail('index.html is missing the manifest link.');
if (manifest.display !== 'standalone') fail('manifest display must be standalone.');
if (typeof manifest.start_url !== 'string' || manifest.start_url.startsWith('/')) {
  fail('manifest start_url must be relative.');
}
if (!sw.includes('PRECACHE') || !sw.includes('unit-mapper-')) fail('service worker is missing its precache.');
for (const icon of ['icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png']) {
  const file = join(dist, icon);
  if (statSync(file).size < 500) fail(`${icon} looks empty.`);
}
const assets = readdirSync(join(dist, 'assets'));
const js = assets.filter((name) => name.endsWith('.js'));
if (!js.length) fail('build did not emit JavaScript.');
const bundle = js.map((name) => readFileSync(join(dist, 'assets', name), 'utf8')).join('\n');
if (!bundle.includes('serviceWorker')) fail('the app bundle does not register a service worker.');
if (!bundle.includes('Spans decks')) fail('the app bundle is missing multi-deck span support.');

if (process.exitCode) {
  console.error('Build check failed.');
} else {
  console.log('Build check passed: relative paths, standalone manifest, service worker, span support.');
}
