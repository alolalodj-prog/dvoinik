// Тесты расширения в настоящем Chromium.
// Все «сайты» — выдуманные имена в зоне .example (она зарезервирована и в
// интернете не существует), направленные на 127.0.0.1.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startBrowser, waitForWarning, waitForQuestion, eventually } from './helpers.mjs';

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

const visibleButtons = (page) =>
  page.locator('main button:visible').evaluateAll((els) => els.map((el) => el.id));

const stored = () =>
  b.worker.evaluate(async () => ({
    local: await chrome.storage.local.get(null),
    session: await chrome.storage.session.get(null),
  }));

const forget = () =>
  b.worker.evaluate(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.session.clear();
  });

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
  assert.deepEqual(await visibleButtons(popup), []);
  await popup.close();
  await page.close();
});

test('подделка: вместо страницы открывается предупреждение', async () => {
  const page = await open(b.site(FAKE, '/auth'));
  await waitForWarning(page);
  assert.equal(await page.locator('h1').textContent(), 'Это не настоящий сайт Telegram');
  assert.equal(await page.locator('.eyebrow').textContent(), 'Двойник остановил страницу');
  assert.match(await page.locator('#lead').textContent(), /Не вводите здесь номер телефона, код из сообщения и пароль\.$/);
  assert.equal(await page.locator('#fake').textContent(), FAKE);
  assert.deepEqual(await page.locator('#fake mark').allTextContents(), ['-login.example']);
  assert.equal(await page.locator('#real').textContent(), 'telegram.org');
  assert.match(await page.locator('#reason').textContent(), /добавлено «login»/);
  assert.deepEqual(await visibleButtons(page), ['close', 'open-real', 'stay']);
  await page.close();
});

test('совет на предупреждении зависит от типа сайта', async () => {
  for (const [host, text] of [
    ['steam-login.example', /код Steam Guard/],
    ['discord-nitro.example', /не сканируйте QR-код приложением Discord/],
    ['fragment-auction.example', /не подключайте кошелёк/],
    ['tonkeeper-airdrop.example', /секретные слова от кошелька/],
  ]) {
    const page = await open(b.site(host));
    await waitForWarning(page);
    assert.match(await page.locator('#lead').textContent(), text, host);
    await page.close();
  }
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
  const ukr = await open(b.site('dіscord.example')); // «і» — украинская
  await waitForWarning(ukr);
  assert.equal(await ukr.locator('h1').textContent(), 'Это не настоящий сайт Discord');
  await ukr.close();
});

test('запись с собакой: настоящий адрес перед @ — предупреждение', async () => {
  const page = await open(`http://steamcommunity.com@plain-blog.example:${b.port}/id/x`);
  await waitForWarning(page);
  assert.equal(await page.locator('h1').textContent(), 'Это не настоящий сайт Steam');
  assert.equal(await page.locator('#fake').textContent(), 'steamcommunity.com@plain-blog.example');
  assert.deepEqual(await page.locator('#fake mark').allTextContents(), ['@plain-blog.example']);
  assert.equal(await page.locator('#real').textContent(), 'steamcommunity.com');
  assert.match(await page.locator('#reason').textContent(), /до знака @.*plain-blog\.example/);
  await page.close();
  // Тот же сайт без собаки расширение не трогает.
  const plain = await open(b.site('plain-blog.example'));
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(new URL(plain.url()).hostname, 'plain-blog.example');
  await plain.close();
});

test('кнопка «Закрыть вкладку» закрывает вкладку', async () => {
  const page = await open(b.site(FAKE));
  await waitForWarning(page);
  const closed = page.waitForEvent('close');
  await page.locator('#close').click();
  await closed;
});

test('кнопка «Открыть настоящий сайт» ведёт на адрес из строки «Настоящий адрес»', async () => {
  const page = await open(b.site('steamcommunity-trade.example'));
  await waitForWarning(page);
  assert.equal(await page.locator('#real').textContent(), 'steamcommunity.com');
  const request = page.waitForRequest('https://steamcommunity.com/');
  await page.locator('#open-real').click();
  await request; // сам запрос упирается в 127.0.0.1, в интернет он не уходит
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
  assert.deepEqual(await stored(), { local: {}, session: {} });
  await page.close();
});

