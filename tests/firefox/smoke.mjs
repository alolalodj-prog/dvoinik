// Проверка расширения в настоящем Firefox.
//
//   FIREFOX_BIN=/путь/к/firefox GECKODRIVER=/путь/к/geckodriver node tests/firefox/smoke.mjs
//
//   DVOINIK_EXT=папка   проверить распакованный архив для магазина, а не папку extension
//   REAL_LISTS=1        ещё и скачать настоящие списки подделок с сервера
//                       (единственная проверка, которая выходит в интернет)
//
// Нужны сам Firefox и geckodriver (https://github.com/mozilla/geckodriver).
// Как и в тестах для Chromium, все «сайты» — выдуманные имена в зоне
// .example, направленные на 127.0.0.1, где отвечает пустая страница.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { FIREFOX_BIN, GECKODRIVER } = process.env;
if (!FIREFOX_BIN || !GECKODRIVER) {
  console.error('Укажите FIREFOX_BIN и GECKODRIVER.');
  process.exit(2);
}

const HOSTS = ['telegram-login.example', 'discord.example', 'plain-blog.example', 'steam-login.example'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const site = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end('<!doctype html><title>пусто</title>');
});
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const port = site.address().port;

const driverPort = 4450 + Math.floor(Math.random() * 400);
// --allow-system-access: обычным способом WebDriver не даёт заглянуть в
// страницы расширения, поэтому читаем их через служебный доступ Firefox.
const driver = spawn(GECKODRIVER, ['--port', String(driverPort), '--allow-system-access'], { stdio: 'ignore' });
const base = `http://127.0.0.1:${driverPort}`;

async function wd(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (json.value && json.value.error) throw new Error(`${json.value.error}: ${json.value.message}`);
  return json.value;
}

