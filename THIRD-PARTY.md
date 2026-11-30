# Чужие данные в проекте / Third-party data

Код проекта — под лицензией MIT (см. `LICENSE`). Ниже — данные других авторов,
которые лежат в репозитории, и условия, на которых они используются.

The project code is MIT-licensed (see `LICENSE`). Below is third-party data
shipped in this repository and the terms it is used under.

| Файл / File | Что это / What | Источник / Source | Лицензия / License |
|---|---|---|---|
| `extension/data/public_suffix_list.dat` | Список публичных суффиксов, без изменений. Public Suffix List, unmodified. | https://publicsuffix.org/list/ | Mozilla Public License 2.0 |
| `extension/data/blocklist.txt` | Выборка адресов, похожих на защищаемые сайты. A subset of entries that resemble the protected sites. | https://github.com/Phishing-Database/Phishing.Database (`phishing-domains-ACTIVE.txt`) | MIT. Copyright (c) 2018-2025 Mitchell Krog, Nissar Chababy, Phishing.Database Contributors |
| `tests/fixtures/majestic-top10k.txt` | Первые 10 000 доменов Majestic Million. Только для тестов, в расширение не входит. Top 10,000 of the Majestic Million. Tests only, not part of the extension. | https://majestic.com/reports/majestic-million | Creative Commons Attribution 3.0 Unported |
| `tests/fixtures/psl-official-tests.txt` | Официальный набор проверок списка суффиксов. Official PSL test vectors. | https://github.com/publicsuffix/list | CC0 1.0 (public domain) |

Тексты лицензий / License texts:

- MPL 2.0 — https://mozilla.org/MPL/2.0/
- CC BY 3.0 — https://creativecommons.org/licenses/by/3.0/
- MIT (Phishing.Database) — https://github.com/Phishing-Database/Phishing.Database/blob/master/LICENSE

Что не используется и почему: список Tranco — у него нет собственной ясной
лицензии, а в его составе есть данные под CC BY-NC.

Not used, and why: the Tranco list — it has no clear licence of its own and
includes data under CC BY-NC.

Средства разработки (в расширение не входят): Playwright, Apache License 2.0.

Development tools (not part of the extension): Playwright, Apache License 2.0.
