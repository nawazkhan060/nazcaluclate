-- =====================================================================
--  Ledgerly — Personal Finance Management System
--  Supabase (PostgreSQL) schema, version 2 (multi-account ledger)
--
--  Run this whole file once in: Supabase Dashboard → SQL Editor → New query.
--  If you previously ran the v1 schema (supabase/legacy/schema.v1.sql), run
--  supabase/drop_all.sql first — v2 is not an in-place upgrade.
--
--  Financial integrity model
--  * transactions is the single source of truth. Account balances are NEVER
--    stored; they are derived as
--        opening_balance + income − expenses − transfers out + transfers in
--    (see view public.account_balances), so they cannot drift or double-count,
--    and editing or deleting a transaction recalculates them automatically.
--  * Every transaction belongs to exactly one shape (check constraint):
--        income   → account_id receives the money, needs an income source
--        expense  → account_id pays, needs a category and payment mode
--        transfer → account_id → to_account_id (different accounts),
--                   no source/category, never counted as income or expense
--  * A DEFERRABLE constraint trigger runs at COMMIT for every insert, update
--    and delete. It locks each account whose balance went down (in id order,
--    to avoid deadlocks), recomputes its balance from the committed records
--    and rejects the whole database transaction if a non-overdraft account
--    would end below zero. Concurrent writes on the same account serialize.
--  * Composite foreign keys (id, user_id) guarantee a transaction can only
--    reference the same user's accounts, sources and categories.
--  * Row Level Security: each user can only read and write their own rows.
--  * Every UPDATE/DELETE of a transaction is copied to an audit log.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Types
-- ---------------------------------------------------------------------
create type public.account_type         as enum ('cash', 'bank', 'upi', 'savings', 'wallet', 'card', 'other');
create type public.transaction_type     as enum ('income', 'expense', 'transfer');
create type public.payment_mode         as enum ('cash', 'upi', 'bank', 'card');
create type public.recurrence_frequency as enum ('weekly', 'monthly', 'quarterly', 'yearly');

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null default '' check (char_length(name) <= 100),
  email       text,
  currency    text not null default 'INR' check (char_length(currency) = 3),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 3. Accounts (money sources: cash, banks, UPI, savings, custom)
-- ---------------------------------------------------------------------
create table public.accounts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 1 and 60),
  account_type     public.account_type not null default 'other',
  opening_balance  numeric(14, 2) not null default 0 check (abs(opening_balance) <= 999999999999.99),
  allow_overdraft  boolean not null default false,
  color            text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  is_archived      boolean not null default false,
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id)
);
create unique index accounts_user_name_uq on public.accounts (user_id, lower(btrim(name)));
create trigger accounts_updated_at before update on public.accounts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 4. Income sources and expense categories
-- ---------------------------------------------------------------------
create table public.income_sources (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 100),
  color        text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  is_archived  boolean not null default false,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, user_id)
);
create unique index income_sources_user_name_uq on public.income_sources (user_id, lower(btrim(name)));
create trigger income_sources_updated_at before update on public.income_sources
  for each row execute function public.set_updated_at();