let session;
let failed = false;
try {
  for (let i = 0; ; i++) {
    try {
      await fetch(base + '/status');
      break;
    } catch (err) {
      if (i > 50) throw err;
      await sleep(100);
    }
  }
  const created = await wd('POST', '/session', {
    capabilities: {
      alwaysMatch: {
        'moz:firefoxOptions': {
          binary: FIREFOX_BIN,
          args: ['-headless'],
          prefs: {
            // Выдуманные имена ведут на этот компьютер, в сеть ничего не уходит.
            'network.dns.localDomains': HOSTS.join(','),
            'network.proxy.type': 0,
            'intl.accept_languages': 'en',
            'app.update.auto': false,
            'datareporting.policy.dataSubmissionEnabled': false,
            'toolkit.telemetry.enabled': false,
          },
        },
      },
    },
  });
  session = created.sessionId;
  const s = `/session/${session}`;
  console.log('Firefox', created.capabilities.browserVersion);

  await wd('POST', `${s}/moz/addon/install`, { path: process.env.DVOINIK_EXT || join(ROOT, 'extension'), temporary: true });
  await sleep(1500); // фоновый скрипт читает списки

  const go = (url) => wd('POST', `${s}/url`, { url }).catch(() => {}); // переход на подделку обрывается
  const url = () => wd('GET', `${s}/url`);
  // Выполняет код в текущей вкладке, в том числе на странице расширения.
  const js = async (script, args = []) => {
    await wd('POST', `${s}/moz/context`, { context: 'chrome' });
    try {
      return await wd('POST', `${s}/execute/async`, {
        script: `
          const [code, args, done] = arguments;
          const mm = gBrowser.selectedBrowser.messageManager;
          const id = 'dvoinik-test:' + Math.random();
          mm.addMessageListener(id, function once(m) {
            mm.removeMessageListener(id, once);
            done(m.data);
          });
          const body = 'sendAsyncMessage(' + JSON.stringify(id) + ', (function () { const document = content.document; ' +
            code + ' }).apply(null, ' + JSON.stringify(args) + '))';
          mm.loadFrameScript('data:,' + encodeURIComponent(body), false);
        `,
        args: [script, args],
      });
    } finally {
      await wd('POST', `${s}/moz/context`, { context: 'content' });
    }
  };
  const waitUrl = async (test, what) => {
    for (let i = 0; i < 60; i++) {
      const u = await url();
      if (test(u)) return u;
      await sleep(100);
    }
    throw new Error(`не дождались: ${what}; сейчас ${await url()}`);
  };
  const ready = async () => {
    for (let i = 0; i < 60; i++) {
      if (await js('return document.documentElement.dataset.ready === "1"')) return;
      await sleep(100);
    }
    throw new Error('страница расширения не дорисовалась');
  };
  const text = (sel) => js('return document.querySelector(arguments[0]).textContent', [sel]);
  const click = (sel) => js('document.querySelector(arguments[0]).click()', [sel]);
  const check = async (name, fn) => {
    try {
      await fn();
      console.log('✔', name);
    } catch (err) {
      failed = true;
      console.log('✖', name, '\n   ', err.message);
    }
  };

  let extBase = '';
  await check('подделка: вместо страницы предупреждение', async () => {
    await go(`http://telegram-login.example:${port}/auth`);
    const u = await waitUrl((x) => x.startsWith('moz-extension://') && x.includes('/warning.html'), 'предупреждение');
    extBase = u.split('/warning.html')[0];
    await ready();
    assert.equal(await text('h1'), 'This is not the real Telegram site');
    assert.equal(await text('#fake'), 'telegram-login.example');
    assert.equal(await text('#real'), 'telegram.org');
    assert.match(await text('#lead'), /phone number, login code or password/);
  });

  await check('обычный сайт: расширение не вмешивается', async () => {
    await go(`http://plain-blog.example:${port}/`);
    await sleep(700);
    assert.equal(new URL(await url()).hostname, 'plain-blog.example');
  });

  await check('сомнительный сайт: страница-вопрос, «Продолжить» пускает и запоминает', async () => {
    await go(`http://discord.example:${port}/invite`);
    await waitUrl((x) => x.includes('/question.html'), 'вопрос');
    await ready();
    assert.equal(await text('h1'), 'Looks like Discord, but the address differs');
    assert.equal(await text('#open-real'), 'Open the real Discord');
    await click('#continue');
    await waitUrl((x) => x.startsWith('http://discord.example'), 'сайт после «Продолжить»');
    await go(`http://discord.example:${port}/again`);
    await sleep(700);
    assert.equal(new URL(await url()).hostname, 'discord.example');
  });

  await check('«Всё равно остаться» пускает на сайт', async () => {
    await go(`http://steam-login.example:${port}/x`);
    await waitUrl((x) => x.includes('/warning.html'), 'предупреждение');
    await ready();
    assert.match(await text('#lead'), /Steam Guard/);
    await click('#stay');
    await waitUrl((x) => x.startsWith('http://steam-login.example'), 'сайт после «остаться»');
  });

  await check('запись с собакой останавливается', async () => {
    await go(`http://steamcommunity.com@plain-blog.example:${port}/id`);
    await waitUrl((x) => x.includes('/warning.html'), 'предупреждение');
    await ready();
    assert.equal(await text('#fake'), 'steamcommunity.com@plain-blog.example');
  });

  await check('настройки: доверенный сайт виден, обновление списков включено', async () => {
    await go(`${extBase}/options.html`);
    await ready();
    for (let i = 0; i < 40 && !(await js('return !!document.querySelector("#list-status[data-count]")')); i++) await sleep(100);
    assert.equal(await text('#trusted li span'), 'discord.example');
    assert.match(await text('#list-status'), /^List updated: .*entries: \d+\.$/);
    assert.equal(await js('return document.querySelector("#auto-update").disabled'), false);
    assert.equal(await js('return document.querySelector("#auto-update").checked'), true);
  });

  if (process.env.REAL_LISTS) {
    await check('списки подделок скачиваются с настоящего сервера', async () => {
      await go(`${extBase}/options.html`);
      await ready();
      for (let i = 0; i < 40 && !(await js('return !!document.querySelector("#list-status[data-count]")')); i++) await sleep(100);
      const before = Number(await js('return document.querySelector("#list-status").dataset.count'));
      await click('#update-now');
      for (let i = 0; i < 300 && !(await js('return document.documentElement.dataset.updated === "1"')); i++) await sleep(100);
      assert.equal(await js('return document.documentElement.dataset.updated'), '1', 'проверка обновления завершилась');
      assert.equal(await js('return document.querySelector("#update-result").dataset.error'), '', 'ошибок нет');
      const after = Number(await js('return document.querySelector("#list-status").dataset.count'));
      assert.ok(after > before, `записей стало больше: ${before} -> ${after}`);
      console.log(`    записей в списке: ${before} -> ${after}`);
    });
  }

  await check('окошко расширения открывается как страница', async () => {
    await go(`${extBase}/popup.html`);
    await ready();
    assert.ok((await text('#headline')).length > 0);
  });
} catch (err) {
  failed = true;
  console.error('✖ проверка не состоялась:', err.message);
} finally {
  if (session) await wd('DELETE', `/session/${session}`).catch(() => {});
  driver.kill();
  site.close();
}
process.exit(failed ? 1 : 0);
