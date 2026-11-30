// Собирает список известных подделок из открытых списков фишинговых сайтов.
//
//   node tools/update-blocklist.mjs [--out файл] [--from имя=файл ...] [--popular файл]
//
// Источники и их лицензии — в SOURCES ниже и в THIRD-PARTY.md. Из сотен
// тысяч адресов берём только те, в которых есть имя защищаемого сайта:
// остальное вне задачи расширения. Адреса, которые правила и так считают
// подделкой, в список не идут. Адреса из списка популярных сайтов
// выбрасываем — так ошибка в чужом списке не закроет честный сайт.
//
// Запускается разработчиком или сборкой по расписанию
// (.github/workflows/update-blocklist.yml). Сами сайты из списков скрипт не
// открывает: скачиваются только файлы списков.
//
//   --out      куда писать (по умолчанию extension/data/blocklist.txt)
//   --from     взять источник из файла на диске, а не из сети
//   --popular  список популярных сайтов: CSV Majestic или по имени в строке
//              (по умолчанию tests/fixtures/majestic-top10k.txt)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDetector, DATA, ROOT } from './lib/load-detector.mjs';
import { toUnicode } from '../extension/core/punycode.js';
import { parseList } from '../extension/core/listupdate.js';

export const SOURCES = [
  {
    name: 'phishing-database',
    title: 'Phishing.Database',
    licence: 'MIT',
    home: 'https://github.com/Phishing-Database/Phishing.Database',
    url: 'https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master/phishing-domains-ACTIVE.txt',
    format: 'lines',
  },
  {
    name: 'metamask',
    title: 'MetaMask eth-phishing-detect',
    licence: 'DBAD 1.2',
    home: 'https://github.com/MetaMask/eth-phishing-detect',
    url: 'https://raw.githubusercontent.com/MetaMask/eth-phishing-detect/main/src/config.json',
    format: 'json:blacklist',
  },
  {
    name: 'phishunt',
    title: 'phishunt.io',
    licence: 'CC0 1.0',
    home: 'https://phishunt.io/',
    url: 'https://phishunt.io/blocklist/domains.txt',
    format: 'lines',
  },
  {
    name: 'dogino',
    title: 'Dogino/Discord-Phishing-URLs',
    licence: 'Unlicense',
    home: 'https://github.com/Dogino/Discord-Phishing-URLs',
    url: 'https://raw.githubusercontent.com/Dogino/Discord-Phishing-URLs/main/scam-urls.txt',
    format: 'lines',
  },
];

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const local = new Map();
args.forEach((a, i) => {
  if (a === '--from') {
    const [name, ...file] = args[i + 1].split('=');
    local.set(name, file.join('='));
  }
});

const HOST = /^[a-z0-9.-]+\.[a-z0-9-]+$/;

// Достаёт имена сайтов из текста источника. Строки могут быть именами или
// полными адресами — берём только имя.
function hostsOf(text, format) {
  let items;
  if (format.startsWith('json:')) {
    items = JSON.parse(text)[format.slice(5)];
    if (!Array.isArray(items)) throw new Error('в файле нет ожидаемого списка');
  } else {
    items = text.split('\n');
  }
  const out = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    let host = raw.trim().toLowerCase();
    if (!host || host.startsWith('#') || host.startsWith('//')) continue;
    host = host.replace(/^[a-z]+:\/\//, '').split(/[/?#:\s]/)[0].replace(/^www\./, '').replace(/\.$/, '');
    if (HOST.test(host)) out.push(host);
  }
  return out;
}

const popular = new Set();
const popularFile = opt('--popular') || join(ROOT, 'tests', 'fixtures', 'majestic-top10k.txt');
for (const line of readFileSync(popularFile, 'utf8').split('\n')) {
  const d = (line.includes(',') ? line.split(',')[2] : line).trim();
  if (d && !d.startsWith('#')) popular.add(d);
}

const det = loadDetector({ withBlocklist: false });
const keep = new Set();
const report = [];
let failed = 0;
for (const source of SOURCES) {
  let text;
  try {
    if (local.has(source.name)) {
      text = readFileSync(local.get(source.name), 'utf8');
    } else {
      const res = await fetch(source.url, { redirect: 'follow' });
      if (!res.ok) throw new Error(`ответ ${res.status}`);
      text = await res.text();
    }
  } catch (err) {
    // Один источник недоступен — собираем из остальных.
    failed++;
    report.push(`${source.title}: не получен (${err.message})`);
    continue;
  }
  let seen = 0;
  let added = 0;
  for (const host of hostsOf(text, source.format)) {
    seen++;
    if (!det.looseBrand(toUnicode(host))) continue; // не про наши сайты
    if (det.isProtected(host)) continue; // настоящий сайт или not_fake
    if (det.classify(host).level === 'block') continue; // правила ловят и так
    const parts = host.split('.');
    if (popular.has(host) || popular.has(parts.slice(-2).join('.')) || popular.has(parts.slice(-3).join('.'))) continue;
    if (!keep.has(host)) added++;
    keep.add(host);
  }
  report.push(`${source.title}: адресов ${seen}, взято новых ${added}`);
}
console.log(report.join('\n'));
if (failed === SOURCES.length) {
  console.error('ни один источник не получен — список не тронут');
  process.exit(1);
}

const hosts = [...keep].sort();
const header = [
  '# Известные фишинговые адреса, похожие на защищаемые сайты.',
  '# Источники и лицензии (подробности — THIRD-PARTY.md):',
  ...SOURCES.map((s) => `#   ${s.title} — ${s.licence} — ${s.home}`),
  `# Обновлено: ${new Date().toISOString().slice(0, 10)}. Записей: ${hosts.length}.`,
  '# Файл собирается командой: node tools/update-blocklist.mjs — руками не править.',
];
const body = header.join('\n') + '\n' + hosts.join('\n') + '\n';
// Тот же строгий разбор, которым расширение проверяет скачанный файл.
if (parseList(body).length !== hosts.length) throw new Error('собранный файл не проходит собственную проверку');
const out = opt('--out') || join(DATA, 'blocklist.txt');
writeFileSync(out, body);
console.log(`записано: ${hosts.length} -> ${out}`);
