import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { domainToASCII } from 'node:url';
import { loadDetector, ROOT, readData } from '../../tools/lib/load-detector.mjs';
import { createDetector, editDistance } from '../../extension/core/detect.js';
import { skeleton, CHAR_MAP, SEQUENCES } from '../../extension/core/confusables.js';
import { diffAddress } from '../../extension/core/diff.js';

// Список известных подделок здесь выключен: проверяем сами правила.
const det = loadDetector({ withBlocklist: false });
const fixture = (name) => readFileSync(join(ROOT, 'tests/fixtures', name), 'utf8');
const lines = (name) =>
  fixture(name).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

const fakes = JSON.parse(fixture('fakes.json'));
let caught = 0;
for (const [rule, groups] of Object.entries(fakes)) {
  if (rule.startsWith('_')) continue;
  for (const level of ['block', 'warn']) {
    for (const host of groups[level] || []) {
      test(`подделка [${rule}] ${host} -> ${level}`, () => {
        const v = det.classify(host);
        assert.equal(v.level, level, JSON.stringify(v));
        assert.ok(v.brandId && v.official && v.open, 'должно быть понятно, чем сайт притворяется');
        caught++;
        // Тот же адрес в виде xn-- (так его отдаёт браузер) даёт тот же вердикт.
        const ascii = domainToASCII(host);
        if (ascii && ascii !== host) assert.equal(det.classify(ascii).level, level, ascii);
      });
    }
  }
}

test('правило срабатывает то, которое ожидается', () => {
  const reason = (h) => det.classify(h).reason;
  assert.equal(reason('fragment.com.gift-claim.xyz'), 'embedded');
  assert.equal(reason('disc0rd.com'), 'lookalike');
  assert.equal(reason('telegrm.org'), 'typo');
  assert.equal(reason('telegram-login.com'), 'combo');
  assert.equal(reason('steamcommunity.xyz'), 'other-tld');
  assert.equal(reason('steamcommunity.trade-offers.xyz'), 'subdomain');
  assert.equal(reason('steam-community.com'), 'split');
  assert.equal(reason('telegram-e.pro'), 'junk');
  assert.equal(reason('telegramzone.pages.dev'), 'hosting');
  assert.equal(det.classify('telegram-login.com').lure, 'login');
  assert.equal(det.classify('fragment.com.gift-claim.xyz').domain, 'gift-claim.xyz');
});

test('настоящие сайты узнаются, в том числе поддомены', () => {
  for (const brand of det.brands) {
    for (const d of brand.domains) {
      for (const host of [d, 'www.' + d, 'some.sub.' + d, d.toUpperCase(), d + '.']) {
        const v = det.classify(host);
        assert.equal(v.level, 'genuine', host);
        assert.equal(v.brandId, brand.id);
      }
    }
    // Служебные адреса тех же компаний: молчим, но и не пугаем.
    for (const d of brand.related || []) assert.equal(det.classify('cdn.' + d).level, 'none', d);
  }
  assert.equal(det.classify('web.telegram.org').brandName, 'Telegram');
  assert.equal(det.classify('store.steampowered.com').brandName, 'Steam');
});

test('честные сайты с похожими именами не получают никаких пометок', () => {
  const hosts = lines('legit-lookalikes.txt');
  assert.ok(hosts.length >= 100);
  for (const host of hosts) {
    for (const h of [host, 'www.' + host]) {
      assert.equal(det.classify(h).level, 'none', h);
    }
  }
});

test('честные сайты: ноль пометок и у полного детектора, вместе со встроенными списками', () => {
  // Правила без списков проверены выше. Здесь — то, что получает человек:
  // правила, живой список и запас 2024 года вместе.
  const full = loadDetector();
  assert.ok(full.blocklistSize > 100 && full.archiveSize > 100);
  const flagged = lines('legit-lookalikes.txt')
    .flatMap((h) => [h, 'www.' + h])
    .filter((h) => full.classify(h).level !== 'none');
  assert.deepEqual(flagged, []);
  // И ни один честный сайт (или его поддомен) не лежит во встроенных списках.
  const honest = lines('legit-lookalikes.txt');
  for (const file of ['blocklist.txt', 'archive-2024.txt']) {
    const listed = lines('../../extension/data/' + file)
      .filter((h) => honest.some((x) => h === x || h.endsWith('.' + x)));
    assert.deepEqual(listed, [], file);
  }
});

