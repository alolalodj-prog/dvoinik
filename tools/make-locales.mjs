// Тексты расширения на двух языках лежат рядом в tools/texts.json, чтобы их
// было удобно сверять. Этот скрипт раскладывает их в формат браузера:
//   node tools/make-locales.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib/load-detector.mjs';

const texts = JSON.parse(readFileSync(join(ROOT, 'tools', 'texts.json'), 'utf8'));
for (const lang of ['ru', 'en']) {
  const out = {};
  for (const [key, value] of Object.entries(texts)) out[key] = { message: value[lang] };
  const dir = join(ROOT, 'extension', '_locales', lang);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'messages.json'), JSON.stringify(out, null, 2) + '\n');
}
console.log(`ключей: ${Object.keys(texts).length}`);
