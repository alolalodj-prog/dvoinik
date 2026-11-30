// Общая часть для фонового скрипта, окошка и страницы предупреждения.
import { createDetector } from './core/detect.js';

// В Firefox это browser, в Chrome и его родственниках — chrome.
export const api = globalThis.browser ?? globalThis.chrome;

let detectorPromise;

/** Детектор собирается один раз из файлов, лежащих внутри расширения. */
export function getDetector() {
  detectorPromise ??= (async () => {
    const read = async (file) => (await fetch(api.runtime.getURL('data/' + file))).text();
    const [pslText, sites, lures, blocklistText] = await Promise.all([
      read('public_suffix_list.dat'),
      read('sites.json'),
      read('lures.json'),
      read('blocklist.txt'),
    ]);
    return createDetector({
      pslText,
      sites: JSON.parse(sites),
      lures: JSON.parse(lures),
      blocklistText,
    });
  })();
  // Если чтение не удалось, в следующий раз пробуем заново, а не храним ошибку.
  detectorPromise.catch(() => {
    detectorPromise = undefined;
  });
  return detectorPromise;
}

// Доверенные сайты: хранятся только в этом браузере, никуда не уходят.
export async function getTrusted() {
  const { trusted = [] } = await api.storage.local.get('trusted');
  return trusted;
}

export async function addTrusted(domain) {
  const list = await getTrusted();
  if (!list.includes(domain)) await api.storage.local.set({ trusted: [...list, domain].sort() });
}

export async function removeTrusted(domain) {
  const list = await getTrusted();
  await api.storage.local.set({ trusted: list.filter((d) => d !== domain) });
}

// «Всё равно остаться»: помним только в оперативной памяти, до закрытия браузера.
export async function getBypass() {
  const { bypass = [] } = await api.storage.session.get('bypass');
  return bypass;
}

export async function addBypass(domain) {
  const list = await getBypass();
  if (!list.includes(domain)) await api.storage.session.set({ bypass: [...list, domain] });
}

/**
 * Вердикт для адреса с учётом решений человека.
 * state: none | genuine | warn | block | trusted | bypassed
 */
export async function evaluate(url) {
  let host;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { state: 'none' };
    host = u.hostname;
  } catch {
    return { state: 'none' };
  }
  const detector = await getDetector();
  const verdict = detector.classify(host);
  if (verdict.level === 'warn' || verdict.level === 'block') {
    if ((await getTrusted()).includes(verdict.domain)) return { state: 'trusted', verdict };
    if (verdict.level === 'block' && (await getBypass()).includes(verdict.domain)) {
      return { state: 'bypassed', verdict };
    }
  }
  return { state: verdict.level, verdict };
}

export const t = (key, subs) => api.i18n.getMessage(key, subs) || key;

/** Подставляет переводы в элементы с атрибутом data-i18n. */
export function localizePage() {
  document.documentElement.lang = api.i18n.getUILanguage();
  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }
}

/** Одно предложение о том, чем адрес подозрителен. */
export function reasonText(v) {
  const owner = v.domainUnicode;
  switch (v.reason) {
    case 'embedded':
      return t('reasonEmbedded', [owner]);
    case 'lookalike':
      return /[^\x00-\x7f]/.test(v.hostUnicode) ? t('reasonLookalikeForeign') : t('reasonLookalike');
    case 'typo':
      return t('reasonTypo');
    case 'combo':
      return v.lure ? t('reasonCombo', [v.lure]) : t('reasonComboPlain');
    case 'other-tld':
      return t('reasonOtherTld');
    case 'subdomain':
      return t('reasonSubdomain', [v.brandName, owner]);
    case 'blocklist':
      return t('reasonBlocklist');
    default:
      return '';
  }
}
