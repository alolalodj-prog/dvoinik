// Фоновый скрипт. Видит только адрес вкладки (не содержимое страницы),
// сравнивает его со списком и либо молчит, либо меняет значок, либо
// открывает предупреждение или вопрос. В сеть не ходит.
import { api, evaluate, t } from './runtime.js';

const WARNING_PAGE = api.runtime.getURL('warning.html');
const QUESTION_PAGE = api.runtime.getURL('question.html');

const ICONS = {
  genuine: 'ok',
  warn: 'warn',
  bypassed: 'bad',
};

function iconPaths(name) {
  return { 16: `icons/${name}-16.png`, 32: `icons/${name}-32.png` };
}

async function showState(tabId, state, verdict) {
  const icon = ICONS[state] || 'neutral';
  const badge = state === 'warn' || state === 'bypassed' ? '!' : '';
  let title = t('extShortName');
  if (state === 'genuine') title = t('titleGenuine', [verdict.brandName]);
  if (state === 'warn') title = t('titleWarn', [verdict.brandName]);
  if (state === 'bypassed') title = t('titleBypassed');
  try {
    await api.action.setIcon({ tabId, path: iconPaths(icon) });
    await api.action.setBadgeText({ tabId, text: badge });
    if (badge) {
      await api.action.setBadgeBackgroundColor({ tabId, color: state === 'warn' ? '#b98900' : '#b3261e' });
    }
    await api.action.setTitle({ tabId, title });
  } catch {
    // Вкладку успели закрыть — ничего страшного.
  }
}

async function check(tabId, url, { paint }) {
  if (!url || url.startsWith(WARNING_PAGE) || url.startsWith(QUESTION_PAGE)) return;
  const { state, verdict } = await evaluate(url);
  // Подделка — предупреждение; сомнительный сайт — спокойный вопрос.
  if (state === 'block' || state === 'ask') {
    const page = state === 'block' ? WARNING_PAGE : QUESTION_PAGE;
    try {
      await api.tabs.update(tabId, { url: page + '#' + encodeURIComponent(url) });
    } catch {
      // Вкладки уже нет.
    }
    return;
  }
  if (paint) await showState(tabId, state, verdict);
}

const isMainFrame = (d) =>
  d.frameId === 0 && (!d.documentLifecycle || d.documentLifecycle === 'active');

// Переход только начался: подделку останавливаем как можно раньше.
api.webNavigation.onBeforeNavigate.addListener((d) => {
  if (isMainFrame(d)) check(d.tabId, d.url, { paint: false });
});

// Страница начала показываться: здесь уже известен конечный адрес после
// всех перенаправлений, и значок вкладки больше не сбросится.
api.webNavigation.onCommitted.addListener((d) => {
  if (isMainFrame(d)) check(d.tabId, d.url, { paint: true });
});

// Страховка для случаев, когда вкладка сменила страницу без обычного
// перехода (заранее подгруженная страница, возврат «назад» из памяти).
api.tabs.onUpdated.addListener(async (tabId, change) => {
  if (change.status !== 'complete') return;
  try {
    const frame = await api.webNavigation.getFrame({ tabId, frameId: 0 });
    if (frame?.url) await check(tabId, frame.url, { paint: true });
  } catch {
    // Нет такой вкладки или кадра.
  }
});
