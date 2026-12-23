-- =====================================================================
--  Personal Finance & Monthly Money Manager — Supabase (PostgreSQL) schema
--  Run this whole file once in: Supabase Dashboard → SQL Editor → New query
--
--  Design notes
--  * Authentication uses Supabase Auth (auth.users). Passwords are hashed
--    and stored by Supabase; we never store them ourselves.
--  * public.profiles holds the app-level user data (name, email, prefs).
--  * Every table carries user_id and has Row Level Security (RLS), so a
--    user can only ever read and write their own rows.
--  * Transactions are the ONLY source of truth for money in or out.
--    Monthly totals and balances are always computed from them, never
--    stored, so nothing can be double-counted or go stale.
--  * opening_balances holds optional manual "anchors" (e.g. your real bank
--    balance when you start). Months without an anchor carry forward the
--    previous month's closing balance automatically.
--  * Every UPDATE/DELETE of a transaction is copied to an audit log, so
--    earlier financial records are never lost.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Enum types
-- ---------------------------------------------------------------------
create type public.transaction_type     as enum ('income', 'expense');
create type public.payment_method       as enum ('cash', 'upi', 'bank');
create type public.income_source_type   as enum ('salary', 'business', 'freelance', 'investment', 'other');
create type public.recurrence_frequency as enum ('weekly', 'monthly', 'quarterly', 'yearly');

-- ---------------------------------------------------------------------
-- 2. Shared trigger function: keep updated_at current
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null default '' check (char_length(name) <= 100),
  email       text,
  currency    text not null default 'INR' check (char_length(currency) = 3),
  theme       text not null default 'light' check (theme in ('light', 'dark', 'system')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 4. Income sources (unlimited per user)
-- ---------------------------------------------------------------------
create table public.income_sources (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  source_name  text not null check (char_length(btrim(source_name)) between 1 and 100),
  source_type  public.income_source_type not null default 'other',
  color        text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  is_default   boolean not null default false,
  is_archived  boolean not null default false,   -- hide instead of delete when it has history
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, user_id)                            -- target for ownership-checked foreign keys
);

create unique index income_sources_user_name_uq
  on public.income_sources (user_id, lower(btrim(source_name)));

create trigger income_sources_updated_at
  before update on public.income_sources
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 5. Expense categories (unlimited per user)
-- ---------------------------------------------------------------------
create table public.expense_categories (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  category_name  text not null check (char_length(btrim(category_name)) between 1 and 100),
  color          text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  icon           text check (char_length(icon) <= 50),
  is_default     boolean not null default false,
  is_archived    boolean not null default false,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, user_id)
);

create unique index expense_categories_user_name_uq
  on public.expense_categories (user_id, lower(btrim(category_name)));

create trigger expense_categories_updated_at
  before update on public.expense_categories
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 6. Recurring rules (templates; the app asks for confirmation before
--    turning each due occurrence into a real transaction)
-- ---------------------------------------------------------------------
create table public.recurring_rules (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  transaction_type  public.transaction_type not null,
  category_id       uuid,
  income_source_id  uuid,
  amount            numeric(14, 2) not null check (amount > 0 and amount <= 999999999999.99),
  payment_method    public.payment_method,
  description       text check (char_length(description) <= 500),
  frequency         public.recurrence_frequency not null default 'monthly',
  interval_count    smallint not null default 1 check (interval_count between 1 and 12),
  start_date        date not null,
  end_date          date,
  next_due_date     date not null,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, user_id),
  constraint recurring_rules_dates_chk check (end_date is null or end_date >= start_date),
  constraint recurring_rules_type_link_chk check (
       (transaction_type = 'income'  and income_source_id is not null and category_id is null)
    or (transaction_type = 'expense' and category_id is not null and income_source_id is null
                                     and payment_method is not null)
  ),
  constraint recurring_rules_category_fk foreign key (category_id, user_id)
    references public.expense_categories (id, user_id) on delete restrict,
  constraint recurring_rules_source_fk foreign key (income_source_id, user_id)
    references public.income_sources (id, user_id) on delete restrict
);

create index recurring_rules_user_due_idx
  on public.recurring_rules (user_id, next_due_date) where is_active;