create table public.expense_categories (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 100),
  color        text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  icon         text check (char_length(icon) <= 50),
  is_archived  boolean not null default false,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, user_id)
);
create unique index expense_categories_user_name_uq on public.expense_categories (user_id, lower(btrim(name)));
create trigger expense_categories_updated_at before update on public.expense_categories
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 5. Recurring rules (salary, rent, subscriptions …)
--    The n-th occurrence is start_date + n periods; period_index counts how
--    many occurrences have been posted or skipped.
-- ---------------------------------------------------------------------
create table public.recurring_rules (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name              text not null check (char_length(btrim(name)) between 1 and 100),
  transaction_type  public.transaction_type not null check (transaction_type in ('income', 'expense')),
  account_id        uuid not null,
  income_source_id  uuid,
  category_id       uuid,
  payment_mode      public.payment_mode,
  amount            numeric(14, 2) not null check (amount > 0 and amount <= 999999999999.99),
  description       text check (char_length(description) <= 500),
  frequency         public.recurrence_frequency not null default 'monthly',
  start_date        date not null check (start_date between date '2000-01-01' and date '2100-12-31'),
  end_date          date,
  period_index      integer not null default 0 check (period_index >= 0),
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, user_id),
  constraint recurring_dates_chk check (end_date is null or end_date >= start_date),
  constraint recurring_shape_chk check (
       (transaction_type = 'income'  and income_source_id is not null and category_id is null)
    or (transaction_type = 'expense' and category_id is not null and income_source_id is null and payment_mode is not null)
  ),
  constraint recurring_account_fk  foreign key (account_id, user_id)       references public.accounts (id, user_id) on delete cascade,
  constraint recurring_source_fk   foreign key (income_source_id, user_id) references public.income_sources (id, user_id) on delete restrict,
  constraint recurring_category_fk foreign key (category_id, user_id)      references public.expense_categories (id, user_id) on delete restrict
);
create trigger recurring_rules_updated_at before update on public.recurring_rules
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 6. Transactions — the single source of truth
-- ---------------------------------------------------------------------
create table public.transactions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  transaction_type   public.transaction_type not null,
  account_id         uuid not null,      -- income: receiving · expense: paying · transfer: from
  to_account_id      uuid,               -- transfer only: destination
  income_source_id   uuid,               -- income only
  category_id        uuid,               -- expense only
  payment_mode       public.payment_mode,
  amount             numeric(14, 2) not null check (amount > 0 and amount <= 999999999999.99),
  transaction_date   date not null check (transaction_date between date '2000-01-01' and date '2100-12-31'),
  description        text check (char_length(description) <= 500),
  recurring_rule_id  uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint transactions_shape_chk check (
       (transaction_type = 'income'
          and income_source_id is not null and category_id is null and to_account_id is null)
    or (transaction_type = 'expense'
          and category_id is not null and payment_mode is not null
          and income_source_id is null and to_account_id is null)
    or (transaction_type = 'transfer'
          and to_account_id is not null and to_account_id <> account_id
          and income_source_id is null and category_id is null)
  ),
  constraint transactions_account_fk    foreign key (account_id, user_id)        references public.accounts (id, user_id) on delete restrict,
  constraint transactions_to_account_fk foreign key (to_account_id, user_id)     references public.accounts (id, user_id) on delete restrict,
  constraint transactions_source_fk     foreign key (income_source_id, user_id)  references public.income_sources (id, user_id) on delete restrict,
  constraint transactions_category_fk   foreign key (category_id, user_id)       references public.expense_categories (id, user_id) on delete restrict,
  constraint transactions_recurring_fk  foreign key (recurring_rule_id, user_id) references public.recurring_rules (id, user_id) on delete set null (recurring_rule_id)
);
create index transactions_user_date_idx  on public.transactions (user_id, transaction_date desc);
create index transactions_account_idx    on public.transactions (account_id);
create index transactions_to_account_idx on public.transactions (to_account_id) where to_account_id is not null;
create index transactions_category_idx   on public.transactions (category_id) where category_id is not null;
create index transactions_source_idx     on public.transactions (income_source_id) where income_source_id is not null;
create index transactions_recurring_idx  on public.transactions (recurring_rule_id) where recurring_rule_id is not null;
create trigger transactions_updated_at before update on public.transactions
  for each row execute function public.set_updated_at();

-- 6a. New activity cannot be booked to an archived account.
create or replace function public.check_transaction_accounts()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  if tg_op = 'INSERT' or new.account_id is distinct from old.account_id
     or new.to_account_id is distinct from old.to_account_id then
    select a.name into v_name from public.accounts a
     where a.id in (new.account_id, new.to_account_id) and a.is_archived
       and (tg_op = 'INSERT' or a.id not in (old.account_id, coalesce(old.to_account_id, old.account_id)))
     limit 1;
    if v_name is not null then
      raise exception 'Account "%" is archived', v_name using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger transactions_check_accounts before insert or update on public.transactions
  for each row execute function public.check_transaction_accounts();

-- 6b. Balance effects of one transaction: (account, signed delta) rows.
create or replace function public.tx_effects(p_type public.transaction_type, p_account uuid, p_to uuid, p_amount numeric)
returns table (account_id uuid, delta numeric)
language sql immutable set search_path = '' as $$
  select p_account, case when p_type = 'income' then p_amount else -p_amount end where p_type is not null
  union all
  select p_to, p_amount where p_type = 'transfer'
$$;

