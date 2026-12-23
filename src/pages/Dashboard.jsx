import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, TrendingUp, Banknote, Landmark, Smartphone, PiggyBank, Repeat, ChevronRight, Sparkles, Eye, EyeOff, Wallet } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Button, Money, EmptyState, cx, ProgressBar, Badge } from '../components/ui.jsx';
import AccountCard from '../components/AccountCard.jsx';
import TransactionList from '../components/TransactionList.jsx';
import { IncomeExpenseChart, DonutChart } from '../components/Charts.jsx';
import { dashboardSummary, monthlyReport, groupReport, monthRange, inRange, budgetStatus } from '../lib/finance.js';
import { MONTHS, MONTHS_SHORT, todayISO, formatDate } from '../lib/dates.js';
import { dueRules } from '../lib/recurring.js';
import { formatINR, fromPaise } from '../lib/money.js';

function Stat({ label, value, tone, icon: Icon, hint }) {
  const tones = {
    green: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
    red: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400',
    blue: 'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400',
  };
  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500 sm:text-sm dark:text-slate-400">{label}</span>
        <span className={cx('flex size-8 items-center justify-center rounded-lg sm:size-9', tones[tone])}><Icon className="size-4" /></span>
      </div>
      <Money paise={value} className={cx('mt-2 block text-lg font-bold tracking-tight sm:text-2xl', tone === 'green' && 'text-emerald-600 dark:text-emerald-400', tone === 'red' && 'text-rose-600 dark:text-rose-400', tone === 'blue' && value < 0 && 'text-rose-600')} />
      {hint && <div className="mt-1 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">{hint}</div>}
    </div>
  );
}

