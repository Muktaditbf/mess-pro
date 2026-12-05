# Mess Pro architecture and system design

How Mess Pro is built, and why. For users see the [user guide](USER-GUIDE.md); to run your own copy see
[SELF-HOSTING.md](SELF-HOSTING.md).

- [Goals](#goals)
- [System overview](#system-overview)
- [Data model](#data-model)
- [The money model](#the-money-model)
- [Meal counting](#meal-counting)
- [Security](#security)
- [Request flow](#request-flow)
- [Google Sheets sync](#google-sheets-sync)
- [Scheduled jobs](#scheduled-jobs)
- [Performance](#performance)
- [Internationalisation and accessibility](#internationalisation-and-accessibility)
- [Testing](#testing)
- [Code layout](#code-layout)

## Goals

1. **Nobody argues about the numbers.** Every balance is exact to the poisha and explainable on screen.
2. **Phones first, on cheap Android phones and slow networks.** Bangla is a first-class language.
3. **A mess's data belongs to that mess only.** Enforced by the database, not just the UI.
4. **Fits how messes already work.** Paper khata and Google Sheets stay usable, synced both ways.
5. **Cheap to run.** Free tiers are enough for a few messes; no servers to manage.

## System overview

```mermaid
flowchart TB
  subgraph Client["Browser (phone or laptop)"]
    UI["React 19 UI<br/>Bangla / English, light / dark"]
  end
  subgraph Vercel["Vercel · Singapore"]
    RSC["Next.js 16 server components<br/>(pages read data)"]
    SA["Server actions<br/>(every change)"]
    API["/api/cron/* routes<br/>(secret header)"]
  end
  subgraph Supabase["Supabase · Singapore"]
    PG[("Postgres<br/>RLS on every table")]
    AUTH["Auth<br/>(email code, Google)"]
    ST["Storage<br/>(receipt photos, private)"]
    CRON["pg_cron + pg_net"]
  end
  GS["Google Sheets API<br/>(service account)"]
  UI --> RSC
  UI --> SA
  RSC -->|"signed-in user's client: RLS applies"| PG
  SA -->|"RPCs with rule checks"| PG
  SA --> ST
  UI --> AUTH
  CRON -->|"HTTP + secret"| API
  API -->|"service role, server only"| PG
  API <-->|"read / write cells"| GS
```

- **Reads** run in server components with the signed-in user's own Supabase client, so row-level security
  decides what they can see.
- **Changes** go through server actions. They validate input (zod), then either write through RLS-protected
  tables or call a `security definer` function that checks the caller's role first.
- The **service role key** is used only on the server, for jobs with no signed-in user: the sheet sync, closing
  months, and the read-only guest view.

## Data model

```mermaid
erDiagram
  messes ||--o{ mess_members : has
  messes ||--o{ months : has
  profiles ||--o{ mess_members : "signs in as"
  months ||--o{ meals : "one row per member per day"
  months ||--o{ bazar_entries : ""
  months ||--o{ deposits : ""
  months ||--o{ bills : ""
  months ||--o{ opening_balances : "carried from last month"
  bills ||--o{ bill_shares : "per person"
  bills ||--o{ bill_payments : "paid / due"
  mess_members ||--o{ meal_requests : "asks for a change"
  messes ||--o{ sheet_sync_state : "per month"
  messes ||--o{ member_aliases : "sheet spellings"
  messes ||--o{ audit_log : "who changed what"
```

| Table | What it holds |
|---|---|
| `messes` | Name, meal cutoffs, bill mode, invite code, guest view code, connected sheet |
| `mess_members` | A person in a mess: role (manager/member), join and leave dates, regular meals, optional account |
| `months` | One per mess per month; `open` or `closed` (closed months can't change) |
| `meals` | Breakfast and dinner (0, ½ or 1), guests, and whether each meal was chosen (see [meal counting](#meal-counting)) |
| `bazar_entries`, `deposits` | Amounts in poisha, who, when, status (pending / approved / rejected), receipt or TrxID |
| `bills`, `bill_shares`, `bill_payments` | A bill, each person's share, and who has paid it |
| `opening_balances` | Each person's balance carried into a month when the previous one closes |
| `meal_requests` | A member's meal change waiting for a manager |
| `audit_log` | Every insert, update and delete, with the actor; the Activity page reads it |
| `sheet_sync_state` | Per month: when it changed, a sync lock, and a snapshot of what the sheet held |

Every table carries `mess_id`, and composite foreign keys `(month_id, mess_id)` make it impossible to attach
a row to another mess's month.

## The money model

All money is stored and calculated as **whole poisha** (`bigint`, 1 taka = 100 poisha). No floating point
ever decides who owes what.

```
meal rate      = total approved bazar ÷ total counted meals          (display only)
meal cost      = each person's share of total bazar, by their meals   (largest-remainder split)
balance        = deposits − refunds + last month's balance − meal cost
cash in hand   = all deposits − all bazar
```

- **Largest-remainder allocation** (`src/lib/ledger`): bazar is split in proportion to meals, the remainders go
  to the largest fractions, and ties to the earlier member. The parts **always add up exactly** to the total, so
  "all balances add up to the cash with the manager" holds to the poisha.
- **Bills** are collected separately (or from the pool, per mess setting): split by days stayed or custom
  shares, with each person's payments tracked.
- The ledger is a pure function with **100% test coverage**. The "Show the math" page renders its steps.

## Meal counting

A meal counts when it was **chosen** or its **cutoff has passed**:

| Situation | Counts as |
|---|---|
| A manager set it, a member's change was approved, an import or the sheet set it | the chosen value, **straight away** (future days included) |
| Nobody touched it and its cutoff has passed | the person's **regular meal** (2 a day by default) |
| Nobody touched it, cutoff not yet passed | **0**, shown as "–" |

Breakfast locks the night before (default 23:59), dinner the same day (default 14:00), in Asia/Dhaka time.
The rule lives in one place (`buildMonthReport` in `src/lib/month-report`) and the database enforces locks
(`guard_meal_update`), so the meal sheet, balances, statements, Excel and Google Sheet always agree.

## Security

| Layer | How |
|---|---|
| **Rows** | Row-level security on every table: you read a mess only if you belong to it (and for 60 days after leaving, to see your final settlement). |
| **Rules** | Changes with rules run in `security definer` functions with `search_path = ''`, checking the caller's role: approvals, closing months, imports, member removal, meal requests. |
| **Columns** | Sensitive columns (sheet link, guest code, roles) can't be updated directly by members; only through checked functions or the server. |
| **Closed months** | A trigger refuses any change to a closed month's rows. |
| **Audit** | Triggers record every change with its actor in `audit_log`. |
| **Secrets** | The service key, Google key and cron secret live only in server environment variables; cron routes check a secret header with a timing-safe compare. |
| **Sign-in** | Email one-time codes (with Supabase Auth's rate limits) or Google; join-code guesses are limited to 10 per 10 minutes in the database. |
| **Guest view** | A random 10-character code (32 symbols, no look-alikes) set only by the server; the page is read-only, `noindex`, and shows no phone numbers, emails, receipts or TrxIDs. |

Database tests (`tests/db`) attack each of these as an outsider, a member and a manager.

## Request flow

A member turns tomorrow's dinner off:

```mermaid
sequenceDiagram
  actor M as Member
  participant UI as Today card
  participant SA as Server action
  participant DB as Postgres
  actor G as Manager
  M->>UI: Off, Send for approval
  Note over UI: taps are batched:<br/>one save, never two at once
  UI->>SA: setMealDay(member, date, dinner, 0)
  SA->>DB: request_meal_change (RPC)
  DB-->>DB: checks cutoff, own row, merges with an open request
  SA-->>UI: "Sent. A manager will approve it."
  G->>DB: decide_meal_request(approve)
  DB-->>DB: updates the meal, marks it chosen, audit log
  DB-->>DB: marks the month changed for the sheet sync
```

## Google Sheets sync

The mess can connect a Google Sheet. If the sheet uses the mess's own layout (meal grid, deposit rounds,
bazar list, bill blocks), it becomes the **source of truth**, synced both ways.

```mermaid
sequenceDiagram
  participant J as Job (every minute)
  participant S as Sync (server)
  participant GS as Google Sheet
  participant DB as Postgres
  J->>S: check connected months
  S->>DB: claim_sheet_sync (lock, one at a time)
  S->>GS: read the month's tab (1 read)
  S->>S: find blocks by their labels, compare with last snapshot
  alt a manager edited cells
    S->>DB: apply_sheet_sync: only the changed cells, entries edited in place
  end
  S->>GS: write the app's input cells that differ (never formulas)
  S->>DB: save the snapshot, release the lock
  S->>S: compare the sheet's own formula results with the app (warn managers if they differ)
```

Design decisions, each learned from a real incident or risk:

- **Layout found by labels**, not fixed cell addresses (`src/lib/sheets/layout.ts`), so moved blocks still work.
- **Cells keyed by meaning** ("this person's meals on the 25th"), so inserted rows don't make everything look changed.
- **Only changed cells come back**, compared with a snapshot of what the app last wrote. A tab written while a day's dinner hadn't locked shows a partial count; taking the whole tab back once turned real meals into those partial numbers.
- **One sync per month at a time** (a row lock with expiry), so two syncs can't mistake each other's writes for hand edits.
- **Entries are changed in place**, never deleted and re-created, so bill payments, TrxIDs and receipt photos survive.
- **Blanks never wipe data** on a first sync; moved, inserted and deleted bazar rows are matched before anything is changed.
- **A new month's tab** is copied from the last one on the 1st (formulas and look kept, values cleared), exactly once.
- Sheets in any other layout get the app's own read-only-style tab instead.

The pure parts (`truth.ts`, `layout.ts`, `hand-edits.ts`) are tested against a real (anonymised) mess sheet.

## Scheduled jobs

`pg_cron` in Supabase calls the app's protected endpoints:

| Job | When (Dhaka) | Does |
|---|---|---|
| `mess-pro-sheets-retry` | every minute | syncs changed months, checks connected sheets for edits |
| `mess-pro-new-month` | 00:01 daily | makes sure this month and next exist for every mess, copies recurring bills |
| `mess-pro-close-months` | 00:03 daily | closes finished months: carries balances, saves the Excel report |

All jobs are safe to run any number of times.

## Performance

- **One database call per page**: `get_month_data` returns the month's members, meals, entries and settings as one JSON document, and the report is computed on the server.
- **Close together**: Vercel functions and Supabase both run in Singapore.
- **Light pages**: server components by default; client JavaScript only for interactive parts; two font files (Inter for English, Hind Siliguri for Bangla); the glass blur is dropped for "reduce transparency" and print.
- **Cheap sheet checks**: a quiet minute costs one read and no writes.

## Internationalisation and accessibility

- `next-intl` with full Bangla and English message files; Bangla digits, dates and taka formatting.
- Only the messages a page needs are sent to the browser.
- Automated **axe** checks on every page in both themes, 44 px touch targets, keyboard and screen-reader labels, no sideways scrolling at 360 px.

## Testing

| Suite | Runs | Covers |
|---|---|---|
| Unit (Vitest) | `npm test` | ledger (100% coverage), meal counting, imports, sheet layout and sync rules, WhatsApp text |
| Database (Vitest + local Supabase) | `npm run test:db` | RLS and every rule function, as outsider, member and manager; the sheet sync end to end |
| End to end (Playwright) | `npm run test:e2e` | real sign-in by email code, every main flow, phone and desktop, accessibility |

GitHub Actions runs lint, type checks, formatting and all three suites on every push.

## Code layout

```
src/
  app/[locale]/(public)   landing, sign-in, join, guest view, owner page
  app/[locale]/(app)      today, meals, money, mess, add (signed in)
  app/api/cron            sheets, close (called by pg_cron)
  actions/                server actions (every change)
  lib/ledger              the money maths (pure, 100% covered)
  lib/month-report        one month in one object: meals, balances, boards
  lib/meals               cutoffs and locks
  lib/sheets              Google Sheets: layout, sync rules, writer
  lib/import              reading Excel / Google sheets
  messages/               bn.json, en.json
supabase/migrations       schema, RLS, functions, triggers (applied in order)
tests/                    unit, db, e2e
```
