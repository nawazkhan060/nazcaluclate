-- =====================================================================
--  DANGER: deletes ALL Ledgerly tables, data and functions (v1 and v2).
--  Only run this to start over, e.g. before installing schema.sql v2 on a
--  project that has the old v1 schema. Download a backup from the app first.
-- =====================================================================
drop trigger if exists on_auth_user_created on auth.users;

drop view  if exists public.account_balances cascade;
drop view  if exists public.monthly_totals cascade;

drop table if exists public.transaction_audit_log cascade;
drop table if exists public.transactions cascade;
drop table if exists public.recurring_rules cascade;
drop table if exists public.budgets cascade;
drop table if exists public.savings_contributions cascade;
drop table if exists public.savings_goals cascade;
drop table if exists public.opening_balances cascade;
drop table if exists public.accounts cascade;
drop table if exists public.expense_categories cascade;
drop table if exists public.income_sources cascade;
drop table if exists public.profiles cascade;

drop function if exists public.handle_new_user() cascade;
drop function if exists public.set_updated_at() cascade;
drop function if exists public.log_transaction_change() cascade;
drop function if exists public.get_monthly_overview(int) cascade;
drop function if exists public.seed_sample_data(uuid, int) cascade;
drop function if exists public.check_transaction_accounts() cascade;
drop function if exists public.enforce_account_balances() cascade;
drop function if exists public.check_account_update() cascade;
drop function if exists public.compute_account_balance(uuid) cascade;
drop function if exists public.tx_effects(public.transaction_type, uuid, uuid, numeric) cascade;
drop function if exists public.recurring_due_date(date, public.recurrence_frequency, int) cascade;
drop function if exists public.post_recurring(uuid, numeric, date) cascade;
drop function if exists public.skip_recurring(uuid) cascade;
drop function if exists public.restore_backup(jsonb) cascade;

drop type if exists public.transaction_type cascade;
drop type if exists public.payment_method cascade;
drop type if exists public.payment_mode cascade;
drop type if exists public.income_source_type cascade;
drop type if exists public.recurrence_frequency cascade;
drop type if exists public.account_type cascade;
