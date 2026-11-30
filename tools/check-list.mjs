// Проверяет собранный файл списка перед публикацией — тем же кодом, каким
// расширение проверяет скачанное.
//
//   node tools/check-list.mjs <файл> [--previous прошлый-файл]
//
// --previous — прошлая опубликованная версия того же файла. Если её нет
// (первый запуск, ветки ещё не существует), сравнивать не с чем, и это не
// ошибка. Если она есть, а новый список меньше её вдвое, — отказ.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadDetector, ROOT } from './lib/load-detector.mjs';
import { parseList, checkUpdate } from '../extension/core/listupdate.js';

const args = process.argv.slice(2);
const file = args[0];
const prevAt = args.indexOf('--previous');
const previousFile = prevAt >= 0 ? args[prevAt + 1] : null;

const fail = (message) => {
  console.error(`${file}: ${message}`);
  process.exit(1);
};

const det = loadDetector({ withBlocklist: false });

let previousCount = 0;
if (previousFile && existsSync(previousFile)) {
  try {
    previousCount = parseList(readFileSync(previousFile, 'utf8')).length;
  } catch {
    previousCount = 0; // прошлый файл пустой или битый — сравнивать не с чем
  }
}

let hosts;
try {
  const text = readFileSync(file, 'utf8');
  hosts = checkUpdate(text, det, previousCount);
  const all = parseList(text);
  if (all.length !== hosts.length) fail(`в файле ${all.length - hosts.length} адресов, которые расширение не взяло бы (настоящие сайты или без имени защищаемого сайта)`);
} catch (err) {
  fail(`не проходит проверку расширения: ${err.code || err.message}`);
}

// С этим списком ни один из первых 10 000 популярных сайтов и ни один сайт
// из списка честных не должен получить пометку. Проверяем полным детектором:
// правила, встроенные списки и проверяемый файл вместе.
const full = loadDetector({ withBlocklist: true, extraBlocklist: hosts });
const fixture = (name) => readFileSync(join(ROOT, 'tests', 'fixtures', name), 'utf8')
  .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
for (const [name, what] of [['majestic-top10k.txt', 'популярные сайты'], ['legit-lookalikes.txt', 'честные сайты']]) {
  const flagged = fixture(name)
    .flatMap((h) => [h, 'www.' + h])
    .filter((h) => ['warn', 'block'].includes(full.classify(h).level));
  if (flagged.length > 0) fail(`${what} получили пометку: ${flagged.slice(0, 5).join(', ')}`);
}

console.log(`${file}: записей ${hosts.length}` + (previousCount ? `, было ${previousCount}` : ', прошлой версии нет'));