-- 6c. Balance of one account computed from committed records.
create or replace function public.compute_account_balance(p_account uuid)
returns numeric language sql volatile security definer set search_path = '' as $$
  select a.opening_balance
       + coalesce((select sum(case when t.transaction_type = 'income' then t.amount else -t.amount end)
                     from public.transactions t where t.account_id = a.id), 0)
       + coalesce((select sum(t.amount) from public.transactions t where t.to_account_id = a.id), 0)
    from public.accounts a where a.id = p_account
$$;

-- 6d. The overdraft guard (deferred to COMMIT; see header).
create or replace function public.enforce_account_balances()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  o_type public.transaction_type; o_acct uuid; o_to uuid; o_amt numeric := 0;
  n_type public.transaction_type; n_acct uuid; n_to uuid; n_amt numeric := 0;
  r       record;
  v_acc   record;
  v_bal   numeric;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    o_type := old.transaction_type; o_acct := old.account_id; o_to := old.to_account_id; o_amt := old.amount;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    n_type := new.transaction_type; n_acct := new.account_id; n_to := new.to_account_id; n_amt := new.amount;
  end if;

  for r in
    select e.account_id, sum(e.delta) as delta
      from (select * from public.tx_effects(o_type, o_acct, o_to, -o_amt)
            union all
            select * from public.tx_effects(n_type, n_acct, n_to, n_amt)) e
     where e.account_id is not null
     group by e.account_id
    having sum(e.delta) < 0
     order by e.account_id
  loop
    -- NO KEY UPDATE serializes balance checks without conflicting with FK checks.
    select a.id, a.name, a.allow_overdraft into v_acc
      from public.accounts a where a.id = r.account_id for no key update;
    if not found or v_acc.allow_overdraft then
      continue;
    end if;
    v_bal := public.compute_account_balance(r.account_id);
    if v_bal < 0 then
      raise exception 'Insufficient balance in "%": this would leave it at %.', v_acc.name, to_char(v_bal, 'FM9999999999990.00')
        using errcode = 'P0001',
              hint = 'Reduce the amount, pay from another account, or enable overdraft for this account.';
    end if;
  end loop;
  return null;
end;
$$;
create constraint trigger transactions_enforce_balances
  after insert or update or delete on public.transactions
  deferrable initially deferred
  for each row execute function public.enforce_account_balances();

-- 6e. Account edits that lower the balance (opening balance, overdraft off,
--     archiving) are checked the same way.
create or replace function public.check_account_update()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_bal numeric;
begin
  if tg_op = 'INSERT' then
    if new.opening_balance < 0 and not new.allow_overdraft then
      raise exception 'Opening balance of "%" cannot be negative unless overdraft is enabled', new.name using errcode = 'P0001';
    end if;
    return new;
  end if;
  if new.opening_balance is distinct from old.opening_balance
     or new.allow_overdraft is distinct from old.allow_overdraft
     or new.is_archived is distinct from old.is_archived then
    v_bal := public.compute_account_balance(new.id) - old.opening_balance + new.opening_balance;
    if v_bal < 0 and not new.allow_overdraft
       and (new.opening_balance < old.opening_balance or (old.allow_overdraft and not new.allow_overdraft)) then
      raise exception 'Account "%" would have a negative balance (%)', new.name, v_bal using errcode = 'P0001';
    end if;
    if new.is_archived and not old.is_archived and v_bal <> 0 then
      raise exception 'Move the remaining balance (%) out of "%" before archiving it', v_bal, new.name using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger accounts_check_update before insert or update on public.accounts
  for each row execute function public.check_account_update();

-- ---------------------------------------------------------------------
-- 7. Audit log (edited and deleted transactions are never lost)
-- ---------------------------------------------------------------------
create table public.transaction_audit_log (
  id              bigint generated always as identity primary key,
  transaction_id  uuid not null,
  user_id         uuid not null references auth.users (id) on delete cascade,
  action          text not null check (action in ('UPDATE', 'DELETE')),
  old_data        jsonb not null,
  new_data        jsonb,
  changed_at      timestamptz not null default now()
);
create index transaction_audit_log_user_idx on public.transaction_audit_log (user_id, changed_at desc);

create or replace function public.log_transaction_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    insert into public.transaction_audit_log (transaction_id, user_id, action, old_data, new_data)
    values (old.id, old.user_id, 'UPDATE', to_jsonb(old), to_jsonb(new));
    return new;
  end if;
  insert into public.transaction_audit_log (transaction_id, user_id, action, old_data)
  values (old.id, old.user_id, 'DELETE', to_jsonb(old));
  return old;
