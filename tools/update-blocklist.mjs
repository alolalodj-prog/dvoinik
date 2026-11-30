// Собирает списки известных подделок из открытых списков фишинговых сайтов.
//
//   node tools/update-blocklist.mjs [ключи]
//
// Получается до трёх файлов — по одному на «вид» источников:
//   live     живые списки со свободными лицензиями      -> blocklist.txt
//            (совпадение — красное предупреждение)
//   archive  старый запас 2024 года                      -> archive-2024.txt
//            (совпадение — только вопрос)
//   gpl      живые списки под GPL-3.0                    -> blocklist-gpl.txt
//            (в расширение не входит: отдельный скачиваемый файл со своей
//            лицензией, см. THIRD-PARTY.md)
//
// Из сотен тысяч адресов берём только те, в которых есть имя защищаемого
// сайта. Адреса, которые правила и так считают подделкой, в списки не идут.
// Выбрасываем всё, что есть в списке популярных сайтов, в списке честных
// сайтов (tests/fixtures/legit-lookalikes.txt) и в not_fake, — так ошибка в
// чужом списке не закроет честный сайт.
//
// Сами сайты из списков скрипт не открывает: скачиваются только файлы списков.
//
//   --out файл          куда писать live (по умолчанию extension/data/blocklist.txt)
//   --archive-out файл  куда писать archive (по умолчанию extension/data/archive-2024.txt)
//   --no-archive        archive не собирать (он не меняется; сборке по расписанию не нужен)
//   --gpl-out файл      собрать и gpl; без ключа эти источники не скачиваются
//   --from имя=файл     взять источник из файла на диске, а не из сети
//   --popular файл      список популярных сайтов: CSV Majestic или по имени в строке
//                       (по умолчанию tests/fixtures/majestic-top10k.txt)
//   --show-dropped      напечатать, какие адреса выброшены как честные и популярные
//   --known файл        проверенные исключения: подделки, которые сами попали
//                       в список популярных (их не выбрасываем)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDetector, DATA, ROOT } from './lib/load-detector.mjs';
import { toUnicode } from '../extension/core/punycode.js';
import { splitDomain } from '../extension/core/psl.js';
import { parseList } from '../extension/core/listupdate.js';

