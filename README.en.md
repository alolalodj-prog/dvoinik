# Dvoinik

*[Русская версия](README.md)*

A browser extension that stops look-alike sites. Someone opens a page that pretends
to be Telegram, Fragment, Steam or Discord in order to steal an account — Dvoinik
(“the double”) keeps it from opening and shows how its address differs from the real one.

Everything is computed inside the browser. The extension looks at the address only,
does not read pages and never sends the addresses you open anywhere.

![Warning page](design/warning-en.png)

## What it does

| Site | What Dvoinik does |
|---|---|
| Real, on the list | The icon turns green: “This is the real Telegram site”. |
| Fake | A warning replaces the page: what the site pretends to be, its address with the differences highlighted, the real address. Buttons: “Close tab”, “Open the real site” and a low-key “Stay anyway”. |
| Doubtful | A calm question, once per site: “Looks like Discord, but the address differs”, both addresses and two equal buttons — “Open the real Discord” and “Continue to this site”. |
| Anything else | Nothing. |

![Question about a doubtful site](design/question-en.png)

After “Continue” Dvoinik no longer asks about that site. The site appears among
trusted sites in the settings, where you can remove it. The list is kept in your
browser only. Questions can be turned off in the settings; a yellow mark on the
icon remains.

Turning off the **red** warning for good takes two steps: first “Stay anyway”,
then a low-key link in the extension popup and a confirmation that shows both
addresses again. It is deliberately not a single button: otherwise a scammer
would only need to write “click the icon and choose ‘I trust this site’”.

## What is protected

Telegram, Fragment, TON, Walt (formerly Wallet in Telegram), Keeper (formerly Tonkeeper),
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
- **Keep up with the newest fakes.** Fakes live for hours or days. The list of known fakes is currently updated only together with the extension; automatic updating is prepared but switched off (see below). Even with it, no live open list knows fakes of Telegram, Fragment and the wallets well — the rules do most of the work.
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
the warning appears; `http://discord.example/` gives the question.
The `.example` zone is reserved, no such sites exist.

Firefox: `about:debugging` → “This Firefox” → “Load Temporary Add-on” →
`extension/manifest.json`. The extension was checked in Firefox 161: fake,
question, “Stay anyway”, the @ form, settings (`tests/firefox/smoke.mjs`;
needs Firefox itself and geckodriver).

## Permissions

Three permissions, and no access to site content at all. They add no install-time warnings beyond the one described below.

| Permission | In plain words |
|---|---|
| `webNavigation` | To learn the address of the page you are navigating to. Without it there is nothing to compare. The browser describes this at install time as “Read your browsing history” — there is no narrower permission for seeing an address. Dvoinik neither reads nor stores history. |
| `storage` | To keep, in your browser, the list of sites where you chose “Continue”, the settings and the downloaded list of fakes. |
| `alarms` | A timer: “check for a list update every six hours”. While updating is off, no timer is set. |

Not requested: access to pages or sites (`host_permissions`, content scripts),
tabs, cookies, downloads. The code contains exactly one internet request — for
the list of fakes, to a single address, and it is switched off. A test enforces that.

## Privacy

- Addresses are sent nowhere: comparison happens inside the browser.
- No analytics, no identifiers, no remote code.
- Nothing about visited sites is saved. The only things written to disk are the trusted list — when you press “Continue to this site” or turn a warning off yourself — and the “do not ask” setting. “Stay anyway” is remembered in memory until the browser closes.
- Right now the extension makes no network requests at all: the list address in [`extension/config.js`](extension/config.js) is empty.
- Once updating is enabled, the extension will download one list file every six hours — the same file for everyone, with no cookies, no parameters and nothing about you. The server sees only what any server sees: your IP address and that a browser made the request. It cannot learn which sites you open: comparison still happens in the browser.
- Updating can be turned off in the settings; the extension then makes no network requests at all.

## How the comparison works

