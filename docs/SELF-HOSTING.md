# Self-hosting Mess Pro

Run your own copy for your mess, hostel or university. It starts empty: no data from anyone else.

Production = **Vercel** (the app) + **Supabase** (database, sign-in, receipt photos) + **Google Cloud** (the Google Sheets copy and, optionally, "Continue with Google"). Do the steps in order. Nothing here costs money on the free plans, except where noted.

> Free-plan limits to know: Vercel's Hobby plan is for non-commercial use. A free Supabase project pauses after a week without visits and has no automatic backups. Supabase's built-in email sender only allows a few emails per hour, so set up your own email sender (step 1.4) before inviting people.

## 1. Supabase

1. Create a project at supabase.com, region **Southeast Asia (Singapore)**. Save the database password somewhere safe.
2. From this folder, link it and create the tables:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push          # applies everything in supabase/migrations (also creates the private "receipts" bucket)
   ```
3. **Authentication → URL configuration**: Site URL `https://<your-domain>`; Redirect URLs `https://<your-domain>/**`.
4. **Authentication → Emails**
   - SMTP settings: add your own sender (for example Resend, Brevo or Amazon SES). Without it, sign-in codes stop after a few per hour.
   - Templates: for **Magic link** and **Confirm signup**, set the subject to `Your Mess Pro code / আপনার কোড` and paste the body from `supabase/templates/sign-in-code.html`. It must contain `{{ .Token }}` (the 6-digit code). On the free plan Supabase only lets you change templates after your own SMTP sender is saved. Until then the email has only a sign-in link, which works when opened in the same browser.
   - Email OTP: length 6, expiry 600 seconds.
5. **Authentication → Rate limits**: keep the defaults (they protect sign-in).
6. **Database → Extensions**: enable `pg_cron` and `pg_net` (used in step 4).
7. Keys for step 3 (Project Settings → API keys): the project URL, the **publishable** key and the **secret** key.

## 2. Google Cloud (Google Sheets copy)

1. Create a project at console.cloud.google.com.
2. APIs & Services → Library → enable **Google Sheets API**.
3. IAM & Admin → Service accounts → Create (no roles needed) → Keys → Add key → JSON. A file downloads.
4. That whole JSON file, on one line, becomes `GOOGLE_SERVICE_ACCOUNT_JSON` in step 3. Treat it like a password.

Optional, "Continue with Google": APIs & Services → Credentials → Create OAuth client ID (Web application). Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`. Put the client ID and secret into Supabase → Authentication → Providers → Google, then set `NEXT_PUBLIC_GOOGLE_SIGN_IN=on` in step 3.

## 3. Vercel

1. Push this repository to GitHub, then import it in Vercel. `vercel.json` sets the framework to Next.js (a project created from the CLI otherwise has none, and every page returns 404) and runs the app in Singapore (`sin1`), next to the database. Choose the newest Node.js LTS Vercel offers.
2. Environment variables (Production and Preview):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
   | `SUPABASE_SECRET_KEY` | Supabase secret key (mark as sensitive) |
   | `GOOGLE_SERVICE_ACCOUNT_JSON` | the service account JSON on one line (sensitive) |
   | `CRON_SECRET` | a long random string, e.g. `openssl rand -hex 32` (sensitive) |
   | `SUPER_ADMIN_EMAILS` | your email(s), comma separated, for `/admin` |
   | `SITE_URL` | `https://<your-domain>` (sign-in links always point here) |
   | `NEXT_PUBLIC_GOOGLE_SIGN_IN` | `on` only after Google sign-in is set up |

3. Deploy. Add your domain under Settings → Domains, and use it in step 1.3.
4. Only put tested code live: Vercel → the project → Settings → Deployment Checks → add a check, provider GitHub, the "CI" workflow's `check` job. A production build then goes live only after the tests pass (https://vercel.com/docs/deployment-checks).

## 4. Sheets retry job

In Supabase → SQL editor, run once (replace the two placeholders):

