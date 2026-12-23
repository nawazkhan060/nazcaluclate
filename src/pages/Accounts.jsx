import { useMemo, useState } from 'react';
import { Plus, ArrowLeftRight } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Button, PageHeader, Money } from '../components/ui.jsx';
import AccountCard from '../components/AccountCard.jsx';
import AccountForm from '../components/AccountForm.jsx';

export default function Accounts() {
  const { data } = useFinance();
  const { openTxForm } = useUI();
  const [form, setForm] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const active = data.accounts.filter((a) => !a.isArchived);
  const archived = data.accounts.filter((a) => a.isArchived);
  const totals = useMemo(() => {
    let balance = 0, received = 0, spent = 0;
    for (const a of data.accounts) {
      const s = data.stats.get(a.id);
      balance += s.balance; received += s.income; spent += s.expense;
    }
    return { balance, received, spent };
  }, [data]);

  return (
    <div>
      <PageHeader title="Accounts" subtitle="Your money sources. Balances are calculated from every transaction."
        actions={<>
          <Button variant="secondary" icon={ArrowLeftRight} onClick={() => openTxForm({ type: 'transfer' })}>Transfer</Button>
          <Button icon={Plus} onClick={() => setForm(true)}>Add account</Button>
        </>} />

      <div className="card mb-5 grid grid-cols-3 divide-x divide-slate-100 dark:divide-white/5">
        {[['Total available', totals.balance, ''], ['Total income received', totals.received, 'text-emerald-600 dark:text-emerald-400'], ['Total spent', totals.spent, 'text-rose-600 dark:text-rose-400']].map(([l, v, c]) => (
          <div key={l} className="p-3 sm:p-5">
            <div className="text-[11px] font-semibold text-slate-500 sm:text-xs dark:text-slate-400">{l}</div>
            <Money paise={v} className={`mt-1 block text-sm font-bold sm:text-xl ${c}`} short={false} />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        {active.map((a) => <AccountCard key={a.id} account={a} stats={data.stats.get(a.id)} />)}
        <button onClick={() => setForm(true)} className="flex min-h-[200px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 text-sm font-semibold text-slate-500 transition hover:border-blue-400 hover:text-blue-600 dark:border-white/10 dark:text-slate-400">
          <Plus className="size-6" />Add a custom account
        </button>
      </div>

      {archived.length > 0 && (
        <div className="mt-6">
          <button onClick={() => setShowArchived(!showArchived)} className="text-sm font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white">
            {showArchived ? 'Hide' : 'Show'} archived accounts ({archived.length})
          </button>
          {showArchived && <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">{archived.map((a) => <AccountCard key={a.id} account={a} stats={data.stats.get(a.id)} />)}</div>}
        </div>
      )}
      {form && <AccountForm onClose={() => setForm(false)} />}
    </div>
  );
}