1. The site name is taken from the address. `xn--…` labels are decoded.
2. The [Public Suffix List](https://publicsuffix.org/) tells which part of the name is the site and which is the zone (`.com`, `.co.uk`, `.pages.dev`).
3. If the site is on the real list — green icon, done.
4. Otherwise the name is compared with the real ones:

| Rule | Example | Verdict |
|---|---|---|
| Real address inside someone else's | `fragment.com.gift.xyz`, `steamcommunity.com-profile.ru` | red |
| Real address, or a fake of it, before an @ sign | `steamcommunity.com@something.ru`, `steamcommunity.com%2Ftrade@something.ru` | red |
| A bare word before an @ sign | `mytelegrambot@dev.azure.com` | nothing |
| Look-alike characters, with any word next to them | `disc0rd.com`, `tеlegram.org` with a Cyrillic “е”, `dіscord.com` with a Ukrainian “і”, `teiegram-x.com` | red |
| Name broken up with a hyphen | `steam-community.com`, `ton-keeper.com` | red |
| A name made of ordinary words, hyphenated or in another zone | `ton-hub.com`, `keeperwallet.app` | question |
| The same on a cheap zone or with a lure | `keeper-wallet.top`, `ton-hub-airdrop.com` | red |
| Letters swapped or dropped, same zone | `telegrm.org`, `dicsord.com` | red |
| One letter replaced or added | `telegrem.top` | question |
| Name + a sign-in word or the site's own lure | `telegram-login.com`, `discord-hypesquad.com` | red |
| Long name + anything | `steamcommunity-ticket.cfd`, `store-steampowered.com` | red |
| “steampowered” + an ordinary word, no lures | `steampoweredkids.com` | nothing |
| Name + a gift, group or download word | `telegram-premium.net`, `join-discord.com` | question |
| The same on a cheap zone or free hosting | `telegram-premium.shop` | red |
| Name + short junk after a hyphen | `telegram-e.pro`, `a-telegram.org` | question |
| Name + an unknown word on a cheap zone or free hosting | `telegramzone.pages.dev` | question |
| Same name, different zone | `discord.top` | question |
| Long name as a subdomain of another site | `steamcommunity.something.com` | red |
| Short name as a subdomain of another site | `telegram.example.com` | nothing |
| Name + an unknown word on an ordinary zone | `telegram-channels.com` | nothing |
| Name + a developer word | `telegram-bot.pages.dev`, `discordapi.com` | nothing |

Red is reserved for matches that are almost certainly deliberate. Everything else is a question or nothing.

Lure words live in [`extension/data/lures.json`](extension/data/lures.json), cheap zones and
free hosting in [`extension/data/zones.json`](extension/data/zones.json).

5. Separately, the address is looked up in an extract of open lists of known fakes (which lists and why: [`THIRD-PARTY.md`](THIRD-PARTY.md)).

The comparison code lives in [`extension/core/`](extension/core/) and does not depend on the browser.

## Updating the list of fakes

Prepared, but switched off. How it works:

- A scheduled build ([`.github/workflows/update-blocklist.yml`](.github/workflows/update-blocklist.yml)) assembles the list from open sources every six hours, runs the tests and puts the file on a separate `blocklist` branch.
- The extension downloads that file if an address is set in [`extension/config.js`](extension/config.js). While it is empty, the bundled list is used.
- What is downloaded is data only, never code. The file is checked strictly: at most 2 MB, every line a site name, a redirect or a non-text response is refused. One bad line rejects the whole file.
- Only addresses containing the name of a protected site are taken. Real sites, `not_fake` sites and your trusted sites cannot be blocked by the list.
- An empty, broken or half-shrunk file is not accepted: the previous list stays.
- The settings page has a switch and a line “List updated: …, entries: …”.

To enable: put the address into `BLOCKLIST_URL`. The `raw.githubusercontent.com`
server is already allowed in `manifest.json`; another server must be allowed there too.

## False positives

An extension that closes a normal site gets uninstalled. So the tests require:

- the top 10,000 sites of the [Majestic Million](https://majestic.com/reports/majestic-million) — not a single mark;
- 140 honest sites with similar names (steamdb.info, streamable.com, tgstat.ru, telegraph.co.uk, discords.com, steampoweredkids.com, steampay.com, keeper-wallet.app, python-telegram-bot.org…) — not a single mark;
- over the full Majestic Million: 28 questions and 1 red — `teiegramin.com`, recorded in the [file of verified exceptions](tests/fixtures/known-fakes-in-popular.txt). Red for any other address in the million counts as a bug.

All of these addresses were looked up in public sources (the sites themselves
were not opened): about half are fake “Chinese Telegram” download pages and
account shops, and nothing reliable is known about the rest. None turned out to
be honest, so none is exempted.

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
| Known fakes | [MetaMask eth-phishing-detect](https://github.com/MetaMask/eth-phishing-detect) | DBAD 1.2 |
| Known fakes | [phishunt.io](https://phishunt.io/) | CC0 1.0 |
| Known fakes | [Dogino/Discord-Phishing-URLs](https://github.com/Dogino/Discord-Phishing-URLs) | Unlicense |
| Popular sites (tests only) | [Majestic Million](https://majestic.com/reports/majestic-million) | CC BY 3.0 |

Details in [`THIRD-PARTY.md`](THIRD-PARTY.md).

## Contributing

Adding a site takes no programming: see [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Licence

[MIT](LICENSE).

The project is not affiliated with Telegram, Fragment, TON, Valve, Discord or the
wallet makers. Their names are used only to say what is being protected.
