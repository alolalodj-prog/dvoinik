// Обновление списка подделок — в настоящем Chromium, на локальном сервере.
//
// В репозитории адрес списка пустой (обновление выключено). Для теста
// делается временная копия расширения, в которой адрес указывает на
// 127.0.0.1. Наружу не уходит ни один запрос.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startBrowser, waitForWarning, eventually, EXTENSION } from './helpers.mjs';

const many = (n, tag = '') => Array.from({ length: n }, (_, i) => `my-telegram-chat${tag}-${i}.example`);
const N = 400;
const GPL = ['# Второй файл', ...many(150, '-gpl')].join('\n') + '\n';
const GOOD = ['# Список для теста', ...many(N), 'telegram.org', 'steampay.com', 'plain-blog.example'].join('\n') + '\n';

let b;
let server;
let copy;
let mode = 'good';
const seen = []; // запросы за списком: что именно расширение отправило

const RESPONSES = {
  good: (res) => res.end(GOOD),
  'gpl-down': (res) => res.end(GOOD), // первый файл исправен, второго нет
  garbage: (res) => res.end(many(N).join('\n') + '\n<script>alert(1)</script>\n'),
  huge: (res) => res.end('a-telegram-x.example\n'.repeat(150000)), // около 3 МБ
  empty: (res) => res.end(''),
  shrunk: (res) => res.end(many(Math.floor(N / 10)).join('\n')),
  redirect: (res) => {
    res.writeHead(302, { location: '/elsewhere.txt', 'access-control-allow-origin': '*' });
    res.end();
  },
  error: (res) => {
    res.writeHead(500, { 'content-type': 'text/html', 'access-control-allow-origin': '*' });
    res.end('<html><body>Internal Server Error</body></html>');
  },
  html: (res) => {
    res.writeHead(200, { 'content-type': 'text/html', 'access-control-allow-origin': '*' });
    res.end(GOOD);
  },
};

