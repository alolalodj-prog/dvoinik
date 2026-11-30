// Окошко расширения: объясняет, что значит значок на этой вкладке.
import {
  api, evaluate, addTrusted, removeTrusted, t, localizePage, reasonText, targetFromHash,
} from './runtime.js';

localizePage();
const $ = (id) => document.getElementById(id);
const OWN_PAGES = [api.runtime.getURL('warning.html'), api.runtime.getURL('question.html')];

async function currentTab() {
  // ?tab=N — только для автоматических тестов: показать окошко для вкладки N.
  const forced = new URLSearchParams(location.search).get('tab');
  if (forced) return Number(forced);
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

async function tabUrl(tabId) {
  try {
    // Адрес собственной страницы предупреждения браузер отдаёт и так;
    // адрес чужого сайта узнаём тем же способом, что и фоновый скрипт.
    const tab = await api.tabs.get(tabId);
    if (tab.url) return tab.url;
    const frame = await api.webNavigation.getFrame({ tabId, frameId: 0 });
    return frame?.url || '';
  } catch {
    return '';
  }
}

// step: 'main' — обычный вид; 'confirm' — второй шаг отключения предупреждения.
async function render(step = 'main') {
  const tabId = await currentTab();
  let url = tabId === undefined ? '' : await tabUrl(tabId);
  if (OWN_PAGES.some((p) => url.startsWith(p))) {
    url = targetFromHash(new URL(url).hash)?.href || '';
  }
  let { state, verdict } = await evaluate(url);
  if (state === 'none' && verdict?.related) verdict = undefined;
  const confirming = step === 'confirm' && state === 'bypassed';

  $('card').dataset.state = state;
  const show = (id, on) => ($(id).hidden = !on);
  const brand = verdict?.brandName;
  const host = verdict?.shown || (verdict?.host || '').replace(/^www\./, '');
  $('host').textContent = state === 'none' || confirming ? '' : host;
  $('text').textContent = '';

  if (confirming) {
    $('headline').textContent = t('confirmHeadline');
    $('text').textContent = t('confirmText');
  } else if (state === 'genuine') {
    $('headline').textContent = t('popupGenuine', [brand]);
    $('text').textContent = t('popupGenuineText');
  } else if (state === 'ask' || state === 'warn') {
    $('headline').textContent = t('popupWarn', [brand]);
    $('text').textContent = reasonText(verdict) + ' ' + t(state === 'ask' ? 'popupAskText' : 'popupWarnText');
  } else if (state === 'block' || state === 'bypassed') {
    $('headline').textContent = brand ? t('warnHeadline', [brand]) : t('warnHeadlineNoBrand');
    $('text').textContent = reasonText(verdict) + (state === 'bypassed' ? ' ' + t('popupBypassedText') : '');
  } else if (state === 'trusted') {
    $('headline').textContent = t('popupTrusted');
    $('text').textContent = t('popupTrustedText');
  } else {
    $('headline').textContent = t('popupNone');
    $('text').textContent = t('popupNoneText');
  }

  const suspicious = ['ask', 'warn', 'block', 'bypassed'].includes(state);
  show('this-line', confirming);
  if (confirming) $('this-site').textContent = host;
  show('real-line', suspicious && !!verdict.official);
  if (suspicious && verdict.official) $('real').textContent = verdict.official;

  // Пока открыто красное предупреждение, отключить его отсюда нельзя: иначе
  // мошеннику хватило бы написать «нажми на значок и выбери „Я доверяю“».
  // Отключение — только после «Всё равно остаться» и в два шага.
  show('open-real', suspicious && !!verdict.open && !confirming);
  show('trust', state === 'warn');
  show('untrust', state === 'trusted');
  show('never-line', state === 'bypassed' && !confirming);
  show('confirm-no', confirming);
  show('confirm-yes', confirming);

  $('open-real').onclick = async () => {
    await api.tabs.update(tabId, { url: verdict.open });
    window.close();
  };
  $('trust').onclick = async () => {
    await addTrusted(verdict.domain);
    await api.tabs.reload(tabId);
    await render();
  };
  $('untrust').onclick = async () => {
    await removeTrusted(verdict.domain);
    await api.tabs.reload(tabId);
    await render();
  };
  $('never').onclick = () => render('confirm');
  $('confirm-no').onclick = () => render();
  $('confirm-yes').onclick = async () => {
    await addTrusted(verdict.domain);
    await api.tabs.reload(tabId);
    await render();
  };
  document.documentElement.dataset.ready = '1';
  document.documentElement.dataset.step = confirming ? 'confirm' : 'main';
}

$('settings').addEventListener('click', () => api.runtime.openOptionsPage());
render();
