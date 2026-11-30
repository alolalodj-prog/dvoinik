// Окошко расширения: объясняет, что значит значок на этой вкладке.
import { api, evaluate, addTrusted, removeTrusted, t, localizePage, reasonText } from './runtime.js';

localizePage();
const $ = (id) => document.getElementById(id);
const WARNING_PAGE = api.runtime.getURL('warning.html');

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

async function render() {
  const tabId = await currentTab();
  let url = tabId === undefined ? '' : await tabUrl(tabId);
  let onWarning = false;
  if (url.startsWith(WARNING_PAGE)) {
    onWarning = true;
    try {
      url = decodeURIComponent(new URL(url).hash.slice(1));
    } catch {
      url = '';
    }
  }
  let { state, verdict } = await evaluate(url);
  if (state === 'none' && verdict?.related) verdict = undefined;

  $('card').dataset.state = state;
  const show = (id, on) => ($(id).hidden = !on);
  const brand = verdict?.brandName;
  const host = (verdict?.hostUnicode || verdict?.host || '').replace(/^www\./, '');
  $('host').textContent = state === 'none' ? '' : host;
  $('status').textContent = '';
  $('text').textContent = '';

  if (state === 'genuine') {
    $('status').textContent = t('statusGenuine');
    $('headline').textContent = t('popupGenuine', [brand]);
    $('text').textContent = t('popupGenuineText');
  } else if (state === 'warn') {
    $('status').textContent = t('statusWarn');
    $('headline').textContent = t('popupWarn', [brand]);
    $('text').textContent = reasonText(verdict) + ' ' + t('popupWarnText');
  } else if (state === 'block' || state === 'bypassed') {
    $('status').textContent = t('statusBad');
    $('headline').textContent = brand ? t('warnHeadline', [brand]) : t('warnHeadlineNoBrand');
    $('text').textContent = reasonText(verdict) + (state === 'bypassed' ? ' ' + t('popupBypassedText') : '');
  } else if (state === 'trusted') {
    $('status').textContent = t('statusTrusted');
    $('headline').textContent = t('popupTrusted');
    $('text').textContent = t('popupTrustedText');
  } else {
    $('headline').textContent = t('popupNone');
    $('text').textContent = t('popupNoneText');
  }

  const suspicious = state === 'warn' || state === 'block' || state === 'bypassed';
  show('real-line', suspicious && !!verdict.official);
  if (suspicious && verdict.official) $('real').textContent = verdict.official;
  show('open-real', suspicious && !!verdict.main);
  show('trust', suspicious);
  show('untrust', state === 'trusted');

  $('open-real').onclick = async () => {
    await api.tabs.update(tabId, { url: verdict.main });
    window.close();
  };
  $('trust').onclick = async () => {
    await addTrusted(verdict.domain);
    if (onWarning) await api.tabs.update(tabId, { url });
    else await api.tabs.reload(tabId);
    await render();
  };
  $('untrust').onclick = async () => {
    await removeTrusted(verdict.domain);
    await api.tabs.reload(tabId);
    await render();
  };
  document.documentElement.dataset.ready = '1';
}

$('settings').addEventListener('click', () => api.runtime.openOptionsPage());
render();
