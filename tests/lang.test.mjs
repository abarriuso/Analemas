// Which language each visitor gets: lang.js run with a pretend page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('../lang.js', import.meta.url), 'utf8');

function visit({ page = 'en', search = '', hash = '', language = 'en-GB', saved = null, blocked = false, protocol = 'https:' } = {}) {
  const store = { lang: saved }, links = [], ready = [];
  let went = null;
  const storage = {
    getItem: k => { if (blocked) throw new Error('SecurityError'); return store[k]; },
    setItem: (k, v) => { if (blocked) throw new Error('SecurityError'); store[k] = v; }
  };
  const link = { href: '', getAttribute: () => (page === 'en' ? 'es/?lang=es' : '../?lang=en') };
  links.push(link);
  vm.runInNewContext(code, {
    URLSearchParams, localStorage: storage, navigator: { language },
    location: { search, hash, protocol, replace: url => { went = url; } },
    document: { documentElement: { lang: page }, querySelector: () => link, addEventListener: (_, fn) => ready.push(fn) }
  });
  for (const fn of ready) fn();
  return { went, saved: store.lang, link: link.href };
}

test('a Spanish browser goes from the root to /es/, keeping its place', () => {
  assert.equal(visit({ language: 'es-ES', hash: '#venus' }).went, 'es/#venus');
  assert.equal(visit({ language: 'ES' }).went, 'es/');
});

test('other browsers stay, "est" (Estonian) included', () => {
  for (const language of ['en-GB', 'est', 'et', 'fr', undefined]) assert.equal(visit({ language }).went, null);
});

test('an explicit choice wins over the browser and is remembered', () => {
  const asked = visit({ search: '?lang=en', language: 'es-ES' });
  assert.deepEqual([asked.went, asked.saved], [null, 'en']);
  assert.equal(visit({ saved: 'en', language: 'es-ES' }).went, null);
  assert.equal(visit({ saved: 'es', language: 'en-GB' }).went, 'es/');
  assert.equal(visit({ search: '?lang=fr' }).saved, null);
});

test('the Spanish page never redirects', () => {
  for (const saved of [null, 'en', 'es']) assert.equal(visit({ page: 'es', saved, language: 'es-ES' }).went, null);
});

test('with the storage blocked it still works', () => {
  assert.equal(visit({ blocked: true, language: 'es-ES' }).went, 'es/');
  assert.equal(visit({ blocked: true, search: '?lang=en', language: 'es-ES' }).went, null);
});

test('opened from the disk, links name the file', () => {
  assert.equal(visit({ protocol: 'file:', language: 'es' }).went, 'es/index.html');
  assert.equal(visit({ protocol: 'file:' }).link, 'es/index.html?lang=es');
  assert.equal(visit({ protocol: 'file:', page: 'es' }).link, '../index.html?lang=en');
});