before(async () => {
  server = createServer((req, res) => {
    seen.push({ url: req.url, headers: req.headers });
    // Второй файл (из источников под GPL) в этих тестах всегда исправен,
    // кроме режима gpl-down: так видно, что файлы проверяются по отдельности.
    if (req.url === '/lists/blocklist-gpl.txt') {
      if (mode === 'gpl-down') {
        res.writeHead(404, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' });
        res.end('Not Found');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' });
      res.end(GPL);
      return;
    }
    if (req.url === '/elsewhere.txt') {
      res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' });
      res.end(GOOD);
      return;
    }
    if (!['redirect', 'error', 'html'].includes(mode)) {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' });
    }
    RESPONSES[mode](res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  copy = mkdtempSync(join(tmpdir(), 'dvoinik-update-'));
  cpSync(EXTENSION, copy, { recursive: true });
  const config = readFileSync(join(copy, 'config.js'), 'utf8')
    .replace("LIST_BASE_URL = ''", `LIST_BASE_URL = '${origin}/lists/'`);
  assert.ok(config.includes(origin));
  writeFileSync(join(copy, 'config.js'), config);
  const manifest = JSON.parse(readFileSync(join(copy, 'manifest.json'), 'utf8'));
  manifest.content_security_policy.extension_pages += ' ' + origin;
  writeFileSync(join(copy, 'manifest.json'), JSON.stringify(manifest));

  b = await startBrowser({ lang: 'ru', extensionDir: copy });
});
after(async () => {
  await b?.close();
  await new Promise((resolve) => server.close(resolve));
  rmSync(copy, { recursive: true, force: true });
});

const stored = () => b.worker.evaluate(() => chrome.storage.local.get(null));

async function openOptions() {
  const page = await b.context.newPage();
  await page.goto(b.ext('options.html'));
  await page.waitForSelector('html[data-ready="1"]');
  await page.waitForSelector('#list-status[data-count]');
  return page;
}

// Нажимает «Проверить сейчас» и возвращает, что получилось с каждым файлом.
async function checkNow(page, as) {
  mode = as;
  await page.evaluate(() => delete document.documentElement.dataset.updated);
  await page.locator('#update-now').click();
  await page.waitForSelector('html[data-updated="1"]');
  const { updateStatus, remoteLists = {} } = await stored();
  return {
    main: updateStatus.files['blocklist.txt'],
    gpl: updateStatus.files['blocklist-gpl.txt'],
    shown: await page.locator('#update-result').getAttribute('data-error'),
    count: Number(await page.locator('#list-status').getAttribute('data-count')),
    lists: remoteLists,
  };
}

async function isBlocked(host) {
  const page = await b.context.newPage();
  await page.goto(b.site(host)).catch(() => {});
  await new Promise((r) => setTimeout(r, 500));
  const blocked = page.url().includes('/warning.html');
  await page.close();
  return blocked;
}

test('обновление включено: расписание заведено, до первой проверки работает встроенный список', async () => {
  const alarm = await eventually(async () => {
    const a = await b.worker.evaluate(() => chrome.alarms.get('list-update'));
    assert.ok(a, 'будильник заведён');
    return a;
  });
  assert.equal(alarm.periodInMinutes, 360);
  assert.equal(await isBlocked('my-telegram-chat-7.example'), false);
  assert.deepEqual(seen, [], 'сразу после установки расширение никуда не обращается');
});

test('плохие ответы отвергаются по отдельности: второй файл принимается, первый остаётся прежним', async () => {
  const page = await openOptions();
  const bundled = Number(await page.locator('#list-status').getAttribute('data-count'));
  assert.ok(bundled > 100);
  for (const [as, error] of [
    ['garbage', 'bad-line'],
    ['huge', 'too-big'],
    ['empty', 'empty'],
    ['error', 'http'],
    ['html', 'not-text'],
    ['redirect', 'network'],
  ]) {
    const r = await checkNow(page, as);
    assert.deepEqual(r.main, { ok: false, error }, as);
    assert.equal(r.shown, error, as);
    assert.equal(r.lists['blocklist.txt'], undefined, as);
    // Исправный второй файл при этом принят.
    assert.deepEqual(r.gpl, { ok: true, count: 150 }, as);
    assert.equal(r.count, bundled + 150, as);
    assert.match(await page.locator('#update-result').textContent(), /Работают прежние списки/);
  }
  // За переадресацией расширение не пошло.
  assert.ok(!seen.some((r) => r.url === '/elsewhere.txt'));
  assert.equal(await isBlocked('my-telegram-chat-7.example'), false);
  assert.equal(await isBlocked('my-telegram-chat-gpl-7.example'), true);
  await page.close();
});

test('хороший список принимается: новые подделки останавливаются, честные сайты — нет', async () => {
  const page = await openOptions();
  const before = Number(await page.locator('#list-status').getAttribute('data-count'));
  // Первое скачивание: сравнивать не с чем, встроенный список не в счёт.
  const r = await checkNow(page, 'good');
  assert.deepEqual(r.main, { ok: true, count: N });
  assert.equal(r.shown, '');
  assert.equal(r.count, before + N);
  assert.match(await page.locator('#list-status').textContent(), /^Список обновлён: .*20\d\d.*, записей: \d+\.$/);

  const hosts = r.lists['blocklist.txt'].hosts;
  assert.equal(hosts.length, N);
  // Настоящий сайт, сайт из not_fake и посторонний адрес в работу не взяты.
  for (const h of ['telegram.org', 'steampay.com', 'plain-blog.example']) assert.ok(!hosts.includes(h), h);

  const fake = await b.context.newPage();
  await fake.goto(b.site('my-telegram-chat-7.example')).catch(() => {});
  await waitForWarning(fake);
  assert.match(await fake.locator('#reason').textContent(), /в открытом списке/);
  await fake.close();
  assert.equal(await isBlocked('plain-blog.example'), false);
  const real = await b.context.newPage();
  await real.goto(b.secureSite('telegram.org'));
  assert.equal(new URL(real.url()).hostname, 'telegram.org');
  await real.close();

  // Похудевший список сравнивается с прошлым скачанным и не затирает его.
  const again = await checkNow(page, 'shrunk');
  assert.deepEqual(again.main, { ok: false, error: 'shrunk' });
  assert.equal(again.lists['blocklist.txt'].hosts.length, N);
  assert.equal(again.count, before + N);
  // Второй файл пропал с сервера — остаётся его прежняя версия.
  const down = await checkNow(page, 'gpl-down');
  assert.deepEqual(down.main, { ok: true, count: N });
  assert.deepEqual(down.gpl, { ok: false, error: 'http' });
  assert.equal(down.lists['blocklist-gpl.txt'].hosts.length, 150);
  await page.close();
});

test('доверенный сайт списком закрыть нельзя', async () => {
  await b.worker.evaluate(() => chrome.storage.local.set({ trusted: ['my-telegram-chat-9.example'] }));
  assert.equal(await isBlocked('my-telegram-chat-9.example'), false);
  assert.equal(await isBlocked('my-telegram-chat-10.example'), true);
  await b.worker.evaluate(() => chrome.storage.local.remove('trusted'));
});

test('запрос за списком ничего не говорит о человеке', () => {
  assert.ok(seen.length >= 16);
  for (const r of seen) {
    assert.ok(['/lists/blocklist.txt', '/lists/blocklist-gpl.txt'].includes(r.url), 'адреса одни и те же, без параметров: ' + r.url);
    assert.equal(r.headers.cookie, undefined);
    assert.equal(r.headers.referer, undefined);
    assert.equal(r.headers.authorization, undefined);
    for (const [name, value] of Object.entries(r.headers)) {
      assert.doesNotMatch(String(value), /telegram-chat|plain-blog|\.example/, `${name}: в запросе нет адресов открытых сайтов`);
    }
  }
});

test('выключатель: с выключенным обновлением расширение в сеть не выходит совсем', async () => {
  const page = await openOptions();
  assert.equal(await page.locator('#auto-update').isChecked(), true);
  assert.match(await page.locator('#auto-update-hint').textContent(), /одни и те же для всех: http:\/\/127\.0\.0\.1:\d+\/lists\/blocklist\.txt, http:\/\/127\.0\.0\.1:\d+\/lists\/blocklist-gpl\.txt/);
  await page.locator('#auto-update').uncheck();
  await eventually(async () => assert.equal((await stored()).autoUpdate, false));
  await eventually(async () => {
    assert.equal(await b.worker.evaluate(() => chrome.alarms.get('list-update')), undefined);
  });
  assert.equal(await page.locator('#update-now').isVisible(), false);

  const count = seen.length;
  const answer = await page.evaluate(() => chrome.runtime.sendMessage('update-now'));
  assert.deepEqual(answer, { ok: false, error: 'off' });
  await b.worker.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  assert.equal(seen.length, count, 'запросов не было');

  await page.locator('#auto-update').check();
  await eventually(async () => {
    assert.ok(await b.worker.evaluate(() => chrome.alarms.get('list-update')));
  });
  await page.close();
});
