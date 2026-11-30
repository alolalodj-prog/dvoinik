// Собирает архивы расширения для магазинов из папки extension/.
//
//   node tools/make-package.mjs
//
// Получаются два файла в dist/:
//   dvoinik-<версия>-chromium.zip — Chrome Web Store и Microsoft Edge Add-ons
//   dvoinik-<версия>-firefox.zip  — Firefox Add-ons
//
// Код в обоих архивах один и тот же. Отличается только manifest.json: из
// каждого убрано то, что нужно только другому браузеру (так проверка
// магазина не спотыкается о чужие поля).
//
// В архив идут только файлы, которые нужны расширению: список ниже. Архив
// собирается одинаково при каждом запуске — те же байты, та же контрольная
// сумма: файлы идут по алфавиту, время у всех одно и то же.
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';
import { createHash } from 'node:crypto';
import { ROOT } from './lib/load-detector.mjs';

const EXT = join(ROOT, 'extension');
const OUT = join(ROOT, 'dist');

// Что входит в пакет. Всё остальное, что случайно окажется в папке
// (.DS_Store, черновики), в архив не попадёт.
const ALLOWED = [
  /^manifest\.json$/,
  /^[a-z]+\.(js|html|css)$/,
  /^core\/[a-z]+\.js$/,
  /^data\/[a-z0-9_-]+\.(json|txt|dat)$/,
  /^icons\/[a-z]+-(16|32|48|128)\.png$/,
  /^_locales\/(ru|en)\/messages\.json$/,
];

function listFiles(dir, prefix = '') {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    const rel = prefix + name;
    if (statSync(full).isDirectory()) out.push(...listFiles(full, rel + '/'));
    else out.push(rel);
  }
  return out;
}

function manifestFor(target) {
  const manifest = JSON.parse(readFileSync(join(EXT, 'manifest.json'), 'utf8'));
  if (target === 'chromium') {
    delete manifest.browser_specific_settings; // настройки для Firefox
    delete manifest.background.scripts; // фоновая страница Firefox
  } else {
    delete manifest.background.service_worker; // в Firefox фоновый скрипт задаётся через scripts
    delete manifest.minimum_chrome_version;
  }
  return JSON.stringify(manifest, null, 2) + '\n';
}

// Простой ZIP без сторонних библиотек: сжатие deflate, одно и то же время
// у всех файлов (1 января 1980 года — самое раннее, что умеет формат).
function zip(entries) {
  const DOS_TIME = 0;
  const DOS_DATE = (0 << 9) | (1 << 5) | 1;
  const locals = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const packed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4); // версия формата
    header.writeUInt16LE(0x0800, 6); // имена в UTF-8
    header.writeUInt16LE(8, 8); // deflate
    header.writeUInt16LE(DOS_TIME, 10);
    header.writeUInt16LE(DOS_DATE, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(packed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBytes.length, 26);
    header.writeUInt16LE(0, 28);
    locals.push(header, nameBytes, packed);

    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(0x0800, 8);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt16LE(DOS_TIME, 12);
    dir.writeUInt16LE(DOS_DATE, 14);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(packed.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(nameBytes.length, 28);
    dir.writeUInt32LE(0, 30); // доп. поле и комментарий, номер диска
    dir.writeUInt16LE(0, 34);
    dir.writeUInt16LE(0, 36);
    dir.writeUInt32LE(0, 38); // права доступа не записываем
    dir.writeUInt32LE(offset, 42);
    central.push(dir, nameBytes);
    offset += header.length + nameBytes.length + packed.length;
  }
  const centralSize = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...central, end]);
}

const all = listFiles(EXT);
const skipped = all.filter((f) => !ALLOWED.some((re) => re.test(f)));
const files = all.filter((f) => ALLOWED.some((re) => re.test(f)));
const visible = skipped.filter((f) => !f.split('/').pop().startsWith('.'));
if (visible.length > 0) {
  // Не скрытый файл, которого нет в списке, — скорее всего забыли добавить.
  console.error('В папке extension есть файлы, которых нет в списке пакета:\n  ' + visible.join('\n  '));
  process.exit(1);
}

const version = JSON.parse(readFileSync(join(EXT, 'manifest.json'), 'utf8')).version;
mkdirSync(OUT, { recursive: true });
for (const target of ['chromium', 'firefox']) {
  const entries = files.map((name) => ({
    name,
    data: name === 'manifest.json' ? Buffer.from(manifestFor(target)) : readFileSync(join(EXT, name)),
  }));
  const archive = zip(entries);
  const file = join(OUT, `dvoinik-${version}-${target}.zip`);
  writeFileSync(file, archive);
  const sum = createHash('sha256').update(archive).digest('hex');
  console.log(`${file.slice(ROOT.length + 1)}  файлов: ${entries.length}  ${archive.length} байт  sha256 ${sum}`);
}
