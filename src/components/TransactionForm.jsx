import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Plus, Trash2, Check, TriangleAlert, ArrowRight } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Button, ConfirmDialog, Field, Input, Modal, Segmented, Select, Textarea, cx, Money, AccountIcon } from './ui.jsx';
import { toPaise, formatINR } from '../lib/money.js';
import { todayISO } from '../lib/dates.js';
import { transactionEffects } from '../lib/ledger.js';
import { PALETTE, PAYMENT_MODE_LABELS, defaultPaymentMode } from '../lib/defaults.js';

const TYPES = [
  { value: 'income', label: 'Income', icon: ArrowDownLeft, tone: 'income' },
  { value: 'expense', label: 'Expense', icon: ArrowUpRight, tone: 'expense' },
  { value: 'transfer', label: 'Transfer', icon: ArrowLeftRight },
];

function QuickAdd({ label, collection, onCreated, count }) {
  const { actions } = useFinance();
  const { toast } = useUI();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">
      <Plus className="size-3.5" />New {label}
    </button>
  );
  const submit = async () => {
    setBusy(true);
    try {
      const rec = await actions.save(collection, { name: name.trim(), color: PALETTE[count % PALETTE.length], isArchived: false, sortOrder: count, ...(collection === 'categories' ? { icon: 'tag' } : {}) });
      onCreated(rec.id);
      toast(`${label[0].toUpperCase() + label.slice(1)} "${rec.name}" added`);
      setOpen(false); setName('');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="mt-2 flex gap-2">
      <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={`New ${label} name`} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }} />
      <Button type="button" size="md" onClick={submit} loading={busy} disabled={!name.trim()} icon={Check} aria-label="Add" />
      <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
    </div>
  );
}