end;
$$;
create trigger transactions_audit after update or delete on public.transactions
  for each row execute function public.log_transaction_change();

-- ---------------------------------------------------------------------
-- 8. Budgets (monthly; category_id NULL = overall monthly budget)
-- ---------------------------------------------------------------------
create table public.budgets (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id  uuid,
  amount       numeric(14, 2) not null check (amount > 0 and amount <= 999999999999.99),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint budgets_category_fk foreign key (category_id, user_id)
    references public.expense_categories (id, user_id) on delete cascade,
  constraint budgets_unique unique nulls not distinct (user_id, category_id)
);
create trigger budgets_updated_at before update on public.budgets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 9. Savings goals (progress = linked account balance, or a manual amount)
-- ---------------------------------------------------------------------
create table public.savings_goals (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (char_length(btrim(name)) between 1 and 100),
  target_amount  numeric(14, 2) not null check (target_amount > 0 and target_amount <= 999999999999.99),
  target_date    date,
  account_id     uuid,
  saved_amount   numeric(14, 2) not null default 0 check (saved_amount >= 0 and saved_amount <= 999999999999.99),
  color          text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint savings_goals_account_fk foreign key (account_id, user_id)
    references public.accounts (id, user_id) on delete set null (account_id)
);
create trigger savings_goals_updated_at before update on public.savings_goals
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 10. Derived balances (read-only, respects the caller's RLS)
-- ---------------------------------------------------------------------
create view public.account_balances with (security_invoker = true) as
select a.id as account_id, a.user_id, a.name, a.account_type, a.opening_balance,
       coalesce(sum(t.amount) filter (where t.transaction_type = 'income'   and t.account_id = a.id), 0)    as total_income,
       coalesce(sum(t.amount) filter (where t.transaction_type = 'expense'  and t.account_id = a.id), 0)    as total_expense,
       coalesce(sum(t.amount) filter (where t.transaction_type = 'transfer' and t.to_account_id = a.id), 0) as transfers_in,
       coalesce(sum(t.amount) filter (where t.transaction_type = 'transfer' and t.account_id = a.id), 0)    as transfers_out,
       a.opening_balance
       + coalesce(sum(case when t.account_id = a.id and t.transaction_type = 'income' then t.amount
                           when t.account_id = a.id then -t.amount
                           when t.to_account_id = a.id then t.amount end), 0) as balance
  from public.accounts a
  left join public.transactions t on t.account_id = a.id or t.to_account_id = a.id
 group by a.id;

-- ---------------------------------------------------------------------
-- 11. Recurring occurrences (atomic: insert transaction + advance rule)
-- ---------------------------------------------------------------------
create or replace function public.recurring_due_date(p_start date, p_freq public.recurrence_frequency, p_index int)
returns date language sql immutable set search_path = '' as $$
  select case p_freq
           when 'weekly'    then p_start + 7 * p_index
           when 'monthly'   then (p_start + make_interval(months => p_index))::date
           when 'quarterly' then (p_start + make_interval(months => 3 * p_index))::date
           when 'yearly'    then (p_start + make_interval(months => 12 * p_index))::date
         end
$$;

create or replace function public.post_recurring(p_rule_id uuid, p_amount numeric default null, p_date date default null)
returns public.transactions
language plpgsql security invoker set search_path = '' as $$
declare
  v_rule public.recurring_rules;
  v_due  date;
  v_tx   public.transactions;
begin
  select * into v_rule from public.recurring_rules
   where id = p_rule_id and user_id = auth.uid() for update;
  if not found then raise exception 'Recurring rule not found' using errcode = 'P0002'; end if;
  if not v_rule.is_active then raise exception 'This recurring rule is paused' using errcode = 'P0001'; end if;
  v_due := public.recurring_due_date(v_rule.start_date, v_rule.frequency, v_rule.period_index);
  if v_rule.end_date is not null and v_due > v_rule.end_date then
    raise exception 'This recurring rule has ended' using errcode = 'P0001';
  end if;

  insert into public.transactions (user_id, transaction_type, account_id, income_source_id, category_id,
                                   payment_mode, amount, transaction_date, description, recurring_rule_id)
  values (v_rule.user_id, v_rule.transaction_type, v_rule.account_id, v_rule.income_source_id, v_rule.category_id,
          v_rule.payment_mode, coalesce(p_amount, v_rule.amount), coalesce(p_date, v_due),
          coalesce(v_rule.description, v_rule.name), v_rule.id)
  returning * into v_tx;

  update public.recurring_rules set period_index = period_index + 1 where id = v_rule.id;
  return v_tx;
end;
$$;

create or replace function public.skip_recurring(p_rule_id uuid)
returns public.recurring_rules
language plpgsql security invoker set search_path = '' as $$
declare
  v_rule public.recurring_rules;
begin
  update public.recurring_rules set period_index = period_index + 1
   where id = p_rule_id and user_id = auth.uid()
  returning * into v_rule;
  if not found then raise exception 'Recurring rule not found' using errcode = 'P0002'; end if;
  return v_rule;
end;
$$;

-- ---------------------------------------------------------------------
-- 12. Restore a backup atomically (replaces ALL of the caller's data).
--     Balance checks are deferred to commit, so the order of rows inside
--     the backup does not matter — only the final state must be valid.
-- ---------------------------------------------------------------------
create or replace function public.restore_backup(p_data jsonb)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;

  delete from public.transactions       where user_id = v_uid;
  delete from public.recurring_rules    where user_id = v_uid;
  delete from public.budgets            where user_id = v_uid;
  delete from public.savings_goals      where user_id = v_uid;
  delete from public.accounts           where user_id = v_uid;
  delete from public.expense_categories where user_id = v_uid;
  delete from public.income_sources     where user_id = v_uid;

  insert into public.accounts (id, user_id, name, account_type, opening_balance, allow_overdraft, color, is_archived, sort_order)
  select x.id, v_uid, x.name, x.account_type, x.opening_balance, coalesce(x.allow_overdraft, false), x.color, coalesce(x.is_archived, false), coalesce(x.sort_order, 0)
    from jsonb_to_recordset(coalesce(p_data -> 'accounts', '[]')) as x(
      id uuid, name text, account_type public.account_type, opening_balance numeric, allow_overdraft boolean,
      color text, is_archived boolean, sort_order int);

  insert into public.income_sources (id, user_id, name, color, is_archived, sort_order)
  select x.id, v_uid, x.name, x.color, coalesce(x.is_archived, false), coalesce(x.sort_order, 0)
    from jsonb_to_recordset(coalesce(p_data -> 'sources', '[]')) as x(id uuid, name text, color text, is_archived boolean, sort_order int);

  insert into public.expense_categories (id, user_id, name, color, icon, is_archived, sort_order)
  select x.id, v_uid, x.name, x.color, x.icon, coalesce(x.is_archived, false), coalesce(x.sort_order, 0)
    from jsonb_to_recordset(coalesce(p_data -> 'categories', '[]')) as x(id uuid, name text, color text, icon text, is_archived boolean, sort_order int);

  insert into public.recurring_rules (id, user_id, name, transaction_type, account_id, income_source_id, category_id, payment_mode,
                                      amount, description, frequency, start_date, end_date, period_index, is_active)
  select x.id, v_uid, x.name, x.transaction_type, x.account_id, x.income_source_id, x.category_id, x.payment_mode,
         x.amount, x.description, x.frequency, x.start_date, x.end_date, coalesce(x.period_index, 0), coalesce(x.is_active, true)
    from jsonb_to_recordset(coalesce(p_data -> 'recurring', '[]')) as x(
      id uuid, name text, transaction_type public.transaction_type, account_id uuid, income_source_id uuid, category_id uuid,
      payment_mode public.payment_mode, amount numeric, description text, frequency public.recurrence_frequency,
      start_date date, end_date date, period_index int, is_active boolean);

  -- Archived accounts may hold historical rows: un-archive while inserting, then restore the flag.
  update public.accounts set is_archived = false where user_id = v_uid and is_archived;

  insert into public.transactions (id, user_id, transaction_type, account_id, to_account_id, income_source_id, category_id,
                                   payment_mode, amount, transaction_date, description, recurring_rule_id, created_at)
  select x.id, v_uid, x.transaction_type, x.account_id, x.to_account_id, x.income_source_id, x.category_id,
         x.payment_mode, x.amount, x.transaction_date, x.description, x.recurring_rule_id, coalesce(x.created_at, now())
    from jsonb_to_recordset(coalesce(p_data -> 'transactions', '[]')) as x(
      id uuid, transaction_type public.transaction_type, account_id uuid, to_account_id uuid, income_source_id uuid,
      category_id uuid, payment_mode public.payment_mode, amount numeric, transaction_date date, description text,
      recurring_rule_id uuid, created_at timestamptz);

  update public.accounts a set is_archived = true
    from jsonb_to_recordset(coalesce(p_data -> 'accounts', '[]')) as x(id uuid, is_archived boolean)
   where a.id = x.id and a.user_id = v_uid and coalesce(x.is_archived, false);

  insert into public.budgets (id, user_id, category_id, amount)
  select x.id, v_uid, x.category_id, x.amount
    from jsonb_to_recordset(coalesce(p_data -> 'budgets', '[]')) as x(id uuid, category_id uuid, amount numeric);

  insert into public.savings_goals (id, user_id, name, target_amount, target_date, account_id, saved_amount, color)
  select x.id, v_uid, x.name, x.target_amount, x.target_date, x.account_id, coalesce(x.saved_amount, 0), x.color
    from jsonb_to_recordset(coalesce(p_data -> 'goals', '[]')) as x(
      id uuid, name text, target_amount numeric, target_date date, account_id uuid, saved_amount numeric, color text);

  return jsonb_build_object(
    'accounts',     (select count(*) from public.accounts     where user_id = v_uid),
    'transactions', (select count(*) from public.transactions where user_id = v_uid));
end;
$$;

-- ---------------------------------------------------------------------
-- 13. New-user bootstrap: profile + default accounts, sources, categories
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''), new.email);

  insert into public.accounts (user_id, name, account_type, color, sort_order) values
    (new.id, 'Cash in Hand',    'cash',    '#0f766e', 0),
    (new.id, 'Bank Account 1',  'bank',    '#1e3a8a', 1),
    (new.id, 'Bank Account 2',  'bank',    '#2563eb', 2),
    (new.id, 'UPI Account',     'upi',     '#7c3aed', 3),
    (new.id, 'Savings Account', 'savings', '#0891b2', 4);

  insert into public.income_sources (user_id, name, color, sort_order) values
    (new.id, 'Shyno Tech Salary',   '#257de0', 0),
    (new.id, 'Convomax Salary',     '#00b894', 1),
    (new.id, 'Nashthetics Revenue', '#6a4ce2', 2),
    (new.id, 'Extra Revenue',       '#f47230', 3);

  insert into public.expense_categories (user_id, name, color, icon, sort_order) values
    (new.id, 'Wi-Fi',          '#257de0', 'wifi',         0),
    (new.id, 'Travelling',     '#f47230', 'bus',          1),
    (new.id, 'Food',           '#00b894', 'utensils',     2),
    (new.id, 'Shopping',       '#f2a600', 'shopping-bag', 3),
    (new.id, 'Bills',          '#ee7fac', 'receipt',      4),
    (new.id, 'Travel / Trips', '#6a4ce2', 'plane',        5),
    (new.id, 'Extra Expenses', '#64748b', 'wallet',       6);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 14. Row Level Security and privileges