test('первые 10 000 сайтов Majestic Million: ни одной пометки', () => {
  const full = loadDetector(); // здесь — вместе со списком известных подделок
  const hosts = lines('majestic-top10k.txt');
  assert.equal(hosts.length, 10000);
  const flagged = hosts.filter((h) => ['warn', 'block'].includes(full.classify(h).level));
  assert.deepEqual(flagged, []);
});

test('чужие поддомены с именем сайта сами по себе не подделка', () => {
  for (const h of [
    'telegram.example.com', 'discord.example.org', 'steam.example.net',
    'fragment.example.io', 'telegram-channels.example.com', 'blog.discordbots.example',
  ]) {
    assert.equal(det.classify(h).level, 'none', h);
  }
});

test('не адреса сайтов пропускаются', () => {
  for (const h of ['', 'localhost', '127.0.0.1', '192.168.1.10', '[::1]', 'intranet', 'com', 'co.uk']) {
    assert.equal(det.classify(h).level, 'none', h);
  }
});

test('список известных подделок', () => {
  const d = createDetector({
    pslText: readData('public_suffix_list.dat'),
    sites: JSON.parse(readData('sites.json')),
    lures: JSON.parse(readData('lures.json')),
    zones: JSON.parse(readData('zones.json')),
    blocklistText: '# комментарий\nmy-telegram-chat.example\nplain-scam.example\nevil.example-host.net\n',
  });
  // Без списка этот адрес не тронули бы: рядом с именем постороннее слово.
  assert.equal(det.classify('my-telegram-chat.example').level, 'none');
  const v = d.classify('my-telegram-chat.example');
  assert.equal(v.level, 'block');
  assert.equal(v.reason, 'blocklist');
  assert.equal(v.brandId, 'telegram');
  assert.equal(d.classify('www.my-telegram-chat.example').level, 'block');
  // В списке, но ни на что не похож: предупреждаем без названия сайта.
  assert.equal(d.classify('plain-scam.example').brandId, null);
  // Запись про конкретный поддомен не задевает соседей.
  assert.equal(d.classify('evil.example-host.net').level, 'block');
  assert.equal(d.classify('good.example-host.net').level, 'none');
  // Настоящий сайт не закрыть, даже если он попал в чужой список по ошибке.
  const d2 = createDetector({
    pslText: readData('public_suffix_list.dat'),
    sites: JSON.parse(readData('sites.json')),
    lures: JSON.parse(readData('lures.json')),
    zones: JSON.parse(readData('zones.json')),
    blocklistText: 'telegram.org\nsteamdb.info\ndiscord.me\n',
  });
  assert.equal(d2.classify('telegram.org').level, 'genuine');
  assert.equal(d2.classify('discord.me').level, 'none');
});

test('старый запас 2024 года даёт вопрос, а не красный', () => {
  const make = (blocklistText, archiveText) => createDetector({
    pslText: readData('public_suffix_list.dat'),
    sites: JSON.parse(readData('sites.json')),
    lures: JSON.parse(readData('lures.json')),
    zones: JSON.parse(readData('zones.json')),
    blocklistText,
    archiveText,
  });
  const d = make('', '# запас\nmy-discord-chat.example\nplain-old.example\ndiscord-nitro.example\ndiscord.me\n');
  const v = d.classify('my-discord-chat.example');
  assert.equal(v.level, 'warn');
  assert.equal(v.reason, 'archive');
  assert.equal(v.brandId, 'discord');
  assert.equal(v.official, 'discord.com');
  assert.equal(d.classify('www.my-discord-chat.example').level, 'warn');
  // Без имени защищаемого сайта спрашивать не о чем.
  assert.equal(d.classify('plain-old.example').level, 'none');
  // Если подделкой адрес считают правила, он остаётся красным, причина — правило.
  assert.equal(d.classify('discord-nitro.example').level, 'block');
  assert.equal(d.classify('discord-nitro.example').reason, 'combo');
  // Честный сайт из not_fake запасом не задеть.
  assert.equal(d.classify('discord.me').level, 'none');
  // Живой список сильнее запаса.
  const both = make('my-discord-chat.example\n', 'my-discord-chat.example\n');
  assert.equal(both.classify('my-discord-chat.example').level, 'block');
  assert.equal(d.archiveSize, 4);
});