create trigger recurring_rules_updated_at
  before update on public.recurring_rules
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 7. Transactions — the single source of truth
-- ---------------------------------------------------------------------
create table public.transactions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  transaction_type   public.transaction_type not null,
  category_id        uuid,            -- set for expenses only
  income_source_id   uuid,            -- set for income only
  amount             numeric(14, 2) not null check (amount > 0 and amount <= 999999999999.99),
  transaction_date   date not null check (transaction_date >= date '2000-01-01'),
  payment_method     public.payment_method,   -- required for expenses, optional for income
  description        text check (char_length(description) <= 500),
  recurring_rule_id  uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  -- An income row must point at a source; an expense row at a category.
  constraint transactions_type_link_chk check (
       (transaction_type = 'income'  and income_source_id is not null and category_id is null)
    or (transaction_type = 'expense' and category_id is not null and income_source_id is null
                                     and payment_method is not null)
  ),
  -- Composite keys also guarantee the source/category belongs to the SAME user.
  constraint transactions_category_fk foreign key (category_id, user_id)
    references public.expense_categories (id, user_id) on delete restrict,
  constraint transactions_source_fk foreign key (income_source_id, user_id)
    references public.income_sources (id, user_id) on delete restrict,
  constraint transactions_recurring_fk foreign key (recurring_rule_id, user_id)
    references public.recurring_rules (id, user_id) on delete set null (recurring_rule_id)
);

create index transactions_user_date_idx      on public.transactions (user_id, transaction_date desc);
create index transactions_user_type_date_idx on public.transactions (user_id, transaction_type, transaction_date);
create index transactions_category_idx       on public.transactions (category_id)      where category_id is not null;
create index transactions_source_idx         on public.transactions (income_source_id) where income_source_id is not null;
create index transactions_recurring_idx      on public.transactions (recurring_rule_id) where recurring_rule_id is not null;
-- Stops the same recurring occurrence being confirmed twice.
create unique index transactions_recurring_occurrence_uq
  on public.transactions (recurring_rule_id, transaction_date) where recurring_rule_id is not null;

create trigger transactions_updated_at
  before update on public.transactions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 8. Transaction audit log (history is never lost)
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
create index transaction_audit_log_txn_idx  on public.transaction_audit_log (transaction_id);

create or replace function public.log_transaction_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    insert into public.transaction_audit_log (transaction_id, user_id, action, old_data, new_data)
    values (old.id, old.user_id, 'UPDATE', to_jsonb(old), to_jsonb(new));
    return new;
  else
    insert into public.transaction_audit_log (transaction_id, user_id, action, old_data)
    values (old.id, old.user_id, 'DELETE', to_jsonb(old));
    return old;
  end if;
end;
$$;

create trigger transactions_audit
  after update or delete on public.transactions
  for each row execute function public.log_transaction_change();

-- ---------------------------------------------------------------------
-- 9. Opening balance anchors (optional, per month)
-- ---------------------------------------------------------------------
create table public.opening_balances (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  year        smallint not null check (year between 2000 and 2100),
  month       smallint not null check (month between 1 and 12),
  amount      numeric(14, 2) not null check (abs(amount) <= 999999999999.99),  -- may be negative (overdraft)
  note        text check (char_length(note) <= 300),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, year, month)
);

create trigger opening_balances_updated_at
  before update on public.opening_balances
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 10. Budgets (per month; category_id NULL = overall monthly budget)
-- ---------------------------------------------------------------------
create table public.budgets (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  category_id  uuid,
  year         smallint not null check (year between 2000 and 2100),
  month        smallint not null check (month between 1 and 12),
  amount       numeric(14, 2) not null check (amount > 0 and amount <= 999999999999.99),
  warn_at_pct  smallint not null default 80 check (warn_at_pct between 1 and 100),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint budgets_category_fk foreign key (category_id, user_id)
    references public.expense_categories (id, user_id) on delete cascade,
  constraint budgets_unique unique nulls not distinct (user_id, category_id, year, month)
);

create trigger budgets_updated_at
  before update on public.budgets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 11. Savings goals and contributions
-- ---------------------------------------------------------------------
create table public.savings_goals (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  name           text not null check (char_length(btrim(name)) between 1 and 100),
  target_amount  numeric(14, 2) not null check (target_amount > 0 and target_amount <= 999999999999.99),
  target_date    date,
  color          text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  is_completed   boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, user_id)
);

