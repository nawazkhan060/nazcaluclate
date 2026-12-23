import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ChevronLeft, Pencil, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Archive, ArchiveRestore, Trash2 } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Button, Money, AccountIcon, EmptyState, ConfirmDialog, Badge, cx } from '../components/ui.jsx';
import AccountForm from '../components/AccountForm.jsx';
import TransactionList from '../components/TransactionList.jsx';
import { ACCOUNT_TYPE_LABELS } from '../lib/defaults.js';
import { compareTxDesc } from '../lib/finance.js';
import { transactionEffects } from '../lib/ledger.js';

export default function AccountDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, actions } = useFinance();
  const { openTxForm, toast } = useUI();
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const account = data.maps.account.get(id);

  const { items, running } = useMemo(() => {
    const list = data.transactions.filter((t) => t.accountId === id || t.toAccountId === id);
    const asc = [...list].sort((a, b) => -compareTxDesc(a, b));
    const run = new Map();
    let bal = account?.openingBalance || 0;
    for (const t of asc) { bal += transactionEffects(t).get(id) || 0; run.set(t.id, bal); }
    return { items: list.sort(compareTxDesc), running: run };
  }, [data.transactions, id, account]);

  if (!account) return <EmptyState title="Account not found" action={<Link to="/accounts"><Button variant="secondary">Back to accounts</Button></Link>} />;
  const s = data.stats.get(id);

  const doAction = async () => {
    setBusy(true);
    try {
      if (confirm === 'delete') { await actions.remove('accounts', id); toast('Account deleted'); navigate('/accounts'); }
      else { await actions.save('accounts', { ...account, isArchived: !account.isArchived }); toast(account.isArchived ? 'Account restored' : 'Account archived'); }
      setConfirm(null);
    } catch (e) { toast(e.message, 'error'); setConfirm(null); } finally { setBusy(false); }
  };

  return (
    <div>
      <Link to="/accounts" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"><ChevronLeft className="size-4" />Accounts</Link>

      <div className="card mb-5 overflow-hidden">
        <div className="relative p-5 sm:p-6">
          <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ background: `radial-gradient(circle at 90% 0%, ${account.color}, transparent 60%)` }} />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <AccountIcon type={account.type} color={account.color} className="size-14" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{account.name}</h1>
                  {account.isArchived && <Badge>Archived</Badge>}
                  {account.allowOverdraft && <Badge tone="amber">Overdraft allowed</Badge>}
                </div>
                <div className="text-sm text-slate-500 dark:text-slate-400">{ACCOUNT_TYPE_LABELS[account.type]} · opening balance <Money paise={account.openingBalance} /></div>
              </div>
            </div>
            <div className="sm:text-right">
              <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Current balance</div>
              <Money paise={s.balance} className={cx('text-3xl font-extrabold tracking-tight', s.balance < 0 && 'text-rose-600')} />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 border-t border-slate-100 sm:grid-cols-4 dark:border-white/5">
          {[['Income received', s.income, 'text-emerald-600 dark:text-emerald-400'], ['Expenses paid', s.expense, 'text-rose-600 dark:text-rose-400'],
            ['Transfers in', s.transferIn, ''], ['Transfers out', s.transferOut, '']].map(([l, v, c], i) => (
            <div key={l} className={cx('p-4', i % 2 && 'border-l border-slate-100 dark:border-white/5', i > 1 && 'border-t sm:border-t-0 border-slate-100 dark:border-white/5', i === 2 && 'sm:border-l')}>
              <div className="text-xs text-slate-500 dark:text-slate-400">{l}</div>
              <Money paise={v} className={cx('mt-0.5 block font-bold', c)} />
            </div>
          ))}
        </div>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {!account.isArchived && <>
          <Button variant="income" size="sm" icon={ArrowDownLeft} onClick={() => openTxForm({ type: 'income', accountId: id })}>Income</Button>
          <Button variant="expense" size="sm" icon={ArrowUpRight} onClick={() => openTxForm({ type: 'expense', accountId: id })}>Expense</Button>
          <Button variant="secondary" size="sm" icon={ArrowLeftRight} onClick={() => openTxForm({ type: 'transfer', accountId: id })}>Transfer</Button>
        </>}
        <div className="flex-1" />
        <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEdit(true)}>Edit</Button>
        <Button variant="secondary" size="sm" icon={account.isArchived ? ArchiveRestore : Archive} onClick={() => setConfirm('archive')}>{account.isArchived ? 'Restore' : 'Archive'}</Button>
        {items.length === 0 && <Button variant="danger" size="sm" icon={Trash2} onClick={() => setConfirm('delete')}>Delete</Button>}
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 pt-4 pb-2 sm:px-5"><h2 className="font-semibold">Transaction history</h2><p className="text-xs text-slate-500">{items.length} records · running balance after each</p></div>
        {items.length ? <TransactionList items={items} perspective={id} running={running} /> : <EmptyState title="No transactions in this account yet" />}
      </div>

      {edit && <AccountForm account={account} onClose={() => setEdit(false)} />}
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} loading={busy} onConfirm={doAction}
        tone={confirm === 'delete' ? 'danger' : 'primary'}
        confirmLabel={confirm === 'delete' ? 'Delete account' : account.isArchived ? 'Restore' : 'Archive'}
        title={confirm === 'delete' ? 'Delete this account?' : account.isArchived ? 'Restore this account?' : 'Archive this account?'}
        message={confirm === 'delete' ? 'This account has no transactions and will be removed permanently.'
          : account.isArchived ? 'The account will be available for new transactions again.'
            : 'Archived accounts keep their history but cannot receive new transactions. The balance must be zero — transfer any remaining money out first.'} />
    </div>
  );
}
