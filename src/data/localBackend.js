// Offline / demo backend: keeps the ledger in this browser's localStorage.
// Every write is validated against the same rules the database enforces and
// is applied to a copy of the state, which is only persisted if every check
// passes (all-or-nothing, like a database transaction).

import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES, DEFAULT_SOURCES } from '../lib/defaults.js';
import { LedgerError } from '../lib/ledger.js';
import { nextDueDate, isFinished, transactionFromRule } from '../lib/recurring.js';
import { verifyLedger } from '../lib/backup.js';
import { validateDelete, validateSave } from './validate.js';

const KEY = 'ledgerly:local:v2';
const COLLECTIONS = ['accounts', 'sources', 'categories', 'transactions', 'budgets', 'goals', 'recurring'];

export function defaultState(newId = () => crypto.randomUUID()) {
  const now = new Date().toISOString();
  return {
    accounts: DEFAULT_ACCOUNTS.map((a, i) => ({ id: newId(), ...a, openingBalance: 0, allowOverdraft: false, isArchived: false, sortOrder: i, createdAt: now })),
    sources: DEFAULT_SOURCES.map((s, i) => ({ id: newId(), ...s, isArchived: false, sortOrder: i })),
    categories: DEFAULT_CATEGORIES.map((c, i) => ({ id: newId(), ...c, isArchived: false, sortOrder: i })),
    transactions: [], budgets: [], goals: [], recurring: [],
  };
}

export function createLocalBackend(storage = globalThis.localStorage, newId = () => crypto.randomUUID()) {
  let state;

  const persist = (next) => {
    storage.setItem(KEY, JSON.stringify(next));
    state = next;
  };
  const clone = () => structuredClone(state);

  return {
    kind: 'local',
    async load() {
      const raw = storage.getItem(KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          state = Object.fromEntries(COLLECTIONS.map((c) => [c, parsed[c] || []]));
        } catch {
          throw new LedgerError('Saved data in this browser is corrupted. Restore a backup from Settings.');
        }
      } else persist(defaultState(newId));
      return clone();
    },

    async save(collection, record) {
      const rows = state[collection];
      const before = rows.find((r) => r.id === record.id) || null;
      validateSave(state, collection, before, record);
      const saved = { ...record, id: record.id || newId(), ...(before ? {} : { createdAt: new Date().toISOString() }) };
      if (before?.createdAt) saved.createdAt = before.createdAt;
      const next = clone();
      next[collection] = before ? rows.map((r) => (r.id === saved.id ? saved : r)) : [...rows, saved];
      persist(next);
      return saved;
    },

    async remove(collection, id) {
      const record = state[collection].find((r) => r.id === id);
      if (!record) return;
      validateDelete(state, collection, record);
      const next = clone();
      next[collection] = next[collection].filter((r) => r.id !== id);
      if (collection === 'categories') next.budgets = next.budgets.filter((b) => b.categoryId !== id);
      if (collection === 'accounts') {
        next.goals = next.goals.map((g) => (g.accountId === id ? { ...g, accountId: null } : g));
        next.recurring = next.recurring.filter((r) => r.accountId !== id);
      }
      if (collection === 'recurring') next.transactions = next.transactions.map((t) => (t.recurringRuleId === id ? { ...t, recurringRuleId: null } : t));
      persist(next);
    },

    /** Post the next occurrence of a recurring rule (insert + advance, atomically). */
    async postRecurring(ruleId, overrides = {}) {
      const rule = state.recurring.find((r) => r.id === ruleId);
      if (!rule) throw new LedgerError('Recurring rule not found.');
      if (!rule.isActive) throw new LedgerError('This recurring rule is paused.');
      if (isFinished(rule)) throw new LedgerError('This recurring rule has ended.');
      const tx = { id: newId(), ...transactionFromRule(rule, overrides.date || nextDueDate(rule)), ...(overrides.amount ? { amount: overrides.amount } : {}) };
      validateSave(state, 'transactions', null, tx);
      const updatedRule = { ...rule, periodIndex: (rule.periodIndex || 0) + 1 };
      const next = clone();
      const saved = { ...tx, createdAt: new Date().toISOString() };
      next.transactions.push(saved);
      next.recurring = next.recurring.map((r) => (r.id === ruleId ? updatedRule : r));
      persist(next);
      return { transaction: saved, rule: updatedRule };
    },

    async skipRecurring(ruleId) {
      const rule = state.recurring.find((r) => r.id === ruleId);
      if (!rule) throw new LedgerError('Recurring rule not found.');
      const updatedRule = { ...rule, periodIndex: (rule.periodIndex || 0) + 1 };
      const next = clone();
      next.recurring = next.recurring.map((r) => (r.id === ruleId ? updatedRule : r));
      persist(next);
      return updatedRule;
    },

    /** Replace everything with a prepared (already id-remapped) state. */
    async restore(newState) {
      const next = Object.fromEntries(COLLECTIONS.map((c) => [c, structuredClone(newState[c] || [])]));
      verifyLedger(next);
      persist(next);
      return clone();
    },
  };
}
