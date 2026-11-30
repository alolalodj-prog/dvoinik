// Собирает детектор из файлов расширения — для тестов и инструментов в Node.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createDetector } from '../../extension/core/detect.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DATA = join(ROOT, 'extension', 'data');

export function readData(name) {
  return readFileSync(join(DATA, name), 'utf8');
}

export function loadDetector({ withBlocklist = true, extraBlocklist = [] } = {}) {
  const blocklistPath = join(DATA, 'blocklist.txt');
  return createDetector({
    pslText: readData('public_suffix_list.dat'),
    sites: JSON.parse(readData('sites.json')),
    lures: JSON.parse(readData('lures.json')),
    zones: JSON.parse(readData('zones.json')),
    blocklistText: withBlocklist && existsSync(blocklistPath) ? readFileSync(blocklistPath, 'utf8') : '',
    archiveText: withBlocklist && existsSync(join(DATA, 'archive-2024.txt')) ? readData('archive-2024.txt') : '',
    extraBlocklist,
  });
}
