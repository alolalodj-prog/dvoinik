# Dvoinik

*[Русская версия](README.md)*

A browser extension that stops look-alike sites. Someone opens a page that pretends
to be Telegram, Fragment, Steam or Discord in order to steal an account — Dvoinik
(“the double”) keeps it from opening and shows how its address differs from the real one.

Everything is computed inside the browser. The extension looks at the address only,
does not read pages and sends nothing anywhere.

![Warning page](design/warning-a-en-combo.png)

## What it does

| Site | What Dvoinik does |
|---|---|
| Real, on the list | The icon turns green: “This is the real Telegram site”. |
| Fake | A warning replaces the page: what the site pretends to be, its address with the differences highlighted, the real address. Buttons: “Close tab”, “Open the real site” and a low-key “Stay anyway”. |
| Doubtful | The page opens. A yellow mark on the icon, an explanation in the popup. |
| Anything else | Nothing. |

You can mark any site as trusted, and Dvoinik will leave it alone. The trusted list
is kept in your browser only.

## What is protected

Telegram, Fragment, TON, Walt (the wallet in Telegram), Keeper (formerly Tonkeeper),
My Wallet (formerly MyTonWallet), Gram Wallet, Tonhub, Steam, Discord.

The real addresses are in [`extension/data/sites.json`](extension/data/sites.json).
Each one is confirmed by the company's own page; the links are in the same file.

## What it protects from, and what it does not

It protects from sites whose **address** imitates a known one:

- one or two letters changed: `telegrm.org`, `dicsord.com`;
- letters replaced with look-alikes: `disc0rd.com`, `stearncommunity.com` (rn for m), Cyrillic letters for Latin ones, `xn--…` addresses;
- a word glued to the real name: `telegram-login.com`, `discord-nitro.shop`;
- the real address hidden at the start of someone else's: `fragment.com.something.xyz`;
- the site is on a public list of known scams.

**It does not:**

- **Work on phones.** Only desktop browsers support extensions.
- **Catch every new trick.** An address that does not contain a protected name (say, `secure-messenger-auth.com`) is an ordinary site to Dvoinik. It will also let through `name-randomword.com` unless that address is already on the known-scam list, because honest sites are named that way too.
- **Look at page content.** If a page on an unrelated address looks like a Telegram login form, Dvoinik will not notice.
- **Protect from scams inside real sites**: a scam channel on `t.me`, a bot, a message from “support”. The green icon only means the address is real.
- **Keep up with the newest fakes.** The known-scam list is updated with the extension, not hourly.
- In the first fraction of a second a fake page may start loading before the warning replaces it.

Dvoinik is an extra check, not a substitute for attention and two-step verification.

## Install

From source, in Chrome, Yandex Browser, Edge, Brave:

1. Download the repository.
2. Open `chrome://extensions`.
3. Turn on “Developer mode”.
4. Click “Load unpacked” and choose the `extension` folder.

There is no build step: the `extension` folder is the extension.

A risk-free check: type `http://telegram-login.example/` into the address bar and
the warning appears; `http://discord.example/` gives the yellow mark on the icon.
The `.example` zone is reserved, no such sites exist.

Firefox: `about:debugging` → “This Firefox” → “Load Temporary Add-on” →
`extension/manifest.json`. The manifest passes `web-ext lint`, but the extension
has not yet been tried in Firefox itself.

## Permissions

Two permissions, and no access to site content at all.

| Permission | In plain words |
|---|---|
| `webNavigation` | To learn the address of the page you are navigating to. Without it there is nothing to compare. The browser describes this at install time as “Read your browsing history” — there is no narrower permission for seeing an address. Dvoinik neither reads nor stores history. |
| `storage` | To keep, in your browser, the list of sites you marked as trusted yourself. |

Not requested: page access (`host_permissions`, content scripts), tabs, cookies,
downloads, network. The code contains no internet requests — a test enforces that.

## Privacy

- Addresses are sent nowhere: comparison happens inside the browser.
- No analytics, no identifiers, no remote code.
- Nothing about visited sites is saved. The only thing written to disk is the trusted list, and only when you press “I trust this site”. “Stay anyway” is remembered in memory until the browser closes.
- Lists are updated with the extension itself, so an update cannot reveal which sites you open.

## How the comparison works

1. The site name is taken from the address. `xn--…` labels are decoded.
2. The [Public Suffix List](https://publicsuffix.org/) tells which part of the name is the site and which is the zone (`.com`, `.co.uk`, `.pages.dev`).
3. If the site is on the real list — green icon, done.
4. Otherwise the name is compared with the real ones:

| Rule | Example | Verdict |
|---|---|---|
| Real address inside someone else's | `fragment.com.gift.xyz`, `steamcommunity.com-profile.ru` | red |
| Look-alike characters | `disc0rd.com`, `tеlegram.org` with a Cyrillic “е” | red |
| Letters swapped or dropped, same zone | `telegrm.org`, `dicsord.com` | red |
| One letter replaced or added | `telegrem.top` | yellow |
| Name + a sign-in word | `telegram-login.com`, `steam-verify.net` | red |
| Name + a gift or money word | `telegram-premium.shop` | yellow |
| Same name, different zone | `discord.top` | yellow |
| Protected name as a subdomain of another site | `telegram.example.com` | nothing |
| Name + an unrelated word | `telegram-channels.com` | nothing |

Red is reserved for matches that are almost certainly deliberate. Everything else is yellow or nothing.

5. Separately, the address is looked up in an extract of the public [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database) list.

The comparison code lives in [`extension/core/`](extension/core/) and does not depend on the browser.

## False positives

An extension that closes a normal site gets uninstalled. So the tests require:

- the top 10,000 sites of the [Majestic Million](https://majestic.com/reports/majestic-million) — not a single mark;
- 106 honest sites with similar names (steamdb.info, streamable.com, tgstat.ru, telegraph.co.uk, discords.com…) — not a single mark;
- over the full Majestic Million: 0 red, 22 yellow.

If Dvoinik flagged an honest site, that is a bug — [please report it](../../issues).

## Tests

```
npm install
npx playwright install chromium
npm test            # address comparison
npm run test:e2e    # the extension in a real browser
```

Browser tests use invented names pointed at `127.0.0.1`, where a blank page answers.
Real scam sites are never opened.

## Data sources

| What | From | Licence |
|---|---|---|
| Public Suffix List | [publicsuffix.org](https://publicsuffix.org/) | MPL 2.0 |
| Known fakes | [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database) | MIT |
| Popular sites (tests only) | [Majestic Million](https://majestic.com/reports/majestic-million) | CC BY 3.0 |

Details in [`THIRD-PARTY.md`](THIRD-PARTY.md).

## Contributing

Adding a site takes no programming: see [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Licence

[MIT](LICENSE).

The project is not affiliated with Telegram, Fragment, TON, Valve, Discord or the
wallet makers. Their names are used only to say what is being protected.
