// Сравнение двух адресов для подсветки: какие куски поддельного адреса
// не совпадают с настоящим.
//
// Обычное посимвольное сравнение здесь не годится: оно находит случайные
// общие буквы («og» в «login» и «org») и подсветка рассыпается. Поэтому
// сначала отрезаем общее начало и общий конец, а в середине ищем только
// длинные общие куски.

const MIN_COMMON = 3;

function longestCommon(a, b) {
  let best = { len: 0, i: 0, j: 0 };
  let prev = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Uint16Array(b.length + 1);
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        cur[j] = prev[j - 1] + 1;
        if (cur[j] > best.len) best = { len: cur[j], i: i - cur[j], j: j - cur[j] };
      }
    }
    prev = cur;
  }
  return best;
}

function walk(a, b, out) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  ) end++;

  if (start) out.push({ text: a.slice(0, start).join(''), same: true });
  const midA = a.slice(start, a.length - end);
  const midB = b.slice(start, b.length - end);
  if (midA.length) {
    const common = longestCommon(midA, midB);
    if (common.len >= MIN_COMMON) {
      walk(midA.slice(0, common.i), midB.slice(0, common.j), out);
      out.push({ text: midA.slice(common.i, common.i + common.len).join(''), same: true });
      walk(midA.slice(common.i + common.len), midB.slice(common.j + common.len), out);
    } else {
      out.push({ text: midA.join(''), same: false });
    }
  }
  if (end) out.push({ text: a.slice(a.length - end).join(''), same: true });
}

/**
 * Возвращает куски строки fake: [{ text, same }].
 * same=false — этот кусок отличает подделку от настоящего адреса.
 */
export function diffAddress(fake, real) {
  const raw = [];
  walk([...fake], [...real], raw);
  const out = [];
  for (const part of raw) {
    const last = out[out.length - 1];
    if (last && last.same === part.same) last.text += part.text;
    else out.push({ ...part });
  }
  return out;
}
