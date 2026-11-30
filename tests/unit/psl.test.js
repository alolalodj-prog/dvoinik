import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePsl, splitDomain } from '../../extension/core/psl.js';
import { toUnicode, decode } from '../../extension/core/punycode.js';
import { ROOT, readData } from '../../tools/lib/load-detector.mjs';

const psl = parsePsl(readData('public_suffix_list.dat'));

test('официальный набор проверок publicsuffix.org проходит целиком', () => {
  const text = readFileSync(join(ROOT, 'tests/fixtures/psl-official-tests.txt'), 'utf8');
  const re = /^checkPublicSuffix\((null|'[^']*'),\s*(null|'[^']*')\);/;
  let count = 0;
  for (const line of text.split('\n')) {
    const m = re.exec(line.trim());
    if (!m) continue;
    const arg = (s) => (s === 'null' ? null : s.slice(1, -1));
    const input = arg(m[1]);
    const expected = arg(m[2]);
    const got = input === null ? null : splitDomain(psl, input)?.domain ?? null;
    assert.equal(got, expected === null ? null : toUnicode(expected), `вход: ${input}`);
    count++;
  }
  assert.ok(count > 70, `проверок слишком мало: ${count}`);
});

test('части имени', () => {
  assert.deepEqual(splitDomain(psl, 'www.example.co.uk'), {
    suffix: 'co.uk', domain: 'example.co.uk', sld: 'example', sub: ['www'],
  });
  // Суффиксы хостингов тоже учитываются: каждый сайт на pages.dev — отдельный.
  assert.equal(splitDomain(psl, 'my-site.pages.dev').domain, 'my-site.pages.dev');
  assert.equal(splitDomain(psl, 'a.b.github.io').domain, 'b.github.io');
  assert.equal(splitDomain(psl, 'com'), null);
  assert.equal(splitDomain(psl, 'co.uk'), null);
});

test('punycode', () => {
  assert.equal(decode('80akhbyknj4f'), 'испытание');
  assert.equal(toUnicode('xn--e1afmkfd.xn--p1ai'), 'пример.рф');
  assert.equal(toUnicode('xn--mnchen-3ya.de'), 'münchen.de');
  assert.equal(toUnicode('EXAMPLE.com'), 'example.com');
  assert.equal(toUnicode('xn--!!!.com'), 'xn--!!!.com'); // мусор не ломает разбор
});