test('встроенные списки: формат, отсутствие настоящих сайтов, запас не пересекается с живым', () => {
  const live = new Set(lines('../../extension/data/blocklist.txt'));
  const old = lines('../../extension/data/archive-2024.txt');
  assert.ok(old.length > 100);
  for (const h of old) {
    assert.match(h, /^[a-z0-9.-]+$/);
    assert.ok(!live.has(h), h);
    assert.ok(!det.isProtected(h), h);
  }
  assert.match(readData('archive-2024.txt'), /Unlicense/);
  assert.doesNotMatch(readData('blocklist.txt') + readData('archive-2024.txt'), /GPL|ScamSniffer|HaGeZi/i, 'данные под GPL внутрь расширения не кладём');
});

test('собранный список подделок: формат и отсутствие настоящих сайтов', () => {
  const hosts = lines('../../extension/data/blocklist.txt');
  assert.ok(hosts.length > 100);
  for (const h of hosts) {
    assert.match(h, /^[a-z0-9.-]+$/);
    const v = det.classify(h);
    assert.notEqual(v.level, 'genuine', h);
    assert.ok(!v.related, h);
  }
});

test('список сайтов оформлен правильно', () => {
  const sites = JSON.parse(readData('sites.json'));
  const seen = new Set();
  for (const b of sites.brands) {
    assert.match(b.id, /^[a-z0-9-]+$/);
    assert.ok(b.name && b.domains.length > 0, b.id);
    assert.ok(b.sources?.length > 0, `${b.id}: нужны источники`);
    for (const w of b.phrases || []) assert.ok((b.names || []).includes(w), `${b.id}: phrases должны быть среди names`);
    assert.match(b.type, /^(telegram|fragment|wallet|steam|discord|other)$/, `${b.id}: тип сайта`);
    assert.doesNotMatch(b.name, /[а-яё]/i, `${b.id}: в названии не должно быть русских слов`);
    for (const d of [...b.domains, ...(b.related || [])]) {
      assert.match(d, /^[a-z0-9.-]+$/, d);
      assert.ok(!seen.has(d), `повтор: ${d}`);
      seen.add(d);
      assert.equal(det.psl && d.includes('.'), true);
    }
    for (const w of [...(b.names || []), ...(b.weak_names || []), ...(b.lures || [])]) {
      assert.match(w, /^[a-z0-9]+$/, w);
    }
  }
});

test('похожие знаки: любая подмена любой буквы в любом имени — красный', () => {
  // Конечная буква, к которой приводится знак (і -> i -> l).
  const final = (ch) => skeleton(ch);
  const keys = Object.keys(CHAR_MAP);
  let checked = 0;
  const check = (fake, name, kind) => {
    const ascii = /^[\x00-\x7f]+$/.test(fake);
    // Короткое слабое имя из одних латинских букв (stearn) не трогаем:
    // это может быть обычное слово или фамилия.
    if (kind === 'weak' && ascii && name.length < 6) return;
    for (const host of [fake + '.com', domainToASCII(fake + '.com')]) {
      if (!host) continue;
      const v = det.classify(host);
      assert.equal(v.level, 'block', `${name} -> ${host}: ${JSON.stringify(v)}`);
      checked++;
    }
  };
  for (const brand of det.brands) {
    const all = [
      ...(brand.names || []).map((w) => [w, 'solid']),
      ...(brand.weak_names || []).map((w) => [w, 'weak']),
    ];
    for (const [name, kind] of all) {
      for (let i = 0; i < name.length; i++) {
        for (const k of keys) {
          if (k === name[i] || final(k) !== final(name[i])) continue;
          check(name.slice(0, i) + k + name.slice(i + 1), name, kind);
        }
        for (const [seq, letter] of SEQUENCES) {
          if (name[i] === letter) check(name.slice(0, i) + seq + name.slice(i + 1), name, kind);
        }
      }
    }
  }
  assert.ok(checked > 500, String(checked));
});