-- ---------------------------------------------------------------------
alter table public.profiles              enable row level security;
alter table public.accounts              enable row level security;
alter table public.income_sources        enable row level security;
alter table public.expense_categories    enable row level security;
alter table public.recurring_rules       enable row level security;
alter table public.transactions          enable row level security;
alter table public.transaction_audit_log enable row level security;
alter table public.budgets               enable row level security;
alter table public.savings_goals         enable row level security;

create policy "own profile: select" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "own profile: update" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['accounts', 'income_sources', 'expense_categories', 'recurring_rules',
                           'transactions', 'budgets', 'savings_goals'] loop
    execute format(
      'create policy "own rows: all" on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end;
$$;

create policy "own audit: select" on public.transaction_audit_log
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on public.accounts, public.income_sources, public.expense_categories,
  public.recurring_rules, public.transactions, public.budgets, public.savings_goals to authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.transaction_audit_log, public.account_balances to authenticated;

revoke all on function public.post_recurring(uuid, numeric, date), public.skip_recurring(uuid),
  public.restore_backup(jsonb) from public, anon;
-- Internal helpers (security definer) are never callable through the API.
revoke all on function public.compute_account_balance(uuid), public.enforce_account_balances(),
  public.check_account_update(), public.check_transaction_accounts(), public.log_transaction_change(),
  public.handle_new_user() from public, anon, authenticated;
grant execute on function public.post_recurring(uuid, numeric, date), public.skip_recurring(uuid),
  public.restore_backup(jsonb) to authenticated;
