// Тесты расширения в настоящем Chromium.
// Все «сайты» — выдуманные имена в зонах .example и .test (они
// зарезервированы и в интернете не существуют), направленные на 127.0.0.1.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startBrowser, waitForWarning, eventually } from './helpers.mjs';

let b;
const requests = [];

before(async () => {
  b = await startBrowser({ lang: 'ru' });
  b.context.on('request', (r) => requests.push(r.url()));
});
after(async () => {
  await b?.close();
});

const FAKE = 'telegram-login.example'; // имя + слово про вход
const DOUBTFUL = 'discord.example'; // то же имя, другое окончание

async function open(url) {
  const page = await b.context.newPage();
  await page.goto(url).catch(() => {}); // переход может быть прерван предупреждением
  return page;
}

async function popupFor(page) {
  const tabId = await b.tabId(page);
  assert.ok(tabId, 'вкладка найдена');
  const popup = await b.context.newPage();
  await popup.goto(b.ext(`popup.html?tab=${tabId}`));
  await popup.waitForSelector('html[data-ready="1"]');
  return popup;
}

test('настоящий сайт: спокойный значок и подтверждение в окошке', async () => {
  const page = await open(b.secureSite('telegram.org'));
  assert.equal(new URL(page.url()).hostname, 'telegram.org');
  const tabId = await b.tabId(page);
  await eventually(async () => {
    const badge = await b.badge(tabId);
    assert.equal(badge.text, '');
    assert.equal(badge.title, 'Это настоящий сайт Telegram');
  });
  const popup = await popupFor(page);
  assert.equal(await popup.locator('#headline').textContent(), 'Это настоящий сайт Telegram');
  assert.equal(await popup.locator('#card').getAttribute('data-state'), 'genuine');
  await popup.close();
  await page.close();
});

test('подделка: вместо страницы открывается предупреждение', async () => {
  const page = await open(b.site(FAKE, '/auth'));
  await waitForWarning(page);
  assert.equal(await page.locator('h1').textContent(), 'Это не настоящий сайт Telegram');
  assert.equal(await page.locator('#fake').textContent(), FAKE);
  assert.deepEqual(await page.locator('#fake mark').allTextContents(), ['-login.example']);
  assert.equal(await page.locator('#real').textContent(), 'telegram.org');
  assert.match(await page.locator('#reason').textContent(), /добавлено «login»/);
  for (const id of ['close', 'open-real', 'stay']) assert.ok(await page.locator('#' + id).isVisible());
  await page.close();
});

test('подделка после перенаправления с обычного сайта', async () => {
  const target = b.site('fragment.com.gift-claim.example');
  const page = await open(b.site('plain-blog.example', '/go?to=' + encodeURIComponent(target)));
  await waitForWarning(page);
  assert.equal(await page.locator('h1').textContent(), 'Это не настоящий сайт Fragment');
  assert.match(await page.locator('#reason').textContent(), /это сайт gift-claim\.example/);
  await page.close();
});

test('подделка с буквами из другого алфавита', async () => {
  const page = await open(b.site('tеlegram.example')); // «е» — русская
  await waitForWarning(page);
  assert.equal(await page.locator('#fake').textContent(), 'tеlegram.example');
  assert.match(await page.locator('#reason').textContent(), /из другого алфавита.*xn--/);
  await page.close();
});

test('кнопка «Закрыть вкладку» закрывает вкладку', async () => {
  const page = await open(b.site(FAKE));
  await waitForWarning(page);
  const closed = page.waitForEvent('close');
  await page.locator('#close').click();
  await closed;
});

test('кнопка «Открыть настоящий сайт» ведёт на адрес из списка', async () => {
  const page = await open(b.site(FAKE));
  await waitForWarning(page);
  const request = page.waitForRequest('https://telegram.org/');
  await page.locator('#open-real').click();
  await request; // сам запрос упирается в 127.0.0.1, в интернет он не уходит
  await page.close();
});

test('сомнительный сайт: страница остаётся, жёлтая пометка и объяснение', async () => {
  const page = await open(b.site(DOUBTFUL));
  assert.equal(new URL(page.url()).hostname, DOUBTFUL);
  const tabId = await b.tabId(page);
  await eventually(async () => {
    const badge = await b.badge(tabId);
    assert.equal(badge.text, '!');
    assert.equal(badge.title, 'Похоже на Discord, но адрес другой');
  });
  const popup = await popupFor(page);
  assert.equal(await popup.locator('#card').getAttribute('data-state'), 'warn');
  assert.equal(await popup.locator('#headline').textContent(), 'Похоже на Discord, но адрес другой');
  assert.equal(await popup.locator('#real').textContent(), 'discord.com');
  assert.match(await popup.locator('#text').textContent(), /окончание адреса другое/);
  await popup.close();
  await page.close();
});

