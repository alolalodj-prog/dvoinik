// Рисует значки расширения: два квадрата, один за другим («двойник»).
// Цвет — состояние: серый (молчим), зелёный, жёлтый, красный.
//   node tools/make-icons.mjs
import { chromium } from 'playwright';
import { join } from 'node:path';
import { ROOT } from './lib/load-detector.mjs';

const COLORS = { neutral: '#6b6b6b', ok: '#17804a', warn: '#d9a400', bad: '#b3261e' };
const SIZES = [16, 32, 48, 128];

const svg = (color) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
  <rect x="5.75" y="1.75" width="8.5" height="8.5" fill="none" stroke="${color}" stroke-width="1.5"/>
  <rect x="1" y="6" width="9" height="9" fill="${color}"/>
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, color] of Object.entries(COLORS)) {
  for (const size of SIZES) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg(color)}`,
    );
    await page.screenshot({
      path: join(ROOT, 'extension', 'icons', `${name}-${size}.png`),
      omitBackground: true,
    });
  }
}
await browser.close();
console.log('значки готовы');
