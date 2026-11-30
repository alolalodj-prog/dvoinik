# Анкета приватности: что отвечать

Ответы для вкладки «Privacy practices» в Chrome Web Store и похожих полей в
Firefox Add-ons и Microsoft Edge Add-ons. Анкеты заполняются на английском,
поэтому ответы даны на английском, а рядом — что это значит по-русски.

Всё ниже — правда про расширение в том виде, в каком оно лежит в
репозитории. Если расширение изменится (новое разрешение, новый запрос в
сеть), ответы нужно будет поправить.

## Единственное назначение (Single purpose)

```
Dvoinik warns the user when the address of the site they are opening imitates the address of Telegram, Fragment, a TON wallet, Steam or Discord. It compares the address of each navigation with a built-in list of genuine addresses and shows a warning page or a question instead of the look-alike site.
```

По-русски: предупреждать, когда адрес открываемого сайта подделан под Telegram, Fragment, кошельки TON, Steam или Discord.

## Зачем каждое разрешение (Permission justification)

**webNavigation**

```
Needed to learn the address of the page the user is navigating to, so that it can be compared with the list of genuine addresses before the page is shown. This is the core function of the extension. The address is compared locally and is never stored or transmitted. No narrower permission provides the address of a top-level navigation without access to page content.
```

По-русски: чтобы узнать адрес страницы, на которую человек переходит, и сравнить его со списком настоящих. Адрес не хранится и не передаётся.

**storage**

```
Stores, on the user's device only: the list of sites the user chose to continue to (so the extension does not ask again), the user's settings, and the downloaded lists of known look-alike domains. Nothing in storage is transmitted anywhere.
```

По-русски: хранить в браузере доверенные сайты, настройки и скачанные списки подделок.

**alarms**

```
Schedules a check for updated lists of known look-alike domains once every six hours. If the user turns list updates off in the settings, no alarm is set.
```

По-русски: будильник «раз в шесть часов проверить обновление списков».

**Host permissions** — не запрашиваются. Если анкета спрашивает про них, оставьте поле пустым или напишите:

```
The extension requests no host permissions and has no content scripts. It cannot read or change page content.
```

## Удалённый код (Remote code)

Ответ: **No, I am not using remote code** («Нет, удалённый код не использую»).

Если попросят пояснить:

```
All code is inside the package. The extension downloads two plain-text files with lists of domain names from https://raw.githubusercontent.com/alolalodj-prog/dvoinik/blocklist/ (blocklist.txt and blocklist-gpl.txt). They are data only: each line is validated as a host name, the file is rejected entirely if any line is not a host name, and the content is used solely for lookups. Nothing downloaded is ever executed or interpreted as code or as rules.
```

По-русски: весь код внутри пакета; скачиваются только два текстовых файла со списками имён сайтов, это данные, они не выполняются.

## Какие данные обрабатываются (Data usage)

Отметьте **одну** категорию:

- **Web history** («История посещений») — да. Расширение видит адрес страницы, на которую человек переходит. Магазин считает это обработкой данных, даже когда всё происходит на устройстве и никуда не отправляется.

Остальные категории **не отмечайте**: personally identifiable information, health information, financial and payment information, authentication information, personal communications, location, user activity, website content. Расширение не читает содержимое страниц, не видит нажатий, паролей, переписки и местоположения.

Если есть поле для пояснения:

```
The extension reads the address (URL) of each top-level navigation in order to compare it, on the device, with a list of genuine addresses and lists of known look-alike domains. The address is not stored, not logged and not sent anywhere. The only things kept in local storage are the domains the user explicitly chose to continue to, and settings.
```

## Три подтверждения (Certifications)

Отметьте все три — они верны:

- I do not sell or transfer user data to third parties, outside of the approved use cases. — Данные никому не продаются и не передаются.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose. — Данные не используются ни для чего, кроме назначения расширения.
- I do not use or transfer user data to determine creditworthiness or for lending purposes. — Данные не используются для оценки кредитоспособности.

## Зачем запрос к raw.githubusercontent.com

Если спросят в анкете, в заметках для проверяющих или в переписке:

```
Every six hours the extension downloads two plain-text files with lists of known look-alike domains from https://raw.githubusercontent.com/alolalodj-prog/dvoinik/blocklist/ . The request is the same for every user: no cookies (credentials: "omit"), no referrer, no query parameters and no user data. The files are built by a public GitHub Actions workflow in the extension's open-source repository. The user can turn the updates off in the settings; the extension then makes no network requests at all. The addresses of the sites the user visits are never sent anywhere: all comparison happens locally.
```

По-русски: раз в шесть часов скачиваются два файла со списками подделок; запрос одинаковый для всех, без cookie и сведений о человеке; выключается в настройках.

## Политика приватности (Privacy policy URL)

```
https://github.com/alolalodj-prog/dvoinik/blob/main/PRIVACY.md
```

## Заметки для проверяющих (Notes for reviewers / Notes for certification)

```
How to test without visiting any real site:
1. Type http://telegram-login.example/ into the address bar. The extension shows a full-page warning ("This is not the real Telegram site"). The .example zone is reserved and no such site exists.
2. Type http://discord.example/ . The extension shows a question page ("Looks like Discord, but the address differs").
3. Open https://telegram.org/ . The toolbar icon turns green; the popup says the site is genuine.
4. Any other site: the extension does nothing.

The extension has no content scripts and no host permissions. It reads only the URL of top-level navigations (webNavigation) and compares it locally. The source code is not minified or bundled; the package is the same as the "extension" folder of https://github.com/alolalodj-prog/dvoinik . The only network request is the download of two plain-text domain lists from raw.githubusercontent.com (see extension/updater.js); it can be turned off on the options page.

The names Telegram, Fragment, Steam and Discord appear in the description and UI as plain text only, to tell the user which sites' look-alikes the extension detects. No logos or brand artwork are used. The extension is not affiliated with these companies and says so in the listing.
```

## Firefox: сбор данных

В `manifest.json` стоит `data_collection_permissions: none` — «расширение не собирает и не передаёт данные». Это соответствует тому, что оно делает: наружу уходит только запрос за общедоступным файлом, без сведений о человеке. В анкете Firefox Add-ons на вопрос о сборе данных ответ — «нет»; в описании прямо сказано про скачивание списков с GitHub и выключатель.
