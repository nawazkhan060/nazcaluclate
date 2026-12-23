import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Button, PageHeader, Money, IconButton, cx } from '../components/ui.jsx';
import { IncomeExpenseChart, TrendChart } from '../components/Charts.jsx';
import { monthlyReport } from '../lib/finance.js';
import { MONTHS, MONTHS_SHORT } from '../lib/dates.js';
import { fromPaise, formatINR } from '../lib/money.js';
import { exportCSV, exportExcel, exportPDF } from '../lib/export.js';

/** Rows of the Jan–Dec statement, shared by the table, the mobile cards and the exports. */
function buildRows(report, data) {
  const usedSources = data.sources.filter((s) => !s.isArchived || report.totals.incomeBySource[s.id]);
  const usedCats = data.categories.filter((c) => !c.isArchived || report.totals.expenseByCategory[c.id]);
  const line = (label, get, kind, extra = {}) => ({ label, kind, values: report.months.map(get), total: extra.total, ...extra });
  return [
    line('Opening balance', (m) => m.opening, 'balance', { total: report.totals.opening }),
    { label: 'Income', kind: 'section' },
    ...usedSources.map((s) => line(s.name, (m) => m.incomeBySource[s.id] || 0, 'income-item', { color: s.color, total: report.totals.incomeBySource[s.id] || 0 })),
    line('Total income', (m) => m.income, 'income-total', { total: report.totals.income }),
    { label: 'Expenses', kind: 'section' },
    ...usedCats.map((c) => line(c.name, (m) => m.expenseByCategory[c.id] || 0, 'expense-item', { color: c.color, total: report.totals.expenseByCategory[c.id] || 0 })),
    line('Total expenses', (m) => m.expense, 'expense-total', { total: report.totals.expense }),
    line('Remaining money', (m) => m.remaining, 'remaining', { total: report.totals.remaining }),
    line('Closing balance', (m) => m.closing, 'balance', { total: report.totals.closing }),
  ];
}

