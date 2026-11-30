# Чужие данные в проекте / Third-party data

Код проекта — под лицензией MIT (см. `LICENSE`). Ниже — данные других авторов,
которые лежат в репозитории, и условия, на которых они используются.

The project code is MIT-licensed (see `LICENSE`). Below is third-party data
shipped in this repository and the terms it is used under.

| Файл / File | Что это / What | Источник / Source | Лицензия / License |
|---|---|---|---|
| `extension/data/public_suffix_list.dat` | Список публичных суффиксов, без изменений. Public Suffix List, unmodified. | https://publicsuffix.org/list/ | Mozilla Public License 2.0 |
| `extension/data/blocklist.txt` и скачиваемый `blocklist.txt` | Выборка адресов, похожих на защищаемые сайты, из трёх живых списков ниже. A subset of entries that resemble the protected sites, taken from the three live lists below. | | |
| ↳ | Phishing.Database, `phishing-domains-ACTIVE.txt` | https://github.com/Phishing-Database/Phishing.Database | MIT. Copyright (c) 2018-2025 Mitchell Krog, Nissar Chababy, Phishing.Database Contributors |
| ↳ | MetaMask eth-phishing-detect, `src/config.json` (ключ / key `blacklist`) | https://github.com/MetaMask/eth-phishing-detect | DON'T BE A DICK PUBLIC LICENSE 1.2. Copyright (c) MetaMask. Данные взяты без переименования и с указанием источника. Data used with attribution, not renamed or resold. |
| ↳ | phishunt.io, `blocklist/domains.txt` | https://phishunt.io/ | CC0 1.0 |
| `extension/data/archive-2024.txt` | Запас 2024 года: выборка из Dogino/Discord-Phishing-URLs, `scam-urls.txt`. Совпадение даёт только вопрос. The 2024 reserve; a match only produces a question. | https://github.com/Dogino/Discord-Phishing-URLs | The Unlicense (public domain) |
| `blocklist-gpl.txt` в ветке `blocklist` (в расширение и в основную ветку не входит / not part of the extension or the main branch) | Изменённая версия списка ScamSniffer scam-database, `blacklist/domains.json`: оставлены адреса с именами защищаемых сайтов. A modified (filtered) version of the ScamSniffer list. | https://github.com/scamsniffer/scam-database | **GNU GPL v3**. Файл распространяется под GPL-3.0 вместе с текстом лицензии (`licenses/GPL-3.0.txt`, в ветке — `LICENSE-GPL-3.0.txt`) и пометкой об изменениях. |
| `tests/fixtures/majestic-top10k.txt` | Первые 10 000 доменов Majestic Million. Только для тестов, в расширение не входит. Top 10,000 of the Majestic Million. Tests only, not part of the extension. | https://majestic.com/reports/majestic-million | Creative Commons Attribution 3.0 Unported |
| `tests/fixtures/psl-official-tests.txt` | Официальный набор проверок списка суффиксов. Official PSL test vectors. | https://github.com/publicsuffix/list | CC0 1.0 (public domain) |

Тексты лицензий / License texts:

- MPL 2.0 — https://mozilla.org/MPL/2.0/
- CC BY 3.0 — https://creativecommons.org/licenses/by/3.0/
- MIT (Phishing.Database) — https://github.com/Phishing-Database/Phishing.Database/blob/master/LICENSE
- DBAD 1.2 (MetaMask) — https://github.com/MetaMask/eth-phishing-detect/blob/main/LICENSE
- CC0 1.0 — https://creativecommons.org/publicdomain/zero/1.0/
- Unlicense — https://unlicense.org/
- GNU GPL v3 — `licenses/GPL-3.0.txt`

## Как выбирались списки подделок / How the phishing lists were chosen

Проверено 30 ноября 2026 года. Условие: лицензия разрешает включать данные в
MIT-проект и распространять дальше, без «только некоммерческое» и без ключей.

