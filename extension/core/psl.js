// Определение домена по общему списку публичных суффиксов (publicsuffix.org).
// Алгоритм — ровно тот, что описан на https://publicsuffix.org/list/ ,
// данные — неизменённый файл public_suffix_list.dat.

import { toUnicode } from './punycode.js';

/** Разбирает текст public_suffix_list.dat. */
export function parsePsl(text) {
  const exact = new Set();
  const wildcard = new Set(); // "*.ck" хранится как "ck"
  const exception = new Set(); // "!www.ck" хранится как "www.ck"
  for (const raw of text.split('\n')) {
    // Правило — это всё до первого пробела; строки с // — комментарии.
    const line = raw.trim().split(/\s/)[0];
    if (!line || line.startsWith('//')) continue;
    const rule = line.toLowerCase().normalize('NFC');
    if (rule.startsWith('!')) exception.add(rule.slice(1));
    else if (rule.startsWith('*.')) wildcard.add(rule.slice(2));
    else exact.add(rule);
  }
  return { exact, wildcard, exception };
}

/**
 * Делит имя сайта на части.
 * Возвращает null, если у имени нет регистрируемого домена
 * (это сам публичный суффикс, одиночное слово или пустая строка).
 *
 * { suffix: "co.uk", domain: "example.co.uk", sld: "example", sub: ["www"] }
 * Все части — в юникоде, в нижнем регистре.
 */
export function splitDomain(psl, host) {
  const name = toUnicode(String(host).replace(/\.$/, ''));
  if (!name || name.startsWith('.') || name.includes('..')) return null;
  const labels = name.split('.');
  const n = labels.length;

  let suffixLen = 1; // правило по умолчанию "*": суффикс — последняя метка
  for (let i = 0; i < n; i++) {
    const candidate = labels.slice(i).join('.');
    if (psl.exception.has(candidate)) {
      suffixLen = n - i - 1; // исключение: суффикс на одну метку короче
      break;
    }
    if (psl.exact.has(candidate)) {
      suffixLen = Math.max(suffixLen, n - i);
      break; // идём от длинных к коротким, первое совпадение — самое длинное
    }
    if (i + 1 < n && psl.wildcard.has(labels.slice(i + 1).join('.'))) {
      suffixLen = Math.max(suffixLen, n - i);
      break;
    }
  }
  if (suffixLen >= n) return null;

  const cut = n - suffixLen;
  return {
    suffix: labels.slice(cut).join('.'),
    domain: labels.slice(cut - 1).join('.'),
    sld: labels[cut - 1],
    sub: labels.slice(0, cut - 1),
  };
}
