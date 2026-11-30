// Страница настроек: доверенные сайты, вопросы про сомнительные сайты и
// список того, что защищается.
import {
  api, getDetector, getTrusted, removeTrusted, getAskDoubtful, setAskDoubtful, t, localizePage,
} from './runtime.js';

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
  $('about').textContent = t('optionsAbout', [
    api.runtime.getManifest().version,
    String(detector.blocklistSize),
  ]);
}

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
renderAsk();
