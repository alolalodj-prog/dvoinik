// Обновляет extension/data/blocklist.txt — выжимку из открытого списка
// известных фишинговых сайтов Phishing.Database (лицензия MIT).
//
//   node tools/update-blocklist.mjs [--source файл] [--popular majestic_million.csv]
//
// Из сотен тысяч адресов берём только те, в которых есть имя защищаемого
// сайта: остальное вне задачи расширения. Адреса из списка популярных сайтов
// выбрасываем — так ошибка в чужом списке не закроет честный сайт.
// Запускается разработчиком; само расширение в сеть не ходит никогда.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDetector, DATA } from './lib/load-detector.mjs';
import { splitDomain } from '../extension/core/psl.js';
import { toUnicode } from '../extension/core/punycode.js';

const SOURCE_URL =
  'https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master/phishing-domains-ACTIVE.txt';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};

const sourceFile = opt('--source');
const text = sourceFile
  ? readFileSync(sourceFile, 'utf8')
  : await (await fetch(SOURCE_URL)).text();

const popular = new Set();
const popularFile = opt('--popular');
if (popularFile) {
  for (const line of readFileSync(popularFile, 'utf8').split('\n').slice(1)) {
    const d = line.split(',')[2];
    if (d) popular.add(d);
  }
}

const det = loadDetector({ withBlocklist: false });
const HOST = /^[a-z0-9.-]+\.[a-z0-9-]+$/;
const keep = [];
let seen = 0;
let alreadyCaught = 0;
let droppedPopular = 0;
for (const raw of text.split('\n')) {
  const host = raw.trim().toLowerCase().replace(/^www\./, '');
  if (!host || !HOST.test(host)) continue;
  seen++;
  const unicode = toUnicode(host);
  if (!det.looseBrand(unicode)) continue;
  const v = det.classify(host);
  if (v.level === 'genuine' || v.related) continue;
  if (v.level === 'block') { alreadyCaught++; continue; } // правила ловят и так
  const parts = splitDomain(det.psl, host);
  if (!parts) continue;
  const labels = host.split('.');
  const domain = labels.slice(labels.length - parts.domain.split('.').length).join('.');
  if (popular.has(domain) || popular.has(host)) { droppedPopular++; continue; }
  keep.push(host);
}
keep.sort();
const unique = [...new Set(keep)];

const header = [
  '# Известные фишинговые адреса, похожие на защищаемые сайты.',
  '# Источник: Phishing.Database, https://github.com/Phishing-Database/Phishing.Database',
  '# Лицензия источника: MIT. Copyright (c) Mitchell Krog, Nissar Chababy.',
  `# Обновлено: ${new Date().toISOString().slice(0, 10)}. Записей: ${unique.length}.`,
  '# Файл собирается командой: node tools/update-blocklist.mjs — руками не править.',
];
writeFileSync(join(DATA, 'blocklist.txt'), header.join('\n') + '\n' + unique.join('\n') + '\n');
console.log(`в источнике: ${seen}; правила ловят сами: ${alreadyCaught}; добавлено в список: ${unique.length}; выброшено как популярные: ${droppedPopular}`);
