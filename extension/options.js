// Страница настроек: доверенные сайты, вопросы про сомнительные сайты и
// список того, что защищается.
import {
  api, getDetector, getTrusted, removeTrusted, getAskDoubtful, setAskDoubtful, t, localizePage,
} from './runtime.js';
import { LIST_BASE_URL, LIST_FILES, UPDATE_EVERY_HOURS } from './config.js';
import { getAutoUpdate, setAutoUpdate } from './updater.js';

localizePage();
document.title = t('optionsTitle');
const $ = (id) => document.getElementById(id);

async function renderTrusted() {
  const list = await getTrusted();
  $('trusted-empty').hidden = list.length > 0;
  $('trusted').replaceChildren(
    ...list.map((domain) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = domain;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = t('btnRemove');
      btn.addEventListener('click', async () => {
        await removeTrusted(domain);
        renderTrusted();
      });
      li.append(name, btn);
      return li;
    }),
  );
}

async function renderBrands() {
  const detector = await getDetector();
  $('brands').replaceChildren(
    ...detector.brands.map((brand) => {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.textContent = brand.name;
      const td = document.createElement('td');
      td.textContent = brand.domains.join(', ');
      tr.append(th, td);
      return tr;
    }),
  );
  $('about').textContent = t('optionsAbout', [api.runtime.getManifest().version]);
}

const ERRORS = {
  network: 'updateErrNetwork',
  http: 'updateErrNetwork',
  'not-text': 'updateErrBad',
  'bad-line': 'updateErrBad',
  'too-big': 'updateErrBad',
  'too-many': 'updateErrBad',
  empty: 'updateErrBad',
  'nothing-relevant': 'updateErrBad',
  shrunk: 'updateErrShrunk',
};

// Список подделок: когда обновлён, сколько записей, выключатель обновления.
async function renderList() {
  const detector = await getDetector();
  const { remoteLists = {}, updateStatus } = await api.storage.local.get(['remoteLists', 'updateStatus']);
  const lang = api.i18n.getUILanguage();
  const downloaded = Math.max(0, ...Object.values(remoteLists).map((list) => list.updatedAt));
  const when = downloaded
    ? new Date(downloaded).toLocaleString(lang, { dateStyle: 'long', timeStyle: 'short' })
    : new Date(detector.blocklistDate + 'T00:00:00').toLocaleDateString(lang, { dateStyle: 'long' });
  const count = detector.blocklistSize + detector.archiveSize;
  $('list-status').textContent = t('optionsListStatus', [when, String(count)]);
  $('list-status').dataset.count = String(detector.blocklistSize);

  const configured = LIST_BASE_URL !== '';
  const on = configured && (await getAutoUpdate());
  $('auto-update').disabled = !configured;
  $('auto-update').checked = on;
  $('auto-update-hint').textContent = configured
    ? t('optionsAutoUpdateText', [String(UPDATE_EVERY_HOURS), LIST_FILES.map((name) => LIST_BASE_URL + name).join(', ')])
    : t('optionsAutoUpdateOff');
  $('update-row').hidden = !on;
  const failed = on && updateStatus && !updateStatus.ok;
  $('update-result').textContent = failed ? t(ERRORS[updateStatus.error] || 'updateErrBad') : '';
  $('update-result').dataset.error = failed ? updateStatus.error : '';
}

$('auto-update').addEventListener('change', async () => {
  await setAutoUpdate($('auto-update').checked);
  renderList();
});
$('update-now').addEventListener('click', async () => {
  $('update-now').disabled = true;
  delete document.documentElement.dataset.updated;
  await api.runtime.sendMessage('update-now');
  $('update-now').disabled = false;
  await renderList();
  document.documentElement.dataset.updated = '1';
});

async function renderAsk() {
  const box = $('ask-off');
  box.checked = !(await getAskDoubtful());
  box.addEventListener('change', () => setAskDoubtful(!box.checked));
  document.documentElement.dataset.ready = '1';
}

// ?theme=dark|light — только для снимков оформления.
const theme = new URLSearchParams(location.search).get('theme');
if (theme) document.documentElement.dataset.theme = theme;

renderTrusted();
renderBrands();
renderList();
renderAsk();
