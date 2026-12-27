<div align="center">

<img src="src/app/icon.svg" width="72" alt="Mess Pro logo">

# Mess Pro

### Mess & dormitory management that settles the hisab for you

**Daily meals · bazar costs · deposits · bills · automatic meal rate · two-way Google Sheets sync · বাংলা + English**

মেসের হিসাব নিয়ে আর ঝগড়া না।

[**Open the app**](https://mess-pro-app.vercel.app) · [**Android app**](https://muktaditbf.github.io/mess-pro/) · [User guide](docs/USER-GUIDE.md) · [বাংলায় পড়ুন](README.bn.md) · [Architecture](docs/ARCHITECTURE.md) · [Self-hosting](docs/SELF-HOSTING.md)

[![CI](https://github.com/Muktaditbf/mess-pro/actions/workflows/ci.yml/badge.svg)](https://github.com/Muktaditbf/mess-pro/actions/workflows/ci.yml)
![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3ecf8e)
![Tests](https://img.shields.io/badge/tests-300%2B%20passing-brightgreen)
![PRs welcome](https://img.shields.io/badge/PRs-welcome-orange)

<img src="docs/screenshots/demo.gif" width="300" alt="Turning tomorrow's dinner off in Mess Pro">

</div>

---

## The story: the 30th of every month

Six bachelors share a flat in Dhaka. They cook together, so they keep a **mess**: everyone puts money in,
someone does the **bazar** (grocery run) every few days, a **khala** cooks, and every meal is written in a
notebook. At the end of the month the hisab begins.

> "I was out for three days, cut my meals." · "Who bought the 25 kg of rice?" · "My deposit was ৳1,200, not ৳1,000."
> "Why is the meal rate ৳68 this month?"

The notebook has coffee stains, the Excel sheet has three versions, and the person who does the maths
becomes the most disliked person in the flat. This happens in **thousands of messes, hostels and dorms** across
Bangladesh, India and anywhere people share a kitchen.

**Mess Pro replaces the notebook.** Everyone taps their own meals on their phone. The manager adds bazar and
deposits. The app works out the meal rate and everyone's balance **to the poisha**, shows the maths behind
every number, and keeps the mess's Google Sheet in sync both ways. At the end of the month nobody argues,
because everyone can see the same numbers.

## What it does

| | |
|---|---|
| 🍚 **Meals in one tap** | Breakfast and dinner as cards (On / Half / Off) plus guests. Each meal locks at its cutoff, and members' changes go to a manager for approval. |
| 🧮 **Automatic meal rate** | Meal rate = total bazar ÷ total meals. Every balance is calculated in whole poisha and adds up exactly; "Show the math" explains each number. |
| 🛒 **Bazar, deposits, bills** | Receipts with photos, deposits by cash, bKash or Nagad with TrxID, rent, wifi, electricity and cook bills split per person with paid/due tracking. |
| 📊 **Google Sheets, both ways** | Connect the mess's own sheet: app changes appear in it within seconds, and edits made in the sheet come into the app within a minute. A cross-check warns if the sheet's formulas and the app ever disagree. |
| 📅 **Months that close themselves** | On the 1st a new month starts, leftover balances carry over, the old month is locked and saved as Excel. |
| 👥 **Roles and safety** | Owner, managers and members. Approvals, an activity log, and row-level security, so a mess only ever sees its own data. |
| 💬 **WhatsApp** | One tap copies a meal update and opens the mess's WhatsApp group; a "send to cook" message with today's count. |
| 👀 **Guest view** | Share a read-only code so anyone (a guardian, a new member) can see the month without an account. |
| 🌐 **Bangla & English** | Fully bilingual (Inter and Hind Siliguri), a frosted-glass look in light and dark, an accent colour of your choice (green, blue, orange or mint), installable on Android and iPhone. |

## Screenshots

| Today (light) | Today (dark) | বাংলা | Changing a meal |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/today-phone-light.png" width="200" alt="Today page"> | <img src="docs/screenshots/today-phone-dark.png" width="200" alt="Today page, dark"> | <img src="docs/screenshots/today-phone-bn.png" width="200" alt="Today page in Bangla"> | <img src="docs/screenshots/meal-sheet-phone.png" width="200" alt="Changing a meal"> |

<img src="docs/screenshots/meal-sheet-desktop.png" alt="Month meal sheet on desktop">

| Balances | Deposits board |
|:---:|:---:|
| <img src="docs/screenshots/balances-desktop-dark.png" alt="Balances, dark theme"> | <img src="docs/screenshots/deposits-desktop.png" alt="Deposits board"> |

<details>
<summary>More screenshots</summary>

| Statement | Show the math | Landing page |
|:---:|:---:|:---:|
| <img src="docs/screenshots/statement-desktop.png" alt="Monthly statement"> | <img src="docs/screenshots/math-phone.png" width="220" alt="Show the math"> | <img src="docs/screenshots/landing-desktop.png" alt="Landing page"> |

</details>

*All screenshots use a made-up demo mess.*

## Start your mess in 5 minutes

1. **Open** [mess-pro-app.vercel.app](https://mess-pro-app.vercel.app) and sign in with your email (a 6-digit code arrives).
2. **Create your mess**: its name and your name. You're the manager.
3. **Add people**: share the 6-letter join code in your WhatsApp group, or add them by email. People without a phone can be added by name.
4. **Every day**: each person taps their meals on **Today**. Whoever does bazar adds it with the **+** button.
5. **Month end**: open **Money → Balances**. Everyone sees what they get back or owe. Nothing to calculate.

Step-by-step, in Bangla and English: **[User guide](docs/USER-GUIDE.md)**.

## How it's built

```mermaid
flowchart LR
  P["Phones and laptops<br/>(Bangla / English)"] -->|server actions| V["Vercel<br/>Next.js 16, Singapore"]
  V -->|one RPC per page| DB[("Supabase Postgres<br/>row-level security,<br/>security-definer RPCs")]
  V <-->|every minute, both ways| GS["Google Sheet<br/>(the mess's own layout)"]
  C[pg_cron] -->|new month, close month,<br/>sheet sync| V
  GH[GitHub Actions] -->|tests on every push| V
```

- **Money is exact**: all amounts are whole poisha (1/100 taka); bazar and bills are split with the largest-remainder method, so the parts always add up to the total. 100% test coverage on the ledger.
- **Security in the database**: every table has row-level security; changes with rules (approvals, closing a month, imports) run as `security definer` functions that check the caller. The service key never reaches the browser.
- **Fast**: a page loads its whole month in one database call, next to the database (both in Singapore).
- **Sheet sync without surprises**: it reads first, takes only cells a person changed, edits entries in place (payments, TrxIDs and receipts are never lost), never lets a blank cell wipe data, and checks the sheet's own formula results against the app.

Full design: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

**Stack:** Next.js 16 (App Router, server actions) · React 19 · TypeScript · Tailwind CSS 4 + shadcn/ui · Supabase (Postgres, Auth, Storage, pg_cron) · next-intl · Google Sheets API · ExcelJS · Vitest · Playwright · axe-core

## Run it locally

You need Node.js (LTS), npm and Docker.

```bash
git clone https://github.com/Muktaditbf/mess-pro.git && cd mess-pro
npm install
npx supabase start            # local Postgres, auth and an email inbox
npx supabase db reset         # creates the tables
npm run env:local             # writes .env.local for the local stack
npm run seed && npm run demo:month   # optional: a made-up demo mess with a month of data
npm run dev                   # http://localhost:3000
```

Sign in with any email; the 6-digit code arrives in the local inbox at http://127.0.0.1:54324.
With the demo data, sign in as `rafi@demo.local` (manager).

Your own copy starts **empty**: no data from any real mess is included.

## Tests

```bash
npm test               # unit tests: ledger, meal counting, sheet sync, imports, WhatsApp text
npm run test:db        # database rules and security, against the local Supabase
npm run test:e2e       # browser tests on phone and desktop, with accessibility checks (axe)
```

Over 300 tests run on every push.

## Host it for your own mess, hostel or university

The free tiers of Vercel, Supabase and Google Cloud are enough for a few messes (charging money needs paid
plans). Step by step: **[docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)**.

## Contributing

Bug reports, translations and pull requests are welcome. Read **[CONTRIBUTING.md](CONTRIBUTING.md)** first.
Found a security problem? Please report it privately: **[SECURITY.md](SECURITY.md)**.

## License

[AGPL-3.0](LICENSE). You may use, change and host Mess Pro freely. If you run a changed version for others,
you must share your changes under the same license.

<div align="center">

**If Mess Pro saves your mess from one month-end argument, please give it a ⭐ so other messes can find it.**

</div>
