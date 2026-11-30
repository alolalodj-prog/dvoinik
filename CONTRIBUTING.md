# Как добавить сайт в список

*English version below.*

Весь список — один файл: [`extension/data/sites.json`](extension/data/sites.json).
Программировать не нужно.

## Что написать

```json
{
  "id": "example",
  "name": "Example",
  "main": "https://example.com/",
  "domains": ["example.com"],
  "related": ["example-cdn.net"],
  "names": ["examplebank"],
  "weak_names": ["example"],
  "lures": ["bonus"],
  "sources": ["https://example.com/security — «наши официальные адреса: …»"]
}
```

| Поле | Что значит |
|---|---|
| `id` | Короткое имя латиницей, для внутреннего пользования. |
| `name` | Как сайт называется для человека. |
| `main` | Куда ведёт кнопка «Открыть настоящий сайт». Только `https`. |
| `domains` | Настоящие адреса, где люди входят в аккаунт. На них значок зелёный. Поддомены включаются сами. |
| `related` | Служебные адреса той же компании (картинки, файлы, статус). На них расширение молчит. |
| `names` | Имена, по которым узнаётся подделка. Должны быть редкими: не обычное слово. Для них ищутся опечатки и подмена знаков. |
| `weak_names` | Имена, которые одновременно обычные слова (steam, fragment). Опечатки для них не ищутся, срабатывают только вместе со словами-приманками или при подмене знаков. |
| `lures` | Слова, которые мошенники приклеивают именно к этому сайту (nitro для Discord). |
| `sources` | **Обязательно.** Ссылки на страницы самой компании, где этот адрес назван или куда с них ведёт ссылка. |

## Правила

1. Каждый адрес подтверждается страницей самой компании. Википедия, блоги и «я помню» не годятся.
2. Если сомневаетесь, слабое имя или сильное, — пишите в `weak_names`. Пропустить подделку плохо, закрыть честный сайт хуже.
3. Запустите проверку: `npm test`. Она прогонит первые 10 000 популярных сайтов мира и набор честных сайтов с похожими именами. Ни один не должен получить пометку.
4. Добавьте в `tests/fixtures/fakes.json` несколько выдуманных подделок под новый сайт, а в `tests/fixtures/legit-lookalikes.txt` — известные честные сайты с похожим именем.
5. Если честный сайт всё же получает пометку, добавьте его в `not_fake` (адрес целиком) или слово в `not_typos`.

Настоящие мошеннические сайты для проверки открывать не нужно и нельзя: тесты работают с выдуманными именами.

---

# How to add a site

The whole list is one file: [`extension/data/sites.json`](extension/data/sites.json). No programming needed.

| Field | Meaning |
|---|---|
| `id` | Short internal name, Latin letters. |
| `name` | Human-readable name. |
| `main` | Where the “Open the real site” button leads. `https` only. |
| `domains` | Real addresses where people sign in. They get the green mark. Subdomains are included automatically. |
| `related` | Service addresses of the same company (images, files, status). The extension stays silent there. |
| `names` | Names a fake is recognised by. Must be distinctive, not an ordinary word. Typos and look-alike characters are searched for these. |
| `weak_names` | Names that are also ordinary words (steam, fragment). No typo search; they only trigger together with lure words or with look-alike characters. |
| `lures` | Words scammers attach to this particular site (nitro for Discord). |
| `sources` | **Required.** Links to the company's own pages that name the address or link to it. |

Rules:

1. Every address must be confirmed by the company's own page. Wikipedia, blogs and memory do not count.
2. When unsure whether a name is weak or strong, use `weak_names`. Missing a fake is bad; closing an honest site is worse.
3. Run `npm test`. It checks the world's top 10,000 sites and a set of honest look-alikes. None may be flagged.
4. Add a few invented fakes for the new site to `tests/fixtures/fakes.json`, and known honest similar names to `tests/fixtures/legit-lookalikes.txt`.
5. If an honest site still gets flagged, add it to `not_fake` (full address) or the word to `not_typos`.

Never open real scam sites to test: the tests use invented names only.