const rowTone = (kind, v) =>
  kind === 'income-total' ? 'font-bold text-emerald-600 dark:text-emerald-400'
    : kind === 'expense-total' ? 'font-bold text-rose-600 dark:text-rose-400'
      : kind === 'remaining' ? cx('font-bold', v < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-blue-700 dark:text-blue-400')
        : kind === 'balance' ? 'font-semibold' : 'text-slate-600 dark:text-slate-300';

function MonthCard({ m, rows, open, onToggle, i }) {
  return (
    <div className="card overflow-hidden">
      <button onClick={onToggle} className="flex w-full items-center gap-3 p-4 text-left" aria-expanded={open}>
        <div className="flex size-11 shrink-0 flex-col items-center justify-center rounded-xl bg-navy-900 text-white dark:bg-blue-600">
          <span className="text-[10px] leading-none font-semibold uppercase opacity-70">{MONTHS_SHORT[m.month - 1]}</span>
          <span className="text-sm leading-tight font-bold">{String(m.month).padStart(2, '0')}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex justify-between text-sm"><span className="font-semibold">{MONTHS[m.month - 1]}</span><Money paise={m.closing} className="font-bold" /></div>
          <div className="mt-0.5 flex justify-between gap-2 text-xs">
            <span className="text-emerald-600 dark:text-emerald-400">+{formatINR(m.income, { short: true })}</span>
            <span className="text-rose-600 dark:text-rose-400">−{formatINR(m.expense, { short: true })}</span>
            <span className="text-slate-400">closing</span>
          </div>
        </div>
        <ChevronDown className={cx('size-5 text-slate-400 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <dl className="animate-fade-up border-t border-slate-100 px-4 py-2 text-sm dark:border-white/5">
          {rows.map((r) => r.kind === 'section' ? (
            <dt key={r.label} className="pt-3 pb-1 text-[11px] font-bold tracking-wider text-slate-400 uppercase">{r.label}</dt>
          ) : (
            <div key={r.label} className={cx('flex justify-between gap-3 py-1.5', (r.kind.endsWith('total') || r.kind === 'remaining' || r.kind === 'balance') && 'border-t border-dashed border-slate-100 dark:border-white/5')}>
              <dt className="flex min-w-0 items-center gap-2 truncate text-slate-600 dark:text-slate-300">
                {r.color && <span className="size-2 shrink-0 rounded-full" style={{ background: r.color }} />}{r.label}
              </dt>
              <dd><Money paise={r.values[i]} className={rowTone(r.kind, r.values[i])} /></dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

export default function Reports() {
  const { data } = useFinance();
  const { toast } = useUI();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [openMonth, setOpenMonth] = useState(new Date().getMonth() + 1);
  const minYear = useMemo(() => Math.min(thisYear, ...data.transactions.map((t) => Number(t.date.slice(0, 4)))), [data.transactions, thisYear]);

  const report = useMemo(() => monthlyReport(data, year), [data, year]);
  const rows = useMemo(() => buildRows(report, data), [report, data]);
  const chartData = report.months.map((m) => ({ label: MONTHS_SHORT[m.month - 1], income: fromPaise(m.income), expense: fromPaise(m.expense), value: fromPaise(m.closing) }));

  const sheet = () => ({
    name: `Report ${year}`,
    columns: [{ header: 'Item', key: 'label', width: 26 }, ...MONTHS_SHORT.map((m, i) => ({ header: m, key: `m${i}`, money: true, width: 13 })), { header: `Year ${year}`, key: 'total', money: true, width: 15 }],
    rows: rows.map((r) => (r.kind === 'section'
      ? { label: r.label.toUpperCase(), _bold: true }
      : { label: r.label, ...Object.fromEntries(r.values.map((v, i) => [`m${i}`, v])), total: r.total, _bold: !r.kind.endsWith('item') })),
  });
  const exportAs = async (kind) => {
    try {
      const s = sheet();
      if (kind === 'csv') exportCSV(`monthly-report-${year}.csv`, s);
      if (kind === 'xlsx') await exportExcel(`monthly-report-${year}.xlsx`, [s]);
      if (kind === 'pdf') await exportPDF(`monthly-report-${year}.pdf`, { title: `Monthly financial report — ${year}`, landscape: true, sheets: [s] });
      toast('Report downloaded');
    } catch (e) { toast(`Export failed: ${e.message}`, 'error'); }
  };

  return (
    <div>
      <PageHeader title="Monthly reports" subtitle="January–December statement. Transfers between your own accounts are excluded."
        actions={<>
          <Button variant="secondary" size="sm" icon={Download} onClick={() => exportAs('csv')}>CSV</Button>
          <Button variant="secondary" size="sm" icon={FileSpreadsheet} onClick={() => exportAs('xlsx')}>Excel</Button>
          <Button variant="secondary" size="sm" icon={FileText} onClick={() => exportAs('pdf')}>PDF</Button>
        </>} />

      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="card flex items-center gap-1 p-1">
          <IconButton label="Previous year" icon={ChevronLeft} onClick={() => setYear(year - 1)} disabled={year <= Math.min(minYear, thisYear - 5)} />
          <span className="num w-16 text-center text-lg font-bold">{year}</span>
          <IconButton label="Next year" icon={ChevronRight} onClick={() => setYear(year + 1)} disabled={year >= thisYear + 1} />
        </div>
        {year !== thisYear && <Button variant="ghost" size="sm" onClick={() => setYear(thisYear)}>This year</Button>}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[['Opening balance', report.totals.opening, ''], ['Total income', report.totals.income, 'text-emerald-600 dark:text-emerald-400'],
          ['Total expenses', report.totals.expense, 'text-rose-600 dark:text-rose-400'], ['Closing balance', report.totals.closing, '']].map(([l, v, c]) => (
          <div key={l} className="card p-4 sm:p-5">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{l}</div>
            <Money paise={v} className={cx('mt-1 block text-lg font-bold sm:text-2xl', c)} />
          </div>
        ))}
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="card p-4 sm:p-6">
          <h2 className="mb-3 font-semibold">Income vs expenses</h2>
          <div className="-mx-1 overflow-x-auto scrollbar-none"><div className="min-w-[520px] px-1"><IncomeExpenseChart data={chartData} /></div></div>
        </div>
        <div className="card p-4 sm:p-6">
          <h2 className="font-semibold">Closing balance trend</h2>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">Opening + income − expenses, carried month to month</p>
          <div className="-mx-1 overflow-x-auto scrollbar-none"><div className="min-w-[520px] px-1"><TrendChart data={chartData} height={250} /></div></div>
        </div>
      </div>

      {/* Phones: expandable month cards */}
      <div className="space-y-2 lg:hidden">
        {report.months.map((m, i) => (
          <MonthCard key={m.month} m={m} i={i} rows={rows} open={openMonth === m.month} onToggle={() => setOpenMonth(openMonth === m.month ? null : m.month)} />
        ))}
      </div>

      {/* Desktop: full statement matrix */}
      <div className="card hidden overflow-hidden lg:block">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-white/5 dark:bg-white/[0.02] dark:text-slate-400">
                <th className="sticky left-0 z-10 bg-slate-50 py-3 pr-3 pl-5 text-left dark:bg-[#0f1934]">{year}</th>
                {MONTHS_SHORT.map((m) => <th key={m} className="px-2.5 py-3 text-right">{m}</th>)}
                <th className="py-3 pr-5 pl-3 text-right">Year</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => r.kind === 'section' ? (
                <tr key={r.label}><td colSpan={14} className="sticky left-0 bg-white px-5 pt-4 pb-1 text-[11px] font-bold tracking-wider text-slate-400 uppercase dark:bg-[#0d1630]">{r.label}</td></tr>
              ) : (
                <tr key={r.label} className={cx('transition hover:bg-slate-50/70 dark:hover:bg-white/[0.02]', !r.kind.endsWith('item') && 'border-t border-slate-100 dark:border-white/5', r.kind === 'balance' && 'bg-slate-50/40 dark:bg-white/[0.015]')}>
                  <td className={cx('sticky left-0 z-10 bg-white py-2.5 pr-3 pl-5 whitespace-nowrap dark:bg-[#0d1630]', !r.kind.endsWith('item') && 'font-semibold')}>
                    <span className="flex items-center gap-2">{r.color && <span className="size-2 rounded-full" style={{ background: r.color }} />}{r.label}</span>
                  </td>
                  {r.values.map((v, i) => (
                    <td key={i} className={cx('num px-2.5 py-2.5 text-right whitespace-nowrap', v === 0 && r.kind.endsWith('item') ? 'text-slate-300 dark:text-slate-600' : rowTone(r.kind, v))}>
                      {v === 0 && r.kind.endsWith('item') ? '—' : formatINR(v, { short: true }).replace('-', '−')}
                    </td>
                  ))}
                  <td className={cx('num py-2.5 pr-5 pl-3 text-right font-bold whitespace-nowrap', rowTone(r.kind, r.total))}>{formatINR(r.total, { short: true }).replace('-', '−')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-white/5 dark:text-slate-400">
          Opening balance of January = all account opening balances + every income and expense before {year}. Each month's closing balance becomes the next month's opening balance. Amounts rounded to the rupee; exports keep paise.
        </p>
      </div>
    </div>
  );
}
