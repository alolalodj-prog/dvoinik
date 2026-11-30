// Проверка скачанного списка подделок: что принимаем и что отвергаем.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDetector, readData } from '../../tools/lib/load-detector.mjs';
import { createDetector } from '../../extension/core/detect.js';
import { parseList, checkUpdate, ListError, MAX_BYTES, MAX_HOSTS } from '../../extension/core/listupdate.js';

const det = loadDetector({ withBlocklist: false });
const code = (fn) => {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof ListError, String(err));
    return err.code;
  }
  return null;
};
const many = (n) => Array.from({ length: n }, (_, i) => `my-telegram-chat-${i}.example`);

test('хороший список принимается', () => {
  assert.deepEqual(parseList('# заголовок\nmy-telegram-chat.example\r\n\nxn--tlegram-bya.example\n'), [
    'my-telegram-chat.example', 'xn--tlegram-bya.example',
  ]);
  assert.equal(checkUpdate(many(400).join('\n'), det, 600).length, 400);
});

test('мусор отвергается целиком, даже если плохая строка одна', () => {
  for (const bad of [
    '<!doctype html><html><body>404</body></html>',
    'my-telegram-chat.example\n<script>alert(1)</script>\n',
    'my-telegram-chat.example\nhttps://my-telegram-chat.example/\n',
    'my-telegram-chat.example\nMy-Telegram.example\n', // заглавные буквы
    'my-telegram-chat.example\n my-telegram.example\n', // пробел
    'my-telegram-chat.example\nтелеграм.example\n', // не латиница: нужна запись xn--
    'my-telegram-chat.example\nlocalhost\n',
    'my-telegram-chat.example\n-bad-.example\n',
    'my-telegram-chat.example\n' + 'a'.repeat(300) + '.example\n',
    '{"hosts":["my-telegram-chat.example"]}',
  ]) {
    assert.equal(code(() => parseList(bad)), 'bad-line', bad.slice(0, 40));
  }
});

test('пустой, огромный и слишком длинный список отвергаются', () => {
  assert.equal(code(() => parseList('')), 'empty');
  assert.equal(code(() => parseList('# только заголовок\n\n')), 'empty');
  assert.equal(code(() => parseList('a.example\n'.repeat(MAX_BYTES / 10 + 1))), 'too-big');
  assert.equal(code(() => parseList(many(MAX_HOSTS + 1).join('\n'))), 'too-many');
  assert.equal(code(() => parseList(undefined)), 'not-text');
});

test('берём только адреса с именем защищаемого сайта', () => {
  const text = [...many(10), 'plain-scam.example', 'some-bank-login.example'].join('\n');
  const kept = checkUpdate(text, det, 0);
  assert.equal(kept.length, 10);
  assert.equal(code(() => checkUpdate('plain-scam.example\nother.example\n', det, 0)), 'nothing-relevant');
});

test('настоящие сайты и сайты из not_fake списком закрыть нельзя', () => {
  const hostile = [
    'telegram.org', 'web.telegram.org', 't.me', 'discord.com', 'steamcommunity.com',
    'store.steampowered.com', 'fragment.com', 'steamstatic.com', // служебный адрес
    'telegram.com', 'discord.me', 'steampay.com', 'keeper-wallet.app', // not_fake
  ];
  const kept = checkUpdate([...many(20), ...hostile].join('\n'), det, 0);
  assert.equal(kept.length, 20);
  for (const h of hostile) assert.ok(!kept.includes(h), h);
  // И даже если такой адрес как-то окажется в списке, вердикт не меняется.
  const d = createDetector({
    pslText: readData('public_suffix_list.dat'),
    sites: JSON.parse(readData('sites.json')),
    lures: JSON.parse(readData('lures.json')),
    zones: JSON.parse(readData('zones.json')),
    blocklistText: '# Обновлено: 2026-01-02\nbundled-telegram-x.example\n',
    extraBlocklist: [...hostile, 'my-telegram-chat-1.example'],
  });
  assert.equal(d.classify('telegram.org').level, 'genuine');
  assert.equal(d.classify('steampay.com').level, 'none');
  assert.equal(d.classify('keeper-wallet.app').level, 'none');
  // Скачанный список добавляется к встроенному, а не заменяет его.
  assert.equal(d.classify('my-telegram-chat-1.example').level, 'block');
  assert.equal(d.classify('bundled-telegram-x.example').level, 'block');
  assert.equal(d.bundledSize, 1);
  assert.equal(d.blocklistDate, '2026-01-02');
});

test('резко похудевший список отвергается', () => {
  assert.equal(code(() => checkUpdate(many(100).join('\n'), det, 600)), 'shrunk');
  assert.equal(checkUpdate(many(300).join('\n'), det, 600).length, 300);
});
