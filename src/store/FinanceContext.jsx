import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { supabase } from '../data/supabaseClient.js';
import { createLocalBackend } from '../data/localBackend.js';
import { createSupabaseBackend } from '../data/supabaseBackend.js';
import { validateDelete, validateSave } from '../data/validate.js';
import { computeAccountStats } from '../lib/ledger.js';

const FinanceContext = createContext(null);
const byOrder = (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name);

export function FinanceProvider({ children }) {
  const { mode, user } = useAuth();
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const stateRef = useRef(null);
  stateRef.current = state;

  const backend = useMemo(
    () => (mode === 'supabase' ? (user ? createSupabaseBackend(supabase) : null) : createLocalBackend()),
    [mode, user?.id], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const reload = useCallback(async () => {
    if (!backend) return;
    setError(null);
    try {
      setState(await backend.load());
    } catch (e) {
      setError(e.message || String(e));
    }
  }, [backend]);

  useEffect(() => { setState(null); reload(); }, [reload]);

  const upsertLocal = (collection, rec) =>
    setState((s) => ({ ...s, [collection]: s[collection].some((r) => r.id === rec.id) ? s[collection].map((r) => (r.id === rec.id ? rec : r)) : [...s[collection], rec] }));

  const actions = useMemo(() => ({
    reload,
    /** Create or update any record. Validates first; the backend (database) re-validates atomically. */
    async save(collection, record) {
      const s = stateRef.current;
      const before = s[collection].find((r) => r.id === record.id) || null;
      const rec = { ...record, id: record.id || crypto.randomUUID() };
      validateSave(s, collection, before, rec);
      const saved = await backend.save(collection, rec, { isNew: !before });
      upsertLocal(collection, saved);
      return saved;
    },
    async remove(collection, id) {
      const s = stateRef.current;
      const rec = s[collection].find((r) => r.id === id);
      if (rec) validateDelete(s, collection, rec);
      await backend.remove(collection, id);
      if (collection === 'transactions') setState((st) => ({ ...st, transactions: st.transactions.filter((t) => t.id !== id) }));
      else await reload(); // other deletes can cascade (budgets, goal links…)
    },
    async postRecurring(ruleId, overrides) {
      const { transaction, rule } = await backend.postRecurring(ruleId, overrides);
      upsertLocal('transactions', transaction);
      upsertLocal('recurring', rule);
      return transaction;
    },
    async skipRecurring(ruleId) {
      upsertLocal('recurring', await backend.skipRecurring(ruleId));
    },
    async restore(prepared) {
      setState(await backend.restore(prepared));
    },
  }), [backend, reload]);

  const derived = useMemo(() => {
    if (!state) return null;
    const accounts = [...state.accounts].sort(byOrder);
    const sources = [...state.sources].sort(byOrder);
    const categories = [...state.categories].sort(byOrder);
    const stats = computeAccountStats(accounts, state.transactions);
    const maps = {
      account: new Map(accounts.map((a) => [a.id, a])),
      source: new Map(sources.map((x) => [x.id, x])),
      category: new Map(categories.map((x) => [x.id, x])),
    };
    const lookup = {
      accountName: (id) => (id ? maps.account.get(id)?.name || 'Deleted account' : ''),
      label: (t) =>
        t.type === 'income' ? maps.source.get(t.sourceId)?.name || 'Income'
          : t.type === 'expense' ? maps.category.get(t.categoryId)?.name || 'Expense'
            : 'Transfer',
      color: (t) => (t.type === 'income' ? maps.source.get(t.sourceId)?.color : t.type === 'expense' ? maps.category.get(t.categoryId)?.color : '#64748b'),
    };
    return { ...state, accounts, sources, categories, stats, maps, lookup };
  }, [state]);

  const value = useMemo(() => ({ data: derived, error, loading: !state && !error, actions, backendKind: backend?.kind }), [derived, error, state, actions, backend]);
  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export const useFinance = () => useContext(FinanceContext);
