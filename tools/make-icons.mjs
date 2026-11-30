// Рисует значки расширения: два квадрата, один за другим («двойник»).
// Цвет — состояние: серый (молчим), зелёный, жёлтый, красный.
//   node tools/make-icons.mjs
import { chromium } from 'playwright';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { ROOT } from './lib/load-detector.mjs';

const COLORS = { neutral: '#6b6b6b', ok: '#17804a', warn: '#d9a400', bad: '#b3261e' };
const SIZES = [16, 32, 48, 128];

const svg = (color) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
  <rect x="5.75" y="1.75" width="8.5" height="8.5" fill="none" stroke="${color}" stroke-width="1.5"/>
  <rect x="1" y="6" width="9" height="9" fill="${color}"/>
</svg>`;

// Значок 128 — для страницы расширения в магазине и в списке расширений.
// Магазины просят оставлять вокруг рисунка прозрачные поля: сам знак
// занимает 96×96 в середине, по 16 пикселей с каждой стороны пусто.
// Мелкие значки (16–48) идут в панель браузера и рисуются без полей.
const PADDING = { 128: 16 };

const html = (color, size, pad, background) => `
<style>
  html, body { margin: 0; background: ${background}; }
  svg { display: block; width: ${size - 2 * pad}px; height: ${size - 2 * pad}px; padding: ${pad}px; }
</style>${svg(color)}`;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, color] of Object.entries(COLORS)) {
  for (const size of SIZES) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(html(color, size, PADDING[size] || 0, 'transparent'));
    await page.screenshot({
      path: join(ROOT, 'extension', 'icons', `${name}-${size}.png`),
      omitBackground: true,
    });
  }
}

// Значки для страниц в магазинах (в само расширение не входят).
mkdirSync(join(ROOT, 'store', 'icons'), { recursive: true });
for (const [file, size, pad] of [
  ['icon-128.png', 128, 16], // Chrome Web Store, Firefox Add-ons
  ['icon-300.png', 300, 38], // Microsoft Edge Add-ons
  ['icon-64.png', 64, 8], // Firefox Add-ons, мелкий
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(html(COLORS.neutral, size, pad, 'transparent'));
  await page.screenshot({ path: join(ROOT, 'store', 'icons', file), omitBackground: true });
}
await browser.close();
console.log('значки готовы');
