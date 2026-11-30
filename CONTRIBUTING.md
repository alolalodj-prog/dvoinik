# Как добавить сайт в список

*English version below.*

Весь список — один файл: [`extension/data/sites.json`](extension/data/sites.json).
Программировать не нужно.

## Что написать

```json
{
  "id": "example",
  "name": "Example",
  "type": "other",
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
| `name` | Как сайт называется для человека. Латиницей, без русских слов: название показывается и в английской версии. |
| `type` | Тип сайта: от него зависит совет на предупреждении. `telegram` — «не вводите номер телефона, код и пароль»; `fragment` — «не входите через Telegram и не подключайте кошелёк»; `wallet` — «не вводите секретные слова от кошелька»; `steam` — про логин, пароль и Steam Guard; `discord` — про почту, пароль и QR-код; `other` — «не вводите пароли, коды из сообщений и данные карты». Для нового сайта берите `other` или самый близкий. |
| `domains` | Настоящие адреса, где люди входят в аккаунт. На них значок зелёный. Поддомены включаются сами. Кнопка «Открыть настоящий сайт» ведёт на `https://` + адрес из этого списка, поэтому каждый должен открываться сам по себе. |
| `related` | Служебные адреса той же компании (картинки, файлы, статус). На них расширение молчит. |
| `names` | Имена, по которым узнаётся подделка. Должны быть редкими: не обычное слово. Для них ищутся опечатки и подмена знаков. |
| `phrases` | Те из `names`, что сложены из обычных слов (keeper wallet, ton hub, steam powered). Для них запись через дефис и то же имя в другой зоне — вопрос, а не красный. |
| `weak_names` | Имена, которые одновременно обычные слова (steam, fragment). Опечатки для них не ищутся, срабатывают только вместе со словами-приманками или при подмене знаков. |
| `lures` | Слова, которые мошенники приклеивают именно к этому сайту (nitro, hypesquad для Discord). Имя + такое слово — сразу красный, поэтому сюда идут только слова, которыми честные сайты рядом с этим именем не пользуются. Общие слова (gift, join, download) лежат в `extension/data/lures.json`. |
| `sources` | **Обязательно.** Ссылки на страницы самой компании, где этот адрес назван или куда с них ведёт ссылка. |

## Правила

1. Каждый адрес подтверждается страницей самой компании. Википедия, блоги и «я помню» не годятся.
2. Если сомневаетесь, слабое имя или сильное, — пишите в `weak_names`. Пропустить подделку плохо, закрыть честный сайт хуже.
3. Запустите проверку: `npm test`. Она прогонит первые 10 000 популярных сайтов мира и набор честных сайтов с похожими именами. Ни один не должен получить пометку.
4. Добавьте в `tests/fixtures/fakes.json` несколько выдуманных подделок под новый сайт, а в `tests/fixtures/legit-lookalikes.txt` — известные честные сайты с похожим именем.
5. Если честный сайт всё же получает пометку, добавьте его в `not_fake` (адрес целиком, с пояснением, что это за сайт) или слово в `not_typos`.
6. Новое слово-приманка или новое правило проходит, только если на миллионе Majestic не появилось ни одного красного, кроме записанных в `tests/fixtures/known-fakes-in-popular.txt`: `node tools/scan-list.mjs majestic_million.csv --csv-column 2 --known tests/fixtures/known-fakes-in-popular.txt`. В этот файл адрес попадает только с одной строкой, почему это подделка.

Настоящие мошеннические сайты для проверки открывать не нужно и нельзя: тесты работают с выдуманными именами.

---

# How to add a site

The whole list is one file: [`extension/data/sites.json`](extension/data/sites.json). No programming needed.

| Field | Meaning |
|---|---|
| `id` | Short internal name, Latin letters. |
| `name` | Human-readable name, in Latin script: it is shown in the English version too. |
| `type` | Site type; it selects the advice shown on the warning. `telegram` — phone number, login code, password; `fragment` — do not log in with Telegram or connect a wallet; `wallet` — secret words; `steam` — login, password, Steam Guard; `discord` — email, password, QR code; `other` — passwords, codes from messages, card details. For a new site use `other` or the closest one. |
| `domains` | Real addresses where people sign in. They get the green mark. Subdomains are included automatically. The “Open the real site” button goes to `https://` + an address from this list, so each must open on its own. |
| `related` | Service addresses of the same company (images, files, status). The extension stays silent there. |
| `names` | Names a fake is recognised by. Must be distinctive, not an ordinary word. Typos and look-alike characters are searched for these. |
| `phrases` | Those of `names` that are made of ordinary words (keeper wallet, ton hub, steam powered). For them a hyphenated spelling or the same name in another zone is a question, not red. |
| `weak_names` | Names that are also ordinary words (steam, fragment). No typo search; they only trigger together with lure words or with look-alike characters. |
| `lures` | Words scammers attach to this particular site (nitro, hypesquad for Discord). Name + such a word is red straight away, so only list words honest sites do not use next to this name. General words (gift, join, download) live in `extension/data/lures.json`. |
| `sources` | **Required.** Links to the company's own pages that name the address or link to it. |

Rules:

1. Every address must be confirmed by the company's own page. Wikipedia, blogs and memory do not count.
2. When unsure whether a name is weak or strong, use `weak_names`. Missing a fake is bad; closing an honest site is worse.
3. Run `npm test`. It checks the world's top 10,000 sites and a set of honest look-alikes. None may be flagged.
4. Add a few invented fakes for the new site to `tests/fixtures/fakes.json`, and known honest similar names to `tests/fixtures/legit-lookalikes.txt`.
5. If an honest site still gets flagged, add it to `not_fake` (full address, with a note on what the site is) or the word to `not_typos`.
6. A new lure word or rule is accepted only if it produces no red verdicts on the Majestic Million other than those recorded in `tests/fixtures/known-fakes-in-popular.txt`: `node tools/scan-list.mjs majestic_million.csv --csv-column 2 --known tests/fixtures/known-fakes-in-popular.txt`. An address goes into that file only with one line saying why it is a fake.

Never open real scam sites to test: the tests use invented names only.
