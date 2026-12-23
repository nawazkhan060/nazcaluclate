# Ledgerly: Personal Finance Management

Ledgerly is a personal finance app with several accounts per user. Account balances are derived from transactions and checked by the database.
It is built with React 19, Tailwind CSS 4 and Supabase (PostgreSQL and Auth).

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 42 tests: SQL schema (real Postgres via PGlite) + ledger logic
npm run build      # production build in dist/
```

If `.env.local` has no Supabase URL, the app runs in **offline mode** and stores your data in this browser. Settings → *Load sample data* fills in a realistic year of data so you can try the app.

## Connect Supabase (cloud sync and login)

1. In Supabase, open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
   - If this project already has the older v1 schema (the one now kept in `supabase/legacy/`), first download a backup, then run [`supabase/drop_all.sql`](supabase/drop_all.sql).
2. Go to **Project Settings → API** and copy the **Project URL**.
3. Put the URL and your **publishable** key in `.env.local`:
   ```
   VITE_SUPABASE_URL=https://YOUR-REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
4. The app is **private, with one owner**. The lock screen asks only for a password, which is checked against the Supabase Auth user `owner@nazcaluclate.app` (you can change it with `VITE_OWNER_EMAIL`). Create that user once under **Authentication → Users → Add user**, tick *Auto confirm*, and set the password you want. To change the password later, edit that user in the dashboard. When the user is created, it gets these defaults automatically:
   - Accounts: Cash in Hand, Bank Account 1, Bank Account 2, UPI Account, Savings Account
   - Income sources: Shyno Tech, Convomax, Nashthetics, Extra
   - The default expense categories
5. Optional: under **Authentication → URL Configuration**, set the Site URL to wherever you deploy the app.

> **Never** put the `sb_secret_…` (service role) key in the app or in any `VITE_` variable. Every visitor's browser would receive it, and it bypasses all security.

## How the money logic works

- **Transactions are the only source of truth.** No balance is stored anywhere. Every account's balance is always calculated as:
  `opening balance + income − expenses − transfers out + transfers in`

  Because of this, editing or deleting a transaction recalculates balances automatically, and nothing can be counted twice.
- **Income** adds to the account that received it. **Expense** subtracts from the account that paid.
  **Transfer** takes money from one of your accounts and adds it to another. Transfers never count as income or expenses.
- **Overdraft guard.** A `DEFERRABLE` constraint trigger runs when each database transaction commits. It:
  1. locks every account whose balance went down (always in the same order, so two requests can't deadlock),
  2. recalculates that account's balance from the saved records,
  3. rolls back the whole change if an account would fall below zero, unless overdraft is enabled for that account.

  This applies to inserts, edits and deletes. It also means you cannot delete income that has already been spent.
- **Other checks in the database:**
  - Check constraints make sure each transaction type has the right fields.
  - Composite foreign keys stop a transaction from pointing at another user's account.
  - Row Level Security limits every user to their own rows.
  - An audit log keeps a copy of every edit and delete.
- **Recurring items** are posted with an RPC that inserts the transaction and moves the schedule forward in one database transaction. Monthly dates stay on the right day: an item on Jan 31 falls on Feb 28, then Mar 31.
- **Restoring a backup** happens in one database transaction (`restore_backup`). Balances are only checked against the final state, and if anything is invalid, nothing changes.
- The offline backend (`src/data/localBackend.js`) applies the same rules in JavaScript and saves only when every check passes.

## Project layout

```
src/lib/        ledger.js (balances + validation), finance.js (reports), recurring.js,
                backup.js, money.js (integer paise), export.js (CSV/Excel/PDF)
src/data/       supabaseBackend.js, localBackend.js, mapping.js, validate.js
src/store/      Auth, Finance (data + actions), UI (toasts, transaction sheet), theme
src/pages/      Dashboard, Accounts, AccountDetail, Transactions, Reports,
                Budgets, Goals, Recurring, Settings, Login
supabase/       schema.sql (v2), drop_all.sql, legacy/ (old v1)
tests/          db.test.js (schema in real Postgres), ledger.test.js
```

## Deploying

`npm run build` creates a static site in `dist/`. The repo includes rewrite rules for single-page apps on Netlify (`public/_redirects`) and Vercel (`vercel.json`). Set the two `VITE_SUPABASE_*` variables in your host's settings.
