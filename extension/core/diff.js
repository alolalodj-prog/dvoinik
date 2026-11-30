// Посимвольное сравнение двух адресов: какие знаки поддельного адреса
// не укладываются в настоящий. Нужно, чтобы подсветить отличия.

/**
 * Возвращает куски строки fake: [{ text, same }].
 * same=false — этих знаков в настоящем адресе на этом месте нет.
 */
export function diffAddress(fake, real) {
  const a = [...fake];
  const b = [...real];
  const n = a.length;
  const m = b.length;
  // Таблица длин наибольшей общей подпоследовательности.
  const t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    }
  }
  const out = [];
  const push = (ch, same) => {
    const last = out[out.length - 1];
    if (last && last.same === same) last.text += ch;
    else out.push({ text: ch, same });
  };
  let i = 0;
  let j = 0;
  while (i < n) {
    if (j < m && a[i] === b[j]) {
      push(a[i], true);
      i++;
      j++;
    } else if (j < m && t[i][j + 1] > t[i + 1][j]) {
      j++; // знак настоящего адреса, которого в подделке нет
    } else {
      push(a[i], false);
      i++;
    }
  }
  return out;
}