| Список | Лицензия | Обновляется | Адресов про наши сайты | Решение |
|---|---|---|---|---|
| Phishing.Database | MIT | остановился 2 октября 2026 | Telegram 298, Discord 352, Steam 115, TON и Fragment 5 | берём: основной по Telegram; оживёт — сборка подхватит сама |
| MetaMask eth-phishing-detect | DBAD 1.2 | несколько раз в час | Telegram 14, Discord 6, TON и Fragment 7 | берём: единственный живой список с подходящей лицензией, где есть кошельки |
| phishunt.io | CC0 | каждый час | Steam 3 | берём: живой и чистый по лицензии, но почти не про наши сайты |
| Dogino/Discord-Phishing-URLs | Unlicense | заморожен с октября 2024 | Discord 3956, Steam 3033 | берём как запас 2024 года: совпадение даёт вопрос, а не красный |
| ScamSniffer scam-database | GPL-3.0, без дополнительных условий; данные собственные | ежедневно, с задержкой в 7 дней; просит скачивать не чаще раза в сутки | Telegram 124, Discord 239, Steam 93, TON и Fragment 176 | берём отдельным файлом под GPL-3.0, в расширение не кладём |
| hagezi dns-blocklists (TIF) | GPL-3.0, но с оговоркой | 2–3 раза в день | Telegram 689, Discord 243, Steam 156 | не берём: сам проект пишет, что лицензия «не даёт прав на исходные чужие данные», а у части его источников лицензию определить нельзя — раздавать дальше не «явно разрешено» |
| phish.sinking.yachts | не указана | постоянно | Discord 3317, Steam 3175 | не берём: нет лицензии |
| Discord-AntiScam/scam-links, BuildBot42 | не указана | почти не обновляются | Discord около 3000 | не берём: нет лицензии |
| nikolaischunk/discord-phishing-links | MIT | заморожен с августа 2023 | Discord 3452, Steam 2270 | не берём: собран из sinking.yachts, у которого лицензии нет |
| OpenPhish | только некоммерческое, передача запрещена | каждые 12 часов | 0 | не берём |
| PhishTank, phishing.army, CERT Polska | лицензия на данные не указана или отсылает к чужим | постоянно | единицы | не берём |
| Ultimate Hosts Blacklist | MIT, но это сборник чужих списков с их собственными условиями | ежедневно | почти то же, что Phishing.Database | не берём |

Вывод: живого открытого списка, который хорошо покрывал бы Telegram, сейчас
нет; по Fragment и TON лучший — ScamSniffer. Основная защита — правила
сравнения адресов; списки их только дополняют.

### Почему данные под GPL — отдельным файлом

Код расширения — под MIT, и менять это мы не хотим. Поэтому:

- данные ScamSniffer не лежат ни в расширении, ни в основной ветке;
- сборка делает из них отдельный файл `blocklist-gpl.txt` в ветке `blocklist`.
  Это «изменённая версия» в смысле GPL-3.0 (раздел 5): в начале файла сказано,
  что он изменён, когда и как, что он под GPL-3.0 и без гарантий; рядом лежит
  полный текст лицензии. Исходным видом для списка имён служит сам список;
- расширение скачивает файл и читает его как данные. По разъяснениям FSF
  программа, которая читает данные, от этого не становится производной
  работой (GPL FAQ: MereAggregation, IfInterpreterIsGPL).

Это наше прочтение текстов лицензий, а не заключение юриста.

In short (checked 2026-11-30): no live, permissively licensed feed covers
Telegram, Fragment and TON well. Phishing.Database (MIT) stalled on 2026-10-02;
MetaMask (DBAD) and phishunt.io (CC0) are live but thin for these brands;
Dogino (Unlicense) is a frozen 2024 snapshot with good Discord/Steam coverage;
it is bundled as a reserve whose matches only produce a question. ScamSniffer
(GPL-3.0, first-party data, no extra terms) is used as a separate GPL-3.0 file
on the `blocklist` branch, never bundled with the MIT code. hagezi TIF is not
used: the project itself says its GPL grant "doesn't hand you any rights in
the upstream data itself". Unlicensed feeds are not used. The comparison rules
remain the main protection.

Что не используется и почему: список Tranco — у него нет собственной ясной
лицензии, а в его составе есть данные под CC BY-NC.

Not used, and why: the Tranco list — it has no clear licence of its own and
includes data under CC BY-NC.

Средства разработки (в расширение не входят): Playwright, Apache License 2.0; для проверки в Firefox — geckodriver, MPL 2.0 (скачивается отдельно, в репозитории его нет).

Development tools (not part of the extension): Playwright, Apache License 2.0.
