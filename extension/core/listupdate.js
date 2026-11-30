// Проверка скачанного списка подделок. Здесь нет ни сети, ни API браузера.
//
// Скачанное — только данные: список имён сайтов, по одному в строке. Он
// нигде не выполняется и не вставляется в страницу. Проверяем строго: одна
// неправильная строка — и весь файл отвергается, расширение остаётся на
// прежнем списке.

import { toUnicode } from './punycode.js';

export const MAX_BYTES = 2 * 1024 * 1024;
export const MAX_HOSTS = 50000;

// Имя сайта: латинские буквы, цифры, дефисы и точки (нелатинские имена
// записываются как xn--…). Никаких пробелов, косых черт и прочего.
const HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export class ListError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/** Разбирает текст файла в список имён. Бросает ListError, если что-то не так. */
export function parseList(text) {
  if (typeof text !== 'string') throw new ListError('not-text');
  if (text.length > MAX_BYTES) throw new ListError('too-big');
  const hosts = new Set();
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (line === '' || line.startsWith('#')) continue;
    if (!HOST.test(line)) throw new ListError('bad-line');
    hosts.add(line);
    if (hosts.size > MAX_HOSTS) throw new ListError('too-many');
  }
  if (hosts.size === 0) throw new ListError('empty');
  return [...hosts];
}

/**
 * Полная проверка обновления. Возвращает имена, которые берём в работу.
 *   detector      — детектор расширения (знает защищаемые сайты и not_fake)
 *   previousCount — сколько записей было в прошлом скачанном файле того же
 *                   вида (0, если этот файл ещё ни разу не скачивали)
 */
export function checkUpdate(text, detector, previousCount) {
  const hosts = parseList(text);
  // Берём только адреса, в которых есть имя защищаемого сайта, и никогда —
  // настоящие сайты и сайты из not_fake: списком их закрыть нельзя.
  const kept = hosts.filter((h) => detector.looseBrand(toUnicode(h)) && !detector.isProtected(h));
  if (kept.length === 0) throw new ListError('nothing-relevant');
  // Список вдруг похудел больше чем вдвое — похоже на поломку у источника.
  if (previousCount > 0 && kept.length < previousCount / 2) throw new ListError('shrunk');
  return kept.sort();
}