test('сомнительный сайт: спокойный вопрос вместо страницы', async () => {
  const page = await open(b.site(DOUBTFUL, '/invite'));
  await waitForQuestion(page);
  assert.equal(await page.locator('h1').textContent(), 'Похоже на Discord, но адрес другой');
  assert.equal(await page.locator('#fake').textContent(), DOUBTFUL);
  assert.deepEqual(await page.locator('#fake mark').allTextContents(), ['example']);
  assert.equal(await page.locator('#real').textContent(), 'discord.com');
  assert.match(await page.locator('#reason').textContent(), /окончание адреса другое/);
  // Две равные кнопки и ничего красного.
  assert.deepEqual(await visibleButtons(page), ['open-real', 'continue']);
  assert.equal(await page.locator('#open-real').textContent(), 'Открыть настоящий Discord');
  const boxes = await page.locator('.actions button').evaluateAll((els) =>
    els.map((el) => ({ w: el.offsetWidth, h: el.offsetHeight, cls: el.className })));
  assert.deepEqual(boxes[0], boxes[1]);
  const colors = await page.evaluate(() =>
    [...document.querySelectorAll('body, body *')].flatMap((el) => {
      const s = getComputedStyle(el);
      return [s.color, s.backgroundColor, s.borderTopColor];
    }));
  for (const c of new Set(colors)) {
    const [r, g, bl] = c.match(/\d+/g).map(Number);
    assert.ok(!(r > 150 && g < 110 && bl < 110), `красный цвет на странице-вопросе: ${c}`);
  }
  // В окошке — то же объяснение и только одна кнопка.
  const popup = await popupFor(page);
  assert.equal(await popup.locator('#card').getAttribute('data-state'), 'ask');
  assert.equal(await popup.locator('#headline').textContent(), 'Похоже на Discord, но адрес другой');
  assert.deepEqual(await visibleButtons(popup), ['open-real']);
  await popup.close();
  // Пока человек не ответил, ничего не запомнено.
  assert.deepEqual(await stored(), { local: {}, session: {} });
  await page.close();
});

test('вопрос: «Открыть настоящий Discord» ведёт на настоящий адрес', async () => {
  const page = await open(b.site(DOUBTFUL));
  await waitForQuestion(page);
  const request = page.waitForRequest('https://discord.com/');
  await page.locator('#open-real').click();
  await request;
  assert.deepEqual(await stored(), { local: {}, session: {} });
  await page.close();
});

test('вопрос: «Продолжить» пускает на сайт и больше не спрашивает', async () => {
  const page = await open(b.site(DOUBTFUL, '/invite'));
  await waitForQuestion(page);
  await page.locator('#continue').click();
  await page.waitForURL(b.site(DOUBTFUL, '/invite'));
  // Сайт запомнен только в этом браузере, одним именем.
  assert.deepEqual(await stored(), { local: { trusted: [DOUBTFUL] }, session: {} });
  const again = await open(b.site(DOUBTFUL, '/other'));
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(new URL(again.url()).hostname, DOUBTFUL);
  const popup = await popupFor(again);
  assert.equal(await popup.locator('#card').getAttribute('data-state'), 'trusted');
  assert.deepEqual(await visibleButtons(popup), ['untrust']);
  await popup.close();

  // Он виден в настройках среди доверенных, и его можно убрать.
  const options = await b.context.newPage();
  await options.goto(b.ext('options.html'));
  await eventually(async () => {
    assert.deepEqual(await options.locator('#trusted li span').allTextContents(), [DOUBTFUL]);
  });
  await options.locator('#trusted li button').click();
  await eventually(async () => {
    assert.deepEqual(await options.locator('#trusted li span').allTextContents(), []);
  });
  await options.close();

  // После этого Двойник спрашивает снова.
  const asked = await open(b.site(DOUBTFUL));
  await waitForQuestion(asked);
  await Promise.all([page.close(), again.close(), asked.close()]);
  await forget();
});

test('настройка «не спрашивать про сомнительные сайты»: остаётся только пометка', async () => {
  const options = await b.context.newPage();
  await options.goto(b.ext('options.html'));
  await options.waitForSelector('html[data-ready="1"]');
  assert.equal(await options.locator('#ask-off').isChecked(), false);
  await options.locator('#ask-off').check();
  await eventually(async () => assert.deepEqual((await stored()).local, { askDoubtful: false }));

  const page = await open(b.site(DOUBTFUL));
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(new URL(page.url()).hostname, DOUBTFUL);
  const tabId = await b.tabId(page);
  await eventually(async () => {
    const badge = await b.badge(tabId);
    assert.equal(badge.text, '!');
    assert.equal(badge.title, 'Похоже на Discord, но адрес другой');
  });
  const popup = await popupFor(page);
  assert.equal(await popup.locator('#card').getAttribute('data-state'), 'warn');
  assert.equal(await popup.locator('#real').textContent(), 'discord.com');
  assert.deepEqual(await visibleButtons(popup), ['open-real', 'trust']);
  await popup.close();

  // Подделки останавливаются по-прежнему.
  const fake = await open(b.site(FAKE));
  await waitForWarning(fake);

  await options.locator('#ask-off').uncheck();
  await eventually(async () => assert.deepEqual((await stored()).local, {}));
  await Promise.all([options.close(), page.close(), fake.close()]);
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
  assert.deepEqual(await stored(), { local: {}, session: { bypass: ['steam-login.example'] } });
  await Promise.all([page.close(), again.close(), other.close()]);
  await forget();
});