function DueRecurring() {
  const { data, actions } = useFinance();
  const { toast } = useUI();
  const [busy, setBusy] = useState(null);
  const due = dueRules(data.recurring, todayISO());
  if (!due.length) return null;
  const run = async (fn, id, msg) => {
    setBusy(id);
    try { await fn(); toast(msg); } catch (e) { toast(e.message, 'error'); } finally { setBusy(null); }
  };
  return (
    <div className="card mb-5 border-amber-200 bg-amber-50/50 p-4 sm:p-5 dark:border-amber-500/20 dark:bg-amber-500/5">
      <div className="mb-3 flex items-center gap-2 font-semibold"><Repeat className="size-4 text-amber-600" />Recurring items due <Badge tone="amber">{due.length}</Badge></div>
      <ul className="space-y-2">
        {due.slice(0, 5).map(({ rule, dueDate }) => (
          <li key={rule.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-3 ring-1 ring-amber-100 dark:bg-white/5 dark:ring-white/5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{rule.name}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{formatDate(dueDate)} · {data.lookup.accountName(rule.accountId)}</div>
            </div>
            <Money paise={rule.amount} sign={rule.type} className={cx('text-sm font-bold', rule.type === 'income' ? 'text-emerald-600' : 'text-rose-600')} />
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" disabled={busy === rule.id} onClick={() => run(() => actions.skipRecurring(rule.id), rule.id, `Skipped ${rule.name} for ${formatDate(dueDate)}`)}>Skip</Button>
              <Button size="sm" variant={rule.type === 'income' ? 'income' : 'expense'} loading={busy === rule.id}
                onClick={() => run(() => actions.postRecurring(rule.id), rule.id, `${rule.name} posted to ${data.lookup.accountName(rule.accountId)}`)}>Post</Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Dashboard() {
  const { data } = useFinance();
  const { openTxForm } = useUI();
  const [hidden, setHidden] = useState(() => localStorage.getItem('ledgerly:hide') === '1');
  const now = new Date();
  const year = now.getFullYear(), month = now.getMonth() + 1;

  const summary = useMemo(() => dashboardSummary(data, { year, month }), [data, year, month]);
  const yearReport = useMemo(() => monthlyReport(data, year), [data, year]);
  const catReport = useMemo(() => {
    const [from, to] = monthRange(year, month);
    return groupReport(data.transactions.filter((t) => inRange(t, from, to)), 'expense', data.categories);
  }, [data, year, month]);
  const budgets = useMemo(() => budgetStatus(data, year, month), [data, year, month]);

  const chartData = yearReport.months.map((m) => ({ label: MONTHS_SHORT[m.month - 1], income: fromPaise(m.income), expense: fromPaise(m.expense) }));
  const rate = summary.monthIncome ? Math.round((summary.monthSavings / summary.monthIncome) * 100) : null;
  const toggleHidden = () => { localStorage.setItem('ledgerly:hide', hidden ? '0' : '1'); setHidden(!hidden); };
  const mask = (p) => (hidden ? '₹ ••••••' : formatINR(p));
  const empty = data.transactions.length === 0;

  return (
    <div>
      <div className="mb-5 flex items-end justify-between gap-3 sm:mb-7">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Overview</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{MONTHS[month - 1]} {year} · all figures from your recorded transactions</p>
        </div>
      </div>

      {/* Hero balance */}
      <section className="relative mb-5 overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-blue-700 p-5 text-white shadow-xl shadow-navy-900/20 sm:p-7">
        <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-blue-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-10 size-64 rounded-full bg-emerald-400/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-navy-100">
              Total available balance
              <button onClick={toggleHidden} aria-label={hidden ? 'Show amounts' : 'Hide amounts'} className="rounded-md p-1 hover:bg-white/10">
                {hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            <div className="num mt-1 text-[34px] leading-tight font-extrabold tracking-tight sm:text-5xl">{mask(summary.total)}</div>
            <div className="mt-2 text-sm text-navy-100">Across {summary.accounts.length} accounts</div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:min-w-[560px]">
            {[
              ['Cash', summary.byGroup.cash, Banknote], ['Bank', summary.byGroup.bank, Landmark],
              ['UPI / Wallet', summary.byGroup.upi, Smartphone], ['Savings', summary.byGroup.savings, PiggyBank],
            ].map(([label, v, Icon]) => (
              <div key={label} className="rounded-2xl bg-white/[0.08] p-3 ring-1 ring-white/10 backdrop-blur">
                <div className="flex items-center gap-1.5 text-xs text-navy-100"><Icon className="size-3.5" />{label}</div>
                <div className="num mt-1 truncate text-base font-bold sm:text-lg">{mask(v)}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative mt-5 grid grid-cols-3 gap-2 sm:hidden">
          <button onClick={() => openTxForm({ type: 'income' })} className="flex flex-col items-center gap-1 rounded-2xl bg-white/10 py-2.5 text-xs font-semibold active:bg-white/20"><ArrowDownLeft className="size-5 text-emerald-300" />Income</button>
          <button onClick={() => openTxForm({ type: 'expense' })} className="flex flex-col items-center gap-1 rounded-2xl bg-white/10 py-2.5 text-xs font-semibold active:bg-white/20"><ArrowUpRight className="size-5 text-rose-300" />Expense</button>
          <button onClick={() => openTxForm({ type: 'transfer' })} className="flex flex-col items-center gap-1 rounded-2xl bg-white/10 py-2.5 text-xs font-semibold active:bg-white/20"><ArrowLeftRight className="size-5 text-blue-200" />Transfer</button>
        </div>
      </section>

      <DueRecurring />

      {/* Monthly stats */}
      <section className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Monthly income" value={summary.monthIncome} tone="green" icon={ArrowDownLeft} hint={MONTHS[month - 1]} />
        <Stat label="Monthly expenses" value={summary.monthExpense} tone="red" icon={ArrowUpRight} hint={MONTHS[month - 1]} />
        <Stat label="Monthly savings" value={summary.monthSavings} tone="blue" icon={TrendingUp} hint={rate === null ? 'No income yet' : `${rate}% of income saved`} />
        <Stat label="Year to date saved" value={yearReport.totals.remaining} tone="blue" icon={PiggyBank} hint={`${year} income − expenses`} />
      </section>

      {empty && (
        <div className="card mb-5">
          <EmptyState icon={Sparkles} title="Your ledger is ready"
            text="Add your first income or expense, set opening balances on your accounts, or load sample data from Settings to explore."
            action={<div className="flex flex-wrap justify-center gap-2">
              <Button variant="income" icon={ArrowDownLeft} onClick={() => openTxForm({ type: 'income' })}>Add income</Button>
              <Link to="/accounts"><Button variant="secondary" icon={Wallet}>Set up accounts</Button></Link>
            </div>} />
        </div>
      )}

      {/* Charts */}
      <section className="mb-5 grid grid-cols-1 gap-4 xl:grid-cols-5">
        <div className="card p-4 sm:p-6 xl:col-span-3">
          <div className="mb-3 flex items-center justify-between">
            <div><h2 className="font-semibold">Income vs expenses</h2><p className="text-xs text-slate-500 dark:text-slate-400">{year}, by month · transfers excluded</p></div>
            <Link to="/reports" className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">Full report</Link>
          </div>
          <div className="-mx-1 overflow-x-auto scrollbar-none"><div className="min-w-[520px] px-1"><IncomeExpenseChart data={chartData} /></div></div>
        </div>
        <div className="card p-4 sm:p-6 xl:col-span-2">
          <h2 className="font-semibold">Spending by category</h2>
          <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">{MONTHS[month - 1]} {year}</p>
          {catReport.rows.length ? <DonutChart rows={catReport.rows} total={catReport.total} centerLabel="Spent" />
            : <EmptyState title="No expenses this month" text="Category breakdown appears once you add expenses." />}
        </div>
      </section>

      {/* Accounts */}
      <section className="mb-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Account-wise balance</h2>
          <Link to="/accounts" className="flex items-center text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">Manage<ChevronRight className="size-4" /></Link>
        </div>
        <div className="-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-2 scrollbar-none sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3 2xl:grid-cols-5">
          {summary.accounts.map((a) => (
            <AccountCard key={a.id} account={a} stats={data.stats.get(a.id)} className="w-[78%] shrink-0 snap-start sm:w-auto" />
          ))}
        </div>
        {summary.total > 0 && (
          <div className="card mt-3 p-4 sm:p-5">
            <div className="flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
              {summary.accounts.filter((a) => a.balance > 0).map((a) => (
                <div key={a.id} title={`${a.name}: ${formatINR(a.balance)}`} className="h-full border-r-2 border-white last:border-r-0 dark:border-[#0d1630]" style={{ width: `${(a.balance / summary.total) * 100}%`, background: a.color }} />
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
              {summary.accounts.filter((a) => a.balance > 0).map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="size-2.5 rounded-[3px]" style={{ background: a.color }} />{a.name}
                  <span className="num font-semibold text-slate-900 dark:text-white">{Math.round((a.balance / summary.total) * 100)}%</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <div className="card overflow-hidden xl:col-span-3">
          <div className="flex items-center justify-between px-4 pt-4 pb-2 sm:px-5">
            <h2 className="font-semibold">Recent transactions</h2>
            <Link to="/transactions" className="flex items-center text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">View all<ChevronRight className="size-4" /></Link>
          </div>
          {summary.recent.length ? <TransactionList items={summary.recent} compact /> : <EmptyState title="No transactions yet" />}
        </div>
        <div className="card p-4 sm:p-5 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Budgets this month</h2>
            <Link to="/budgets" className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">Manage</Link>
          </div>
          {budgets.length ? (
            <ul className="space-y-4">
              {budgets.map((b) => (
                <li key={b.id}>
                  <div className="mb-1.5 flex justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{b.categoryId ? data.maps.category.get(b.categoryId)?.name : 'Overall spending'}</span>
                    <span className="num shrink-0 text-slate-500 dark:text-slate-400"><Money paise={b.spent} /> / <Money paise={b.amount} short /></span>
                  </div>
                  <ProgressBar value={b.pct} tone={b.pct > 1 ? 'red' : b.pct >= 0.8 ? 'amber' : 'green'} />
                </li>
              ))}
            </ul>
          ) : <EmptyState icon={PiggyBank} title="No budgets set" text="Set monthly limits per category to track your spending." />}
        </div>
      </section>
    </div>
  );
}
