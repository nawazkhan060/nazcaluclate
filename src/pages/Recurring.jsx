import { useState } from 'react';
import { Plus, Pencil, Trash2, Repeat, Pause, Play, TriangleAlert, SkipForward } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Button, PageHeader, Money, EmptyState, Modal, Field, Input, Select, IconButton, ConfirmDialog, Badge, Segmented, cx } from '../components/ui.jsx';
import { FREQUENCIES, nextDueDate, isFinished } from '../lib/recurring.js';
import { formatDate, todayISO } from '../lib/dates.js';
import { toPaise } from '../lib/money.js';
import { PAYMENT_MODE_LABELS, defaultPaymentMode } from '../lib/defaults.js';

function RuleForm({ rule, onClose }) {
  const { data, actions } = useFinance();
  const { toast } = useUI();
  const accounts = data.accounts.filter((a) => !a.isArchived);
  const [type, setType] = useState(rule?.type || 'income');
  const [name, setName] = useState(rule?.name || '');
  const [amount, setAmount] = useState(rule ? String(rule.amount / 100) : '');
  const [accountId, setAccountId] = useState(rule?.accountId || accounts.find((a) => a.type === 'bank')?.id || accounts[0]?.id || '');
  const [sourceId, setSourceId] = useState(rule?.sourceId || data.sources[0]?.id || '');
  const [categoryId, setCategoryId] = useState(rule?.categoryId || data.categories[0]?.id || '');
  const [paymentMode, setPaymentMode] = useState(rule?.paymentMode || 'bank');
  const [frequency, setFrequency] = useState(rule?.frequency || 'monthly');
  const [startDate, setStartDate] = useState(rule?.startDate || todayISO());
  const [endDate, setEndDate] = useState(rule?.endDate || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const started = (rule?.periodIndex || 0) > 0;

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await actions.save('recurring', {
        ...(rule || { periodIndex: 0, isActive: true }), type, name: name.trim(), amount: toPaise(amount) ?? 0, accountId,
        sourceId: type === 'income' ? sourceId : null, categoryId: type === 'expense' ? categoryId : null,
        paymentMode: type === 'expense' ? paymentMode : null, frequency, startDate, endDate: endDate || null, description: name.trim(),
      });
      toast('Recurring item saved'); onClose();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={rule ? 'Edit recurring item' : 'New recurring item'} subtitle="Due items appear on the dashboard for one-tap posting."
      footer={<><Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button><Button type="submit" form="rule-form" className="flex-1" loading={busy}>Save</Button></>}>
      <form id="rule-form" onSubmit={submit} className="space-y-4">
        <Segmented value={type} onChange={setType} options={[{ value: 'income', label: 'Recurring income', tone: 'income' }, { value: 'expense', label: 'Recurring expense', tone: 'expense' }]} />
        <Field label="Name">{(id) => <Input id={id} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder={type === 'income' ? 'e.g. Shyno Tech salary' : 'e.g. Wi-Fi bill'} />}</Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Amount (₹)">{(id) => <Input id={id} required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
          {type === 'income' ? (
            <Field label="Income source">{(id) => <Select id={id} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>{data.sources.filter((s) => !s.isArchived).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
          ) : (
            <Field label="Category">{(id) => <Select id={id} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>{data.categories.filter((c) => !c.isArchived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
          )}
          <Field label={type === 'income' ? 'Received in' : 'Paid from'}>{(id) => (
            <Select id={id} value={accountId} onChange={(e) => { setAccountId(e.target.value); setPaymentMode(defaultPaymentMode(data.maps.account.get(e.target.value)?.type)); }}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>)}
          </Field>
          {type === 'expense' && (
            <Field label="Payment mode">{(id) => <Select id={id} value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>{Object.entries(PAYMENT_MODE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
          )}
          <Field label="Repeats">{(id) => <Select id={id} value={frequency} onChange={(e) => setFrequency(e.target.value)} disabled={started}>{Object.entries(FREQUENCIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
          <Field label="First date" hint={started ? 'Locked after the first occurrence.' : undefined}>{(id) => <Input id={id} type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} disabled={started} />}</Field>
          <Field label="End date (optional)">{(id) => <Input id={id} type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />}</Field>
        </div>
        {err && <p role="alert" className="flex gap-2 text-sm font-medium text-rose-600"><TriangleAlert className="mt-0.5 size-4" />{err}</p>}
      </form>
    </Modal>
  );
}

export default function Recurring() {
  const { data, actions } = useFinance();
  const { toast } = useUI();
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(null);
  const today = todayISO();
  const run = async (id, fn, msg) => { setBusy(id); try { await fn(); toast(msg); } catch (e) { toast(e.message, 'error'); } finally { setBusy(null); } };
  const rules = [...data.recurring].sort((a, b) => nextDueDate(a).localeCompare(nextDueDate(b)));

  return (
    <div>
      <PageHeader title="Recurring" subtitle="Salaries, bills and subscriptions. Nothing is posted without your tap, so balances stay exact."
        actions={<Button icon={Plus} onClick={() => setForm({})}>Add recurring</Button>} />
      {rules.length ? (
        <div className="card divide-y divide-slate-100 overflow-hidden dark:divide-white/5">
          {rules.map((r) => {
            const next = nextDueDate(r);
            const done = isFinished(r);
            const due = r.isActive && !done && next <= today;
            return (
              <div key={r.id} className={cx('flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:px-5', !r.isActive && 'opacity-60')}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl', r.type === 'income' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10' : 'bg-rose-50 text-rose-600 dark:bg-rose-500/10')}><Repeat className="size-[18px]" /></span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-semibold">
                      <span className="truncate">{r.name}</span>
                      {due && <Badge tone="amber">Due</Badge>}{!r.isActive && <Badge>Paused</Badge>}{done && <Badge>Ended</Badge>}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {FREQUENCIES[r.frequency]} · {data.lookup.accountName(r.accountId)} · {done ? 'no more occurrences' : `next ${formatDate(next)}`}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 sm:justify-end">
                  <Money paise={r.amount} sign={r.type} className={cx('font-bold sm:mr-2', r.type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')} />
                  <div className="flex items-center">
                    {due && <>
                      <IconButton label="Skip this occurrence" icon={SkipForward} disabled={busy === r.id} onClick={() => run(r.id, () => actions.skipRecurring(r.id), `Skipped ${formatDate(next)}`)} />
                      <Button size="sm" variant={r.type === 'income' ? 'income' : 'expense'} loading={busy === r.id} className="mx-1"
                        onClick={() => run(r.id, () => actions.postRecurring(r.id), `${r.name} posted for ${formatDate(next)}`)}>Post</Button>
                    </>}
                    <IconButton label={r.isActive ? 'Pause' : 'Resume'} icon={r.isActive ? Pause : Play} onClick={() => run(r.id, () => actions.save('recurring', { ...r, isActive: !r.isActive }), r.isActive ? 'Paused' : 'Resumed')} />
                    <IconButton label="Edit" icon={Pencil} onClick={() => setForm(r)} />
                    <IconButton label="Delete" icon={Trash2} onClick={() => setDel(r)} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : <div className="card"><EmptyState icon={Repeat} title="No recurring items" text="Add your monthly salaries and fixed bills like Wi-Fi to post them with one tap when due." action={<Button icon={Plus} onClick={() => setForm({})}>Add recurring</Button>} /></div>}
      {form && <RuleForm rule={form.id ? form : null} onClose={() => setForm(null)} />}
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Delete recurring item?" message="Future occurrences stop. Transactions already posted stay in your history."
        onConfirm={async () => { try { await actions.remove('recurring', del.id); toast('Recurring item deleted'); } catch (e) { toast(e.message, 'error'); } setDel(null); }} />
    </div>
  );
}
