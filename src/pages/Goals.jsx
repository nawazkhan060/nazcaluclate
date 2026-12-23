import { useState } from 'react';
import { Plus, Pencil, Trash2, Target, Link2, TriangleAlert, Calendar } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Button, PageHeader, Money, EmptyState, Modal, Field, Input, Select, IconButton, ConfirmDialog, ColorPicker, Badge } from '../components/ui.jsx';
import { goalProgress } from '../lib/finance.js';
import { formatDate, todayISO } from '../lib/dates.js';
import { toPaise, formatINR } from '../lib/money.js';

const COLORS = ['#0891b2', '#6a4ce2', '#16a34a', '#f47230', '#257de0', '#ee7fac', '#f2a600', '#334155'];

function monthsUntil(iso) {
  const now = new Date();
  const [y, m] = iso.split('-').map(Number);
  return Math.max((y - now.getFullYear()) * 12 + (m - 1 - now.getMonth()), 0);
}

function GoalForm({ goal, onClose }) {
  const { data, actions } = useFinance();
  const { toast } = useUI();
  const [name, setName] = useState(goal?.name || '');
  const [target, setTarget] = useState(goal ? String(goal.targetAmount / 100) : '');
  const [date, setDate] = useState(goal?.targetDate || '');
  const [accountId, setAccountId] = useState(goal?.accountId || '');
  const [saved, setSaved] = useState(goal ? String((goal.savedAmount || 0) / 100) : '0');
  const [color, setColor] = useState(goal?.color || COLORS[data.goals.length % COLORS.length]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await actions.save('goals', { ...(goal || {}), name: name.trim(), targetAmount: toPaise(target) ?? 0, targetDate: date || null,
        accountId: accountId || null, savedAmount: accountId ? 0 : toPaise(saved || '0') ?? -1, color });
      toast('Goal saved'); onClose();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={goal ? 'Edit goal' : 'New savings goal'}
      footer={<><Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button><Button type="submit" form="goal-form" className="flex-1" loading={busy}>Save goal</Button></>}>
      <form id="goal-form" onSubmit={submit} className="space-y-4">
        <Field label="Goal name">{(id) => <Input id={id} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Emergency fund" />}</Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Target amount (₹)">{(id) => <Input id={id} required inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />}</Field>
          <Field label="Target date (optional)">{(id) => <Input id={id} type="date" min={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        </div>
        <Field label="Track progress with" hint={accountId ? 'Progress follows this account’s real balance — move money in with a transfer.' : 'Enter how much you have set aside so far.'}>
          {(id) => (
            <Select id={id} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">Manual amount</option>
              {data.accounts.filter((a) => !a.isArchived).map((a) => <option key={a.id} value={a.id}>Balance of {a.name}</option>)}
            </Select>
          )}
        </Field>
        {!accountId && <Field label="Saved so far (₹)">{(id) => <Input id={id} inputMode="decimal" value={saved} onChange={(e) => setSaved(e.target.value)} />}</Field>}
        <Field label="Colour">{() => <ColorPicker value={color} onChange={setColor} colors={COLORS} />}</Field>
        {err && <p role="alert" className="flex gap-2 text-sm font-medium text-rose-600"><TriangleAlert className="mt-0.5 size-4" />{err}</p>}
      </form>
    </Modal>
  );
}

function Ring({ pct, color }) {
  const r = 34, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 80 80" className="size-20 -rotate-90">
      <circle cx="40" cy="40" r={r} fill="none" strokeWidth="8" className="stroke-slate-100 dark:stroke-white/10" />
      <circle cx="40" cy="40" r={r} fill="none" strokeWidth="8" stroke={color} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} className="transition-[stroke-dashoffset] duration-1000 ease-out" />
    </svg>
  );
}

export default function Goals() {
  const { data, actions } = useFinance();
  const { toast } = useUI();
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  const balances = new Map([...data.stats].map(([id, s]) => [id, s.balance]));

  return (
    <div>
      <PageHeader title="Savings goals" subtitle="Link a goal to an account to track it from real balances." actions={<Button icon={Plus} onClick={() => setForm({})}>Add goal</Button>} />
      {data.goals.length ? (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.goals.map((g) => {
            const p = goalProgress(g, balances);
            const months = g.targetDate ? monthsUntil(g.targetDate) : null;
            return (
              <div key={g.id} className="card p-5">
                <div className="flex items-start gap-4">
                  <div className="relative shrink-0">
                    <Ring pct={p.pct} color={g.color || '#2563eb'} />
                    <span className="num absolute inset-0 flex items-center justify-center text-sm font-bold">{Math.round(p.pct * 100)}%</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="min-w-0 truncate font-semibold">{g.name}</h3>
                      <div className="-mt-2 -mr-2 flex shrink-0">
                        <IconButton label="Edit goal" icon={Pencil} onClick={() => setForm(g)} />
                        <IconButton label="Delete goal" icon={Trash2} onClick={() => setDel(g)} />
                      </div>
                    </div>
                    <Money paise={p.saved} className="block text-xl font-bold" />
                    <div className="text-xs text-slate-500 dark:text-slate-400">of <Money paise={g.targetAmount} /></div>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 text-xs">
                  {g.accountId && <Badge tone="blue"><Link2 className="size-3" />{data.lookup.accountName(g.accountId)}</Badge>}
                  {g.targetDate && <Badge><Calendar className="size-3" />{formatDate(g.targetDate)}</Badge>}
                  {p.pct >= 1 ? <Badge tone="green">Goal reached 🎉</Badge> : months !== null && months > 0 && <Badge tone="amber">Save {formatINR(Math.ceil(p.remaining / months / 100) * 100, { short: true })}/month</Badge>}
                </div>
              </div>
            );
          })}
        </div>
      ) : <div className="card"><EmptyState icon={Target} title="No savings goals yet" text="Plan for an emergency fund, a trip or a new laptop." action={<Button icon={Plus} onClick={() => setForm({})}>Add goal</Button>} /></div>}
      {form && <GoalForm goal={form.id ? form : null} onClose={() => setForm(null)} />}
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Delete goal?" message="The goal is removed. Account balances are not affected."
        onConfirm={async () => { try { await actions.remove('goals', del.id); toast('Goal deleted'); } catch (e) { toast(e.message, 'error'); } setDel(null); }} />
    </div>
  );
}
