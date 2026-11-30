// Сравнение адреса с настоящими адресами из data/sites.json.
// Здесь нет ни сети, ни API браузера: на вход адрес, на выход вердикт.
//
// Уровни вердикта:
//   none    — сайт не имеет отношения к защищаемым, молчим
//   genuine — настоящий сайт из списка
//   warn    — сомнительно: спрашиваем человека, куда он хотел попасть
//   block   — подделка с высокой уверенностью, предупреждение во весь экран

import { parsePsl, splitDomain } from './psl.js';
import { toUnicode } from './punycode.js';
import { skeleton, hasNonAscii } from './confusables.js';

// Имя такой длины и длиннее считается «неповторимым» (steamcommunity,
// steampowered): случайно совпасть с ним честному сайту практически нельзя.
const UNIQUE_LEN = 12;
// Опечатки и имя внутри слова ищем только в достаточно длинных именах, иначе
// совпадений с обычными словами слишком много (steam — stream, tonhub — pythonhub).
const TYPO_MIN_LEN = 7;
// «Переодетое» слабое имя (frаgment, fragrnent) считаем подделкой, только
// если оно не короче этого.
const ASCII_LOOKALIKE_MIN_LEN = 6;
// «Короткий мусор» рядом с именем: telegram-a, telegram-aaa, 3telegram.
const JUNK_MAX = 3;

const LURE_RANK = { own: 0, weak: 1, bait: 2, auth: 3 };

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