test('отключить предупреждение навсегда можно только после «остаться» и в два шага', async () => {
  // Пока открыто красное предупреждение, в окошке одна кнопка.
  const page = await open(b.site(FAKE, '/p'));
  await waitForWarning(page);
  let popup = await popupFor(page);
  assert.equal(await popup.locator('#card').getAttribute('data-state'), 'block');
  assert.deepEqual(await visibleButtons(popup), ['open-real']);
  assert.equal(await popup.locator('#never').isVisible(), false);
  await popup.close();

  // После «Всё равно остаться» появляется неброская ссылка.
  await page.locator('#stay').click();
  await page.waitForURL(b.site(FAKE, '/p'));
  popup = await popupFor(page);
  assert.equal(await popup.locator('#card').getAttribute('data-state'), 'bypassed');
  assert.deepEqual(await visibleButtons(popup), ['open-real', 'never']);
  assert.equal(await popup.locator('#never').getAttribute('class'), 'quiet');

  // Второй шаг: оба адреса ещё раз, по умолчанию — «Не отключать».
  await popup.locator('#never').click();
  await popup.waitForSelector('html[data-step="confirm"]');
  assert.equal(await popup.locator('#headline').textContent(), 'Отключить предупреждение для этого сайта?');
  assert.equal(await popup.locator('#this-site').textContent(), FAKE);
  assert.equal(await popup.locator('#real').textContent(), 'telegram.org');
  assert.deepEqual(await visibleButtons(popup), ['confirm-no', 'confirm-yes']);
  assert.deepEqual((await stored()).local, {});
  await popup.locator('#confirm-no').click();
  await popup.waitForSelector('html[data-step="main"]');
  assert.deepEqual((await stored()).local, {});

  // Подтверждаем — сайт становится доверенным.
  await popup.locator('#never').click();
  await popup.waitForSelector('html[data-step="confirm"]');
  await popup.locator('#confirm-yes').click();
  await eventually(async () => {
    assert.equal(await popup.locator('#card').getAttribute('data-state'), 'trusted');
  });
  assert.deepEqual((await stored()).local, { trusted: [FAKE] });
  await popup.close();

  // Убрали из доверенных — подделка снова останавливается.
  await b.worker.evaluate(() => chrome.storage.local.clear());
  await b.worker.evaluate(() => chrome.storage.session.clear());
  const blocked = await open(b.site(FAKE));
  await waitForWarning(blocked);
  await Promise.all([page.close(), blocked.close()]);
});

test('расширение само никуда не обращается', async () => {
  const clicked = ['https://steamcommunity.com/', 'https://discord.com/']; // нажатия «Открыть настоящий…» в тестах выше
  const allowed = (u) =>
    u.startsWith(`chrome-extension://${b.extensionId}/`) ||
    b.ports.includes(new URL(u).port) ||
    clicked.includes(u);
  const foreign = requests.filter((u) => !allowed(u));
  assert.deepEqual(foreign, []);
  assert.ok(requests.length > 20);
});

test('обновление списков включено: расписание заведено, адреса — два файла на одном сервере', async () => {
  // В тестовом браузере все имена направлены на 127.0.0.1, так что до
  // настоящего сервера запрос дойти не может; да и первая проверка
  // назначается не раньше чем через минуту после установки.
  const options = await b.context.newPage();
  await options.goto(b.ext('options.html'));
  await options.waitForSelector('#list-status[data-count]');
  assert.equal(await options.locator('#auto-update').isDisabled(), false);
  assert.equal(await options.locator('#auto-update').isChecked(), true);
  assert.match(
    await options.locator('#auto-update-hint').textContent(),
    /одни и те же для всех: https:\/\/raw\.githubusercontent\.com\/[^ ]+\/blocklist\/blocklist\.txt, https:\/\/raw\.githubusercontent\.com\/[^ ]+\/blocklist\/blocklist-gpl\.txt\./,
  );
  assert.match(await options.locator('#list-status').textContent(), /^Список обновлён: .*20\d\d.*, записей: \d+\.$/);
  const alarm = await b.worker.evaluate(() => chrome.alarms.get('list-update'));
  assert.equal(alarm.periodInMinutes, 360);
  assert.ok(alarm.scheduledTime - Date.now() > 30 * 1000, 'первая проверка — не сразу после установки');
  // Выключили — будильника нет.
  await options.locator('#auto-update').uncheck();
  await eventually(async () => {
    assert.deepEqual(await b.worker.evaluate(() => chrome.alarms.getAll()), []);
  });
  assert.deepEqual(await options.evaluate(() => chrome.runtime.sendMessage('update-now')), { ok: false, error: 'off' });
  await options.locator('#auto-update').check();
  await eventually(async () => {
    assert.ok(await b.worker.evaluate(() => chrome.alarms.get('list-update')));
  });
  await options.close();
});
