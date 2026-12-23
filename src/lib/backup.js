// Backup files: plain JSON, amounts in rupees so they are readable by people.
// On restore every id is replaced with a fresh one (so a backup can be loaded
// into any account) and the whole ledger is replayed to prove it is consistent
// before anything is written.

import { fromPaise, toPaise } from './money.js';
import { LedgerError, computeBalances, validateTransactionShape } from './ledger.js';
import { compareTxDesc } from './finance.js';

export const BACKUP_APP = 'ledgerly-finance';
export const BACKUP_VERSION = 2;

const MONEY_FIELDS = {
  accounts: ['openingBalance'],
  transactions: ['amount'],
  budgets: ['amount'],
  goals: ['targetAmount', 'savedAmount'],
  recurring: ['amount'],
};
export const COLLECTIONS = ['accounts', 'sources', 'categories', 'transactions', 'budgets', 'goals', 'recurring'];

export function buildBackup(state) {
  const data = {};
  for (const c of COLLECTIONS) {
    data[c] = (state[c] || []).map((row) => {
      const r = { ...row };
      for (const f of MONEY_FIELDS[c] || []) if (r[f] != null) r[f] = fromPaise(r[f]);
      return r;
    });
  }
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data };
}

/** Parse + validate a backup and give every record a new id. Returns app-shaped state. Throws LedgerError. */
export function prepareRestore(json, newId = () => crypto.randomUUID()) {
  let doc = json;
  if (typeof json === 'string') {
    try { doc = JSON.parse(json); } catch { throw new LedgerError('This file is not valid JSON.'); }
  }
  if (!doc || doc.app !== BACKUP_APP || !doc.data) throw new LedgerError('This is not a Ledgerly backup file.');
  if (doc.version > BACKUP_VERSION) throw new LedgerError('This backup was made by a newer version of the app.');

  const ids = new Map();
  const remap = (old) => {
    if (old == null) return null;
    if (!ids.has(old)) ids.set(old, newId());
    return ids.get(old);
  };
  const out = {};
  for (const c of COLLECTIONS) {
    const rows = Array.isArray(doc.data[c]) ? doc.data[c] : [];
    out[c] = rows.map((row) => {
      const r = { ...row };
      for (const f of MONEY_FIELDS[c] || []) {
        if (r[f] == null) continue;
        const p = toPaise(r[f]);
        if (p === null) throw new LedgerError(`Invalid amount in ${c}: ${r[f]}`);
        r[f] = p;
      }
      return r;
    });
  }
  // Remap ids (own ids first so references resolve to the same new value).
  for (const c of COLLECTIONS) for (const r of out[c]) r.id = remap(r.id);
  for (const t of out.transactions) {
    t.accountId = remap(t.accountId); t.toAccountId = remap(t.toAccountId);
    t.sourceId = remap(t.sourceId); t.categoryId = remap(t.categoryId); t.recurringRuleId = remap(t.recurringRuleId);
  }
  for (const b of out.budgets) b.categoryId = remap(b.categoryId);
  for (const g of out.goals) g.accountId = remap(g.accountId);
  for (const r of out.recurring) {
    r.accountId = remap(r.accountId); r.sourceId = remap(r.sourceId); r.categoryId = remap(r.categoryId);
  }
  const known = new Set(out.recurring.map((r) => r.id));
  for (const t of out.transactions) if (t.recurringRuleId && !known.has(t.recurringRuleId)) t.recurringRuleId = null;

  verifyLedger(out);
  return out;
}

/** Throws if any record is malformed or any non-overdraft account ends below zero. */
export function verifyLedger(state) {
  for (const t of state.transactions) {
    try {
      validateTransactionShape(t, state, { isNew: false });
    } catch (e) {
      throw new LedgerError(`Transaction on ${t.date} (${fromPaise(t.amount)}): ${e.message}`);
    }
  }
  const balances = computeBalances(state.accounts, state.transactions);
  for (const a of state.accounts) {
    if (!a.allowOverdraft && (balances.get(a.id) || 0) < 0)
      throw new LedgerError(`"${a.name}" would end with a negative balance. The backup is inconsistent.`);
  }
}

export function sortedTransactions(state) {
  return [...state.transactions].sort(compareTxDesc);
}
