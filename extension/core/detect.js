// Сравнение адреса с настоящими адресами из data/sites.json.
// Здесь нет ни сети, ни API браузера: на вход имя сайта, на выход вердикт.
//
// Уровни вердикта:
//   none    — сайт не имеет отношения к защищаемым, молчим
//   genuine — настоящий сайт из списка
//   warn    — сомнительно, жёлтая пометка
//   block   — подделка с высокой уверенностью, предупреждение во весь экран

import { parsePsl, splitDomain } from './psl.js';
import { toUnicode } from './punycode.js';
import { skeleton, hasNonAscii } from './confusables.js';

// Имя такой длины и длиннее считается «неповторимым» (steamcommunity,
// steampowered): случайно совпасть с ним честному сайту практически нельзя.
const UNIQUE_LEN = 12;
// Опечатки ищем только в достаточно длинных именах, иначе совпадений с
// обычными словами слишком много (steam — stream, team, steal).
const TYPO_MIN_LEN = 7;
// «Переодетое» имя (0 вместо o, rn вместо m) из одних латинских знаков
// считаем подделкой, только если оно не короче этого.
const ASCII_LOOKALIKE_MIN_LEN = 6;

const LURE_RANK = { weak: 1, bait: 2, auth: 3 };

/** Расстояние Дамерау — Левенштейна с отсечкой: возвращает max+1, если больше. */
export function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

function isIpOrLocal(host) {
  if (!host || host.includes(':') || host.startsWith('[')) return true;
  if (/^\d+(\.\d+){3}$/.test(host)) return true;
  if (!host.includes('.')) return true; // localhost, имена в локальной сети
  return false;
}

