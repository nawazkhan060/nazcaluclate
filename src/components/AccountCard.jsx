import { Link } from 'react-router';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { AccountIcon, Money, Badge, cx } from './ui.jsx';
import { ACCOUNT_TYPE_LABELS } from '../lib/defaults.js';

export default function AccountCard({ account, stats, className }) {
  const s = stats || { balance: 0, income: 0, expense: 0, transferIn: 0, transferOut: 0 };
  return (
    <Link to={`/accounts/${account.id}`}
      className={cx('card group relative block overflow-hidden p-5 transition duration-300 hover:-translate-y-0.5 hover:shadow-lg', account.isArchived && 'opacity-60', className)}>
      <div className="pointer-events-none absolute -top-12 -right-12 size-36 rounded-full opacity-[0.08] transition group-hover:opacity-[0.14]" style={{ background: account.color }} />
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <AccountIcon type={account.type} color={account.color} className="size-11" />
          <div className="min-w-0">
            <div className="truncate font-semibold">{account.name}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{ACCOUNT_TYPE_LABELS[account.type]}</div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          {account.isArchived && <Badge>Archived</Badge>}
          {account.allowOverdraft && <Badge tone="amber">Overdraft</Badge>}
        </div>
      </div>
      <div className="mt-5">
        <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">Current balance</div>
        <Money paise={s.balance} className={cx('mt-0.5 block text-2xl font-bold tracking-tight', s.balance < 0 && 'text-rose-600')} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs dark:border-white/5">
        <div>
          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400"><ArrowDownLeft className="size-3.5 text-emerald-600" />Received</div>
          <Money paise={s.income + s.transferIn} className="mt-0.5 block font-semibold text-emerald-600 dark:text-emerald-400" />
        </div>
        <div>
          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400"><ArrowUpRight className="size-3.5 text-rose-600" />Spent / sent</div>
          <Money paise={s.expense + s.transferOut} className="mt-0.5 block font-semibold text-rose-600 dark:text-rose-400" />
        </div>
      </div>
    </Link>
  );
}