export default function TransactionForm({ type: initialType = 'expense', tx, accountId: presetAccount, onClose }) {
  const { data, actions } = useFinance();
  const { toast } = useUI();
  const editing = !!tx;
  const activeAccounts = data.accounts.filter((a) => !a.isArchived || a.id === tx?.accountId || a.id === tx?.toAccountId);
  const firstOf = (t) => activeAccounts.find((a) => a.type === t)?.id;

  const [type, setType] = useState(tx?.type || initialType);
  const [amount, setAmount] = useState(tx ? (tx.amount / 100).toFixed(2).replace(/\.00$/, '') : '');
  const [date, setDate] = useState(tx?.date || todayISO());
  const [accountId, setAccountId] = useState(tx?.accountId || presetAccount || (initialType === 'income' ? firstOf('bank') : firstOf('cash')) || activeAccounts[0]?.id || '');
  const [toAccountId, setToAccountId] = useState(tx?.toAccountId || '');
  const [sourceId, setSourceId] = useState(tx?.sourceId || data.sources.find((s) => !s.isArchived)?.id || '');
  const [categoryId, setCategoryId] = useState(tx?.categoryId || '');
  const [paymentMode, setPaymentMode] = useState(tx?.paymentMode || defaultPaymentMode(data.maps.account.get(accountId)?.type));
  const [modeTouched, setModeTouched] = useState(!!tx?.paymentMode);
  const [description, setDescription] = useState(tx?.description || '');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [err, setErr] = useState('');

  const paise = toPaise(amount);
  const account = data.maps.account.get(accountId);
  const toAccount = data.maps.account.get(toAccountId);
  const debits = type !== 'income';

  // Money this record can draw on: the account's balance plus whatever the original version of this record already took from it.
  const available = useMemo(() => {
    if (!account) return 0;
    const bal = data.stats.get(account.id)?.balance || 0;
    return bal - (transactionEffects(tx).get(account.id) || 0);
  }, [account, data.stats, tx]);
  const insufficient = debits && account && !account.allowOverdraft && paise > 0 && paise > available;

  const onAccount = (id) => {
    setAccountId(id);
    if (!modeTouched) setPaymentMode(defaultPaymentMode(data.maps.account.get(id)?.type));
    if (id === toAccountId) setToAccountId('');
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!paise || paise <= 0) return setErr('Enter an amount greater than zero.');
    const record = {
      ...(tx || {}),
      type, amount: paise, date, accountId, description: description.trim(),
      toAccountId: type === 'transfer' ? toAccountId : null,
      sourceId: type === 'income' ? sourceId : null,
      categoryId: type === 'expense' ? categoryId : null,
      paymentMode: type === 'expense' ? paymentMode : null,
      recurringRuleId: tx?.recurringRuleId || null,
    };
    setBusy(true);
    try {
      await actions.save('transactions', record);
      toast(editing ? 'Transaction updated — balances recalculated' : type === 'transfer'
        ? `Transferred ${formatINR(paise)} to ${toAccount?.name}`
        : `${type === 'income' ? 'Income' : 'Expense'} of ${formatINR(paise)} saved`);
      onClose();
    } catch (e2) {
      setErr(e2.message);
    } finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await actions.remove('transactions', tx.id);
      toast('Transaction deleted — balances recalculated');
      onClose();
    } catch (e) { setErr(e.message); setConfirmDelete(false); } finally { setBusy(false); }
  };

  const tone = type === 'income' ? 'income' : type === 'expense' ? 'expense' : 'blue';
  const sources = data.sources.filter((s) => !s.isArchived || s.id === tx?.sourceId);
  const categories = data.categories.filter((c) => !c.isArchived || c.id === tx?.categoryId);

  return (
    <Modal open onClose={onClose} title={editing ? 'Edit transaction' : 'New transaction'}
      subtitle={editing ? 'Balances are recalculated automatically.' : 'Money in, money out, or between your accounts.'}
      footer={<>
        {editing && <Button type="button" variant="danger" icon={Trash2} onClick={() => setConfirmDelete(true)} aria-label="Delete transaction"><span className="hidden sm:inline">Delete</span></Button>}
        <Button type="button" variant="secondary" className="flex-1 sm:flex-none" onClick={onClose}>Cancel</Button>
        <Button type="submit" form="tx-form" variant={tone} className="flex-[2] sm:ml-auto sm:flex-none sm:px-6" loading={busy} disabled={insufficient}>
          {editing ? 'Save changes' : type === 'income' ? 'Add income' : type === 'expense' ? 'Add expense' : 'Transfer money'}
        </Button>
      </>}>
      <form id="tx-form" onSubmit={submit} className="space-y-4">
        <Segmented value={type} onChange={(t) => { setType(t); setErr(''); if (t === 'income' && !tx) onAccount(firstOf('bank') || accountId); }} options={TYPES} />

        <div className={cx('rounded-2xl p-4 ring-1 transition-colors',
          type === 'income' ? 'bg-emerald-50/60 ring-emerald-100 dark:bg-emerald-500/5 dark:ring-emerald-500/15'
            : type === 'expense' ? 'bg-rose-50/60 ring-rose-100 dark:bg-rose-500/5 dark:ring-rose-500/15' : 'bg-blue-50/60 ring-blue-100 dark:bg-blue-500/5 dark:ring-blue-500/15')}>
          <label htmlFor="tx-amount" className="label">Amount</label>
          <div className="flex items-center gap-2">
            <span className="text-3xl font-bold text-slate-400">₹</span>
            <input id="tx-amount" inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
              className="num w-full bg-transparent text-3xl font-bold tracking-tight outline-none placeholder:text-slate-300 sm:text-4xl dark:placeholder:text-slate-600" />
          </div>
          {debits && account && (
            <div className={cx('mt-2 flex items-center gap-1.5 text-xs font-medium', insufficient ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>
              {insufficient && <TriangleAlert className="size-3.5" />}
              Available in {account.name}: <Money paise={available} className="font-semibold" />
              {account.allowOverdraft && <span className="text-amber-600">· overdraft on</span>}
            </div>
          )}
        </div>

        {type === 'income' && (
          <Field label="Income source">
            {(id) => <>
              <Select id={id} value={sourceId} onChange={(e) => setSourceId(e.target.value)} required>
                <option value="" disabled>Choose a source</option>
                {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
              <div className="mt-1.5"><QuickAdd label="source" collection="sources" count={data.sources.length} onCreated={setSourceId} /></div>
            </>}
          </Field>
        )}
        {type === 'expense' && (
          <Field label="Expense category">
            {(id) => <>
              <div className="flex flex-wrap gap-2" id={id}>
                {categories.map((c) => (
                  <button key={c.id} type="button" onClick={() => setCategoryId(c.id)}
                    className={cx('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition',
                      categoryId === c.id ? 'bg-navy-900 text-white ring-navy-900 dark:bg-blue-600 dark:ring-blue-600' : 'bg-white text-slate-700 ring-slate-200 hover:ring-slate-300 dark:bg-white/5 dark:text-slate-200 dark:ring-white/10')}>
                    <span className="size-2 rounded-full" style={{ background: c.color }} />{c.name}
                  </button>
                ))}
              </div>
              <div className="mt-2"><QuickAdd label="category" collection="categories" count={data.categories.length} onCreated={setCategoryId} /></div>
            </>}
          </Field>
        )}

        <div className={cx('grid gap-4', type === 'transfer' ? 'grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-end' : 'grid-cols-1 sm:grid-cols-2')}>
          <Field label={type === 'income' ? 'Received in account' : type === 'expense' ? 'Paying from account' : 'From account'}>
            {(id) => (
              <Select id={id} value={accountId} onChange={(e) => onAccount(e.target.value)} required>
                <option value="" disabled>Choose an account</option>
                {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {formatINR(data.stats.get(a.id)?.balance || 0)}</option>)}
              </Select>
            )}
          </Field>
          {type === 'transfer' && <ArrowRight className="mx-auto hidden size-5 text-slate-400 sm:mb-3 sm:block" />}
          {type === 'transfer' ? (
            <Field label="To account">
              {(id) => (
                <Select id={id} value={toAccountId} onChange={(e) => setToAccountId(e.target.value)} required>
                  <option value="" disabled>Choose an account</option>
                  {activeAccounts.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name} · {formatINR(data.stats.get(a.id)?.balance || 0)}</option>)}
                </Select>
              )}
            </Field>
          ) : (
            <Field label="Date">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />}</Field>
          )}
        </div>

        {type === 'transfer' && (
          <>
            <Field label="Date">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />}</Field>
            {account && toAccount && paise > 0 && (
              <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 text-sm dark:bg-white/5">
                <AccountIcon type={account.type} color={account.color} className="size-8" />
                <div className="min-w-0 flex-1 text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-rose-600 dark:text-rose-400">−{formatINR(paise)}</span> from {account.name}, <span className="font-semibold text-emerald-600 dark:text-emerald-400">+{formatINR(paise)}</span> to {toAccount.name}. Not counted as income or expense.
                </div>
              </div>
            )}
          </>
        )}

        {type === 'expense' && (
          <Field label="Payment mode">
            {() => (
              <Segmented value={paymentMode} onChange={(m) => { setPaymentMode(m); setModeTouched(true); }} size="sm"
                options={Object.entries(PAYMENT_MODE_LABELS).map(([value, label]) => ({ value, label }))} />
            )}
          </Field>
        )}

        <Field label={type === 'expense' ? 'Description' : 'Notes'}>
          {(id) => <Textarea id={id} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder={type === 'income' ? 'e.g. March salary' : type === 'expense' ? 'e.g. Groceries at D-Mart' : 'e.g. ATM withdrawal'} />}
        </Field>

        {err && <div role="alert" className="flex gap-2 rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/20"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{err}</div>}
        <button type="submit" hidden />
      </form>
      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} loading={busy} onConfirm={remove}
        title="Delete this transaction?" message="The record will be removed and every affected account balance recalculated. If the money from this income was already spent, deletion is refused to keep balances valid." />
    </Modal>
  );
}
