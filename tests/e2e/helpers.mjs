// Общие вещи для тестов в настоящем браузере.
//
// Все имена сайтов в тестах направлены на 127.0.0.1 (флаг host-resolver-rules),
// а там отвечает пустая страница. Ни один запрос не уходит в интернет:
// ни к настоящим сайтам, ни тем более к мошенническим.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { createServer as createSecureServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// DVOINIK_EXT — проверить не папку extension, а распакованный архив для магазина.
export const EXTENSION = process.env.DVOINIK_EXT || join(ROOT, 'extension');
const TEST_BROWSER_ID = 'com.google.chrome.for.testing';

export async function startBrowser({ lang = 'ru', colorScheme = 'light', extensionDir = EXTENSION } = {}) {
  const server = createServer((req, res) => {
    // /go?to=адрес — перенаправление, чтобы проверить подделку после редиректа.
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/go') {
      res.writeHead(302, { location: url.searchParams.get('to') });
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>пусто</title>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  const profile = mkdtempSync(join(tmpdir(), 'dvoinik-e2e-'));

  // Настоящие сайты браузер согласен открывать только по https, поэтому
  // рядом поднимаем такой же пустой сервер с самодельным сертификатом.
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=dvoinik-test',
    '-keyout', join(profile, 'key.pem'), '-out', join(profile, 'cert.pem'),
  ], { stdio: 'ignore' });
  const secure = createSecureServer(
    { key: readFileSync(join(profile, 'key.pem')), cert: readFileSync(join(profile, 'cert.pem')) },
    (req, res) => server.emit('request', req, res),
  );
  await new Promise((resolve) => secure.listen(0, '127.0.0.1', resolve));
  const securePort = secure.address().port;

  // На macOS Chromium берёт язык из настроек системы, а флаг --lang не
  // слушает. Поэтому на время теста задаём язык тестовому браузеру
  // (только ему: «Chrome for Testing», обычный Chrome не затрагивается)
  // и убираем настройку при закрытии.
  const mac = process.platform === 'darwin';
  if (mac) execFileSync('defaults', ['write', TEST_BROWSER_ID, 'AppleLanguages', '-array', lang]);
  const context = await chromium.launchPersistentContext(join(profile, 'data'), {
    ignoreHTTPSErrors: true,
    channel: 'chromium',
    headless: true,
    colorScheme,
    viewport: { width: 1280, height: 800 },
    args: [
      `--disable-extensions-except=${extensionDir}`,
      `--load-extension=${extensionDir}`,
      '--host-resolver-rules=MAP * 127.0.0.1',
      `--lang=${lang}`,
    ],
  });
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent('serviceworker');
  const extensionId = new URL(worker.url()).host;
  // Сразу после установки фоновый скрипт ещё загружается; ждём, пока он
  // начнёт слушать переходы, иначе самый первый тест может его опередить.
  await eventually(async () => {
    const ready = await worker.evaluate(() => chrome.webNavigation.onCommitted.hasListeners());
    if (!ready) throw new Error('фоновый скрипт ещё не готов');
  });

  return {
    context,
    worker,
    extensionId,
    port,
    /** Адрес пустой страницы под выдуманным именем. */
    site: (host, path = '/') => `http://${host}:${port}${path}`,
    secureSite: (host, path = '/') => `https://${host}:${securePort}${path}`,
    ports: [String(port), String(securePort)],
    ext: (path) => `chrome-extension://${extensionId}/${path}`,
    /** Номер вкладки в браузере для открытой страницы. */
    async tabId(page) {
      const url = page.url();
      if (url.startsWith('chrome-extension://')) {
        return page.evaluate(() => chrome.tabs.getCurrent().then((tab) => tab.id));
      }
      return worker.evaluate(async (u) => {
        const tabs = await chrome.tabs.query({});
        for (const tab of tabs) {
          try {
            const frame = await chrome.webNavigation.getFrame({ tabId: tab.id, frameId: 0 });
            if (frame?.url === u) return tab.id;
          } catch {}
        }
        return null;
      }, url);
    },
    /** Что нарисовано на значке расширения для вкладки. */
    async badge(tabId) {
      return worker.evaluate(async (id) => ({
        text: await chrome.action.getBadgeText({ tabId: id }),
        title: await chrome.action.getTitle({ tabId: id }),
      }), tabId);
    },
    async close() {
      await context.close();
      await new Promise((resolve) => server.close(resolve));
      await new Promise((resolve) => secure.close(resolve));
      rmSync(profile, { recursive: true, force: true });
      if (mac) {
        try {
          execFileSync('defaults', ['delete', TEST_BROWSER_ID, 'AppleLanguages'], { stdio: 'ignore' });
        } catch {}
      }
    },
  };
}

/** Ждёт, пока вкладка окажется на странице расширения: warning или question. */
export async function waitForOwnPage(page, name) {
  // Переход на подделку обрывается на полпути, поэтому просто смотрим на адрес.
  const re = new RegExp(`^chrome-extension://[a-z]+/${name}\\.html`);
  await eventually(() => {
    if (!re.test(page.url())) throw new Error(`ещё не ${name}: ${page.url()}`);
  });
  await page.waitForSelector('html[data-ready="1"]');
}

export const waitForWarning = (page) => waitForOwnPage(page, 'warning');
export const waitForQuestion = (page) => waitForOwnPage(page, 'question');

/** Повторяет проверку, пока она не пройдёт (значок меняется не мгновенно). */
export async function eventually(check, { timeout = 5000 } = {}) {
  const start = Date.now();
  for (;;) {
    try {
      return await check();
    } catch (err) {
      if (Date.now() - start > timeout) throw err;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}