create trigger savings_goals_updated_at
  before update on public.savings_goals
  for each row execute function public.set_updated_at();

create table public.savings_contributions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  goal_id            uuid not null,
  amount             numeric(14, 2) not null check (amount <> 0 and abs(amount) <= 999999999999.99), -- negative = withdrawal
  contribution_date  date not null default current_date,
  note               text check (char_length(note) <= 300),
  created_at         timestamptz not null default now(),
  constraint savings_contributions_goal_fk foreign key (goal_id, user_id)
    references public.savings_goals (id, user_id) on delete cascade
);

create index savings_contributions_goal_idx on public.savings_contributions (goal_id, contribution_date);

-- ---------------------------------------------------------------------
-- 12. New-user bootstrap: profile + default sources and categories
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''), new.email);

  insert into public.income_sources (user_id, source_name, source_type, color, is_default, sort_order) values
    (new.id, 'Shyno Tech Salary',   'salary',   '#16A34A', true, 1),
    (new.id, 'Convomax Salary',     'salary',   '#0EA5E9', true, 2),
    (new.id, 'Nashthetics Revenue', 'business', '#8B5CF6', true, 3),
    (new.id, 'Extra Revenue',       'other',    '#F59E0B', true, 4);

  insert into public.expense_categories (user_id, category_name, color, icon, is_default, sort_order) values
    (new.id, 'Wi-Fi',                       '#3B82F6', 'wifi',          true, 1),
    (new.id, 'Local Travelling',            '#F97316', 'bus',           true, 2),
    (new.id, 'Food',                        '#EF4444', 'utensils',      true, 3),
    (new.id, 'Extra Money / Miscellaneous', '#64748B', 'wallet',        true, 4),
    (new.id, 'Travel / Trips',              '#14B8A6', 'plane',         true, 5);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 13. Row Level Security: each user sees only their own rows
-- ---------------------------------------------------------------------
alter table public.profiles              enable row level security;
alter table public.income_sources        enable row level security;
alter table public.expense_categories    enable row level security;
alter table public.recurring_rules       enable row level security;
alter table public.transactions          enable row level security;
alter table public.transaction_audit_log enable row level security;
alter table public.opening_balances      enable row level security;
alter table public.budgets               enable row level security;
alter table public.savings_goals         enable row level security;
alter table public.savings_contributions enable row level security;

create policy "own profile: select" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "own profile: update" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Full CRUD on own rows for the user-owned tables
do $$
declare
  t text;
begin
  foreach t in array array[
    'income_sources', 'expense_categories', 'recurring_rules', 'transactions',
    'opening_balances', 'budgets', 'savings_goals', 'savings_contributions'
  ] loop
    execute format(
      'create policy "own rows: all" on public.%I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))', t);
  end loop;
end;
$$;

-- Audit log is read-only for users (rows are written by the trigger only)
create policy "own audit: select" on public.transaction_audit_log
  for select to authenticated using (user_id = (select auth.uid()));

-- Anonymous visitors get nothing
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------
-- 14. Reporting: monthly totals view (respects RLS of the caller)
-- ---------------------------------------------------------------------
create view public.monthly_totals
with (security_invoker = true) as
select
  t.user_id,
  extract(year  from t.transaction_date)::int as year,
  extract(month from t.transaction_date)::int as month,
  coalesce(sum(t.amount) filter (where t.transaction_type = 'income'),  0)::numeric(14, 2) as total_income,
  coalesce(sum(t.amount) filter (where t.transaction_type = 'expense'), 0)::numeric(14, 2) as total_expenses,
  coalesce(sum(case when t.transaction_type = 'income' then t.amount else -t.amount end), 0)::numeric(14, 2) as net
from public.transactions t
group by t.user_id, 2, 3;

