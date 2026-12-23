// Runs supabase/schema.sql inside a real PostgreSQL engine (PGlite) with a
// minimal stand-in for Supabase's auth schema, then exercises the financial
// rules the database must enforce.
import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { generateSampleState } from '../src/lib/sample.js';
import { TABLES, toDb, fromDb } from '../src/data/mapping.js';
import { computeBalances } from '../src/lib/ledger.js';

const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
const dropAll = readFileSync(new URL('../supabase/drop_all.sql', import.meta.url), 'utf8');

const AUTH_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;
  grant usage on schema public to authenticated, anon;
`;

const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';

let db;

/** Run statements as an authenticated user inside one database transaction (like a PostgREST request). */
async function as(uid, sql, params = []) {
  await db.exec(`begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${uid}', true);`);
  try {
    const res = await db.query(sql, params);
    await db.exec('commit');
    return res.rows;
  } catch (e) {
    await db.exec('rollback').catch(() => {});
    throw e;
  }
}
const one = async (uid, sql, params) => (await as(uid, sql, params))[0];

async function acct(uid, name) {
  return (await one(uid, 'select id from public.accounts where name = $1', [name])).id;
}
async function balance(uid, name) {
  return Number((await one(uid, 'select balance from public.account_balances where name = $1', [name])).balance);
}
async function source(uid, name) {
  return (await one(uid, 'select id from public.income_sources where name = $1', [name])).id;
}
async function category(uid, name) {
  return (await one(uid, 'select id from public.expense_categories where name = $1', [name])).id;
}
const income = async (uid, acc, amount, date = '2026-01-05') =>
  one(uid, `insert into public.transactions (transaction_type, account_id, income_source_id, amount, transaction_date)
            values ('income', $1, $2, $3, $4) returning id`, [await acct(uid, acc), await source(uid, 'Shyno Tech Salary'), amount, date]);
const expense = async (uid, acc, amount, date = '2026-01-10') =>
  one(uid, `insert into public.transactions (transaction_type, account_id, category_id, payment_mode, amount, transaction_date)
            values ('expense', $1, $2, 'upi', $3, $4) returning id`, [await acct(uid, acc), await category(uid, 'Food'), amount, date]);
