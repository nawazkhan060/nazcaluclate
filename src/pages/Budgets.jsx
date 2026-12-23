import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, ChevronLeft, ChevronRight, PiggyBank, TriangleAlert } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { Button, PageHeader, Money, ProgressBar, EmptyState, Modal, Field, Input, Select, IconButton, ConfirmDialog, Badge } from '../components/ui.jsx';
import { budgetStatus } from '../lib/finance.js';
import { MONTHS } from '../lib/dates.js';
import { toPaise } from '../lib/money.js';

function BudgetForm({ budget, onClose }) {
  const { data, actions } = useFinance();
  const { toast } = useUI();
  const [categoryId, setCategoryId] = useState(budget ? budget.categoryId || '' : '');
  const [amount, setAmount] = useState(budget ? String(budget.amount / 100) : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const taken = new Set(data.budgets.filter((b) => b.id !== budget?.id).map((b) => b.categoryId || ''));
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await actions.save('budgets', { ...(budget || {}), categoryId: categoryId || null, amount: toPaise(amount) ?? 0 });
      toast('Budget saved'); onClose();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={budget ? 'Edit budget' : 'New monthly budget'} subtitle="Applies to every month."
      footer={<><Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button><Button type="submit" form="budget-form" className="flex-1" loading={busy}>Save budget</Button></>}>
      <form id="budget-form" onSubmit={submit} className="space-y-4">
        <Field label="Applies to">{(id) => (
          <Select id={id} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="" disabled={taken.has('')}>Overall monthly spending</option>
            {data.categories.filter((c) => !c.isArchived).map((c) => <option key={c.id} value={c.id} disabled={taken.has(c.id)}>{c.name}</option>)}
          </Select>)}
        </Field>
        <Field label="Monthly limit (₹)">{(id) => <Input id={id} inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 8000" />}</Field>
        {err && <p role="alert" className="flex gap-2 text-sm font-medium text-rose-600"><TriangleAlert className="mt-0.5 size-4" />{err}</p>}
      </form>
    </Modal>
  );
}

export default function Budgets() {
  const { data, actions } = useFinance();
  const { toast } = useUI();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() + 1 });
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  const status = useMemo(() => budgetStatus(data, ym.y, ym.m).sort((a, b) => (a.categoryId ? 1 : 0) - (b.categoryId ? 1 : 0) || b.pct - a.pct), [data, ym]);
  const shift = (d) => setYm(({ y, m }) => { const t = y * 12 + m - 1 + d; return { y: Math.floor(t / 12), m: (t % 12) + 1 }; });

  return (
    <div>
      <PageHeader title="Monthly budgets" subtitle="Set spending limits and see how each month is tracking."
        actions={<Button icon={Plus} onClick={() => setForm({})}>Add budget</Button>} />
      <div className="card mb-5 inline-flex items-center gap-1 p-1">
        <IconButton label="Previous month" icon={ChevronLeft} onClick={() => shift(-1)} />
        <span className="w-40 text-center font-bold">{MONTHS[ym.m - 1]} {ym.y}</span>
        <IconButton label="Next month" icon={ChevronRight} onClick={() => shift(1)} />
      </div>
      {status.length ? (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
          {status.map((b) => {
            const cat = data.maps.category.get(b.categoryId);
            const tone = b.pct > 1 ? 'red' : b.pct >= 0.8 ? 'amber' : 'green';
            return (
              <div key={b.id} className="card p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="size-3 shrink-0 rounded-full" style={{ background: cat?.color || '#1e3a8a' }} />
                    <span className="truncate font-semibold">{cat ? cat.name : 'Overall spending'}</span>
                  </div>
                  <div className="-mt-2 -mr-2 flex">
                    <IconButton label="Edit budget" icon={Pencil} onClick={() => setForm(b)} />
                    <IconButton label="Delete budget" icon={Trash2} onClick={() => setDel(b)} />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <Money paise={b.spent} className="text-2xl font-bold" />
                  <span className="text-sm text-slate-500">of <Money paise={b.amount} /></span>
                </div>
                <ProgressBar value={b.pct} tone={tone} className="mt-3" />
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">{Math.round(b.pct * 100)}% used</span>
                  {b.remaining >= 0 ? <span className="font-semibold text-emerald-600 dark:text-emerald-400"><Money paise={b.remaining} /> left</span>
                    : <Badge tone="red"><TriangleAlert className="size-3" />Over by <Money paise={-b.remaining} /></Badge>}
                </div>
              </div>
            );
          })}
        </div>
      ) : <div className="card"><EmptyState icon={PiggyBank} title="No budgets yet" text="Create an overall monthly budget or limits for categories like Food and Shopping." action={<Button icon={Plus} onClick={() => setForm({})}>Add budget</Button>} /></div>}
      {form && <BudgetForm budget={form.id ? form : null} onClose={() => setForm(null)} />}
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Delete budget?" message="Only the limit is removed; your transactions are not affected."
        onConfirm={async () => { try { await actions.remove('budgets', del.id); toast('Budget deleted'); } catch (e) { toast(e.message, 'error'); } setDel(null); }} />
    </div>
  );
}
