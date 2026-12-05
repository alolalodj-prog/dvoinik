# Списки известных подделок для расширения «Двойник»

Эта ветка собирается автоматически (см. `.github/workflows/update-blocklist.yml`
в основной ветке) и всегда состоит из одного коммита. Руками её не правят.

| Файл | Что это | Лицензия |
|---|---|---|
| `blocklist.txt` | Адреса из Phishing.Database (MIT), MetaMask eth-phishing-detect (DBAD 1.2) и phishunt.io (CC0 1.0) | условия источников, см. `THIRD-PARTY.md` |
| `blocklist-gpl.txt` | Изменённая версия списка [ScamSniffer scam-database](https://github.com/scamsniffer/scam-database) | **GNU GPL версии 3**, текст — `LICENSE-GPL-3.0.txt` |

В обоих файлах оставлены только адреса, в которых есть имя защищаемого сайта
(Telegram, Fragment, TON и кошельки, Steam, Discord); убраны популярные сайты
и адреса, которые расширение распознаёт само. Дата сборки — в начале каждого файла.

Код расширения распространяется под лицензией MIT и этих данных в себе не
содержит: оно скачивает файлы отсюда и читает их как данные.

---

# Lists of known fakes for the Dvoinik extension

This branch is built automatically and always consists of a single commit.

- `blocklist.txt` — entries from Phishing.Database (MIT), MetaMask
  eth-phishing-detect (DBAD 1.2) and phishunt.io (CC0 1.0); see `THIRD-PARTY.md`.
- `blocklist-gpl.txt` — a **modified version** of the
  [ScamSniffer scam-database](https://github.com/scamsniffer/scam-database) list,
  licensed under the **GNU General Public License, version 3**
  (`LICENSE-GPL-3.0.txt`). It comes with no warranty.

Both files are filtered to addresses containing the names of the protected
sites; popular sites and addresses the extension detects by itself are removed.
The build date is at the top of each file.

The extension's code is MIT-licensed and does not include this data: it
downloads the files from here and reads them as data.