test('запись с собакой: адрес защищаемого сайта или его подделка перед @', () => {
  const v = det.classifyUrl('https://steamcommunity.com@plain-blog.example/id/x');
  assert.equal(v.level, 'block');
  assert.equal(v.reason, 'userinfo');
  assert.equal(v.brandId, 'steam');
  assert.equal(v.official, 'steamcommunity.com');
  assert.equal(v.domain, 'plain-blog.example');
  assert.equal(v.shown, 'steamcommunity.com@plain-blog.example');
  const red = [
    'https://store.steampowered.com@plain-blog.example/',
    'https://steamcommunlty.com@plain-blog.example/', // подделка перед @
    'https://steamcommunity.com:pw@plain-blog.example/',
    // Путь, спрятанный перед @: берём часть до первой косой черты.
    'https://steamcommunity.com%2Ftradeoffer%2Fnew@plain-blog.example/',
    'https://steamcommunity.com%2ftradeoffer@plain-blog.example/',
    'https://discord.com%5Clogin@plain-blog.example/',
    'https://discord.com%3Fa%3Db@plain-blog.example/',
    'https://t.me\u2215joinchat@plain-blog.example/', // знак, похожий на косую черту
    'https://telegram.org\uff0fauth@plain-blog.example/',
    'https://web.telegram.org%2Fk%2F@plain-blog.example/',
  ];
  for (const url of red) {
    const r = det.classifyUrl(url);
    assert.equal(r.level, 'block', url);
    assert.equal(r.reason, 'userinfo', url);
    assert.ok(!r.shown.includes('/'), r.shown);
  }
  // Голое слово без точки — обычный логин в рабочей ссылке, никогда не красный.
  const calm = [
    'https://mytelegrambot@dev.azure.com/org/_git/repo',
    'https://discordteam@bitbucket.org/discordteam/repo.git',
    'http://telegram:pw@plain-blog.example/',
    'https://steamcommunity@plain-blog.example/',
    'https://admin:secret@plain-blog.example/',
    'https://john.smith@plain-blog.example/', // точка есть, но это не адрес защищаемого сайта
    'https://user%40discordmail.example@plain-blog.example/',
    'ftp://steamcommunity.com@plain-blog.example/',
  ];
  for (const url of calm) assert.equal(det.classifyUrl(url).level, 'none', url);
  // Настоящий сайт остаётся настоящим.
  assert.equal(det.classifyUrl('https://user@steamcommunity.com/').level, 'genuine');
});

test('кнопка «Открыть настоящий сайт» ведёт на адрес из строки «Настоящий адрес»', () => {
  for (const [host, official] of [
    ['steamcommunity-trade.com', 'steamcommunity.com'],
    ['steam-login.net', 'steampowered.com'],
    ['telegram-login.com', 'telegram.org'],
    ['discordapp-academy.info', 'discordapp.com'],
  ]) {
    const v = det.classify(host);
    assert.equal(v.official, official, host);
    assert.equal(v.open, `https://${official}/`, host);
    assert.equal(det.classify(new URL(v.open).hostname).level, 'genuine');
  }
});

test('расстояние между словами', () => {
  assert.equal(editDistance('telegram', 'telegram', 2), 0);
  assert.equal(editDistance('telegrm', 'telegram', 2), 1);
  assert.equal(editDistance('telegarm', 'telegram', 2), 1); // перестановка — одна правка
  assert.equal(editDistance('telegraph', 'telegram', 2), 2);
  assert.equal(editDistance('stream', 'telegram', 2), 3); // «больше двух»
});

test('похожие знаки', () => {
  assert.equal(skeleton('disc0rd'), skeleton('discord'));
  assert.equal(skeleton('stearn'), skeleton('steam'));
  assert.equal(skeleton('tеlеgrаm'), skeleton('telegram')); // русские е, а
  assert.equal(skeleton('télégram'), skeleton('telegram'));
  assert.notEqual(skeleton('telegraf'), skeleton('telegram'));
});

test('подсветка отличий', () => {
  const marked = (fake, real) =>
    diffAddress(fake, real).filter((p) => !p.same).map((p) => p.text);
  assert.deepEqual(marked('telegram-login.com', 'telegram.org'), ['-login.com']);
  assert.deepEqual(marked('login-telegram.org', 'telegram.org'), ['login-']);
  assert.deepEqual(marked('te1egram-login.com', 'telegram.org'), ['1', '-login.com']);
  assert.deepEqual(marked('stearncommunity.com', 'steamcommunity.com'), ['rn']);
  assert.deepEqual(marked('steamcommunity.com-profile.ru', 'steamcommunity.com'), ['-profile.ru']);
  assert.deepEqual(marked('fragment.com.gift-claim.xyz', 'fragment.com'), ['.gift-claim.xyz']);
  assert.deepEqual(marked('disc0rd.com', 'discord.com'), ['0']);
  assert.deepEqual(marked('telegram.org', 'telegram.org'), []);
  assert.equal(diffAddress('stearncommunity.com', 'steamcommunity.com').map((p) => p.text).join(''), 'stearncommunity.com');
});

test.after(() => {
  console.log(`подделок в наборе проверено: ${caught}`);
});
