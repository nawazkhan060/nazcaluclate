import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Button, ColorPicker, Field, Input, Modal, Select, cx, AccountIcon } from './ui.jsx';
import { ACCOUNT_TYPE_LABELS } from '../lib/defaults.js';
import { toPaise } from '../lib/money.js';

const COLORS = ['#0f766e', '#1e3a8a', '#2563eb', '#7c3aed', '#0891b2', '#be123c', '#c2410c', '#15803d', '#334155', '#a21caf'];

export default function AccountForm({ account, onClose }) {
  const { data, actions } = useFinance();
  const { toast } = useUI();
  const [name, setName] = useState(account?.name || '');
  const [type, setType] = useState(account?.type || 'bank');
  const [opening, setOpening] = useState(account ? String(account.openingBalance / 100) : '0');
  const [color, setColor] = useState(account?.color || COLORS[data.accounts.length % COLORS.length]);
  const [overdraft, setOverdraft] = useState(account?.allowOverdraft || false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    const ob = toPaise(opening || '0');
    if (ob === null) return setErr('Enter a valid opening balance.');
    setBusy(true); setErr('');
    try {
      await actions.save('accounts', {
        ...(account || { isArchived: false, sortOrder: data.accounts.length }),
        name: name.trim(), type, openingBalance: ob, color, allowOverdraft: overdraft,
      });
      toast(account ? 'Account updated' : `Account "${name.trim()}" created`);
      onClose();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={account ? 'Edit account' : 'New account'} subtitle="Each account keeps its own independent balance."
      footer={<>
        <Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button>
        <Button type="submit" form="account-form" className="flex-1" loading={busy}>{account ? 'Save changes' : 'Create account'}</Button>
      </>}>
      <form id="account-form" onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-white/5">
          <AccountIcon type={type} color={color} className="size-12" />
          <div className="min-w-0">
            <div className="truncate font-semibold">{name || 'Account name'}</div>
            <div className="text-xs text-slate-500">{ACCOUNT_TYPE_LABELS[type]}</div>
          </div>
        </div>
        <Field label="Account name">{(id) => <Input id={id} required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. HDFC Salary Account" />}</Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Type">
            {(id) => (
              <Select id={id} value={type} onChange={(e) => setType(e.target.value)}>
                {Object.entries(ACCOUNT_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Opening balance (₹)" hint="Money already in this account before you started tracking.">
            {(id) => <Input id={id} inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} />}
          </Field>
        </div>
        <Field label="Colour">{() => <ColorPicker value={color} onChange={setColor} colors={COLORS} />}</Field>
        <label className={cx('flex cursor-pointer items-start gap-3 rounded-2xl p-3 ring-1 transition', overdraft ? 'bg-amber-50 ring-amber-200 dark:bg-amber-500/10 dark:ring-amber-500/20' : 'ring-slate-200 dark:ring-white/10')}>
          <input type="checkbox" className="mt-1 size-4 accent-amber-600" checked={overdraft} onChange={(e) => setOverdraft(e.target.checked)} />
          <span>
            <span className="block text-sm font-semibold">Allow overdraft</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">Let this account go below zero (credit card, overdraft facility). Off by default: spending more than the balance is blocked.</span>
          </span>
        </label>
        {err && <div role="alert" className="flex gap-2 rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/20"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{err}</div>}
      </form>
    </Modal>
  );
}
