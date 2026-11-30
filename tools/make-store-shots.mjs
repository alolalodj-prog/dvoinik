// Снимки и картинки для страниц расширения в магазинах — в папку store/.
//   node tools/make-store-shots.mjs
//
// Все снимки сделаны с настоящих страниц расширения в настоящем браузере.
// Подделки на них выдуманные; имена направлены на 127.0.0.1. Чужих
// логотипов нет: только текст.
//
// Размер 1280×800, JPEG без прозрачности — так просят Chrome Web Store и
// Microsoft Edge Add-ons; Firefox Add-ons принимает такие же.
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { startBrowser, waitForWarning, waitForQuestion, ROOT } from '../tests/e2e/helpers.mjs';

const SIZE = { width: 1280, height: 800 };
const QUALITY = 92;

const FAKES = {
  ru: ['https://telegram-login.com/auth', 'https://discord.top/invite'],
  en: ['https://discord-nitro.shop/claim', 'https://discord.top/invite'],
};

// Несколько снимков окошка рядом на ровном фоне. Сами окошки — настоящие снимки.
const board = (images) => `<!doctype html><meta charset="utf-8">
<style>
  html, body { margin: 0; height: 100%; background: #f5f5f3; }
  body { display: flex; align-items: center; justify-content: center; gap: 48px; }
  img { display: block; width: 340px; border: 1px solid #d4d4d4; }
</style>
${images.map((b64) => `<img src="data:image/png;base64,${b64}">`).join('')}`;

const tile = (name, line) => `<!doctype html><meta charset="utf-8">
<style>
  html, body { margin: 0; height: 100%; background: #ffffff; color: #141414; }
  body { display: flex; align-items: center; justify-content: center; gap: 28px;
         font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
  svg { width: 96px; height: 96px; flex: none; }
  h1 { margin: 0 0 6px; font-size: 44px; line-height: 1.05; font-weight: 700; }
  p { margin: 0; font-size: 17px; line-height: 1.3; color: #5c5c5c; max-width: 220px; }
</style>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
  <rect x="5.75" y="1.75" width="8.5" height="8.5" fill="none" stroke="#6b6b6b" stroke-width="1.5"/>
  <rect x="1" y="6" width="9" height="9" fill="#6b6b6b"/>
</svg>
<div><h1>${name}</h1><p>${line}</p></div>`;

const TILE_TEXT = {
  ru: ['Двойник', 'Защита от сайтов-подделок'],
  en: ['Dvoinik', 'Look-alike site protection'],
};

for (const lang of ['ru', 'en']) {
  const out = join(ROOT, 'store', 'screenshots', lang);
  mkdirSync(out, { recursive: true });
  mkdirSync(join(ROOT, 'store', 'promo'), { recursive: true });
  const b = await startBrowser({ lang });
  const shot = (page, name) => page.screenshot({ path: join(out, name), type: 'jpeg', quality: QUALITY });

  const page = await b.context.newPage();
  await page.setViewportSize(SIZE);
  const [fake, doubtful] = FAKES[lang];
  await page.goto(b.ext(`warning.html?theme=light#${encodeURIComponent(fake)}`));
  await page.waitForSelector('html[data-ready="1"]');
  await shot(page, '1-warning.jpg');
  await page.goto('about:blank');
  await page.goto(b.ext(`question.html?theme=light#${encodeURIComponent(doubtful)}`));
  await page.waitForSelector('html[data-ready="1"]');
  await shot(page, '2-question.jpg');

  // Окошко: настоящий сайт, вопрос, подделка.
  const tabs = [];
  const genuine = await b.context.newPage();
  await genuine.goto(b.secureSite('telegram.org'));
  tabs.push(genuine);
  const ask = await b.context.newPage();
  await ask.goto(b.site('discord.example')).catch(() => {});
  await waitForQuestion(ask);
  tabs.push(ask);
  const bad = await b.context.newPage();
  await bad.goto(b.site('telegram-login.example')).catch(() => {});
  await waitForWarning(bad);
  tabs.push(bad);
  const popups = [];
  for (const tab of tabs) {
    const popup = await b.context.newPage();
    await popup.setViewportSize({ width: 340, height: 300 });
    await popup.emulateMedia({ colorScheme: 'light' });
    await popup.goto(b.ext(`popup.html?tab=${await b.tabId(tab)}`));
    await popup.waitForSelector('html[data-ready="1"]');
    popups.push((await popup.screenshot({ fullPage: true })).toString('base64'));
    await popup.close();
  }
  await page.goto('about:blank');
  await page.setContent(board(popups));
  await shot(page, '3-popup.jpg');

  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(b.ext('options.html'));
  await page.waitForSelector('#list-status[data-count]');
  await page.waitForSelector('#brands tr');
  await shot(page, '4-settings.jpg');

  // Малая рекламная плитка 440×280 (Chrome Web Store, Edge).
  await page.setViewportSize({ width: 440, height: 280 });
  await page.goto('about:blank');
  await page.setContent(tile(...TILE_TEXT[lang]));
  await page.screenshot({ path: join(ROOT, 'store', 'promo', `small-tile-440x280-${lang}.jpg`), type: 'jpeg', quality: QUALITY });

  await b.close();
}
console.log('снимки в store/');