export function createDetector({ pslText, sites, lures, blocklistText = '' }) {
  const psl = parsePsl(pslText);

  const official = new Map(); // домен -> { brand, role }
  const names = []; // имена, по которым узнаём подделку
  const lureMap = new Map(); // слово -> { cls }
  const lureSkel = new Map(); // скелет слова -> то же

  const addLure = (word, entry) => {
    if (!lureMap.has(word)) lureMap.set(word, entry);
    const sk = skeleton(word);
    if (!lureSkel.has(sk)) lureSkel.set(sk, entry);
  };

  for (const cls of ['auth', 'bait', 'weak']) {
    for (const word of lures[cls] || []) addLure(word, { cls });
  }

  for (const brand of sites.brands) {
    for (const d of brand.domains) official.set(d, { brand, role: 'primary' });
    for (const d of brand.related || []) official.set(d, { brand, role: 'related' });
    const suffixes = new Set();
    for (const d of brand.domains) {
      const parts = splitDomain(psl, d);
      if (parts) suffixes.add(parts.suffix);
    }
    const addName = (word, kind) =>
      names.push({ word, skel: skeleton(word), kind, brand, suffixes });
    for (const w of brand.names || []) addName(w, w.length >= UNIQUE_LEN ? 'unique' : 'strong');
    for (const w of brand.weak_names || []) addName(w, 'weak');
  }
  // Слова-приманки конкретного сайта («nitro» для Discord). Для своего сайта
  // они весят как слова про вход в аккаунт, для остальных — как обычные.
  const brandLures = new Map(); // id сайта -> набор слов и их скелетов
  for (const brand of sites.brands) {
    const own = new Set();
    for (const word of brand.lures || []) {
      own.add(word);
      own.add(skeleton(word));
      addLure(word, { cls: 'bait' });
    }
    brandLures.set(brand.id, own);
  }
  names.sort((a, b) => b.word.length - a.word.length);
  const nameWords = new Set(names.map((n) => n.word));
  const nameSkels = new Set(names.map((n) => n.skel));
  const lureWords = [...lureMap.keys()].sort((a, b) => b.length - a.length);
  const lureSkels = [...lureSkel.keys()].sort((a, b) => b.length - a.length);

  const notFake = new Set(sites.not_fake || []);
  const notTypo = new Set(sites.not_typos || []);

  const blocklist = new Set();
  for (const line of blocklistText.split('\n')) {
    const h = line.trim();
    if (h && !h.startsWith('#')) blocklist.add(h);
  }

  function findOfficial(asciiHost) {
    const labels = asciiHost.split('.');
    for (let i = 0; i < labels.length - 1; i++) {
      const hit = official.get(labels.slice(i).join('.'));
      if (hit) return { ...hit, domain: labels.slice(i).join('.') };
    }
    return null;
  }

  function officialDomainFor(name) {
    const brand = name.brand;
    return brand.domains.find((d) => d.split('.')[0] === name.word) || brand.domains[0];
  }

  // Делит кусок имени на «имя сайта + слова-приманки + цифры» без остатка.
  // useSkeleton=false: буква в букву; true: по скелетам (ловит подмену знаков).
  function segment(token, useSkeleton) {
    const s = useSkeleton ? skeleton(token) : token;
    const dead = new Set();
    const walk = (pos, hasName) => {
      if (pos === s.length) return hasName ? [] : null;
      const key = pos * 2 + (hasName ? 1 : 0);
      if (dead.has(key)) return null;
      for (const name of names) {
        const w = useSkeleton ? name.skel : name.word;
        if (s.startsWith(w, pos)) {
          const rest = walk(pos + w.length, true);
          if (rest) return [{ type: 'name', name }, ...rest];
        }
      }
      for (const w of useSkeleton ? lureSkels : lureWords) {
        if (s.startsWith(w, pos)) {
          const rest = walk(pos + w.length, hasName);
          if (rest) {
            const entry = (useSkeleton ? lureSkel : lureMap).get(w);
            return [{ type: 'lure', word: w, ...entry }, ...rest];
          }
        }
      }
      const digits = /^\d+/.exec(s.slice(pos));
      if (digits && !useSkeleton) {
        const rest = walk(pos + digits[0].length, hasName);
        if (rest) return [{ type: 'lure', word: digits[0], cls: 'weak' }, ...rest];
      }
      dead.add(key);
      return null;
    };
    return walk(0, false);
  }

  // Ищет имя, от которого кусок отличается одной-двумя буквами.
  // slip=true — буквы переставлены или одна пропущена: такие опечатки почти
  // никогда не дают настоящего слова (в отличие от telegraf или discords).
  function findTypo(token) {
    if (hasNonAscii(token) || notTypo.has(token)) return null;
    if (lureMap.has(token)) return null;
    const tokenSkel = skeleton(token);
    for (const name of names) {
      if (name.kind === 'weak' || name.word.length < TYPO_MIN_LEN) continue;
      const max = name.kind === 'unique' ? 2 : 1;
      const d = Math.min(
        editDistance(token, name.word, max),
        editDistance(tokenSkel, name.skel, max),
      );
      if (d < 1 || d > max) continue;
      const slip =
        d === 1 &&
        (token.length === name.word.length - 1 ||
          (token.length === name.word.length &&
            [...token].filter((ch, i) => ch !== name.word[i]).length === 2));
      return { name, distance: d, slip };
    }
    return null;
  }

  // Разбирает одну метку имени (то, что между точками).
  // Возвращает { name, match, lures: [...], other: bool } или null, если
  // имён защищаемых сайтов в метке нет.
  function analyzeLabel(label) {
    const tokens = label.split('-').filter(Boolean);
    let best = null; // { name, match }
    const foundLures = [];
    let other = false;
    const consider = (name, match) => {
      const score = (m, k) =>
        ({ confusable: 30, typo: 20, exact: 10 })[m] + ({ unique: 3, strong: 2, weak: 1 })[k];
      if (!best || score(match, name.kind) > score(best.match, best.name.kind)) {
        best = { name, match };
      }
    };

    for (const token of tokens) {
      // Имя сайта важнее: «telegram» — приманка для Fragment, но прежде всего имя.
      const lure = nameWords.has(token) ? null : lureMap.get(token);
      if (lure) {
        foundLures.push({ word: token, ...lure });
        continue;
      }
      if (/^\d+$/.test(token)) {
        foundLures.push({ word: token, cls: 'weak' });
        continue;
      }
      const tokenSkel = skeleton(token);
      const disguised = nameSkels.has(tokenSkel) ? null : lureSkel.get(tokenSkel); // l0gin, prem1um
      if (disguised) {
        foundLures.push({ word: tokenSkel, ...disguised });
        continue;
      }
      let parts = segment(token, false);
      let match = 'exact';
      if (!parts) {
        parts = segment(token, true);
        match = 'confusable';
      }
      if (parts) {
        for (const p of parts) {
          if (p.type === 'name') consider(p.name, match);
          else foundLures.push(p);
        }
        continue;
      }
      const typo = findTypo(token);
      if (typo) {
        consider(typo.name, 'typo');
        if (best.name === typo.name && best.match === 'typo') best.typo = typo;
        continue;
      }
      other = true;
    }
    if (!best) return null;
    return { ...best, lures: foundLures, other };
  }

  function lureLevel(found, brand) {
    let rank = 0;
    let word = null;
    for (const l of found) {
      const cls = brandLures.get(brand.id).has(l.word) ? 'auth' : l.cls;
      if (LURE_RANK[cls] > rank) {
        rank = LURE_RANK[cls];
        word = l.word;
      }
    }
    return { rank, word };
  }

  // Решение по регистрируемой части имени (то, что человек купил у регистратора).
  function judgeMain(a, ctx) {
    const { name, match } = a;
    const { rank, word } = lureLevel(a.lures, name.brand);
    const alone = a.lures.length === 0 && !a.other;
    const sameSuffix = name.suffixes.has(ctx.suffix);
    const out = (level, reason) => ({ level, reason, name, lure: word });

    if (match === 'confusable') {
      if (name.kind !== 'weak') return out('block', 'lookalike');
      if (a.other) return null;
      if (ctx.nonAscii || rank >= LURE_RANK.bait) return out('block', 'lookalike');
      if (alone && name.word.length >= ASCII_LOOKALIKE_MIN_LEN) return out('warn', 'lookalike');
      return null;
    }

    // Рядом с именем есть посторонние слова (telegram-channels, discordbots):
    // так называют себя и честные сайты, поэтому молчим.
    if (a.other) return null;

    if (match === 'typo') {
      const { distance, slip } = a.typo;
      if (name.kind === 'unique') return out(distance === 1 ? 'block' : 'warn', 'typo');
      if (rank >= LURE_RANK.auth) return out('block', 'typo');
      if (alone && sameSuffix && slip) return out('block', 'typo');
      return out('warn', 'typo');
    }

    // Имя написано буква в букву.
    if (alone) {
      if (name.kind === 'unique') return out('block', 'other-tld');
      if (name.kind === 'strong') return out('warn', 'other-tld');
      return null;
    }
    if (name.kind === 'unique') return out('block', 'combo');
    if (rank >= LURE_RANK.auth) return out('block', 'combo');
    if (name.kind === 'strong') return out('warn', 'combo');
    if (rank >= LURE_RANK.bait) return out('warn', 'combo');
    return null;
  }

  // Решение по поддомену чужого сайта: telegram.example.com сам по себе
  // подделкой не считается — так делают и честные сайты.
  function judgeSub(a, mainIsAllLures) {
    const { name, match } = a;
    const { rank, word } = lureLevel(a.lures, name.brand);
    const out = (level, reason) => ({ level, reason, name, lure: word });
    if (match === 'confusable' && name.kind !== 'weak') return out('block', 'lookalike');
    if (name.kind === 'unique') return out('warn', 'subdomain');
    if (name.kind === 'strong' && match === 'exact' && !a.other) {
      if (rank >= LURE_RANK.bait || mainIsAllLures) return out('warn', 'subdomain');
    }
    return null;
  }

  // Настоящий адрес, спрятанный в начале чужого: fragment.com.evil.xyz,
  // steamcommunity.com-profile.ru, telegram-org.site
  function findEmbedded(labels, parts) {
    const skLabels = labels.map(skeleton);
    const firstOwn = labels.length - parts.suffix.split('.').length - 1; // индекс sld
    for (const [domain, info] of official) {
      if (info.role !== 'primary') continue;
      const want = domain.split('.').map(skeleton);
      const k = want.length;
      for (let i = 0; i + k <= labels.length; i++) {
        let ok = true;
        for (let j = 0; j < k - 1 && ok; j++) ok = skLabels[i + j] === want[j];
        if (!ok) continue;
        const last = skLabels[i + k - 1];
        const lastFull = last === want[k - 1];
        const lastDashed = last.startsWith(want[k - 1] + '-');
        if (!lastFull && !lastDashed) continue;
        // Совпадение должно лежать левее настоящего владельца адреса или
        // задевать его только «хвостом через дефис».
        const end = i + k - 1;
        if (end < firstOwn || (end === firstOwn && lastDashed)) {
          return { brand: info.brand, domain };
        }
      }
      // То же через дефисы внутри одной метки: telegram-org.site
      if (k === 2 && want[0].length >= 5) {
        const dashed = want[0] + '-' + want[1];
        for (let i = 0; i <= firstOwn; i++) {
          const l = skLabels[i];
          if (l === dashed || l.startsWith(dashed + '-') || l.endsWith('-' + dashed) || l.includes('-' + dashed + '-')) {
            return { brand: info.brand, domain };
          }
        }
      }
    }
    return null;
  }

  // Грубая проверка «в адресе где-то есть имя защищаемого сайта». Сама по
  // себе ничего не решает: нужна только для списка известных подделок.
  function looseBrand(hostUnicode) {
    const sk = skeleton(hostUnicode);
    for (const name of names) {
      if (!sk.includes(name.skel)) continue;
      if (name.kind !== 'weak') return name;
      if (lureSkels.some((l) => l.length >= 4 && sk.includes(l))) return name;
    }
    return null;
  }

  function result(level, extra = {}) {
    return { level, ...extra };
  }

  /**
   * Главная функция. Принимает имя сайта (как в адресной строке, можно с
   * xn--) и возвращает вердикт.
   */
  function classify(rawHost) {
    const host = String(rawHost || '').toLowerCase().replace(/\.$/, '');
    if (isIpOrLocal(host)) return result('none');

    const off = findOfficial(host);
    if (off) {
      if (off.role === 'related') return result('none', { host, related: true });
      return result('genuine', {
        host,
        brandId: off.brand.id,
        brandName: off.brand.name,
        official: off.domain,
      });
    }

    const hostUnicode = toUnicode(host);
    const parts = splitDomain(psl, host);
    if (!parts) return result('none');
    const asciiLabels = host.split('.');
    const domainAscii = asciiLabels.slice(asciiLabels.length - parts.domain.split('.').length).join('.');
    if (notFake.has(domainAscii) || notFake.has(host)) return result('none', { host });

    const base = { host, hostUnicode, domain: domainAscii, domainUnicode: parts.domain };
    const verdict = (f) =>
      result(f.level, {
        ...base,
        reason: f.reason,
        brandId: f.brand.id,
        brandName: f.brand.name,
        official: f.official,
        main: f.brand.main,
        lure: f.lure || null,
      });

    let finding = null;

    const labels = hostUnicode.split('.');
    const emb = findEmbedded(labels, parts);
    if (emb) {
      finding = { level: 'block', reason: 'embedded', brand: emb.brand, official: emb.domain };
    }

    if (!finding) {
      const main = analyzeLabel(parts.sld);
      if (main) {
        const j = judgeMain(main, { suffix: parts.suffix, nonAscii: hasNonAscii(parts.sld) });
        if (j) finding = { ...j, brand: j.name.brand, official: officialDomainFor(j.name) };
      }
      if (!finding || finding.level !== 'block') {
        const mainTokens = parts.sld.split('-').filter(Boolean);
        const mainIsAllLures = mainTokens.length > 0 && mainTokens.every((t) => lureMap.has(t));
        for (const label of parts.sub) {
          if (label === 'www') continue;
          const a = analyzeLabel(label);
          if (!a) continue;
          const j = judgeSub(a, mainIsAllLures);
          if (j && (!finding || (j.level === 'block' && finding.level !== 'block'))) {
            finding = { ...j, brand: j.name.brand, official: officialDomainFor(j.name) };
          }
        }
      }
    }

    const listed = blocklist.has(host) || blocklist.has(domainAscii) || blocklist.has(host.replace(/^www\./, ''));
    if (listed) {
      if (finding) return verdict({ ...finding, level: 'block', reason: finding.level === 'block' ? finding.reason : 'blocklist' });
      const loose = looseBrand(hostUnicode);
      if (loose) {
        return verdict({ level: 'block', reason: 'blocklist', brand: loose.brand, official: officialDomainFor(loose) });
      }
      // В списке, но на что похож — не поняли: предупреждаем без названия сайта.
      return result('block', { ...base, reason: 'blocklist', brandId: null, brandName: null, official: null, main: null, lure: null });
    }

    return finding ? verdict(finding) : result('none', { host });
  }

  return { classify, looseBrand, psl, brands: sites.brands, blocklistSize: blocklist.size };
}