```sql
select cron.schedule(
  'mess-pro-sheets-retry',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://<your-domain>/api/cron/sheets',
    headers := jsonb_build_object('x-cron-secret', '<CRON_SECRET>', 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
  $$
);
```

Check it works: `curl -X POST -H "x-cron-secret: <CRON_SECRET>" https://<your-domain>/api/cron/sheets` returns `{"synced":0,...}`.

## 4b. New month on the 1st

Also in the SQL editor, once. Every day at 00:01 Bangladesh time it makes sure this month and next exist for every mess (meal rows, recurring bills with their per-person shares) and that this month's Google Sheet tab gets created:

```sql
select cron.schedule('mess-pro-new-month', '1 18 * * *', $$ select public.start_new_months(); $$);
```

(18:01 UTC = 00:01 in Dhaka. It's safe to run any number of times.)

## 4c. Close finished months

Once a day, two minutes after the new month starts, finished months close by themselves: balances carry into the new month and the month's Excel report is saved (Statement → "Report saved at closing"). A month with entries still waiting for approval closes as soon as the last one is decided. Replace the two placeholders:

```sql
select cron.schedule(
  'mess-pro-close-months',
  '3 18 * * *',
  $$
  select net.http_post(
    url := 'https://<your-domain>/api/cron/close',
    headers := jsonb_build_object('x-cron-secret', '<CRON_SECRET>', 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
  $$
);
```

The same job deletes the photos of bazar entries deleted more than an hour ago (they're kept until then so Undo can bring them back).

## 4d. Alerts when something breaks

`/api/health` answers 200 when all is well, and 503 when the database can't be reached or a new kind of error (a failed sign-in email, for example) appeared in the last hour. `.github/workflows/uptime.yml` asks it every 30 minutes; when it fails, GitHub emails the repository's owner. In that file, change the repository name and the address to your own. `/admin` lists the errors.

## 5. Smoke test (production)

1. Open the site, switch Bangla/English, sign in with your email code.
2. Create a mess. On the Mess page, add a second email as a manager. Sign in with it in another browser: it lands on Today as a manager.
3. Switch a meal off on Today; check the meal sheet and the Activity page ("… turned off their breakfast …", "… signed in").
4. Add bazar with a receipt photo as the member: it waits for approval; approve it as the manager.
5. Add a deposit (bKash with a TrxID) and a rent bill. Open Balances and Show the math: "They match."
6. Monthly statement → Print (save as PDF), Share on WhatsApp, Download Excel.
7. Google Sheet: create an empty sheet, share it with the service account email shown in Settings as **Editor**, paste its link, Connect. A tab like `Nov 2026` appears. Change a meal in the app: the tab updates within seconds. Change a meal number in the sheet: within a minute it's in the app. Disconnect.
8. `/admin` opens for your email and not for the second account.

## 6. Rolling back

- **App**: Vercel → Deployments → pick the last good one → Promote (instant rollback).
- **Database**: migrations only move forward. To undo one, write a new migration that reverses it and `npx supabase db push`.
- **Backups**: the free plan has none, so `.github/workflows/backup.yml` dumps the database every night (02:30 Dhaka) and keeps it encrypted for 30 days as a GitHub Actions artifact. **Run it from a private repository**: artifacts of a public repository can be downloaded by anyone, and even encrypted they contain your members' data. Copy the workflow into a private repository of yours and add two secrets there: `SUPABASE_DB_URL` (the session pooler URL with the password) and `BACKUP_PASSPHRASE` (a long random passphrase you keep safe). It covers the database only: receipt photo files aren't in it, just their records. Download those from the Storage API if you need them too.
- **Restoring**: download the artifact, then `gpg -d mess-pro-YYYY-MM-DD.tar.gz.gpg | tar xz`. Into a fresh Supabase project: `npx supabase link` + `npx supabase db push` (creates the tables), then `psql "<its connection string>" -f dump/data.sql`.

## Not set up yet

- CI (`.github/workflows/ci.yml`) runs lint, type checks, unit, database and browser tests on every push once the repository is on GitHub.
