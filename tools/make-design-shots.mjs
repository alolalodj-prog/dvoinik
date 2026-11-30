// Снимки оформления — в папку design/.
//   node tools/make-design-shots.mjs
// Подделки здесь выдуманные и никуда не ведут: страницы расширения
// открываются напрямую, сам «поддельный» адрес не загружается (для окошка —
// выдуманные имена, направленные на 127.0.0.1).
import { join } from 'node:path';
import { mkdirSync, mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { startBrowser, waitForWarning, waitForQuestion, ROOT, EXTENSION } from '../tests/e2e/helpers.mjs';

const OUT = join(ROOT, 'design');
mkdirSync(OUT, { recursive: true });

const WIDE = { width: 1280, height: 800 };
const NARROW = { width: 390, height: 800 };

// [имя снимка, страница, адрес, { тема, узкий экран }]
const PAGES = {
  ru: [
    ['warning-ru', 'warning', 'https://telegram-login.com/auth'],
    ['warning-ru-dark', 'warning', 'https://telegram-login.com/auth', { theme: 'dark' }],
    ['warning-ru-narrow', 'warning', 'https://telegram-login.com/auth', { narrow: true }],
    ['warning-ru-steam-letters', 'warning', 'https://stearncommunity.com/id/trade'],
    ['warning-ru-fragment-hidden', 'warning', 'https://fragment.com.gift-claim.xyz/username'],
    ['warning-ru-at-sign', 'warning', 'https://steamcommunity.com@trade-offers.example/id'],
    ['warning-ru-wallet', 'warning', 'https://ton-keeper.com/connect'],
    ['question-ru', 'question', 'https://discord.top/invite'],
    ['question-ru-dark', 'question', 'https://discord.top/invite', { theme: 'dark' }],
    ['question-ru-narrow', 'question', 'https://discord.top/invite', { narrow: true }],
    ['question-ru-extra-word', 'question', 'https://join-telegram.com/'],
  ],
  en: [
    ['warning-en', 'warning', 'https://discord-nitro.shop/claim'],
    ['question-en', 'question', 'https://discord.top/invite'],
  ],
};

async function popupShot(b, name, tab, { dark = false, step } = {}) {
  const popup = await b.context.newPage();
  await popup.setViewportSize({ width: 340, height: 300 });
  await popup.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
  await popup.goto(b.ext(`popup.html?tab=${await b.tabId(tab)}`));
  await popup.waitForSelector('html[data-ready="1"]');
  if (step) {
    await popup.locator('#never').click();
    await popup.waitForSelector('html[data-step="confirm"]');
  }
  await popup.screenshot({ path: join(OUT, `${name}.png`), fullPage: true });
  await popup.close();
}

for (const lang of ['ru', 'en']) {
  const b = await startBrowser({ lang });
  const page = await b.context.newPage();
  for (const [name, kind, url, opt = {}] of PAGES[lang]) {
    await page.setViewportSize(opt.narrow ? NARROW : WIDE);
    await page.goto('about:blank');
    await page.goto(b.ext(`${kind}.html${opt.theme ? '?theme=' + opt.theme : ''}#${encodeURIComponent(url)}`));
    await page.waitForSelector('html[data-ready="1"]');
    await page.screenshot({ path: join(OUT, `${name}.png`) });
  }
  await page.close();

  // Окошко расширения. Сайты — выдуманные имена на 127.0.0.1.
  const genuine = await b.context.newPage();
  await genuine.goto(b.secureSite('telegram.org'));
  const ask = await b.context.newPage();
  await ask.goto(b.site('discord.example')).catch(() => {});
  await waitForQuestion(ask);
  const fake = await b.context.newPage();
  await fake.goto(b.site('telegram-login.example')).catch(() => {});
  await waitForWarning(fake);

  if (lang === 'ru') {
    const silent = await b.context.newPage();
    await silent.goto(b.site('plain-blog.example'));
    await popupShot(b, 'popup-ru-genuine', genuine);
    await popupShot(b, 'popup-ru-silent', silent);
    await popupShot(b, 'popup-ru-question', ask);
    await popupShot(b, 'popup-ru-question-dark', ask, { dark: true });
    await popupShot(b, 'popup-ru-fake', fake);
    await popupShot(b, 'popup-ru-fake-dark', fake, { dark: true });
    await fake.locator('#stay').click();
    await fake.waitForURL(b.site('telegram-login.example'));
    await popupShot(b, 'popup-ru-stayed', fake);
    await popupShot(b, 'popup-ru-stayed-step2', fake, { step: true });
    await popupShot(b, 'popup-ru-stayed-step2-dark', fake, { step: true, dark: true });
    await ask.locator('#continue').click();
    await ask.waitForURL(b.site('discord.example'));
    await popupShot(b, 'popup-ru-trusted', ask);

    const options = await b.context.newPage();
    await options.setViewportSize({ width: 900, height: 900 });
    await options.goto(b.ext('options.html'));
    await options.waitForSelector('html[data-ready="1"]');
    await options.waitForSelector('#brands tr');
    await options.waitForSelector('#list-status[data-count]');
    await options.screenshot({ path: join(OUT, 'settings-ru.png'), fullPage: true });
  } else {
    await popupShot(b, 'popup-en-question', ask);
    await popupShot(b, 'popup-en-fake', fake);
  }
  await b.close();
}
// Настройки с включённым обновлением списка: временная копия расширения с
// заполненным адресом. Имя в адресе выдуманное; за минуту жизни этого
// браузера расширение никуда не обращается, а все имена и так направлены
// на 127.0.0.1.
{
  const copy = mkdtempSync(join(tmpdir(), 'dvoinik-shots-'));
  cpSync(EXTENSION, copy, { recursive: true });
  const config = readFileSync(join(copy, 'config.js'), 'utf8').replace(
    "BLOCKLIST_URL = ''",
    "BLOCKLIST_URL = 'https://raw.githubusercontent.com/example/dvoinik/blocklist/blocklist.txt'",
  );
  writeFileSync(join(copy, 'config.js'), config);
  const b = await startBrowser({ lang: 'ru', extensionDir: copy });
  for (const [name, scheme] of [['settings-ru-update-on', 'light'], ['settings-ru-update-on-dark', 'dark']]) {
    const options = await b.context.newPage();
    await options.setViewportSize({ width: 900, height: 900 });
    await options.emulateMedia({ colorScheme: scheme });
    await options.goto(b.ext('options.html'));
    await options.waitForSelector('#list-status[data-count]');
    await options.waitForSelector('#brands tr');
    await options.screenshot({ path: join(OUT, `${name}.png`), fullPage: true });
    await options.close();
  }
  await b.close();
  rmSync(copy, { recursive: true, force: true });
}
console.log('снимки в design/');
