# Contributing to Mess Pro

Thank you for helping messes and dorms keep fair accounts. Bug reports, Bangla/English wording fixes,
translations and pull requests are all welcome.

## Before you start

- **Bugs and ideas:** [open an issue](https://github.com/Muktaditbf/mess-pro/issues/new/choose) first, so we can agree on the fix before you write code.
- **Security problems:** please don't open a public issue. See [SECURITY.md](SECURITY.md).
- New to the code? Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Set up

You need Node.js (LTS), npm and Docker.

```bash
npm install
npx supabase start && npx supabase db reset
npm run env:local
npm run seed && npm run demo:month   # optional demo mess
npm run dev
```

## Rules of the house

- **Money is whole poisha.** Never use floating point for amounts; use the ledger helpers in `src/lib/ledger`.
- **Rules live in the database.** Anything about who may change what belongs in RLS or a `security definer` function, with a test in `tests/db`.
- **Every text in both languages.** Add new texts to `src/messages/en.json` and `src/messages/bn.json`.
- **Plain words.** Write for a person in a hurry on a phone. No jargon in the UI.
- **Accessible.** 44 px touch targets, labels on every control, readable in both themes. The axe tests must pass.
- **Schema changes are new migrations.** Never edit an applied migration's SQL; add a new file in `supabase/migrations`, then `npm run db:types`.

## Before you open a pull request

```bash
npm run lint && npm run typecheck && npm run format:check
npm test && npm run test:db && npm run test:e2e
```

Add or update a test for what you changed. Keep pull requests small and focused; describe what changed and why
in plain words, with a screenshot for UI changes.

By contributing you agree that your contributions are licensed under [AGPL-3.0](LICENSE).
