-- =====================================================================
--  Optional sample data. Run AFTER schema.sql, and after you have signed
--  up once (so your user and its default sources/categories exist).
--
--  1. Find your user id:  select id, email from auth.users;
--  2. Run:                select public.seed_sample_data('<your-user-uuid>', 2026);
--
--  Running it twice for the same year is refused, so data is never duplicated.
-- =====================================================================

create or replace function public.seed_sample_data(p_user_id uuid, p_year int default 2026)
returns text
language plpgsql
set search_path = ''
as $$
declare
  s_shyno uuid; s_convo uuid; s_nash uuid; s_extra uuid;
  c_wifi uuid; c_local uuid; c_food uuid; c_misc uuid; c_trip uuid;
  m int;
  last_m int := case when p_year = extract(year from current_date)::int
                     then extract(month from current_date)::int else 12 end;
begin
  if exists (select 1 from public.transactions
             where user_id = p_user_id and description like '[sample]%'
               and extract(year from transaction_date) = p_year) then
    return 'Sample data for ' || p_year || ' already exists — nothing inserted.';
  end if;

  select id into s_shyno from public.income_sources where user_id = p_user_id and source_name = 'Shyno Tech Salary';
  select id into s_convo from public.income_sources where user_id = p_user_id and source_name = 'Convomax Salary';
  select id into s_nash  from public.income_sources where user_id = p_user_id and source_name = 'Nashthetics Revenue';
  select id into s_extra from public.income_sources where user_id = p_user_id and source_name = 'Extra Revenue';
  select id into c_wifi  from public.expense_categories where user_id = p_user_id and category_name = 'Wi-Fi';
  select id into c_local from public.expense_categories where user_id = p_user_id and category_name = 'Local Travelling';
  select id into c_food  from public.expense_categories where user_id = p_user_id and category_name = 'Food';
  select id into c_misc  from public.expense_categories where user_id = p_user_id and category_name = 'Extra Money / Miscellaneous';
  select id into c_trip  from public.expense_categories where user_id = p_user_id and category_name = 'Travel / Trips';

  if s_shyno is null or c_wifi is null then
    raise exception 'Default sources/categories not found for user %', p_user_id;
  end if;

  insert into public.opening_balances (user_id, year, month, amount, note)
  values (p_user_id, p_year, 1, 25000.00, 'Starting bank balance (sample)')
  on conflict (user_id, year, month) do nothing;

  for m in 1..last_m loop
    -- Income: dates and amounts vary; Convomax is skipped some months
    insert into public.transactions (user_id, transaction_type, income_source_id, amount, transaction_date, payment_method, description) values
      (p_user_id, 'income', s_shyno, 45000.00, make_date(p_year, m, 1 + (m * 3) % 6), 'bank', '[sample] Monthly salary');
    if m % 4 <> 0 then
      insert into public.transactions (user_id, transaction_type, income_source_id, amount, transaction_date, payment_method, description) values
        (p_user_id, 'income', s_convo, 30000.00, make_date(p_year, m, 5 + m % 7), 'bank', '[sample] Salary');
    end if;
    insert into public.transactions (user_id, transaction_type, income_source_id, amount, transaction_date, payment_method, description) values
      (p_user_id, 'income', s_nash, 12000.00 + (m * 1750) % 9000, make_date(p_year, m, 15 + m % 10), 'upi', '[sample] Client payments');
    if m % 3 = 0 then
      insert into public.transactions (user_id, transaction_type, income_source_id, amount, transaction_date, payment_method, description) values
        (p_user_id, 'income', s_extra, 5500.00, make_date(p_year, m, 20), 'upi', '[sample] Freelance gig');
    end if;

    -- Expenses
    insert into public.transactions (user_id, transaction_type, category_id, amount, transaction_date, payment_method, description) values
      (p_user_id, 'expense', c_wifi,  799.00,                      make_date(p_year, m, 3),  'upi',  '[sample] Broadband bill'),
      (p_user_id, 'expense', c_local, 1200.00 + (m * 130) % 800,   make_date(p_year, m, 10), 'upi',  '[sample] Metro & auto'),
      (p_user_id, 'expense', c_food,  4200.00 + (m * 410) % 2500,  make_date(p_year, m, 8),  'upi',  '[sample] Groceries'),
      (p_user_id, 'expense', c_food,  1850.50 + (m * 95) % 900,    make_date(p_year, m, 22), 'cash', '[sample] Eating out'),
      (p_user_id, 'expense', c_misc,  1500.00 + (m * 270) % 2000,  make_date(p_year, m, 18), 'cash', '[sample] Misc spending');
    if m in (3, 7, 11) then
      insert into public.transactions (user_id, transaction_type, category_id, amount, transaction_date, payment_method, description) values
        (p_user_id, 'expense', c_trip, 14500.00, make_date(p_year, m, 25), 'bank', '[sample] Weekend trip');
    end if;
  end loop;

  insert into public.budgets (user_id, category_id, year, month, amount)
  select p_user_id, c_food, p_year, g, 7000.00 from generate_series(1, 12) g
  on conflict do nothing;

  insert into public.savings_goals (user_id, name, target_amount, target_date, color)
  values (p_user_id, 'Emergency Fund', 200000.00, make_date(p_year + 1, 6, 30), '#16A34A');

  return 'Sample data inserted for ' || p_year || ' (' || last_m || ' months).';
end;
$$;

-- Only the dashboard SQL Editor (postgres role) may run it, not app users.
revoke all on function public.seed_sample_data(uuid, int) from public, anon, authenticated;
