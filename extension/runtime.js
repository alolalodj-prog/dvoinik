// Общая часть для фонового скрипта, окошка и страницы предупреждения.
import { createDetector } from './core/detect.js';

// В Firefox это browser, в Chrome и его родственниках — chrome.
export const api = globalThis.browser ?? globalThis.chrome;

let detectorPromise;

/** Детектор собирается один раз из файлов, лежащих внутри расширения. */
export function getDetector() {
  detectorPromise ??= (async () => {
    const read = async (file) => (await fetch(api.runtime.getURL('data/' + file))).text();
    const [pslText, sites, lures, zones, blocklistText, archiveText] = await Promise.all([
      read('public_suffix_list.dat'),
      read('sites.json'),
      read('lures.json'),
      read('zones.json'),
      read('blocklist.txt'),
      read('archive-2024.txt'),
    ]);
    // Скачанное обновление списка, если оно есть (см. updater.js).
    const { remoteLists = {} } = await api.storage.local.get('remoteLists');
    return createDetector({
      pslText,
      sites: JSON.parse(sites),
      lures: JSON.parse(lures),
      zones: JSON.parse(zones),
      blocklistText,
      archiveText,
      extraBlocklist: Object.values(remoteLists).flatMap((list) => list.hosts),
    });
  })();
  // Если чтение не удалось, в следующий раз пробуем заново, а не храним ошибку.
  detectorPromise.catch(() => {
    detectorPromise = undefined;
  });
  return detectorPromise;
}

// Список обновился — в следующий раз детектор соберётся заново.
api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.remoteLists) detectorPromise = undefined;
});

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

// Настройка «не спрашивать про сомнительные сайты». По умолчанию спрашиваем.
export async function getAskDoubtful() {
  const { askDoubtful = true } = await api.storage.local.get('askDoubtful');
  return askDoubtful;
}

export async function setAskDoubtful(on) {
  if (on) await api.storage.local.remove('askDoubtful');
  else await api.storage.local.set({ askDoubtful: false });
}

/**
 * Вердикт для адреса с учётом решений человека.
 * state: none | genuine | ask | warn | block | trusted | bypassed
 *   ask  — сомнительный сайт, показываем страницу-вопрос
 *   warn — сомнительный сайт, но вопросы выключены: только пометка на значке
 */
export async function evaluate(url) {
  const detector = await getDetector();
  const verdict = detector.classifyUrl(url);
  if (verdict.level === 'warn' || verdict.level === 'block') {
    if ((await getTrusted()).includes(verdict.domain)) return { state: 'trusted', verdict };
    if (verdict.level === 'block') {
      return { state: (await getBypass()).includes(verdict.domain) ? 'bypassed' : 'block', verdict };
    }
    return { state: (await getAskDoubtful()) ? 'ask' : 'warn', verdict };
  }
  return { state: verdict.level, verdict };
}

/** Адрес сайта из адреса нашей страницы предупреждения или вопроса (после #). */
export function targetFromHash(hash) {
  try {
    const u = new URL(decodeURIComponent(hash.slice(1)));
    if (u.protocol === 'http:' || u.protocol === 'https:') return u;
  } catch {
    // Мусор вместо адреса.
  }
  return null;
}

/** Рисует поддельный адрес с подсветкой отличий от настоящего. */
export function renderDiff(el, parts) {
  el.replaceChildren(
    ...parts.map((part) => {
      const node = document.createElement(part.same ? 'span' : 'mark');
      node.textContent = part.text;
      return node;
    }),
  );
}

/** Совет, что не делать на подделке: зависит от типа сайта из sites.json. */
export function adviceText(type) {
  const key = 'advice' + String(type || 'other').replace(/^./, (c) => c.toUpperCase());
  return api.i18n.getMessage(key) || api.i18n.getMessage('adviceOther');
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
    case 'split':
      return t('reasonSplit');
    case 'junk':
      return t('reasonJunk');
    case 'hosting':
      return t('reasonHosting');
    case 'userinfo':
      return t('reasonUserinfo', [owner]);
    case 'archive':
      return t('reasonArchive');
    case 'blocklist':
      return t('reasonBlocklist');
    default:
      return '';
  }
}
