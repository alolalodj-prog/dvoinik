// Страница предупреждения. Адрес подделки приходит после # в адресе этой
// страницы; вердикт считается заново здесь же, на слово ничему не верим.
import {
  api, getDetector, addBypass, t, localizePage, reasonText, adviceText, targetFromHash, renderDiff,
} from './runtime.js';
import { diffAddress } from './core/diff.js';

// ?theme=dark|light — только для снимков оформления.
const theme = new URLSearchParams(location.search).get('theme');
if (theme) document.documentElement.dataset.theme = theme;

localizePage();

const $ = (id) => document.getElementById(id);

const target = targetFromHash(location.hash);
const detector = await getDetector();
const verdict = target ? detector.classifyUrl(target.href) : { level: 'none' };
const known = verdict.level === 'block' || verdict.level === 'warn';
const brand = known ? verdict.brandName : null;

$('headline').textContent = brand ? t('warnHeadline', [brand]) : t('warnHeadlineNoBrand');
$('lead').textContent = (brand ? t('warnLead') + ' ' : '') + adviceText(known ? verdict.type : 'other');
document.title = t('warnTabTitle');

const shown = known ? verdict.shown : (target?.hostname || '').replace(/^www\./, '');
if (brand && verdict.official) {
  renderDiff($('fake'), diffAddress(shown, verdict.official));
  $('real').textContent = verdict.official;
} else {
  $('fake').textContent = shown;
  $('real-row').hidden = true;
  $('open-real').hidden = true;
}

let reason = known ? reasonText(verdict) : '';
if (known && target.hostname !== verdict.hostUnicode) {
  // Нелатинские буквы браузер в адресной строке показывает в виде xn--...
  reason += ' ' + t('reasonPunycode', [target.hostname]);
}
$('reason').textContent = reason.trim();
$('reason').hidden = !reason.trim();

$('close').addEventListener('click', async () => {
  try {
    const tab = await api.tabs.getCurrent();
    await api.tabs.remove(tab.id);
  } catch {
    window.close();
  }
});

// Кнопка ведёт ровно на тот адрес, что показан в строке «Настоящий адрес».
$('open-real').addEventListener('click', () => {
  if (verdict.open) location.replace(verdict.open);
});

if (target && known) {
  $('stay').addEventListener('click', async () => {
    await addBypass(verdict.domain);
    location.replace(target.href);
  });
} else {
  $('stay').hidden = true;
}

// Если в этой же вкладке остановлена уже другая подделка, меняется только
// часть адреса после #, и браузер страницу не перезагружает. Делаем это сами.
addEventListener('hashchange', () => location.reload());

document.documentElement.dataset.ready = '1';
$('close').focus();
