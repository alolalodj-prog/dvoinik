// Обновление списка известных подделок. Единственное место в расширении,
// которое выходит в сеть, — и только если адрес в config.js заполнен, а
// человек не выключил обновление в настройках.
//
// Запрос один и тот же для всех: без cookie, без адреса страницы, без
// каких-либо сведений о человеке и о сайтах, которые он открывает.
import { api, getDetector } from './runtime.js';
import { BLOCKLIST_URL, UPDATE_EVERY_HOURS } from './config.js';
import { checkUpdate, ListError, MAX_BYTES } from './core/listupdate.js';

export const UPDATE_PERIOD_MS = UPDATE_EVERY_HOURS * 60 * 60 * 1000;

export async function getAutoUpdate() {
  const { autoUpdate = true } = await api.storage.local.get('autoUpdate');
  return autoUpdate;
}

export async function setAutoUpdate(on) {
  if (on) await api.storage.local.remove('autoUpdate');
  else await api.storage.local.set({ autoUpdate: false });
}

/** Включено ли обновление: адрес заполнен и человек его не выключил. */
export async function updatesEnabled() {
  return BLOCKLIST_URL !== '' && (await getAutoUpdate());
}

// Читает ответ не дальше разрешённого размера: огромный файл не дочитываем.
async function readCapped(response) {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_BYTES) throw new ListError('too-big');
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new ListError('too-big');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new ListError('not-text');
  }
}

/**
 * Скачивает и проверяет список. При любой ошибке остаёмся на прежнем.
 * Возвращает { ok, error?, count? }.
 */
export async function updateNow() {
  if (!(await updatesEnabled())) return { ok: false, error: 'off' };
  const checkedAt = Date.now();
  try {
    let response;
    try {
      response = await fetch(BLOCKLIST_URL, {
        credentials: 'omit', // без cookie
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        redirect: 'error', // переадресация на другой адрес — отказ
      });
    } catch {
      throw new ListError('network');
    }
    if (response.redirected || response.status !== 200) throw new ListError('http');
    if (!(response.headers.get('content-type') || '').toLowerCase().startsWith('text/plain')) {
      throw new ListError('not-text');
    }
    const text = await readCapped(response);
    const detector = await getDetector();
    const { remoteList } = await api.storage.local.get('remoteList');
    const previous = remoteList ? remoteList.hosts.length : detector.bundledSize;
    const hosts = checkUpdate(text, detector, previous);
    await api.storage.local.set({
      remoteList: { hosts, updatedAt: checkedAt },
      updateStatus: { checkedAt, ok: true },
    });
    return { ok: true, count: hosts.length };
  } catch (err) {
    const error = err instanceof ListError ? err.code : 'internal';
    await api.storage.local.set({ updateStatus: { checkedAt, ok: false, error } });
    return { ok: false, error };
  }
}