const transfer = async (uid, from, to, amount, date = '2026-01-12') =>
  one(uid, `insert into public.transactions (transaction_type, account_id, to_account_id, amount, transaction_date)
            values ('transfer', $1, $2, $3, $4) returning id`, [await acct(uid, from), await acct(uid, to), amount, date]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(AUTH_STUB);
  await db.exec(schema);
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'a@example.com', '{"name":"A"}'), ($2, 'b@example.com', '{}')`, [U1, U2]);
}, 60_000);

describe('database schema', () => {
  it('bootstraps a new user with default accounts, sources and categories', async () => {
    const accounts = await as(U1, 'select name from public.accounts order by sort_order');
    expect(accounts.map((a) => a.name)).toEqual(['Cash in Hand', 'Bank Account 1', 'Bank Account 2', 'UPI Account', 'Savings Account']);
    expect((await as(U1, 'select * from public.income_sources')).length).toBe(4);
    expect((await as(U1, 'select * from public.expense_categories')).length).toBe(7);
  });

  it('income increases only the receiving account', async () => {
    await income(U1, 'Bank Account 1', 50000);
    expect(await balance(U1, 'Bank Account 1')).toBe(50000);
    expect(await balance(U1, 'Cash in Hand')).toBe(0);
  });

  it('expense decreases only the paying account', async () => {
    await expense(U1, 'Bank Account 1', 1200.5);
    expect(await balance(U1, 'Bank Account 1')).toBe(48799.5);
  });

  it('transfer moves money without touching income or expense totals', async () => {
    await transfer(U1, 'Bank Account 1', 'Cash in Hand', 2000);
    expect(await balance(U1, 'Bank Account 1')).toBe(46799.5);
    expect(await balance(U1, 'Cash in Hand')).toBe(2000);
    const totals = await one(U1, `select sum(amount) filter (where transaction_type='income') as inc,
                                         sum(amount) filter (where transaction_type='expense') as exp from public.transactions`);
    expect(Number(totals.inc)).toBe(50000);
    expect(Number(totals.exp)).toBe(1200.5);
  });

  it('rejects an expense larger than the account balance', async () => {
    await expect(expense(U1, 'Cash in Hand', 2000.01)).rejects.toThrow(/Insufficient balance in "Cash in Hand"/);
    expect(await balance(U1, 'Cash in Hand')).toBe(2000);
    await expense(U1, 'Cash in Hand', 2000); // exactly the balance is fine
    expect(await balance(U1, 'Cash in Hand')).toBe(0);
  });

  it('rejects a transfer larger than the source balance', async () => {
    await expect(transfer(U1, 'UPI Account', 'Cash in Hand', 1)).rejects.toThrow(/Insufficient balance in "UPI Account"/);
  });

  it('allows overspending only when overdraft is enabled', async () => {
    await as(U1, `update public.accounts set allow_overdraft = true where name = 'UPI Account'`);
    await expense(U1, 'UPI Account', 500);
    expect(await balance(U1, 'UPI Account')).toBe(-500);
    // turning overdraft off while negative is refused
    await expect(as(U1, `update public.accounts set allow_overdraft = false where name = 'UPI Account'`)).rejects.toThrow(/negative balance/);
    await income(U1, 'UPI Account', 500);
    await as(U1, `update public.accounts set allow_overdraft = false where name = 'UPI Account'`);
  });

  it('editing a transaction recalculates balances, and is refused if it would overdraw', async () => {
    const tx = await income(U1, 'Bank Account 2', 10000);
    await expense(U1, 'Bank Account 2', 6000);
    // lower the income to 7000 → balance 1000
    await as(U1, 'update public.transactions set amount = 7000 where id = $1', [tx.id]);
    expect(await balance(U1, 'Bank Account 2')).toBe(1000);
    // lowering to 5000 would leave -1000 → refused, balance unchanged
    await expect(as(U1, 'update public.transactions set amount = 5000 where id = $1', [tx.id])).rejects.toThrow(/Insufficient balance/);
    expect(await balance(U1, 'Bank Account 2')).toBe(1000);
    // moving the income to another account would overdraw Bank Account 2
    await expect(as(U1, 'update public.transactions set account_id = $2 where id = $1', [tx.id, await acct(U1, 'Savings Account')]))
      .rejects.toThrow(/Insufficient balance in "Bank Account 2"/);
  });

  it('changing a transfer into a different direction is checked on both sides', async () => {
    await income(U1, 'Savings Account', 3000);
    const t = await transfer(U1, 'Savings Account', 'Cash in Hand', 1000);
    expect(await balance(U1, 'Savings Account')).toBe(2000);
    expect(await balance(U1, 'Cash in Hand')).toBe(1000);
    await as(U1, 'update public.transactions set amount = 3000 where id = $1', [t.id]);
    expect(await balance(U1, 'Savings Account')).toBe(0);
    expect(await balance(U1, 'Cash in Hand')).toBe(3000);
    await expect(as(U1, 'update public.transactions set amount = 3000.01 where id = $1', [t.id])).rejects.toThrow(/Savings Account/);
  });

  it('deleting a transaction recalculates balances and is audited', async () => {
    const t = await expense(U1, 'Bank Account 1', 799);
    expect(await balance(U1, 'Bank Account 1')).toBe(46000.5);
    await as(U1, 'delete from public.transactions where id = $1', [t.id]);
    expect(await balance(U1, 'Bank Account 1')).toBe(46799.5);
    const log = await as(U1, `select action from public.transaction_audit_log where transaction_id = $1`, [t.id]);
    expect(log.map((l) => l.action)).toEqual(['DELETE']);
  });

  it('refuses deleting income that has already been spent', async () => {
    await as(U1, `insert into public.accounts (name, account_type) values ('Petty Cash', 'cash')`);
    const inc = await income(U1, 'Petty Cash', 400);
    await expense(U1, 'Petty Cash', 300);
    await expect(as(U1, 'delete from public.transactions where id = $1', [inc.id])).rejects.toThrow(/Insufficient balance in "Petty Cash"/);
    expect(await balance(U1, 'Petty Cash')).toBe(100);
  });

  it('enforces transaction shapes', async () => {
    const b1 = await acct(U1, 'Bank Account 1');
    await expect(as(U1, `insert into public.transactions (transaction_type, account_id, to_account_id, amount, transaction_date)
                         values ('transfer', $1, $1, 10, '2026-01-01')`, [b1])).rejects.toThrow(/transactions_shape_chk/);
    await expect(as(U1, `insert into public.transactions (transaction_type, account_id, amount, transaction_date)
                         values ('expense', $1, 10, '2026-01-01')`, [b1])).rejects.toThrow(/transactions_shape_chk/);
    await expect(as(U1, `insert into public.transactions (transaction_type, account_id, income_source_id, amount, transaction_date)
                         values ('income', $1, $2, 0, '2026-01-01')`, [b1, await source(U1, 'Convomax Salary')])).rejects.toThrow(/amount_check/);
  });

  it('isolates users (RLS) and prevents referencing another user\'s account', async () => {
    expect((await as(U2, 'select * from public.transactions')).length).toBe(0);
    const u1Bank = await acct(U1, 'Bank Account 1');
    expect((await as(U2, 'select * from public.accounts where id = $1', [u1Bank])).length).toBe(0);
    await expect(as(U2, `insert into public.transactions (transaction_type, account_id, income_source_id, amount, transaction_date)
                         values ('income', $1, $2, 10, '2026-01-01')`, [u1Bank, await source(U2, 'Extra Revenue')])).rejects.toThrow();
    await expect(as(U2, `update public.transactions set amount = 1 where true`)).resolves.toEqual([]);
    expect(await balance(U1, 'Bank Account 1')).toBe(46799.5);
  });

  it('blocks archiving an account that still holds money, and new activity on archived accounts', async () => {
    await expect(as(U1, `update public.accounts set is_archived = true where name = 'Bank Account 1'`)).rejects.toThrow(/before archiving/);
    await as(U1, `insert into public.accounts (name, account_type) values ('Old Wallet', 'wallet')`);
    await as(U1, `update public.accounts set is_archived = true where name = 'Old Wallet'`);
    await expect(income(U1, 'Old Wallet', 10)).rejects.toThrow(/archived/);
  });

  it('cannot delete an account that has transactions', async () => {
    await expect(as(U1, `delete from public.accounts where name = 'Bank Account 1'`)).rejects.toThrow(/foreign key/);
  });

  it('posts recurring occurrences atomically with month-end clamping', async () => {
    const rule = await one(U1, `insert into public.recurring_rules (name, transaction_type, account_id, income_source_id, amount, start_date)
                                values ('Salary', 'income', $1, $2, 45000, '2026-01-31') returning id`,
      [await acct(U1, 'Bank Account 2'), await source(U1, 'Convomax Salary')]);
    const t1 = await one(U1, 'select * from public.post_recurring($1)', [rule.id]);
    const t2 = await one(U1, 'select * from public.post_recurring($1)', [rule.id]);
    await one(U1, 'select * from public.skip_recurring($1)', [rule.id]);
    const t4 = await one(U1, 'select * from public.post_recurring($1)', [rule.id]);
    const iso = (d) => new Date(d).toISOString().slice(0, 10);
    expect([iso(t1.transaction_date), iso(t2.transaction_date), iso(t4.transaction_date)]).toEqual(['2026-01-31', '2026-02-28', '2026-04-30']);
    expect(Number((await one(U1, 'select period_index from public.recurring_rules where id = $1', [rule.id])).period_index)).toBe(4);
  });

  it('a recurring expense that would overdraw is rejected without advancing the rule', async () => {
    const rule = await one(U1, `insert into public.recurring_rules (name, transaction_type, account_id, category_id, payment_mode, amount, start_date)
                                values ('Rent', 'expense', $1, $2, 'bank', 999999, '2026-01-01') returning id`,
      [await acct(U1, 'Cash in Hand'), await category(U1, 'Bills')]);
    await expect(one(U1, 'select * from public.post_recurring($1)', [rule.id])).rejects.toThrow(/Insufficient balance/);
    expect(Number((await one(U1, 'select period_index from public.recurring_rules where id = $1', [rule.id])).period_index)).toBe(0);
  });

  it('restores a backup atomically, validating the final state only', async () => {
    const id = () => crypto.randomUUID();
    const a1 = id(), a2 = id(), s1 = id(), c1 = id();
    const good = {
      accounts: [{ id: a1, name: 'Wallet', account_type: 'cash', opening_balance: 0 }, { id: a2, name: 'Bank', account_type: 'bank', opening_balance: 100 }],
      sources: [{ id: s1, name: 'Job' }], categories: [{ id: c1, name: 'Food' }],
      // expense listed BEFORE the income that funds it — fine, checks are deferred to commit
      transactions: [
        { id: id(), transaction_type: 'expense', account_id: a1, category_id: c1, payment_mode: 'cash', amount: 50, transaction_date: '2026-02-02' },
        { id: id(), transaction_type: 'income', account_id: a1, income_source_id: s1, amount: 80, transaction_date: '2026-02-01' },
        { id: id(), transaction_type: 'transfer', account_id: a2, to_account_id: a1, amount: 20, transaction_date: '2026-02-03' },
      ],
      budgets: [{ id: id(), category_id: null, amount: 500 }], goals: [], recurring: [],
    };
    await one(U2, 'select public.restore_backup($1)', [JSON.stringify(good)]);
    expect(await balance(U2, 'Wallet')).toBe(50);
    expect(await balance(U2, 'Bank')).toBe(80);

    const bad = structuredClone(good);
    for (const c of ['accounts', 'sources', 'categories']) bad[c].forEach((r) => (r.id = r.id.replace(/^.{8}/, 'aaaaaaaa')));
    bad.transactions = [{ id: id(), transaction_type: 'expense', account_id: bad.accounts[0].id, category_id: bad.categories[0].id,
      payment_mode: 'cash', amount: 1, transaction_date: '2026-02-02' }];
    await expect(one(U2, 'select public.restore_backup($1)', [JSON.stringify(bad)])).rejects.toThrow(/Insufficient balance in "Wallet"/);
    // nothing changed
    expect(await balance(U2, 'Wallet')).toBe(50);
    expect((await as(U2, 'select * from public.transactions')).length).toBe(3);
  });

  it('app-generated data (via the Supabase mapping) restores with balances identical to the app\'s', async () => {
    const sample = generateSampleState({ year: 2026 });
    const payload = {};
    for (const c of Object.keys(TABLES)) payload[c] = sample[c].map((r) => toDb(c, r, { includeReadOnly: c === 'transactions' }));
    await one(U2, 'select public.restore_backup($1)', [JSON.stringify(payload)]);
    const appBalances = computeBalances(sample.accounts, sample.transactions);
    const rows = await as(U2, 'select account_id, balance from public.account_balances');
    expect(rows.length).toBe(sample.accounts.length);
    for (const r of rows) expect(Math.round(Number(r.balance) * 100)).toBe(appBalances.get(r.account_id));
    const back = (await as(U2, 'select * from public.transactions')).map((r) => fromDb('transactions', {
      ...r, transaction_date: new Date(r.transaction_date).toISOString().slice(0, 10) }));
    expect(back.length).toBe(sample.transactions.length);
  });

  it('drop_all.sql removes everything so the schema can be reinstalled', async () => {
    await db.exec(dropAll);
    await db.exec(schema);
    expect((await db.query(`select count(*)::int as n from public.accounts`)).rows[0].n).toBe(0);
  });
});
