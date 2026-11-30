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

test('обновление списков: адрес сервера — одна константа; если заполнена — только разрешённый сервер', async () => {
  const { LIST_BASE_URL, LIST_FILES, UPDATE_EVERY_HOURS } = await import('../../extension/config.js');
  assert.equal(typeof LIST_BASE_URL, 'string');
  assert.deepEqual(LIST_FILES, ['blocklist.txt', 'blocklist-gpl.txt']);
  assert.ok(UPDATE_EVERY_HOURS >= 1);
  assert.equal((read('config.js').match(/https?:\/\//g) || []).length, LIST_BASE_URL === '' ? 0 : 1, 'в config.js ровно один адрес');
  if (LIST_BASE_URL !== '') {
    const u = new URL(LIST_BASE_URL);
    assert.equal(u.protocol, 'https:');
    assert.ok(LIST_BASE_URL.endsWith('/'), 'адрес папки кончается косой чертой');
    assert.ok(manifest.content_security_policy.extension_pages.split(' ').includes(u.origin), 'сервер должен быть разрешён в manifest.json');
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

test('в коде расширения одно место обращения в сеть — за файлами списков с одного сервера, и нет выполнения чужого кода', () => {
  const sources = [
    ...readdirSync(EXT).filter((f) => f.endsWith('.js')),
    ...readdirSync(join(EXT, 'core')).map((f) => 'core/' + f),
  ];
  const network = [];
  for (const f of sources) {
    const text = read(f);
    // Единственный адрес в коде — папка со списками в config.js.
    const allowed = f === 'config.js' ? '|raw\\.githubusercontent\\.com\\/' : '';
    assert.doesNotMatch(text, new RegExp(`https?:\\/\\/(?!publicsuffix\\.org|mozilla\\.org|\\$\\{${allowed})`), `${f}: адрес в коде`);
    assert.doesNotMatch(text, /\beval\(|new Function\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|\bimport\(/, f);
    for (const m of text.matchAll(/fetch\(([^,)]*)/g)) {
      // Чтение собственных файлов расширения — не сеть.
      if (/^api\.runtime\.getURL\(/.test(m[1])) continue;
      network.push(`${f}: fetch(${m[1]})`);
    }
  }
  // Единственный запрос наружу: один и тот же для всех адрес из config.js.
  // Единственное место, откуда идёт запрос наружу: файлы списков с одного
  // сервера, адрес складывается из двух констант config.js.
  assert.deepEqual(network, ['updater.js: fetch(url)']);
  assert.match(read('updater.js'), /const url = LIST_BASE_URL \+ name;/);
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

test('данные под GPL не лежат в расширении; у скачиваемого файла есть лицензия и пометки', () => {
  const builder = readFileSync(join(ROOT, 'tools', 'update-blocklist.mjs'), 'utf8');
  assert.match(builder, /name: 'scamsniffer', group: 'gpl'/);
  assert.doesNotMatch(builder, /hagezi/i, 'hagezi не используется: см. THIRD-PARTY.md');
  assert.match(builder, /modified version of the ScamSniffer/);
  assert.match(builder, /NO WARRANTY/);
  assert.match(readFileSync(join(ROOT, 'licenses', 'GPL-3.0.txt'), 'utf8'), /GNU GENERAL PUBLIC LICENSE\s+Version 3/);
  const workflow = readFileSync(join(ROOT, '.github', 'workflows', 'update-blocklist.yml'), 'utf8');
  assert.match(workflow, /cp licenses\/GPL-3\.0\.txt out\/LICENSE-GPL-3\.0\.txt/);
  for (const f of readdirSync(join(EXT, 'data'))) assert.doesNotMatch(f, /gpl/i, f);
});

test('архивы для магазинов: только нужные файлы, одинаковые при повторной сборке, манифест под свой браузер', async () => {
  const { execFileSync } = await import('node:child_process');
  const { createHash } = await import('node:crypto');
  const build = () => {
    execFileSync(process.execPath, [join(ROOT, 'tools', 'make-package.mjs')], { stdio: 'ignore' });
    return ['chromium', 'firefox'].map((target) => {
      const file = join(ROOT, 'dist', `dvoinik-${manifest.version}-${target}.zip`);
      return { target, file, sum: createHash('sha256').update(readFileSync(file)).digest('hex') };
    });
  };
  const first = build();
  const second = build();
  assert.deepEqual(first.map((x) => x.sum), second.map((x) => x.sum));
  for (const { target, file } of first) {
    const names = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n');
    assert.ok(names.includes('manifest.json'), 'манифест лежит в корне архива');
    assert.deepEqual(names, [...names].sort(), 'файлы по алфавиту');
    for (const n of names) assert.doesNotMatch(n, /(^|\/)\.|\.map$|\.md$|node_modules|gpl/i, n);
    const m = JSON.parse(execFileSync('unzip', ['-p', file, 'manifest.json'], { encoding: 'utf8' }));
    assert.deepEqual(m.permissions, manifest.permissions);
    assert.equal(m.update_url, undefined);
    if (target === 'chromium') {
      assert.equal(m.browser_specific_settings, undefined);
      assert.deepEqual(Object.keys(m.background).sort(), ['service_worker', 'type']);
    } else {
      assert.match(m.browser_specific_settings.gecko.id, /^[a-zA-Z0-9-._]*@[a-zA-Z0-9-._]+$/);
      assert.deepEqual(m.browser_specific_settings.gecko.data_collection_permissions, { required: ['none'] });
      assert.deepEqual(Object.keys(m.background).sort(), ['scripts', 'type']);
    }
  }
});

test('название и описание укладываются в ограничения магазинов', () => {
  for (const lang of ['ru', 'en']) {
    const m = JSON.parse(read(`_locales/${lang}/messages.json`));
    assert.ok([...m.extName.message].length <= 45, `${lang}: название до 45 знаков`);
    assert.ok([...m.extShortName.message].length <= 12, `${lang}: короткое название до 12 знаков`);
    assert.ok([...m.extDescription.message].length <= 132, `${lang}: описание до 132 знаков`);
    assert.doesNotMatch(m.extName.message, /telegram|steam|discord|fragment|chrome|firefox|edge/i, 'в названии нет чужих названий');
  }
});
