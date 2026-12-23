import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Pencil, Repeat } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Money, cx, Badge } from './ui.jsx';
import { formatDate } from '../lib/dates.js';
import { PAYMENT_MODE_LABELS } from '../lib/defaults.js';

const ICON = { income: ArrowDownLeft, expense: ArrowUpRight, transfer: ArrowLeftRight };
const TINT = {
  income: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
  expense: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400',
  transfer: 'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400',
};
const AMOUNT = { income: 'text-emerald-600 dark:text-emerald-400', expense: 'text-rose-600 dark:text-rose-400', transfer: 'text-slate-700 dark:text-slate-200' };

/**
 * Responsive transaction list: cards on phones, a table on wider screens.
 * `perspective` = account id: transfers show as in/out relative to that account,
 * and `running` (Map id -> balance after) adds a running balance column.
 */
export default function TransactionList({ items, perspective, running, compact }) {
  const { data } = useFinance();
  const { openTxForm } = useUI();
  const { lookup } = data;

  const signOf = (t) => {
    if (t.type !== 'transfer') return t.type;
    if (perspective) return t.toAccountId === perspective ? 'income' : 'expense';
    return 'transfer';
  };
  const accountText = (t) => (t.type === 'transfer' ? `${lookup.accountName(t.accountId)} → ${lookup.accountName(t.toAccountId)}` : lookup.accountName(t.accountId));

  if (compact) {
    return (
      <ul className="divide-y divide-slate-100 dark:divide-white/5">
        {items.map((t) => {
          const Icon = ICON[t.type];
          const sign = signOf(t);
          return (
            <li key={t.id}>
              <button onClick={() => openTxForm({ tx: t })} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50 sm:px-5 dark:hover:bg-white/[0.03]">
                <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl', TINT[t.type])}><Icon className="size-[18px]" /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{t.description || lookup.label(t)}</div>
                  <div className="truncate text-xs text-slate-500 dark:text-slate-400">{lookup.label(t)} · {accountText(t)}</div>
                </div>
                <div className="text-right">
                  <Money paise={t.amount} sign={sign === 'transfer' ? undefined : sign} className={cx('block text-sm font-bold', AMOUNT[sign])} />
                  <div className="text-[11px] text-slate-400">{formatDate(t.date)}</div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      {/* Phones: cards */}
      <ul className="divide-y divide-slate-100 md:hidden dark:divide-white/5">
        {items.map((t) => {
          const Icon = ICON[t.type];
          const sign = signOf(t);
          return (
            <li key={t.id}>
              <button onClick={() => openTxForm({ tx: t })} className="flex w-full items-start gap-3 px-4 py-3.5 text-left active:bg-slate-50 dark:active:bg-white/5">
                <span className={cx('mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl', TINT[t.type])}><Icon className="size-[18px]" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="truncate text-sm font-semibold">{lookup.label(t)}</div>
                    <Money paise={t.amount} sign={sign === 'transfer' ? undefined : sign} className={cx('text-sm font-bold', AMOUNT[sign])} />
                  </div>
                  {t.description && <div className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{t.description}</div>}
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{formatDate(t.date)}</span><span>·</span><span className="truncate">{accountText(t)}</span>
                    {t.paymentMode && <Badge>{PAYMENT_MODE_LABELS[t.paymentMode]}</Badge>}
                    {t.recurringRuleId && <Repeat className="size-3" aria-label="Recurring" />}
                  </div>
                  {running && <div className="mt-1 text-[11px] text-slate-400">Balance after: <Money paise={running.get(t.id)} /></div>}
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      {/* Tablets & desktop: table */}
      <div className="relative hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-white/5 dark:text-slate-400">
              <th className="py-3 pr-3 pl-5">Date</th>
              <th className="px-3 py-3">Details</th>
              <th className="px-3 py-3">Account</th>
              <th className="px-3 py-3">Mode</th>
              <th className="px-3 py-3 text-right">Amount</th>
              {running && <th className="px-3 py-3 text-right">Balance</th>}
              <th className="py-3 pr-5 pl-3"><span className="sr-only">Edit</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {items.map((t) => {
              const Icon = ICON[t.type];
              const sign = signOf(t);
              return (
                <tr key={t.id} className="group cursor-pointer transition hover:bg-slate-50/80 dark:hover:bg-white/[0.03]" onClick={() => openTxForm({ tx: t })}>
                  <td className="py-3 pr-3 pl-5 whitespace-nowrap text-slate-500 dark:text-slate-400">{formatDate(t.date)}</td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl', TINT[t.type])}><Icon className="size-4" /></span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <span className="size-2 shrink-0 rounded-full" style={{ background: lookup.color(t) }} />{lookup.label(t)}
                          {t.recurringRuleId && <Repeat className="size-3 text-slate-400" aria-label="Recurring" />}
                        </div>
                        {t.description && <div className="max-w-[320px] truncate text-xs text-slate-500 dark:text-slate-400">{t.description}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">{accountText(t)}</td>
                  <td className="px-3 py-3">{t.paymentMode ? <Badge>{PAYMENT_MODE_LABELS[t.paymentMode]}</Badge> : <span className="text-slate-300 dark:text-slate-600">—</span>}</td>
                  <td className={cx('px-3 py-3 text-right font-bold', AMOUNT[sign])}><Money paise={t.amount} sign={sign === 'transfer' ? undefined : sign} /></td>
                  {running && <td className="px-3 py-3 text-right font-medium text-slate-600 dark:text-slate-300"><Money paise={running.get(t.id)} /></td>}
                  <td className="py-3 pr-5 pl-3 text-right">
                    <Pencil className="ml-auto size-4 text-slate-300 transition group-hover:text-blue-600 dark:text-slate-600" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