test('обычный сайт: расширение молчит и ничего не запоминает', async () => {
  const page = await open(b.site('plain-blog.example', '/some/page'));
  const tabId = await b.tabId(page);
  await new Promise((r) => setTimeout(r, 400));
  const badge = await b.badge(tabId);
  assert.equal(badge.text, '');
  assert.equal(badge.title, 'Двойник');
  const popup = await popupFor(page);
  assert.equal(await popup.locator('#headline').textContent(), 'Об этом сайте сказать нечего');
  assert.equal(await popup.locator('#host').textContent(), '');
  await popup.close();
  const stored = await b.worker.evaluate(async () => ({
    local: await chrome.storage.local.get(null),
    session: await chrome.storage.session.get(null),
  }));
  assert.deepEqual(stored, { local: {}, session: {} });
  await page.close();
});

test('«Всё равно остаться»: пускает на сайт до закрытия браузера, значок красный', async () => {
  const page = await open(b.site('steam-login.example', '/x'));
  await waitForWarning(page);
  await page.locator('#stay').click();
  await page.waitForURL(b.site('steam-login.example', '/x'));
  const tabId = await b.tabId(page);
  await eventually(async () => {
    const badge = await b.badge(tabId);
    assert.equal(badge.text, '!');
    assert.match(badge.title, /Вы решили остаться/);
  });
  // Повторный заход на тот же сайт больше не останавливается…
  const again = await open(b.site('steam-login.example', '/y'));
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(new URL(again.url()).hostname, 'steam-login.example');
  // …а другая подделка останавливается по-прежнему.
  const other = await open(b.site('steam-verify.example'));
  await waitForWarning(other);
  // Решение лежит только в памяти браузера, на диск не пишется.
  const stored = await b.worker.evaluate(async () => ({
    local: await chrome.storage.local.get(null),
    session: await chrome.storage.session.get(null),
  }));
  assert.deepEqual(stored, { local: {}, session: { bypass: ['steam-login.example'] } });
  await Promise.all([page.close(), again.close(), other.close()]);
});

test('доверенный сайт: пометить, проверить, убрать', async () => {
  // Помечаем сомнительный сайт из окошка.
  const page = await open(b.site(DOUBTFUL));
  let popup = await popupFor(page);
  await popup.locator('#trust').click();
  await eventually(async () => {
    assert.equal(await popup.locator('#card').getAttribute('data-state'), 'trusted');
  });
  await popup.close();
  const tabId = await b.tabId(page);
  await eventually(async () => assert.equal((await b.badge(tabId)).text, ''));

  // Помечаем подделку прямо со страницы предупреждения (через окошко).
  const fake = await open(b.site(FAKE, '/p'));
  await waitForWarning(fake);
  popup = await popupFor(fake);
  assert.equal(await popup.locator('#card').getAttribute('data-state'), 'block');
  await popup.locator('#trust').click();
  await fake.waitForURL(b.site(FAKE, '/p'));
  await popup.close();

  // Хранится только список имён в самом браузере.
  const stored = await b.worker.evaluate(() => chrome.storage.local.get(null));
  assert.deepEqual(stored, { trusted: [DOUBTFUL, FAKE] });

  // Страница настроек показывает оба и умеет убирать.
  const options = await b.context.newPage();
  await options.goto(b.ext('options.html'));
  await eventually(async () => {
    assert.deepEqual(await options.locator('#trusted li span').allTextContents(), [DOUBTFUL, FAKE]);
  });
  await options.locator('#trusted li', { hasText: FAKE }).locator('button').click();
  await eventually(async () => {
    assert.deepEqual(await options.locator('#trusted li span').allTextContents(), [DOUBTFUL]);
  });
  await options.close();

  // После удаления подделка снова останавливается.
  const blocked = await open(b.site(FAKE));
  await waitForWarning(blocked);
  await Promise.all([page.close(), fake.close(), blocked.close()]);
});

test('расширение само никуда не обращается', async () => {
  const allowed = (u) =>
    u.startsWith(`chrome-extension://${b.extensionId}/`) ||
    b.ports.includes(new URL(u).port) ||
    u === 'https://telegram.org/'; // нажатие «Открыть настоящий сайт» в тесте выше
  const foreign = requests.filter((u) => !allowed(u));
  assert.deepEqual(foreign, []);
  assert.ok(requests.length > 20);
});
