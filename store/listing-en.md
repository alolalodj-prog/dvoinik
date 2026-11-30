# Store listing — English

Text for the listing fields. Copy each block as is, without the headings.

## Name

```
Dvoinik — look-alike site protection
```

The same name is set in the extension itself. It contains no third-party names.

## Short description (up to 132 characters)

It is set in the extension (`manifest.json`); the Chrome and Edge stores take it from there. For Firefox Add-ons paste it into the Summary field:

```
Stops sites that pretend to be Telegram, Fragment, Steam or Discord. Compares the address only and never sends it anywhere.
```

## Full description

```
Dvoinik stops look-alike sites. When you open a page that pretends to be a well-known site in order to steal an account, the extension keeps it from opening and shows how its address differs from the real one.

WHAT IT DOES
• A real site from the list: the icon turns green.
• An obvious fake: the extension replaces the page with its own warning page. It shows what the site pretends to be, its address with the differences highlighted, and the real address. You can close the tab, open the real site, or stay anyway.
• A doubtful site: a calm question instead of the page, once per site: “Looks like …, but the address differs”. You can open the real site or continue.
• Any other site: nothing.

WHAT IS PROTECTED
Telegram, Fragment, TON wallets, Steam and Discord. The full list of genuine addresses is on the extension's settings page and in the source code.

WHAT IT PROTECTS FROM
Sites whose address imitates a known one:
• one or two letters changed, or letters replaced with look-alike characters, including ones from another alphabet;
• a word such as “login” or “gift” attached to the real name;
• the real address hidden at the start of someone else's, or placed before an @ sign;
• the address is on open lists of known scam sites.

WHAT IT DOES NOT PROTECT FROM
• It does not work on phones.
• It may miss a new fake whose address does not contain the name of a protected site.
• It does not look at page content: it will not notice a fake sign-in form on an unrelated address.
• It does not protect from scams inside the real sites: a scam channel, a bot, a message from “support”.
It is an extra check, not a replacement for attention and two-step verification.

WHAT THE EXTENSION SEES AND DOES NOT SEE
• It sees only the address of the page you navigate to. It does not read page content.
• The comparison runs inside the browser. The addresses you open are not sent anywhere and not logged.
• Every six hours it downloads two files with lists of known fakes from GitHub: the same files for everyone, with nothing about you. This can be turned off in the settings, and then the extension makes no network requests at all.
• No analytics, no ads, no remote code.

Source code: https://github.com/alolalodj-prog/dvoinik
Privacy policy: https://github.com/alolalodj-prog/dvoinik/blob/main/PRIVACY.md

Dvoinik is an independent project. It is not affiliated with, or endorsed by, the companies whose sites it protects. Their names are mentioned only to explain which sites' fakes the extension protects from.
```

## Category

- Chrome Web Store: Privacy & Security.
- Firefox Add-ons: Privacy & Security.
- Microsoft Edge Add-ons: Privacy & Security if offered, otherwise Productivity.

## Search terms (Edge: at most 7, each up to 30 characters)

```
phishing
anti-phishing
fake sites
look-alike domains
account protection
address check
security
```

## Screenshots

`store/screenshots/en/` — four 1280×800 files: warning, question, popup, settings. Small tile: `store/promo/small-tile-440x280-en.jpg`. Icons: `store/icons/`.
