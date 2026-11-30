// Обновление списка известных подделок. Единственное место в расширении,
// которое выходит в сеть, — и только если адрес в config.js заполнен, а
// человек не выключил обновление в настройках.
//
// Запрос один и тот же для всех: без cookie, без адреса страницы, без
// каких-либо сведений о человеке и о сайтах, которые он открывает.
import { api, getDetector } from './runtime.js';
import { LIST_BASE_URL, LIST_FILES, UPDATE_EVERY_HOURS } from './config.js';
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
  return LIST_BASE_URL !== '' && (await getAutoUpdate());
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

// Скачивает и проверяет один файл. Бросает ListError, если что-то не так.
async function download(name, previousCount) {
  const url = LIST_BASE_URL + name;
  let response;
  try {
    response = await fetch(url, {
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
  return checkUpdate(text, await getDetector(), previousCount);
}

/**
 * Скачивает и проверяет все файлы списков. Каждый файл — сам по себе: при
 * любой ошибке остаёмся на его прежней версии, второй файл это не задевает.
 * Возвращает { ok, error?, files }.
 */
export async function updateNow() {
  if (!(await updatesEnabled())) return { ok: false, error: 'off' };
  const checkedAt = Date.now();
  const { remoteLists = {} } = await api.storage.local.get('remoteLists');
  const lists = { ...remoteLists };
  const files = {};
  for (const name of LIST_FILES) {
    try {
      // «Похудел ли список» сравниваем с прошлым скачанным файлом того же вида.
      const previous = remoteLists[name] ? remoteLists[name].hosts.length : 0;
      const hosts = await download(name, previous);
      lists[name] = { hosts, updatedAt: checkedAt };
      files[name] = { ok: true, count: hosts.length };
    } catch (err) {
      files[name] = { ok: false, error: err instanceof ListError ? err.code : 'internal' };
    }
  }
  // Файлы, которых больше нет в LIST_FILES, не храним.
  for (const name of Object.keys(lists)) if (!LIST_FILES.includes(name)) delete lists[name];
  const firstError = Object.values(files).find((f) => !f.ok)?.error;
  const status = { checkedAt, ok: !firstError, files };
  if (firstError) status.error = firstError;
  await api.storage.local.set({ remoteLists: lists, updateStatus: status });
  return { ok: status.ok, error: status.error, files };
}
