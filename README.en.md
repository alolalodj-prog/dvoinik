# Dvoinik

*[Русская версия](README.md)*

A browser extension that stops look-alike sites. Someone opens a page that pretends
to be Telegram, Fragment, Steam or Discord in order to steal an account — Dvoinik
(“the double”) keeps it from opening and shows how its address differs from the real one.

Everything is computed inside the browser. The extension looks at the address only,
does not read pages and sends nothing anywhere.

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
the warning appears; `http://discord.example/` gives the question.
The `.example` zone is reserved, no such sites exist.

Firefox: `about:debugging` → “This Firefox” → “Load Temporary Add-on” →
`extension/manifest.json`. The manifest passes `web-ext lint`, but the extension
has not yet been tried in Firefox itself.

## Permissions

Two permissions, and no access to site content at all.

| Permission | In plain words |
|---|---|
| `webNavigation` | To learn the address of the page you are navigating to. Without it there is nothing to compare. The browser describes this at install time as “Read your browsing history” — there is no narrower permission for seeing an address. Dvoinik neither reads nor stores history. |
| `storage` | To keep, in your browser, the list of sites where you chose “Continue”, and the “do not ask” setting. |

Not requested: page access (`host_permissions`, content scripts), tabs, cookies,
downloads, network. The code contains no internet requests — a test enforces that.

## Privacy

- Addresses are sent nowhere: comparison happens inside the browser.
- No analytics, no identifiers, no remote code.
- Nothing about visited sites is saved. The only things written to disk are the trusted list — when you press “Continue to this site” or turn a warning off yourself — and the “do not ask” setting. “Stay anyway” is remembered in memory until the browser closes.
- Lists are updated with the extension itself, so an update cannot reveal which sites you open.

## How the comparison works

1. The site name is taken from the address. `xn--…` labels are decoded.
2. The [Public Suffix List](https://publicsuffix.org/) tells which part of the name is the site and which is the zone (`.com`, `.co.uk`, `.pages.dev`).
3. If the site is on the real list — green icon, done.
4. Otherwise the name is compared with the real ones:

| Rule | Example | Verdict |
|---|---|---|
| Real address inside someone else's | `fragment.com.gift.xyz`, `steamcommunity.com-profile.ru` | red |
| Real address before an @ sign | `steamcommunity.com@something.ru` | red |
| Look-alike characters | `disc0rd.com`, `tеlegram.org` with a Cyrillic “е”, `dіscord.com` with a Ukrainian “і” | red |
| Name broken up with a hyphen | `steam-community.com`, `gram-wallet.io` | red |
| Letters swapped or dropped, same zone | `telegrm.org`, `dicsord.com` | red |
| One letter replaced or added | `telegrem.top` | question |
| Name + a sign-in word or the site's own lure | `telegram-login.com`, `discord-hypesquad.com` | red |
| Long name (steamcommunity, steampowered) + anything | `steamcommunity-ticket.cfd`, `store-steampowered.com` | red |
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

5. Separately, the address is looked up in an extract of the public [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database) list.

The comparison code lives in [`extension/core/`](extension/core/) and does not depend on the browser.

## False positives

An extension that closes a normal site gets uninstalled. So the tests require:

- the top 10,000 sites of the [Majestic Million](https://majestic.com/reports/majestic-million) — not a single mark;
- 124 honest sites with similar names (steamdb.info, streamable.com, tgstat.ru, telegraph.co.uk, discords.com, steampoweredgiraffe.com, python-telegram-bot.org…) — not a single mark;
- over the full Majestic Million: 0 red, 29 questions.

22 of these 29 addresses were looked up in public sources (the sites themselves
were not opened): most are fake “Chinese Telegram” download pages and account
shops, and nothing reliable is known about the rest. None turned out to be
honest, so none is exempted. The other 7 appeared with the new rules and have
not been looked up yet.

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
