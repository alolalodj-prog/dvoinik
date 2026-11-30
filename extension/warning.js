// Страница предупреждения. Адрес подделки приходит после # в адресе этой
// страницы; вердикт считается заново здесь же, на слово ничему не верим.
import { api, getDetector, addBypass, t, localizePage, reasonText } from './runtime.js';
import { diffAddress } from './core/diff.js';

// Какой из двух вариантов оформления показывать. После выбора второй
// вариант и этот переключатель можно удалить.
const DEFAULT_VARIANT = 'a';

const params = new URLSearchParams(location.search);
const variant = params.get('v') === 'b' ? 'b' : params.get('v') === 'a' ? 'a' : DEFAULT_VARIANT;
document.getElementById('variant-css').href = `warning-${variant}.css`;
if (params.get('theme')) document.documentElement.dataset.theme = params.get('theme');

localizePage();

const $ = (id) => document.getElementById(id);

let target = null;
try {
  const u = new URL(decodeURIComponent(location.hash.slice(1)));
  if (u.protocol === 'http:' || u.protocol === 'https:') target = u;
} catch {
  // Мусор вместо адреса: покажем общее предупреждение без кнопки «остаться».
}

const detector = await getDetector();
const verdict = target ? detector.classify(target.hostname) : { level: 'none' };
const known = verdict.level === 'block' || verdict.level === 'warn';
const brand = known ? verdict.brandName : null;

$('headline').textContent = brand ? t('warnHeadline', [brand]) : t('warnHeadlineNoBrand');
$('lead').textContent = brand ? t('warnLead') : t('warnLeadNoBrand');
document.title = t('warnTabTitle');

const shown = (known ? verdict.hostUnicode : target?.hostname || '').replace(/^www\./, '');
const fake = $('fake');
if (brand && verdict.official) {
  for (const part of diffAddress(shown, verdict.official)) {
    const el = document.createElement(part.same ? 'span' : 'mark');
    el.textContent = part.text;
    fake.append(el);
  }
  $('real').textContent = verdict.official;
} else {
  fake.textContent = shown;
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

$('open-real').addEventListener('click', () => {
  if (verdict.main) location.replace(verdict.main);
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
