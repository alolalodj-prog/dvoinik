// Страница-вопрос для сомнительных сайтов: «Похоже на Discord, но адрес
// другой». Без запугивания: показываем оба адреса и даём выбрать.
// Адрес сайта приходит после #; вердикт считается заново здесь же.
import {
  getDetector, addTrusted, t, localizePage, reasonText, targetFromHash, renderDiff,
} from './runtime.js';
import { diffAddress } from './core/diff.js';

// ?theme=dark|light — только для снимков оформления.
const theme = new URLSearchParams(location.search).get('theme');
if (theme) document.documentElement.dataset.theme = theme;

localizePage();
document.title = t('askTabTitle');

const $ = (id) => document.getElementById(id);

const target = targetFromHash(location.hash);
const detector = await getDetector();
const verdict = target ? detector.classifyUrl(target.href) : { level: 'none' };

if (!target) {
  // Сюда попали без адреса — показывать нечего.
  $('headline').textContent = t('popupNone');
  for (const el of document.querySelectorAll('.lead, .addresses, .reason, .actions, .note')) el.hidden = true;
} else if (verdict.level !== 'warn' || !verdict.official) {
  // Вопроса про этот адрес нет (например, список обновился) — просто идём дальше.
  location.replace(target.href);
} else {
  $('headline').textContent = t('popupWarn', [verdict.brandName]);
  renderDiff($('fake'), diffAddress(verdict.shown, verdict.official));
  $('real').textContent = verdict.official;

  let reason = reasonText(verdict);
  if (target.hostname !== verdict.hostUnicode) reason += ' ' + t('reasonPunycode', [target.hostname]);
  $('reason').textContent = reason;

  $('open-real').textContent = t('askOpenReal', [verdict.brandName]);
  $('open-real').addEventListener('click', () => location.replace(verdict.open));

  // «Продолжить»: больше про этот сайт не спрашиваем. Он попадает в список
  // доверенных (хранится только в этом браузере), откуда его можно убрать.
  $('continue').addEventListener('click', async () => {
    await addTrusted(verdict.domain);
    location.replace(target.href);
  });
}

addEventListener('hashchange', () => location.reload());
document.documentElement.dataset.ready = '1';
