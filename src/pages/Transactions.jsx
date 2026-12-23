import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, X, Download, FileSpreadsheet, FileText, Plus, ListFilter } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Button, Input, PageHeader, Segmented, Select, EmptyState, Money, cx, Field } from '../components/ui.jsx';
import TransactionList from '../components/TransactionList.jsx';
import { filterTransactions, groupReport, sumIncomeExpense } from '../lib/finance.js';
import { exportCSV, exportExcel, exportPDF, transactionSheet } from '../lib/export.js';
import { todayISO, formatDate } from '../lib/dates.js';

const EMPTY = { search: '', type: 'all', accountId: 'all', categoryId: 'all', month: '', from: '', to: '' };

function GroupTable({ title, report, tone }) {
  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-4 flex items-baseline justify-between">
        <h3 className="font-semibold">{title}</h3>
        <Money paise={report.total} className={cx('font-bold', tone === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')} />
      </div>
      {report.rows.length ? (
        <ul className="space-y-3.5">
          {report.rows.map((r) => (
            <li key={r.id}>
              <div className="mb-1 flex items-center gap-2 text-sm">
                <span className="size-2.5 rounded-[3px]" style={{ background: r.color }} />
                <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                <span className="text-xs text-slate-400">{r.count}×</span>
                <span className="num w-10 text-right text-xs text-slate-500">{Math.round(r.share * 100)}%</span>
                <Money paise={r.amount} className="w-28 text-right font-semibold" />
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                <div className="h-full rounded-full" style={{ width: `${r.share * 100}%`, background: r.color }} />
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="py-6 text-center text-sm text-slate-500">Nothing in this selection.</p>}
    </div>
  );
}

export default function Transactions() {
  const { data } = useFinance();
  const { openTxForm, toast } = useUI();
  const [f, setF] = useState(EMPTY);
  const [view, setView] = useState('list');
  const [showFilters, setShowFilters] = useState(false);
  const [limit, setLimit] = useState(60);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e })); setLimit(60); };

  const items = useMemo(() => filterTransactions(data.transactions, f, data.lookup), [data, f]);
  const totals = useMemo(() => {
    const s = sumIncomeExpense(items);
    return { ...s, transfers: items.filter((t) => t.type === 'transfer').reduce((a, t) => a + t.amount, 0) };
  }, [items]);
  const expenseReport = useMemo(() => groupReport(items, 'expense', data.categories), [items, data.categories]);
  const incomeReport = useMemo(() => groupReport(items, 'income', data.sources), [items, data.sources]);
  const activeFilters = Object.entries(f).filter(([k, v]) => v && v !== 'all' && k !== 'search').length;

  const exportAs = async (kind) => {
    if (!items.length) return toast('Nothing to export for these filters.', 'error');
    const stamp = todayISO();
    const sheet = transactionSheet(items, data);
    const totalsRows = [
      { name: 'Income', amount: totals.income }, { name: 'Expenses', amount: totals.expense }, { name: 'Net', amount: totals.net, _bold: true },
    ];
    const summary = { name: 'Summary', columns: [{ header: 'Item', key: 'name', width: 26 }, { header: 'Amount', key: 'amount', money: true }], rows: totalsRows };
    const cats = { name: 'By category', columns: [{ header: 'Category', key: 'name', width: 26 }, { header: 'Count', key: 'count', width: 8 }, { header: 'Amount', key: 'amount', money: true }], rows: expenseReport.rows };
    try {
      if (kind === 'csv') exportCSV(`transactions-${stamp}.csv`, sheet);
      if (kind === 'xlsx') await exportExcel(`transactions-${stamp}.xlsx`, [sheet, summary, cats]);
      if (kind === 'pdf') await exportPDF(`transactions-${stamp}.pdf`, {
        title: 'Transaction report', landscape: true,
        subtitle: `${items.length} transactions${f.from || f.to ? ` · ${formatDate(f.from) || '…'} – ${formatDate(f.to) || '…'}` : ''}${f.month ? ` · ${f.month}` : ''} · generated ${formatDate(stamp)}`,
        sheets: [summary, sheet, cats],
      });
      toast('Export downloaded');
    } catch (e) { toast(`Export failed: ${e.message}`, 'error'); }
  };

  const catOptions = f.type === 'income' ? data.sources : f.type === 'expense' ? data.categories : [...data.categories, ...data.sources];

  return (
    <div>
      <PageHeader title="Transactions" subtitle={`${data.transactions.length} records in total`}
        actions={<>
          <Button variant="secondary" size="sm" icon={Download} onClick={() => exportAs('csv')}>CSV</Button>
          <Button variant="secondary" size="sm" icon={FileSpreadsheet} onClick={() => exportAs('xlsx')}>Excel</Button>
          <Button variant="secondary" size="sm" icon={FileText} onClick={() => exportAs('pdf')}>PDF</Button>
          <Button size="sm" icon={Plus} onClick={() => openTxForm({})} className="hidden sm:inline-flex">New</Button>
        </>} />

      <div className="card mb-4 p-3 sm:p-4">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
            <Input value={f.search} onChange={set('search')} placeholder="Search description, category, account, amount…" className="pl-10" aria-label="Search transactions" />
          </div>
          <Button variant={showFilters || activeFilters ? 'blue' : 'secondary'} icon={SlidersHorizontal} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>
            <span className="hidden sm:inline">Filters</span>{activeFilters > 0 && <span className="rounded-full bg-white/25 px-1.5 text-xs">{activeFilters}</span>}
          </Button>
        </div>
        <div className="mt-3 overflow-x-auto scrollbar-none">
          <Segmented value={f.type} onChange={set('type')} className="min-w-[340px]" size="sm"
            options={[{ value: 'all', label: 'All' }, { value: 'income', label: 'Income', tone: 'income' }, { value: 'expense', label: 'Expenses', tone: 'expense' }, { value: 'transfer', label: 'Transfers' }]} />
        </div>
        {showFilters && (
          <div className="mt-3 grid animate-fade-up grid-cols-2 gap-3 border-t border-slate-100 pt-3 md:grid-cols-3 xl:grid-cols-5 dark:border-white/5">
            <Field label="Account" className="col-span-2 md:col-span-1">{(id) => (
              <Select id={id} value={f.accountId} onChange={set('accountId')}>
                <option value="all">All accounts</option>
                {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>)}
            </Field>
            <Field label={f.type === 'income' ? 'Source' : 'Category / source'} className="col-span-2 md:col-span-1">{(id) => (
              <Select id={id} value={f.categoryId} onChange={set('categoryId')}>
                <option value="all">All</option>
                {catOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>)}
            </Field>
            <Field label="Month" className="col-span-2 md:col-span-1">{(id) => <Input id={id} type="month" value={f.month} onChange={set('month')} />}</Field>
            <Field label="From">{(id) => <Input id={id} type="date" value={f.from} onChange={set('from')} />}</Field>
            <Field label="To">{(id) => <Input id={id} type="date" value={f.to} onChange={set('to')} />}</Field>
            <div className="col-span-2 flex justify-end md:col-span-3 xl:col-span-5">
              <Button variant="ghost" size="sm" icon={X} onClick={() => { setF(EMPTY); setLimit(60); }}>Clear all filters</Button>
            </div>
          </div>
        )}
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-4">
        {[['Income', totals.income, 'text-emerald-600 dark:text-emerald-400'], ['Expenses', totals.expense, 'text-rose-600 dark:text-rose-400'], ['Net', totals.net, totals.net < 0 ? 'text-rose-600' : '']].map(([l, v, c]) => (
          <div key={l} className="card px-3 py-3 sm:px-5 sm:py-4">
            <div className="text-[11px] font-semibold text-slate-500 sm:text-xs dark:text-slate-400">{l}</div>
            <Money paise={v} className={cx('mt-0.5 block text-sm font-bold sm:text-lg', c)} />
          </div>
        ))}
      </div>

      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">{items.length} matching{totals.transfers ? ` · ${items.filter((t) => t.type === 'transfer').length} transfers (not counted as income/expense)` : ''}</p>
        <Segmented value={view} onChange={setView} size="sm" className="shrink-0"
          options={[{ value: 'list', label: 'List', icon: ListFilter }, { value: 'report', label: 'By category' }]} />
      </div>

      {view === 'list' ? (
        <div className="card overflow-hidden">
          {items.length ? (
            <>
              <TransactionList items={items.slice(0, limit)} />
              {items.length > limit && (
                <div className="border-t border-slate-100 p-3 text-center dark:border-white/5">
                  <Button variant="ghost" onClick={() => setLimit(limit + 100)}>Show more ({items.length - limit} left)</Button>
                </div>
              )}
            </>
          ) : <EmptyState icon={Search} title="No transactions found" text={data.transactions.length ? 'Try changing your search or filters.' : 'Add your first transaction to get started.'} />}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <GroupTable title="Expenses by category" report={expenseReport} tone="expense" />
          <GroupTable title="Income by source" report={incomeReport} tone="income" />
        </div>
      )}
    </div>
  );
}
