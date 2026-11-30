// Декодирование punycode (RFC 3492). Браузер отдаёт адреса с нелатинскими
// буквами в виде "xn--...", а сравнивать их нужно так, как их видит человек.

const BASE = 36;
const TMIN = 1;
const TMAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;

function adapt(delta, numPoints, first) {
  delta = first ? Math.floor(delta / DAMP) : delta >> 1;
  delta += Math.floor(delta / numPoints);
  let k = 0;
  while (delta > ((BASE - TMIN) * TMAX) >> 1) {
    delta = Math.floor(delta / (BASE - TMIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - TMIN + 1) * delta) / (delta + SKEW));
}

function digitOf(code) {
  if (code >= 48 && code <= 57) return code - 22; // 0-9 -> 26..35
  if (code >= 65 && code <= 90) return code - 65; // A-Z
  if (code >= 97 && code <= 122) return code - 97; // a-z
  return BASE;
}

/** Декодирует одну метку без префикса "xn--". Бросает ошибку на мусоре. */
export function decode(input) {
  const out = [];
  let basic = input.lastIndexOf('-');
  if (basic < 0) basic = 0;
  for (let j = 0; j < basic; j++) {
    const c = input.charCodeAt(j);
    if (c >= 0x80) throw new RangeError('punycode: non-basic code point');
    out.push(c);
  }
  let i = 0;
  let n = INITIAL_N;
  let bias = INITIAL_BIAS;
  let idx = basic > 0 ? basic + 1 : 0;
  while (idx < input.length) {
    const oldi = i;
    let w = 1;
    for (let k = BASE; ; k += BASE) {
      if (idx >= input.length) throw new RangeError('punycode: bad input');
      const digit = digitOf(input.charCodeAt(idx++));
      if (digit >= BASE) throw new RangeError('punycode: bad digit');
      i += digit * w;
      if (i > 0x7fffffff) throw new RangeError('punycode: overflow');
      const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
      if (digit < t) break;
      w *= BASE - t;
    }
    const len = out.length + 1;
    bias = adapt(i - oldi, len, oldi === 0);
    n += Math.floor(i / len);
    if (n > 0x10ffff) throw new RangeError('punycode: overflow');
    i %= len;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

/** Переводит имя сайта в вид «как читает человек»: xn--метки раскрываются. */
export function toUnicode(host) {
  return host
    .toLowerCase()
    .split('.')
    .map((label) => {
      if (!label.startsWith('xn--')) return label;
      try {
        return decode(label.slice(4)).normalize('NFC').toLowerCase();
      } catch {
        return label;
      }
    })
    .join('.');
}
