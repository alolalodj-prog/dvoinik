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
- **The main live list has stalled.** Phishing.Database, the source of most entries in the live list, has not been updated since 2 October 2026. We keep it “red”: two months of silence is not two years, and its entries were verified as active. But no new fakes arrive from it until it resumes.
- **Phishing pages on big hosting platforms are not listed.** The build drops an address when its main site is in the top million (`something.weebly.com`, `something.zendesk.com`): safer for honest sites, but a few dozen known fakes are lost.
- **Keep up with the newest fakes.** Fakes live for hours or days, while the lists are refreshed every six hours and the best of them (ScamSniffer) is published with a seven-day delay. No good live open list of Telegram fakes exists today — the rules do most of the work.
- In the first fraction of a second a fake page may start loading before the warning replaces it.

Dvoinik is an extra check, not a substitute for attention and two-step verification.

## Install

From the archive, in Chrome, Yandex Browser, Edge, Brave (no git needed):

1. Download `dvoinik-extension-….zip` from the [releases page](https://github.com/alolalodj-prog/dvoinik/releases/latest) and unpack it into a folder you will keep.
2. Open `chrome://extensions`.
3. Turn on “Developer mode”.
4. Click “Load unpacked” and choose the unpacked `extension` folder.

From source it is the same, except you download the repository and choose its `extension` folder. There is no build step: that folder is the extension.

Dvoinik is not in the extension stores yet. An extension loaded from a folder does not update itself: get new versions from the releases page. The lists of fakes update on their own.

A risk-free check: type `http://telegram-login.example/` into the address bar and
the warning appears; `http://discord.example/` gives the question.
The `.example` zone is reserved, no such sites exist.

Firefox: `about:debugging` → “This Firefox” → “Load Temporary Add-on” →
`extension/manifest.json`. The extension was checked in Firefox 161: fake,
question, “Stay anyway”, the @ form, settings (`tests/firefox/smoke.mjs`;
needs Firefox itself and geckodriver). Firefox 140 or later is required.

## Permissions

Three permissions, and no access to site content at all. They add no install-time warnings beyond the one described below.

| Permission | In plain words |
|---|---|
| `webNavigation` | To learn the address of the page you are navigating to. Without it there is nothing to compare. The browser describes this at install time as “Read your browsing history” — there is no narrower permission for seeing an address. Dvoinik neither reads nor stores history. |
| `storage` | To keep, in your browser, the list of sites where you chose “Continue”, the settings and the downloaded list of fakes. |
| `alarms` | A timer: “check for list updates every six hours”. When updating is off, no timer is set. |

Not requested: access to pages or sites (`host_permissions`, content scripts),
tabs, cookies, downloads. The code has exactly one place that goes to the
internet — for the two list files, from one server. A test enforces that.

## Privacy

- Addresses are sent nowhere: comparison happens inside the browser.
- No analytics, no identifiers, no remote code.
- Nothing about visited sites is saved. The only things written to disk are the trusted list — when you press “Continue to this site” or turn a warning off yourself — and the “do not ask” setting. “Stay anyway” is remembered in memory until the browser closes.
- Every six hours the extension downloads two list files — the same files for everyone, from one server (`raw.githubusercontent.com`), with no cookies, no parameters and nothing about you. The server sees only what any server sees: your IP address and that a browser made the request. It cannot learn which sites you open: comparison happens in the browser.
- Updating can be turned off in the settings; the extension then makes no network requests at all.

The same in short: [`PRIVACY.md`](PRIVACY.md).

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

5. Separately, the address is looked up in lists of known fakes: live lists give red, the 2024 reserve gives a question (details below and in [`THIRD-PARTY.md`](THIRD-PARTY.md)).

The comparison code lives in [`extension/core/`](extension/core/) and does not depend on the browser.

## Lists of known fakes

There are three lists, and they carry different weight:

| List | From | Where it lives | A match gives |
|---|---|---|---|
| Live | Phishing.Database, MetaMask, phishunt.io | inside the extension and in the downloaded `blocklist.txt` | the red warning |
| Live, GPL | ScamSniffer | only in the downloaded `blocklist-gpl.txt` | the red warning |
| 2024 reserve | Dogino/Discord-Phishing-URLs, frozen in October 2024 | only inside the extension, never updated | a question: “the address was on a scam list in 2024” |

The old reserve never produces red on its own: in two years an address may
have passed to an honest owner. If the rules consider the address a fake, it
stays red.

The extension's code is MIT-licensed. ScamSniffer data is GPL-3.0 and is not
part of the extension: it is a separate file on the `blocklist` branch with
its own notice and licence text. The extension only downloads it and reads it
as data.

### Updating

- A scheduled build ([`.github/workflows/update-blocklist.yml`](.github/workflows/update-blocklist.yml)) assembles both live files every six hours, removes everything found in a fresh Majestic Million, checks them and puts them on a separate `blocklist` branch. The ScamSniffer file is rebuilt once a day, as the source asks.
- Every six hours the extension downloads these two files from one server (the address is in [`extension/config.js`](extension/config.js)). Updating is on by default and can be turned off in the settings.
- What is downloaded is data only, never code. Each file is checked strictly: at most 2 MB, every line a site name, a redirect or a non-text response is refused. One bad line rejects the whole file.
- Only addresses containing the name of a protected site are taken. Real sites, `not_fake` sites and your trusted sites cannot be blocked by a list.
- An empty, broken or half-shrunk file (compared with the previously downloaded one) is not accepted: the previous one stays. The files are checked independently.
- The settings page has a switch and a line “List updated: …, entries: …”.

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
| Known fakes, separate file | [ScamSniffer scam-database](https://github.com/scamsniffer/scam-database) | GPL-3.0 |
| 2024 reserve | [Dogino/Discord-Phishing-URLs](https://github.com/Dogino/Discord-Phishing-URLs) | Unlicense |
| Popular sites (tests only) | [Majestic Million](https://majestic.com/reports/majestic-million) | CC BY 3.0 |

Details in [`THIRD-PARTY.md`](THIRD-PARTY.md).

## Contributing

Adding a site takes no programming: see [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Licence

[MIT](LICENSE) for the code. The downloadable `blocklist-gpl.txt` on the `blocklist` branch is under the GNU GPL, version 3; it is not part of the extension.

The project is not affiliated with Telegram, Fragment, TON, Valve, Discord or the
wallet makers. Their names are used only to say what is being protected.