export const SOURCES = [
  {
    name: 'phishing-database', group: 'live',
    title: 'Phishing.Database', licence: 'MIT',
    home: 'https://github.com/Phishing-Database/Phishing.Database',
    url: 'https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master/phishing-domains-ACTIVE.txt',
    format: 'lines',
  },
  {
    name: 'metamask', group: 'live',
    title: 'MetaMask eth-phishing-detect', licence: 'DBAD 1.2',
    home: 'https://github.com/MetaMask/eth-phishing-detect',
    url: 'https://raw.githubusercontent.com/MetaMask/eth-phishing-detect/main/src/config.json',
    format: 'json:blacklist',
  },
  {
    name: 'phishunt', group: 'live',
    title: 'phishunt.io', licence: 'CC0 1.0',
    home: 'https://phishunt.io/',
    url: 'https://phishunt.io/blocklist/domains.txt',
    format: 'lines',
  },
  {
    name: 'dogino', group: 'archive',
    title: 'Dogino/Discord-Phishing-URLs (заморожен в октябре 2024)', licence: 'Unlicense',
    home: 'https://github.com/Dogino/Discord-Phishing-URLs',
    url: 'https://raw.githubusercontent.com/Dogino/Discord-Phishing-URLs/main/scam-urls.txt',
    format: 'lines',
  },
  {
    name: 'scamsniffer', group: 'gpl',
    title: 'ScamSniffer scam-database', licence: 'GPL-3.0',
    home: 'https://github.com/scamsniffer/scam-database',
    url: 'https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json',
    format: 'json',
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
  if (format.startsWith('json')) {
    items = JSON.parse(text);
    if (format.includes(':')) items = items[format.split(':')[1]];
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

const readHosts = (file, csvColumn) => {
  const set = new Set();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const d = (csvColumn && line.includes(',') ? line.split(',')[2] : line.split('#')[0].split(/\s/)[0]).trim();
    if (d && d !== 'Domain') set.add(d);
  }
  return set;
};
const popular = readHosts(opt('--popular') || join(ROOT, 'tests', 'fixtures', 'majestic-top10k.txt'), true);
const known = opt('--known') ? readHosts(opt('--known'), false) : new Set();

const det = loadDetector({ withBlocklist: false });

// Честные сайты с похожими именами: ни сами они, ни их поддомены в списки не идут.
const honest = [...readHosts(join(ROOT, 'tests', 'fixtures', 'legit-lookalikes.txt'), false)];
const isHonest = (host) => honest.some((h) => host === h || host.endsWith('.' + h));

function isPopular(host) {
  if (known.has(host)) return false;
  if (popular.has(host)) return true;
  const parts = splitDomain(det.psl, host);
  if (!parts) return false;
  const labels = host.split('.');
  const domain = labels.slice(labels.length - parts.domain.split('.').length).join('.');
  return popular.has(domain) && !known.has(domain);
}

const groups = { live: opt('--out') || join(DATA, 'blocklist.txt') };
if (!args.includes('--no-archive')) groups.archive = opt('--archive-out') || join(DATA, 'archive-2024.txt');
if (opt('--gpl-out')) groups.gpl = opt('--gpl-out');

const TITLES = {
  live: [
    '# Известные фишинговые адреса, похожие на защищаемые сайты.',
    '# Собрано из живых открытых списков; совпадение — красное предупреждение.',
  ],
  archive: [
    '# Старый запас: адреса, которые были в открытом списке мошеннических в 2024 году.',
    '# Список с тех пор не обновляется, и адрес мог перейти к честному владельцу,',
    '# поэтому совпадение с ним — только вопрос, а не красное предупреждение.',
  ],
  gpl: [
    '# Известные фишинговые адреса, похожие на защищаемые сайты.',
    '#',
    '# Этот файл — изменённая версия списка ScamSniffer scam-database',
    '# (blacklist/domains.json), который распространяется под GNU GPL версии 3.',
    '# Сам файл тоже распространяется под GNU GPL версии 3; текст лицензии лежит',
    '# рядом: LICENSE-GPL-3.0.txt. Что изменено: оставлены только адреса с именами',
    '# защищаемых сайтов; убраны популярные сайты и адреса, которые расширение',
    '# распознаёт само. Дата изменения — в строке «Обновлено» ниже.',
    '#',
    '# This file is a modified version of the ScamSniffer scam-database list',
    '# (blacklist/domains.json), which is licensed under the GNU General Public',
    '# License, version 3. This file is likewise licensed under the GNU GPL,',
    '# version 3; see LICENSE-GPL-3.0.txt next to it. Changes: filtered to addresses',
    '# containing the names of the protected sites; popular sites and addresses the',
    '# extension detects by itself removed. Date of change: the line below.',
    '# This file comes with ABSOLUTELY NO WARRANTY, to the extent permitted by law.',
    '#',
  ],
};

const taken = new Set(); // что уже попало в живой список: в другие файлы не повторяем
let anyFailed = false;
for (const group of ['live', 'gpl', 'archive']) {
  if (!groups[group]) continue;
  const sources = SOURCES.filter((s) => s.group === group);
  const keep = new Set();
  const dropped = { honest: [], popular: [] };
  let got = 0;
  for (const source of sources) {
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
      console.log(`[${group}] ${source.title}: не получен (${err.message})`);
      continue;
    }
    got++;
    let seen = 0;
    let added = 0;
    for (const host of hostsOf(text, source.format)) {
      seen++;
      if (!det.looseBrand(toUnicode(host))) continue; // не про наши сайты
      if (det.isProtected(host)) continue; // настоящий сайт или not_fake
      if (det.classify(host).level === 'block') continue; // правила ловят и так
      if (taken.has(host) || keep.has(host)) continue;
      if (isHonest(host)) { dropped.honest.push(host); continue; }
      if (isPopular(host)) { dropped.popular.push(host); continue; }
      keep.add(host);
      added++;
    }
    console.log(`[${group}] ${source.title}: адресов ${seen}, взято новых ${added}`);
  }
  if (got === 0) {
    console.error(`[${group}] ни один источник не получен — файл не тронут`);
    anyFailed = true;
    continue;
  }
  const hosts = [...keep].sort();
  // Запас и файл под GPL друг от друга не зависят: один встроен и не
  // меняется, другой пересобирается каждый день.
  if (group === 'live') for (const h of hosts) taken.add(h);
  const header = [
    ...TITLES[group],
    '# Источники и лицензии (подробности — THIRD-PARTY.md):',
    ...sources.map((s) => `#   ${s.title} — ${s.licence} — ${s.home}`),
    `# Обновлено: ${new Date().toISOString().slice(0, 10)}. Записей: ${hosts.length}.`,
    '# Файл собирается командой: node tools/update-blocklist.mjs — руками не править.',
  ];
  const body = header.join('\n') + '\n' + hosts.join('\n') + '\n';
  // Тот же строгий разбор, которым расширение проверяет скачанный файл.
  if (hosts.length > 0 && parseList(body).length !== hosts.length) {
    throw new Error('собранный файл не проходит собственную проверку');
  }
  writeFileSync(groups[group], body);
  console.log(`[${group}] записано: ${hosts.length} -> ${groups[group]}`);
  console.log(`[${group}] выброшено: честных ${new Set(dropped.honest).size}, популярных ${new Set(dropped.popular).size}`);
  if (args.includes('--show-dropped')) {
    console.log(`[${group}] честные: ${[...new Set(dropped.honest)].join(' ')}`);
    console.log(`[${group}] популярные: ${[...new Set(dropped.popular)].join(' ')}`);
  }
}
if (anyFailed) process.exit(1);
