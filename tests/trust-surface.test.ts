/**
 * The trust surface of the demo, pinned as files so a later edit cannot quietly reopen it:
 * the voice engine must boot off without consent and never call a local/foreign brain, the site
 * stays out of search indexes, and the AI-consent disclosure describes the voice paths.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { CONSENT_PURPOSES, PRIVACY_POLICY_VERSION } from '../src/lib/consent';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const index = read('index.html');

test('index.html: the voice engine boots switched off until the app has confirmed AI consent', () => {
  const boot = index.match(/<script>\s*\/\/ The voice widget follows AI-processing consent[\s\S]*?<\/script>/);
  assert.ok(boot, 'boot guard script present');
  assert.match(boot![0], /localStorage\.getItem\('keel_voice'\) !== 'on'\) localStorage\.setItem\('voicelayer\.off', '1'\)/);
  assert.ok(index.indexOf("localStorage.setItem('voicelayer.off', '1')") < index.indexOf('src="/voicelayer/voicelayer.js"'), 'guard runs before the engine script');
});

test('index.html: the engine calls no external classifier, sends no demand beacons and uses only this site\'s voice routes', () => {
  assert.match(index, /jevClassify:\s*false/);
  assert.match(index, /demandBeacon:\s*false/);
  assert.match(index, /apiBase:\s*window\.__VOICELAYER_API_BASE \|\| '\/api\/voice'/);
  assert.doesNotMatch(index, /localhost:\d+/);
  assert.doesNotMatch(index, /__KEEL_ANSWER/);
  assert.match(index, /speechRate:\s*1\.2/);
});

test('index.html: the engine\'s last-resort answer is a fixed help line, not a model or network call', () => {
  const hook = index.match(/aiAnswer:\s*async function \(\) \{\s*return \{ text: '([^']+)', action: null \};\s*\}/);
  assert.ok(hook, 'aiAnswer takes no question and returns a constant');
  assert.doesNotMatch(hook![0], /fetch\(|await|__KEEL/);
});

test('the site stays out of search indexes: meta tag, robots.txt, response header, and no sitemap', () => {
  assert.match(index, /<meta name="robots" content="noindex, nofollow, noarchive"/);
  const robots = read('public/robots.txt');
  assert.match(robots, /Disallow: \//);
  assert.doesNotMatch(robots, /Sitemap:/i);
  assert.equal(existsSync(new URL('public/sitemap.xml', root)), false, 'a private site publishes no sitemap');
  const vercel = JSON.parse(read('vercel.json')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
  const everywhere = vercel.headers.find((h) => h.source === '/(.*)');
  assert.ok(everywhere?.headers.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex')), 'X-Robots-Tag: noindex on every response');
  assert.ok(index.indexOf('rel="icon"') > -1, 'the page declares a favicon instead of 404ing on /favicon.ico');
});

test('the app, the privacy policy and the services page load their fonts from this site — never from Google', () => {
  for (const page of ['index.html', 'public/privacy-policy.html', 'public/owner-brief.html']) {
    const html = read(page);
    assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/, `${page} must not send a visitor to Google`);
    assert.match(html, /href="\/fonts\/fonts\.css"/, `${page} links the site's own font sheet`);
  }
  const files = [...read('public/fonts/fonts.css').matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]);
  assert.equal(files.length, 4, 'Inter and JetBrains Mono, one variable file per script range');
  for (const file of files) {
    assert.ok(file.startsWith('/fonts/'), 'only files on this site');
    assert.equal(readFileSync(new URL('public' + file, root)).subarray(0, 4).toString('latin1'), 'wOF2', `${file} is a WOFF2 font`);
  }
  const vercel = JSON.parse(read('vercel.json')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
  assert.ok(vercel.headers.find((h) => h.source === '/fonts/(.*)')?.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('immutable')), 'versioned font files are cached for a year');
});

test('the AI-consent disclosure covers the live model, the browser speech service and the voice provider', () => {
  const ai = CONSENT_PURPOSES.find((p) => p.id === 'ai_processing');
  assert.ok(ai);
  assert.match(ai!.summary, /live AI model/);
  assert.match(ai!.summary, /browser.s speech service/);
  assert.match(ai!.summary, /never a diagnosis, a prescription or a dose change/);
  assert.match(ai!.summary, /nothing is stored on a server/);
  assert.match(ai!.offConsequence, /playback stops and the microphone is released/);
  assert.ok(ai!.dataUsed.some((d) => /Spoken audio/.test(d)));
  assert.match(PRIVACY_POLICY_VERSION, /^\d{4}-\d{2}\.\d+$/);
});

test('the retired shared login and the operator route are part of the monitoring route list', () => {
  const audit = read('scripts/jev-audit.mjs');
  assert.match(audit, /path: '\/api\/guest', expect: \[410\]/);
  assert.match(audit, /path: '\/api\/voice\/health', expect: \[200\]/);
  assert.match(audit, /path: '\/api\/keel-demo', method: 'GET', expect: \[405\]/);
  assert.doesNotMatch(audit, /sitemap/);
});
