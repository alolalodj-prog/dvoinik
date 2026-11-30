// Прогоняет детектор по списку доменов и печатает всё, что он пометил.
// Нужен, чтобы искать ложные срабатывания на больших списках честных сайтов.
//
//   node tools/scan-list.mjs <файл> [--limit N] [--csv-column K] [--no-blocklist]
//
// Файл — по домену в строке, либо CSV (тогда --csv-column, считая с нуля).
import { readFileSync } from 'node:fs';
import { loadDetector } from './lib/load-detector.mjs';

const args = process.argv.slice(2);
const file = args[0];
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const limit = Number(opt('--limit', Infinity));
const column = opt('--csv-column', null);
const det = loadDetector({ withBlocklist: !args.includes('--no-blocklist') });

const lines = readFileSync(file, 'utf8').split('\n');
let total = 0;
const counts = { none: 0, genuine: 0, warn: 0, block: 0 };
for (const line of lines) {
  if (!line.trim() || line.startsWith('#') || line.startsWith('GlobalRank')) continue;
  const host = (column === null ? line : line.split(',')[Number(column)]).trim();
  if (!host) continue;
  if (++total > limit) { total--; break; }
  const v = det.classify(host);
  counts[v.level]++;
  if (v.level === 'warn' || v.level === 'block') {
    console.log(`${String(total).padStart(7)}  ${v.level.padEnd(5)}  ${v.reason.padEnd(10)}  ${(v.brandId || '-').padEnd(12)}  ${host}`);
  }
}
console.error(`проверено: ${total}  молчим: ${counts.none}  настоящих: ${counts.genuine}  жёлтых: ${counts.warn}  красных: ${counts.block}`);
