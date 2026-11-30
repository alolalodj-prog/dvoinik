// Проверки самого пакета расширения: разрешения, переводы, отсутствие сети.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/lib/load-detector.mjs';

const EXT = join(ROOT, 'extension');
const read = (p) => readFileSync(join(EXT, p), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

test('разрешений ровно три, доступа к содержимому страниц и к сайтам нет', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['webNavigation', 'storage', 'alarms']);
  for (const key of ['host_permissions', 'optional_permissions', 'optional_host_permissions',
    'content_scripts', 'web_accessible_resources', 'externally_connectable']) {
    assert.equal(manifest[key], undefined, key);
  }
  assert.match(manifest.content_security_policy.extension_pages, /default-src 'none'/);
  assert.match(manifest.content_security_policy.extension_pages, /connect-src 'self' https:\/\/raw\.githubusercontent\.com$/);
});

test('обновление списка: адрес — одна константа, сейчас пустая; если заполнена — только разрешённый сервер', async () => {
  const { BLOCKLIST_URL, UPDATE_EVERY_HOURS } = await import('../../extension/config.js');
  assert.equal(typeof BLOCKLIST_URL, 'string');
  assert.ok(UPDATE_EVERY_HOURS >= 1);
  if (BLOCKLIST_URL !== '') {
    const u = new URL(BLOCKLIST_URL);
    assert.equal(u.protocol, 'https:');
    assert.ok(manifest.content_security_policy.extension_pages.includes(' ' + u.origin), 'сервер должен быть разрешён в manifest.json');
    assert.equal(u.search + u.hash + u.username, '', 'в адресе не должно быть ничего, что отличает одного человека от другого');
  }
});

test('переводы: одинаковые ключи и подстановки в обоих языках', () => {
  const ru = JSON.parse(read('_locales/ru/messages.json'));
  const en = JSON.parse(read('_locales/en/messages.json'));
  assert.deepEqual(Object.keys(ru), Object.keys(en));
  const slots = (s) => (s.match(/\$\d/g) || []).sort().join();
  for (const key of Object.keys(ru)) {
    assert.ok(ru[key].message && en[key].message, key);
    assert.equal(slots(ru[key].message), slots(en[key].message), key);
  }
});

test('все тексты, на которые ссылается код, существуют', () => {
  const keys = new Set(Object.keys(JSON.parse(read('_locales/en/messages.json'))));
  const files = readdirSync(EXT).filter((f) => /\.(js|html|json)$/.test(f));
  for (const f of files) {
    const text = read(f);
    const used = [
      ...text.matchAll(/\bt\('([A-Za-z]+)'/g),
      ...text.matchAll(/data-i18n="([A-Za-z]+)"/g),
      ...text.matchAll(/__MSG_([A-Za-z]+)__/g),
    ].map((m) => m[1]);
    for (const key of used) assert.ok(keys.has(key), `${f}: нет текста ${key}`);
  }
});

test('для каждого типа сайта есть совет на обоих языках', () => {
  const en = JSON.parse(read('_locales/en/messages.json'));
  const sites = JSON.parse(read('data/sites.json'));
  for (const type of new Set([...sites.brands.map((b) => b.type), 'other'])) {
    const key = 'advice' + type[0].toUpperCase() + type.slice(1);
    assert.ok(en[key], key);
  }
});

test('в оформлении нет запрещённого', () => {
  for (const f of readdirSync(EXT).filter((x) => x.endsWith('.css'))) {
    assert.doesNotMatch(read(f), /letter-spacing|text-transform|gradient|box-shadow|text-shadow|backdrop-filter|border-radius: (?!3px)/, f);
  }
  const ru = JSON.parse(read('_locales/ru/messages.json'));
  for (const [key, { message }] of Object.entries(ru)) assert.doesNotMatch(message, /[·→←➜»]\s*$|\p{Extended_Pictographic}/u, key);
});

test('в коде расширения ровно одно обращение в сеть — за списком подделок, и нет выполнения чужого кода', () => {
  const sources = [
    ...readdirSync(EXT).filter((f) => f.endsWith('.js')),
    ...readdirSync(join(EXT, 'core')).map((f) => 'core/' + f),
  ];
  const network = [];
  for (const f of sources) {
    const text = read(f);
    assert.doesNotMatch(text, /https?:\/\/(?!publicsuffix\.org|mozilla\.org|\$\{)/, `${f}: адрес в коде`);
    assert.doesNotMatch(text, /\beval\(|new Function\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|\bimport\(/, f);
    for (const m of text.matchAll(/fetch\(([^,)]*)/g)) {
      // Чтение собственных файлов расширения — не сеть.
      if (/^api\.runtime\.getURL\(/.test(m[1])) continue;
      network.push(`${f}: fetch(${m[1]})`);
    }
  }
  // Единственный запрос наружу: один и тот же для всех адрес из config.js.
  assert.deepEqual(network, ['updater.js: fetch(BLOCKLIST_URL)']);
  const updater = read('updater.js');
  assert.match(updater, /credentials: 'omit'/);
  assert.match(updater, /redirect: 'error'/);
  assert.match(updater, /referrerPolicy: 'no-referrer'/);
  // Скачанное нигде не превращается в код или разметку.
  for (const f of sources) assert.doesNotMatch(read(f), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|setTimeout\(\s*['"`]/, f);
  for (const f of readdirSync(EXT).filter((x) => x.endsWith('.html'))) {
    assert.doesNotMatch(read(f), /(src|href)="(https?:)?\/\//, `${f}: внешний ресурс`);
    assert.doesNotMatch(read(f), /<script(?![^>]*src=)/, `${f}: встроенный скрипт`);
  }
});