export function createDetector({
  pslText, sites, lures, zones = {}, blocklistText = '', archiveText = '', extraBlocklist = [],
}) {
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
  // Слова из мира разработки: telegram-bot, discord-api. Рядом с ними имя
  // сайта ничего не значит, даже на бесплатном хостинге.
  const harmless = new Set(lures.harmless || []);

  for (const brand of sites.brands) {
    for (const d of brand.domains) official.set(d, { brand, role: 'primary' });
    for (const d of brand.related || []) official.set(d, { brand, role: 'related' });
    const suffixes = new Set();
    for (const d of brand.domains) {
      const parts = splitDomain(psl, d);
      if (parts) suffixes.add(parts.suffix);
    }
    // Имя, сложенное из обычных слов (keeper wallet, ton hub, steam powered):
    // такое сочетание честный сайт может выбрать и сам.
    const phrases = new Set(brand.phrases || []);
    const addName = (word, kind) =>
      names.push({ word, skel: skeleton(word), kind, brand, suffixes, phrase: phrases.has(word) });
    for (const w of brand.names || []) addName(w, w.length >= UNIQUE_LEN ? 'unique' : 'strong');
    for (const w of brand.weak_names || []) addName(w, 'weak');
  }
  // Слова-приманки конкретного сайта («nitro» для Discord). Для своего сайта
  // они весят как слова про вход в аккаунт, для остальных это просто
  // незнакомое слово (если его нет в общем списке приманок).
  const brandLures = new Map(); // id сайта -> набор слов и их скелетов
  for (const brand of sites.brands) {
    const own = new Set();
    for (const word of brand.lures || []) {
      own.add(word);
      own.add(skeleton(word));
      addLure(word, { cls: 'own' });
    }
    brandLures.set(brand.id, own);
  }
  names.sort((a, b) => b.word.length - a.word.length);
  const nameWords = new Set(names.map((n) => n.word));
  const nameSkels = new Set(names.map((n) => n.skel));
  const solidNames = names.filter((n) => n.kind !== 'weak');
  const solidWords = new Set(solidNames.map((n) => n.word));
  const solidSkels = new Set(solidNames.map((n) => n.skel));
  const lureWords = [...lureMap.keys()].sort((a, b) => b.length - a.length);
  const lureSkels = [...lureSkel.keys()].sort((a, b) => b.length - a.length);

  const notFake = new Set(sites.not_fake || []);
  const notTypoList = sites.not_typos || [];
  const notTypo = new Set(notTypoList);

  const freeHosting = (zones.free_hosting || []).map((z) => '.' + z);
  const cheapZones = new Set(zones.cheap_zones || []);

  const blocklist = new Set();
  let blocklistDate = null; // строка «# Обновлено: 2026-11-30» в начале файла
  for (const line of blocklistText.split('\n')) {
    const h = line.trim();
    const dated = /^# Обновлено: (\d{4}-\d{2}-\d{2})/.exec(h);
    if (dated) blocklistDate = dated[1];
    if (h && !h.startsWith('#')) blocklist.add(h);
  }
  const bundledSize = blocklist.size;
  // Скачанное обновление списка: только добавляет адреса к встроенным.
  for (const h of extraBlocklist) blocklist.add(h);
  // Старый запас: адреса, которые были в списках мошеннических в 2024 году.
  // С тех пор адрес мог перейти к честному владельцу, поэтому совпадение с
  // запасом — только вопрос, красного оно не даёт.
  const archive = new Set();
  for (const line of archiveText.split('\n')) {
    const h = line.trim();
    if (h && !h.startsWith('#')) archive.add(h);
  }

  function findOfficial(asciiHost) {
    const labels = asciiHost.split('.');
    for (let i = 0; i < labels.length - 1; i++) {
      const hit = official.get(labels.slice(i).join('.'));
      if (hit) return { ...hit, domain: labels.slice(i).join('.') };
    }
    return null;
  }

  /** Настоящий сайт, служебный адрес или сайт из not_fake: списком не закрыть. */
  function isProtected(rawHost) {
    const host = String(rawHost || '').toLowerCase().replace(/\.$/, '');
    if (findOfficial(host)) return true;
    const parts = splitDomain(psl, host);
    if (!parts) return true; // не имя сайта — в списке ему делать нечего
    const labels = host.split('.');
    const domain = labels.slice(labels.length - parts.domain.split('.').length).join('.');
    return notFake.has(domain) || notFake.has(host);
  }

  function officialDomainFor(name) {
    const brand = name.brand;
    return brand.domains.find((d) => d.split('.')[0] === name.word) || brand.domains[0];
  }

  // Делит кусок имени на «имя сайта + слова-приманки + цифры» без остатка.
  // useSkeleton=false: буква в букву; true: по скелетам (ловит подмену знаков).
  // needName=false: годится и кусок из одних приманок.
  function segment(token, useSkeleton, needName = true) {
    const s = useSkeleton ? skeleton(token) : token;
    const dead = new Set();
    const walk = (pos, hasName) => {
      if (pos === s.length) return hasName || !needName ? [] : null;
      const key = pos * 2 + (hasName ? 1 : 0);
      if (dead.has(key)) return null;
      if (needName) {
        for (const name of names) {
          const w = useSkeleton ? name.skel : name.word;
          if (s.startsWith(w, pos)) {
            const rest = walk(pos + w.length, true);
            if (rest) return [{ type: 'name', name }, ...rest];
          }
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
    // myteamcommunity: внутри честное слово с приставкой, а не опечатка.
    if (notTypoList.some((w) => token.includes(w) && token.length >= w.length + 2)) return null;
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

  // Имя попало внутрь обычного слова: «telegram» в «letelegramme»,
  // «discord» в «discordia». Такие слова перечислены в not_typos.
  function insideHonestWord(text, at, length) {
    for (const word of notTypoList) {
      for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
        const overlaps = i < at + length && at < i + word.length;
        const sticksOut = i < at || i + word.length > at + length;
        if (overlaps && sticksOut) return true;
      }
    }
    return false;
  }

  // Имя внутри куска, рядом с которым стоит что-то незнакомое:
  // telegramdown, bansteamcommunity, pubg-steamcommunityup.
  // Для слабых имён (steam, fragment) не ищем: steamboat, upstream.
  function findInside(token) {
    for (const mode of ['exact', 'confusable']) {
      const s = mode === 'exact' ? token : skeleton(token);
      for (const name of solidNames) {
        if (name.word.length < TYPO_MIN_LEN) continue;
        const w = mode === 'exact' ? name.word : name.skel;
        // Если имя стоит в слове буква в букву, подмены знаков тут нет.
        if (mode === 'confusable' && token.includes(name.word)) continue;
        const at = s.indexOf(w);
        if (at < 0 || insideHonestWord(s, at, w.length)) continue;
        return { name, match: mode, before: s.slice(0, at), after: s.slice(at + w.length), skel: mode !== 'exact' };
      }
    }
    // Неповторимое имя с одной опечаткой: steamcomunitylogin.
    if (hasNonAscii(token) || notTypoList.some((w) => token.includes(w))) return null;
    for (const name of solidNames) {
      if (name.kind !== 'unique') continue;
      const L = name.word.length;
      for (const len of [L, L + 1, L - 1]) {
        for (let at = 0; at + len <= token.length; at++) {
          if (editDistance(token.slice(at, at + len), name.word, 1) === 1) {
            return {
              name, match: 'typo', typo: { name, distance: 1, slip: false },
              before: token.slice(0, at), after: token.slice(at + len), skel: false,
            };
          }
        }
      }
    }
    return null;
  }

  // Имя, разорванное дефисом: steam-community, ton-keeper, gram-wallet.
  // Склеивает такие куски обратно и помечает их.
  function mergeSplit(tokens) {
    const out = tokens.map((t) => ({ text: t }));
    for (const size of [3, 2]) {
      for (let i = 0; i + size <= out.length; i++) {
        const run = out.slice(i, i + size);
        if (run.some((t) => t.hit || solidWords.has(t.text) || solidSkels.has(skeleton(t.text)))) continue;
        if (notTypo.has(run.map((t) => t.text).join('-'))) continue; // steam-powered — обычное выражение
        const joined = run.map((t) => t.text).join('');
        const joinedSkel = skeleton(joined);
        let hit = null;
        for (const name of solidNames) {
          if (joined === name.word) hit = { name, match: 'exact' };
          else if (joinedSkel === name.skel) hit = { name, match: 'confusable' };
          else if (name.kind === 'unique' && !notTypo.has(joined) && !hasNonAscii(joined) &&
            editDistance(joined, name.word, 1) === 1) {
            hit = { name, match: 'typo', typo: { name, distance: 1, slip: false } };
          }
          if (hit) break;
        }
        if (hit) out.splice(i, size, { text: joined, hit: { ...hit, split: true } });
      }
    }
    return out;
  }

  // Разбирает одну метку имени (то, что между точками).
  // Возвращает { name, match, split, typo, lures: [...], unknown: [...] } или
  // null, если имён защищаемых сайтов в метке нет.
  //   unknown — незнакомые слова рядом с именем: { text, glued }, где
  //   glued=true значит «приклеено к имени без дефиса».
  function analyzeLabel(label) {
    const tokens = mergeSplit(label.split('-').filter(Boolean));
    let best = null;
    const foundLures = [];
    const unknown = [];
    const consider = (hit) => {
      const score = (h) =>
        ({ confusable: 30, typo: 20, exact: 10 })[h.match] + ({ unique: 3, strong: 2, weak: 1 })[h.name.kind];
      if (!best || score(hit) > score(best)) best = hit;
    };
    // Остаток слова рядом с именем: либо приманки, либо незнакомое.
    const rest = (text, useSkeleton) => {
      if (!text) return;
      const parts = segment(text, useSkeleton, false);
      if (parts) foundLures.push(...parts);
      else unknown.push({ text, glued: true });
    };

    for (const { text: token, hit } of tokens) {
      if (hit) {
        consider(hit);
        continue;
      }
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
          if (p.type === 'name') consider({ name: p.name, match });
          else foundLures.push(p);
        }
        continue;
      }
      const typo = findTypo(token);
      // steamcommunityup: это не опечатка в две буквы, а имя с хвостом.
      const tailed = typo && typo.name.kind === 'unique' && token.includes(typo.name.word);
      if (typo && !tailed) {
        consider({ name: typo.name, match: 'typo', typo });
        continue;
      }
      const inside = findInside(token);
      if (inside) {
        consider({ name: inside.name, match: inside.match, typo: inside.typo });
        rest(inside.before, inside.skel);
        rest(inside.after, inside.skel);
        continue;
      }
      // Слово без имени: может, это склеенные приманки (hypesquadevent)?
      const onlyLures = segment(token, false, false);
      if (onlyLures) foundLures.push(...onlyLures);
      else unknown.push({ text: token, glued: false });
    }
    if (!best) return null;
    return { ...best, lures: foundLures, unknown };
  }

  function lureLevel(found, brand) {
    const ownSet = brandLures.get(brand.id);
    let rank = 0;
    let word = null;
    let own = false;
    for (const l of found) {
      const isOwn = ownSet.has(l.word);
      if (isOwn) own = true;
      const cls = isOwn ? 'auth' : l.cls;
      if (LURE_RANK[cls] > rank) {
        rank = LURE_RANK[cls];
        word = l.word;
      }
    }
    return { rank, word, own };
  }

  // Чужая «своя» приманка (store для Steam рядом с именем Telegram) — просто
  // незнакомое слово.
  function forBrand(a) {
    const ownSet = brandLures.get(a.name.brand.id);
    const lures = [];
    const unknown = [...a.unknown];
    for (const l of a.lures) {
      if (l.cls === 'own' && !ownSet.has(l.word)) unknown.push({ text: l.word, glued: false });
      else lures.push(l);
    }
    return { ...a, lures, unknown };
  }

  // Решение по регистрируемой части имени (то, что человек купил у регистратора).
  function judgeMain(found, ctx) {
    const a = forBrand(found);
    const { name, match } = a;
    const { rank, word } = lureLevel(a.lures, name.brand);
    const hasUnknown = a.unknown.length > 0;
    const devWords = a.unknown.some((u) => harmless.has(u.text));
    // Короткий мусор через дефис: telegram-a, a-telegram, telegram-bo.
    const junk = hasUnknown && !devWords && a.unknown.every((u) => !u.glued && u.text.length <= JUNK_MAX);
    const zone = devWords ? null : ctx.zone;
    const alone = a.lures.length === 0 && !hasUnknown;
    const sameSuffix = name.suffixes.has(ctx.suffix);
    const out = (level, reason) => ({ level, reason, name, lure: word });

    if (match === 'confusable') {
      // Честные сайты не пишут teiegram и disc0rd, что бы ни стояло рядом.
      if (name.kind !== 'weak') return out('block', 'lookalike');
      if (hasUnknown) return null;
      if (ctx.nonAscii || rank >= LURE_RANK.bait) return out('block', 'lookalike');
      if (alone && name.word.length >= ASCII_LOOKALIKE_MIN_LEN) return out('block', 'lookalike');
      return null;
    }

    if (match === 'typo') {
      const { distance, slip } = a.typo;
      if (name.kind === 'unique') {
        if (distance === 1) return out('block', 'typo');
        if (!hasUnknown || rank >= LURE_RANK.bait || zone) return out('warn', 'typo');
        return null;
      }
      // Опечатка в коротком имени рядом с посторонним словом — слишком шатко.
      if (hasUnknown) return null;
      if (rank >= LURE_RANK.auth) return out('block', 'typo');
      if (alone && sameSuffix && slip) return out('block', 'typo');
      return out('warn', 'typo');
    }

    // Имя написано буква в букву (возможно, через дефис).
    if (alone) {
      // Имя из обычных слов через дефис или в другой зоне — только вопрос.
      if (name.phrase) return out(zone ? 'block' : 'warn', a.split ? 'split' : 'other-tld');
      if (a.split) return out('block', 'split');
      if (name.kind === 'unique') return out('block', 'other-tld');
      if (name.kind === 'strong') return out('warn', 'other-tld');
      return null;
    }
    const reason = a.split ? 'split' : 'combo';

    if (name.kind === 'unique') {
      if (!hasUnknown) return out('block', reason);
      // steampoweredkids, thesteampoweredclassroom: «steam powered» — обычное
      // выражение (и школьные программы STEAM). Без приманок молчим.
      if (name.phrase) {
        if (rank >= LURE_RANK.bait) return out('block', reason);
        if (zone || a.lures.length > 0) return out('warn', reason);
        return null;
      }
      // Незнакомое слово через дефис, короткий мусор, приманки или дешёвая
      // зона — подделка. Длинное слово вплотную (steampoweredgiraffe) может
      // быть честным названием, поэтому только спрашиваем.
      const separate = a.unknown.every((u) => !u.glued);
      const shortTail = a.unknown.every((u) => u.text.length <= JUNK_MAX);
      if (separate || shortTail || zone || a.lures.length > 0) return out('block', reason);
      return out('warn', reason);
    }

    if (!hasUnknown) {
      if (rank >= LURE_RANK.auth) return out('block', reason);
      // Имя, одни приманки и дешёвая зона или бесплатный хостинг: два признака сразу.
      if (name.kind === 'strong') return out(zone ? 'block' : 'warn', reason);
      if (rank >= LURE_RANK.bait) return out('warn', reason);
      return null;
    }

    // Дальше — имя рядом с незнакомым словом (telegram-channels, discordbots).
    // Так называют себя и честные сайты, поэтому нужны дополнительные признаки.
    if (name.kind === 'weak') return null;
    if (rank >= LURE_RANK.auth) return out('warn', reason);
    if (junk) return out(zone ? 'block' : 'warn', 'junk');
    if (zone === 'free') return out('warn', 'hosting');
    if (zone === 'cheap') return out('warn', reason);
    if (a.split) return out('warn', 'split');
    return null;
  }

  // Из чего состоит регистрируемая часть чужого сайта, если смотреть глазами
  // конкретного защищаемого сайта: одни приманки? есть ли «его» слова?
  function mainLures(sld, brand) {
    const found = [];
    let all = true;
    for (const token of sld.split('-').filter(Boolean)) {
      const parts = nameWords.has(token) ? null : segment(token, false, false);
      if (parts) found.push(...parts);
      else all = false;
    }
    const { rank, own } = lureLevel(found, brand);
    return { all: all && found.length > 0, rank, own };
  }

  // Решение по поддомену чужого сайта: telegram.example.com сам по себе
  // подделкой не считается — так делают и честные сайты.
  function judgeSub(found, ctx) {
    const a = forBrand(found);
    const { name, match } = a;
    const { rank, word } = lureLevel(a.lures, name.brand);
    const hasUnknown = a.unknown.length > 0;
    const out = (level, reason) => ({ level, reason, name, lure: word });
    if (match === 'confusable' && name.kind !== 'weak') return out('block', 'lookalike');
    if (name.kind === 'unique') {
      if (match === 'typo' && a.typo.distance > 1) return out('warn', 'subdomain');
      return out(hasUnknown ? 'warn' : 'block', 'subdomain');
    }
    if (match !== 'exact') return null;
    if (hasUnknown) {
      // discord-proxy.кто-то.workers.dev: на бесплатном хостинге имя страницы
      // выбирает кто угодно, поэтому судим как обычный адрес.
      const dev = a.unknown.some((u) => harmless.has(u.text));
      return name.kind === 'strong' && ctx.zone === 'free' && !dev ? out('warn', 'hosting') : null;
    }
    const m = mainLures(ctx.sld, name.brand);
    if (name.kind === 'strong') {
      if (m.all && m.own) return out('block', 'subdomain');
      if (rank >= LURE_RANK.bait || m.all || m.own) return out('warn', 'subdomain');
      if (ctx.zone === 'free') return out('warn', 'hosting');
      return null;
    }
    if (m.all && (m.own || m.rank >= LURE_RANK.auth)) return out('warn', 'subdomain');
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
          const l = skLabels[i].replace(/-+/g, '-');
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

  function zoneOf(host) {
    if (freeHosting.some((z) => host.endsWith(z))) return 'free';
    if (cheapZones.has(host.slice(host.lastIndexOf('.') + 1))) return 'cheap';
    return null;
  }

  function result(level, extra = {}) {
    return { level, ...extra };
  }

  /**
   * Вердикт для имени сайта (как в адресной строке, можно с xn--).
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

    const base = {
      host,
      hostUnicode,
      shown: hostUnicode.replace(/^www\./, ''),
      domain: domainAscii,
      domainUnicode: parts.domain,
    };
    const verdict = (f) =>
      result(f.level, {
        ...base,
        reason: f.reason,
        brandId: f.brand.id,
        brandName: f.brand.name,
        type: f.brand.type || 'other',
        official: f.official,
        open: `https://${f.official}/`,
        lure: f.lure || null,
      });

    let finding = null;

    const labels = hostUnicode.split('.');
    const emb = findEmbedded(labels, parts);
    if (emb) {
      finding = { level: 'block', reason: 'embedded', brand: emb.brand, official: emb.domain };
    }

    if (!finding) {
      const zone = zoneOf(host);
      const main = analyzeLabel(parts.sld);
      if (main) {
        const j = judgeMain(main, { suffix: parts.suffix, nonAscii: hasNonAscii(parts.sld), zone });
        if (j) finding = { ...j, brand: j.name.brand, official: officialDomainFor(j.name) };
      }
      if (!finding || finding.level !== 'block') {
        for (const label of parts.sub) {
          if (label === 'www') continue;
          const a = analyzeLabel(label);
          if (!a) continue;
          const j = judgeSub(a, { sld: parts.sld, zone });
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
      return result('block', {
        ...base, reason: 'blocklist', brandId: null, brandName: null, type: 'other', official: null, open: null, lure: null,
      });
    }

    if (!finding || finding.level !== 'block') {
      const archived = archive.has(host) || archive.has(domainAscii) || archive.has(host.replace(/^www\./, ''));
      if (archived && !finding) {
        const loose = looseBrand(hostUnicode);
        if (loose) {
          return verdict({ level: 'warn', reason: 'archive', brand: loose.brand, official: officialDomainFor(loose) });
        }
      }
    }

    return finding ? verdict(finding) : result('none', { host });
  }

  /**
   * Вердикт для адреса целиком. Кроме имени сайта смотрит на запись с
   * собакой: steamcommunity.com@чужой-сайт.ru — всё, что стоит до
   * «@», браузер отбрасывает, и открывается чужой сайт. Честные сайты так
   * не пишут.
   */
  function classifyUrl(rawUrl) {
    let u;
    try {
      u = new URL(rawUrl);
    } catch {
      return result('none');
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return result('none');
    const v = classify(u.hostname);
    if (!u.username || v.level === 'genuine' || v.related || v.level === 'block') return v;

    let user;
    try {
      user = decodeURIComponent(u.username).toLowerCase();
    } catch {
      return v;
    }
    // Берём часть до первой косой черты (в том числе закодированной и
    // похожих на неё знаков): steamcommunity.com%2Ftradeoffer%2Fnew@…
    const asAddress = user.split(/[/\\?#\u2044\u2215\u29f8\uff0f\u3033\u2571\u27cb]/)[0].replace(/\.$/, '');
    // Голое слово без точки (mytelegrambot@dev.azure.com) — обычный логин.
    if (!/^[^\s@:]+\.[^\s@:]+$/.test(asAddress)) return v;
    const before = classify(asAddress);
    const off = findOfficial(asAddress);
    // Красный — только если перед @ стоит адрес защищаемого сайта или его подделка.
    if (!off && before.level !== 'block') return v;
    if (!off && !before.brandId) return v;
    const brand = off ? off.brand : sites.brands.find((x) => x.id === before.brandId);
    const officialDomain = off ? off.domain : before.official;
    const asHost = toUnicode(asAddress);
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (isIpOrLocal(host) && !host.includes('.')) return v;
    const parts = splitDomain(psl, host);
    const hostUnicode = toUnicode(host);
    const asciiLabels = host.split('.');
    const domainAscii = parts
      ? asciiLabels.slice(asciiLabels.length - parts.domain.split('.').length).join('.')
      : host;
    return result('block', {
      host,
      hostUnicode,
      shown: `${asHost}@${hostUnicode}`,
      domain: domainAscii,
      domainUnicode: parts ? parts.domain : host,
      reason: 'userinfo',
      brandId: brand.id,
      brandName: brand.name,
      type: brand.type || 'other',
      official: officialDomain,
      open: `https://${officialDomain}/`,
      lure: null,
    });
  }

  return {
    classify, classifyUrl, looseBrand, isProtected, psl,
    brands: sites.brands,
    blocklistSize: blocklist.size,
    archiveSize: archive.size,
    bundledSize,
    blocklistDate,
  };
}