-- ---------------------------------------------------------------------
-- 15. Monthly overview (Jan–Dec) with carried-forward balances
--
--   Opening(month) = manual anchor for that month, if one exists,
--                    else Closing(previous month)
--   Remaining      = Total Income − Total Expenses (for that month)
--   Closing        = Opening + Remaining
--
--   January's opening is derived from the latest anchor before it plus all
--   transactions since that anchor (or from all earlier transactions if
--   there is no anchor), so balances carry across years.
--
--   Call from the app:  supabase.rpc('get_monthly_overview', { p_year: 2026 })
-- ---------------------------------------------------------------------
create or replace function public.get_monthly_overview(p_year int)
returns table (
  month                int,
  opening_balance      numeric(14, 2),
  has_manual_opening   boolean,
  total_income         numeric(14, 2),
  total_expenses       numeric(14, 2),
  remaining            numeric(14, 2),
  closing_balance      numeric(14, 2),
  income_by_source     jsonb,
  expense_by_category  jsonb
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid      uuid := auth.uid();
  v_running  numeric(14, 2);
  v_anchor   record;
  v_manual   numeric(14, 2);
  v_m        int;
  v_start    date;
  v_end      date;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_year is null or p_year < 2000 or p_year > 2100 then
    raise exception 'Year must be between 2000 and 2100' using errcode = '22023';
  end if;

  -- Opening balance for January of p_year
  select ob.year, ob.month, ob.amount
    into v_anchor
  from public.opening_balances ob
  where ob.user_id = v_uid
    and (ob.year < p_year or (ob.year = p_year and ob.month = 1))
  order by ob.year desc, ob.month desc
  limit 1;

  if found then
    select v_anchor.amount
           + coalesce(sum(case when t.transaction_type = 'income' then t.amount else -t.amount end), 0)
      into v_running
    from public.transactions t
    where t.user_id = v_uid
      and t.transaction_date >= make_date(v_anchor.year, v_anchor.month, 1)
      and t.transaction_date <  make_date(p_year, 1, 1);
  else
    select coalesce(sum(case when t.transaction_type = 'income' then t.amount else -t.amount end), 0)
      into v_running
    from public.transactions t
    where t.user_id = v_uid
      and t.transaction_date < make_date(p_year, 1, 1);
  end if;

  for v_m in 1..12 loop
    v_start := make_date(p_year, v_m, 1);
    v_end   := (v_start + interval '1 month')::date;

    select ob.amount into v_manual
    from public.opening_balances ob
    where ob.user_id = v_uid and ob.year = p_year and ob.month = v_m;

    has_manual_opening := found;
    if found then
      v_running := v_manual;
    end if;

    month           := v_m;
    opening_balance := v_running;

    select coalesce(sum(t.amount) filter (where t.transaction_type = 'income'),  0),
           coalesce(sum(t.amount) filter (where t.transaction_type = 'expense'), 0)
      into total_income, total_expenses
    from public.transactions t
    where t.user_id = v_uid
      and t.transaction_date >= v_start
      and t.transaction_date <  v_end;

    remaining       := total_income - total_expenses;
    closing_balance := opening_balance + remaining;

    select coalesce(jsonb_agg(jsonb_build_object(
             'id', s.id, 'name', s.source_name, 'amount', coalesce(x.amt, 0))
             order by s.sort_order, s.source_name), '[]'::jsonb)
      into income_by_source
    from public.income_sources s
    left join (
      select t.income_source_id, sum(t.amount) as amt
      from public.transactions t
      where t.user_id = v_uid and t.transaction_type = 'income'
        and t.transaction_date >= v_start and t.transaction_date < v_end
      group by t.income_source_id
    ) x on x.income_source_id = s.id
    where s.user_id = v_uid and (not s.is_archived or x.amt is not null);

    select coalesce(jsonb_agg(jsonb_build_object(
             'id', c.id, 'name', c.category_name, 'amount', coalesce(x.amt, 0))
             order by c.sort_order, c.category_name), '[]'::jsonb)
      into expense_by_category
    from public.expense_categories c
    left join (
      select t.category_id, sum(t.amount) as amt
      from public.transactions t
      where t.user_id = v_uid and t.transaction_type = 'expense'
        and t.transaction_date >= v_start and t.transaction_date < v_end
      group by t.category_id
    ) x on x.category_id = c.id
    where c.user_id = v_uid and (not c.is_archived or x.amt is not null);

    v_running := closing_balance;
    return next;
  end loop;
end;
$$;

revoke all     on function public.get_monthly_overview(int) from public, anon;
grant  execute on function public.get_monthly_overview(int) to authenticated;
