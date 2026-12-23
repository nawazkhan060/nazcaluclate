import { useRef, useState } from 'react';
import { Sun, Moon, Monitor, Download, Upload, Sparkles, Trash2, Pencil, Archive, ArchiveRestore, Plus, Check, X, Cloud, CloudOff, Lock, Database } from 'lucide-react';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { useAuth } from '../store/AuthContext.jsx';
import { useTheme } from '../store/theme.js';
import { Button, PageHeader, Segmented, Input, IconButton, ConfirmDialog, Badge, ColorPicker, cx } from '../components/ui.jsx';
import { buildBackup, prepareRestore } from '../lib/backup.js';
import { generateSampleState } from '../lib/sample.js';
import { defaultState } from '../data/localBackend.js';
import { download } from '../lib/export.js';
import { PALETTE } from '../lib/defaults.js';
import { todayISO } from '../lib/dates.js';

function Section({ title, text, children }) {
  return (
    <section className="card p-4 sm:p-6">
      <h2 className="font-semibold">{title}</h2>
      {text && <p className="mt-0.5 mb-4 text-sm text-slate-500 dark:text-slate-400">{text}</p>}
      {children}
    </section>
  );
}

function ListManager({ collection, label, items }) {
  const { data, actions } = useFinance();
  const { toast } = useUI();
  const [editing, setEditing] = useState(null); // { id?, name, color }
  const [busy, setBusy] = useState(false);
  const usage = (id) => data.transactions.filter((t) => t.categoryId === id || t.sourceId === id).length;

  const save = async () => {
    setBusy(true);
    try {
      const base = editing.id ? items.find((i) => i.id === editing.id) : { isArchived: false, sortOrder: items.length, ...(collection === 'categories' ? { icon: 'tag' } : {}) };
      await actions.save(collection, { ...base, name: editing.name.trim(), color: editing.color });
      toast(`${label} saved`); setEditing(null);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const run = async (fn, msg) => { try { await fn(); toast(msg); } catch (e) { toast(e.message, 'error'); } };

  return (
    <div>
      <ul className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-100 dark:divide-white/5 dark:ring-white/5">
        {items.map((i) => editing?.id === i.id ? null : (
          <li key={i.id} className={cx('flex items-center gap-3 px-3 py-2', i.isArchived && 'opacity-50')}>
            <span className="size-3 shrink-0 rounded-full" style={{ background: i.color }} />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{i.name}</span>
            {i.isArchived && <Badge>Archived</Badge>}
            <span className="hidden text-xs text-slate-400 sm:inline">{usage(i.id)} txns</span>
            <IconButton label={`Rename ${i.name}`} icon={Pencil} onClick={() => setEditing({ id: i.id, name: i.name, color: i.color || PALETTE[0] })} />
            {usage(i.id) > 0
              ? <IconButton label={i.isArchived ? 'Restore' : 'Archive'} icon={i.isArchived ? ArchiveRestore : Archive} onClick={() => run(() => actions.save(collection, { ...i, isArchived: !i.isArchived }), i.isArchived ? 'Restored' : 'Archived — hidden from new transactions')} />
              : <IconButton label={`Delete ${i.name}`} icon={Trash2} onClick={() => run(() => actions.remove(collection, i.id), `${label} deleted`)} />}
          </li>
        ))}
      </ul>
      {editing ? (
        <div className="mt-3 animate-fade-up space-y-3 rounded-2xl bg-slate-50 p-3 dark:bg-white/5">
          <Input autoFocus value={editing.name} maxLength={100} placeholder={`${label} name`} onChange={(e) => setEditing({ ...editing, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} />
          <ColorPicker value={editing.color} onChange={(c) => setEditing({ ...editing, color: c })} colors={PALETTE} />
          <div className="flex gap-2">
            <Button size="sm" icon={Check} loading={busy} disabled={!editing.name.trim()} onClick={save}>Save</Button>
            <Button size="sm" variant="ghost" icon={X} onClick={() => setEditing(null)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="secondary" icon={Plus} className="mt-3" onClick={() => setEditing({ name: '', color: PALETTE[items.length % PALETTE.length] })}>Add {label.toLowerCase()}</Button>
      )}
    </div>
  );
}

export default function Settings() {
  const { data, actions, backendKind } = useFinance();
  const { toast } = useUI();
  const auth = useAuth();
  const { pref, setTheme } = useTheme();
  const fileRef = useRef(null);
  const [pending, setPending] = useState(null); // { kind, state, label }
  const [busy, setBusy] = useState(false);

  const backup = () => {
    const json = JSON.stringify(buildBackup(data), null, 2);
    download(`ledgerly-backup-${todayISO()}.json`, new Blob([json], { type: 'application/json' }));
    toast('Backup downloaded — keep it somewhere safe');
  };
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const prepared = prepareRestore(await file.text());
      setPending({ kind: 'restore', state: prepared, label: `${prepared.accounts.length} accounts and ${prepared.transactions.length} transactions from “${file.name}”` });
    } catch (err) { toast(err.message, 'error'); }
  };
  const confirm = async () => {
    setBusy(true);
    try {
      await actions.restore(pending.state);
      toast(pending.kind === 'restore' ? 'Backup restored' : pending.kind === 'sample' ? 'Sample data loaded' : 'All data reset');
      setPending(null);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const year = new Date().getFullYear();

  return (
    <div>
      <PageHeader title="Settings" subtitle="Accounts storage, categories, appearance and your data." />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Section title="Storage & sign-in">
          {backendKind === 'supabase' ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/10"><Cloud className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">Cloud sync (Supabase)</div>
                <div className="truncate text-sm text-slate-500">Private · protected by your password</div>
              </div>
              <Button variant="secondary" size="sm" icon={Lock} onClick={auth.signOut}>Lock now</Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/10"><CloudOff className="size-5" /></span>
                <div>
                  <div className="font-semibold">Offline mode</div>
                  <div className="text-sm text-slate-500">Data is stored only in this browser. Download backups regularly.</div>
                </div>
              </div>
              {auth.configured
                ? <Button size="sm" icon={Cloud} onClick={() => auth.setMode('supabase')}>Switch to cloud sync (sign in)</Button>
                : <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-white/5">To sync across devices, add your Supabase URL and publishable key to <code>.env</code> (see README).</p>}
            </div>
          )}
          {backendKind === 'supabase' && <button className="mt-3 text-xs font-semibold text-slate-500 hover:underline" onClick={() => auth.setMode('local')}>Use offline mode on this device instead</button>}
        </Section>

        <Section title="Appearance">
          <Segmented value={pref} onChange={setTheme} options={[{ value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'System', icon: Monitor }]} />
        </Section>

        <Section title="Income sources" text="Archive a source that has history; delete one that has none.">
          <ListManager collection="sources" label="Income source" items={data.sources} />
        </Section>
        <Section title="Expense categories" text="Custom categories appear everywhere instantly.">
          <ListManager collection="categories" label="Category" items={data.categories} />
        </Section>

        <Section title="Backup & restore" text="A backup contains all accounts, transactions, categories, budgets, goals and recurring items.">
          <div className="flex flex-wrap gap-2">
            <Button icon={Download} onClick={backup}>Download backup</Button>
            <Button variant="secondary" icon={Upload} onClick={() => fileRef.current?.click()}>Restore from file…</Button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onFile} />
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Restoring checks the whole file first (every account must end with a valid balance) and then replaces your data in one step — it either fully succeeds or changes nothing.</p>
        </Section>

        <Section title="Data" text="Explore the app with a realistic year of data, or start over.">
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={Sparkles} onClick={() => setPending({ kind: 'sample', state: generateSampleState({ year, lastMonth: new Date().getMonth() + 1 }), label: `sample data for ${year}` })}>Load sample data</Button>
            <Button variant="danger" icon={Database} onClick={() => setPending({ kind: 'reset', state: defaultState(), label: 'a fresh ledger with default accounts and categories' })}>Reset all data</Button>
          </div>
        </Section>
      </div>

      <ConfirmDialog open={!!pending} onClose={() => setPending(null)} loading={busy} onConfirm={confirm}
        confirmLabel={pending?.kind === 'restore' ? 'Replace & restore' : pending?.kind === 'sample' ? 'Replace with sample' : 'Reset everything'}
        title={pending?.kind === 'restore' ? 'Restore this backup?' : pending?.kind === 'sample' ? 'Load sample data?' : 'Reset all data?'}
        message={`This replaces ALL current data (${data.transactions.length} transactions) with ${pending?.label}. Download a backup first if you may need it.`} />
    </div>
  );
}
