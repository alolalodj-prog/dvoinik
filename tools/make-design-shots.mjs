// Снимки двух вариантов страницы предупреждения — в папку design/.
//   node tools/make-design-shots.mjs
// Подделки здесь выдуманные и никуда не ведут: страница предупреждения
// открывается напрямую, сам «поддельный» адрес не загружается.
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { startBrowser, ROOT } from '../tests/e2e/helpers.mjs';

const OUT = join(ROOT, 'design');
mkdirSync(OUT, { recursive: true });

const CASES = [
  ['combo', 'https://telegram-login.com/auth'],
  ['hidden', 'https://fragment.com.gift-claim.xyz/username'],
  ['letters', 'https://stearncommunity.com/id/trade'],
];

for (const lang of ['ru', 'en']) {
  const b = await startBrowser({ lang });
  const page = await b.context.newPage();
  for (const variant of ['a', 'b']) {
    for (const [name, url] of CASES) {
      if (lang === 'en' && name !== 'combo') continue;
      await page.goto(b.ext(`warning.html?v=${variant}#${encodeURIComponent(url)}`));
      await page.waitForSelector('html[data-ready="1"]');
      await page.screenshot({ path: join(OUT, `warning-${variant}-${lang}-${name}.png`) });
    }
    if (lang === 'ru') {
      await page.setViewportSize({ width: 390, height: 780 });
      await page.goto(b.ext(`warning.html?v=${variant}#${encodeURIComponent(CASES[0][1])}`));
      await page.waitForSelector('html[data-ready="1"]');
      await page.screenshot({ path: join(OUT, `warning-${variant}-ru-narrow.png`) });
      await page.setViewportSize({ width: 1280, height: 800 });
    }
  }
  if (lang === 'ru') {
    await page.goto(b.ext(`warning.html?v=a&theme=dark#${encodeURIComponent(CASES[0][1])}`));
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForSelector('html[data-ready="1"]');
    await page.screenshot({ path: join(OUT, 'warning-a-ru-dark.png') });
  }
  await b.close();
}
console.log('снимки в design/');
