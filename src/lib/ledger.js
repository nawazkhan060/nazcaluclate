// The ledger: the one place that defines how a transaction moves money.
// Account balances are never stored — they are always derived as
//   opening balance + income in − expenses out − transfers out + transfers in
// from the transaction records. The database enforces the same rules (see
// supabase/schema.sql); this module mirrors them so the app can validate
// before saving and so the offline/demo backend behaves identically.

import { formatINR, MAX_PAISE } from './money.js';
import { isValidISODate } from './dates.js';

export const TX_TYPES = ['income', 'expense', 'transfer'];
export const PAYMENT_MODES = ['cash', 'upi', 'bank', 'card'];
export const ACCOUNT_TYPES = ['cash', 'bank', 'upi', 'savings', 'wallet', 'card', 'other'];

export class LedgerError extends Error {
  constructor(message, code = 'invalid') {
    super(message);
    this.name = 'LedgerError';
    this.code = code;
  }
}

/** Per-account balance changes caused by one transaction: Map(accountId -> paise delta). */
export function transactionEffects(tx) {
  const fx = new Map();
  if (!tx) return fx;
  const add = (id, v) => fx.set(id, (fx.get(id) || 0) + v);
  if (tx.type === 'income') add(tx.accountId, tx.amount);
  else if (tx.type === 'expense') add(tx.accountId, -tx.amount);
  else if (tx.type === 'transfer') {
    add(tx.accountId, -tx.amount);
    add(tx.toAccountId, tx.amount);
  }
  return fx;
}

/**
 * Derive balances and totals for every account from the transaction records.
 * Returns Map(accountId -> { balance, income, expense, transferIn, transferOut, count }).
 */
export function computeAccountStats(accounts, transactions) {
  const stats = new Map();
  for (const a of accounts) {
    stats.set(a.id, { balance: a.openingBalance || 0, income: 0, expense: 0, transferIn: 0, transferOut: 0, count: 0 });
  }
  const get = (id) => {
    if (!stats.has(id)) stats.set(id, { balance: 0, income: 0, expense: 0, transferIn: 0, transferOut: 0, count: 0 });
    return stats.get(id);
  };
  for (const t of transactions) {
    if (t.type === 'income') {
      const s = get(t.accountId); s.balance += t.amount; s.income += t.amount; s.count++;
    } else if (t.type === 'expense') {
      const s = get(t.accountId); s.balance -= t.amount; s.expense += t.amount; s.count++;
    } else if (t.type === 'transfer') {
      const from = get(t.accountId); from.balance -= t.amount; from.transferOut += t.amount; from.count++;
      const to = get(t.toAccountId); to.balance += t.amount; to.transferIn += t.amount; to.count++;
    }
  }
  return stats;
}

export function computeBalances(accounts, transactions) {
  const out = new Map();
  for (const [id, s] of computeAccountStats(accounts, transactions)) out.set(id, s.balance);
  return out;
}

/** Structural validation of a transaction against the reference data. Throws LedgerError. */
export function validateTransactionShape(tx, state, { isNew = true } = {}) {
  if (!TX_TYPES.includes(tx.type)) throw new LedgerError('Choose income, expense or transfer.');
  if (!Number.isInteger(tx.amount) || tx.amount <= 0) throw new LedgerError('Amount must be greater than zero.');
  if (tx.amount > MAX_PAISE) throw new LedgerError('Amount is too large.');
  if (!isValidISODate(tx.date)) throw new LedgerError('Enter a valid date (2000–2100).');
  if (tx.description && tx.description.length > 500) throw new LedgerError('Description is limited to 500 characters.');

  const acct = (id) => state.accounts.find((a) => a.id === id);
  const from = acct(tx.accountId);
  if (!from) throw new LedgerError('Choose an account.');
  // Archived accounts cannot receive new activity; existing records stay editable.
  if (isNew && from.isArchived) throw new LedgerError(`"${from.name}" is archived.`);

  if (tx.type === 'income') {
    if (!state.sources.some((s) => s.id === tx.sourceId)) throw new LedgerError('Choose an income source.');
    if (tx.categoryId || tx.toAccountId) throw new LedgerError('Income cannot have a category or destination account.');
  }
  if (tx.type === 'expense') {
    if (!state.categories.some((c) => c.id === tx.categoryId)) throw new LedgerError('Choose an expense category.');
    if (!PAYMENT_MODES.includes(tx.paymentMode)) throw new LedgerError('Choose a payment mode.');
    if (tx.sourceId || tx.toAccountId) throw new LedgerError('Expense cannot have an income source or destination account.');
  }
  if (tx.type === 'transfer') {
    const to = acct(tx.toAccountId);
    if (!to) throw new LedgerError('Choose the account to transfer to.');
    if (to.id === from.id) throw new LedgerError('Choose two different accounts for a transfer.');
    if (isNew && to.isArchived) throw new LedgerError(`"${to.name}" is archived.`);
    if (tx.categoryId || tx.sourceId) throw new LedgerError('Transfers are not income or expenses.');
  }
}

/**
 * Check that replacing `before` with `after` (either may be null: insert / delete)
 * leaves no account below zero, unless that account allows overdraft.
 * Only accounts whose balance goes DOWN are checked, so an operation that
 * improves an already-negative account is always allowed.
 */
export function checkBalanceImpact(state, before, after) {
  const balances = computeBalances(state.accounts, state.transactions);
  const delta = new Map();
  for (const [id, v] of transactionEffects(before)) delta.set(id, (delta.get(id) || 0) - v);
  for (const [id, v] of transactionEffects(after)) delta.set(id, (delta.get(id) || 0) + v);

  for (const [id, d] of delta) {
    if (d >= 0) continue;
    const account = state.accounts.find((a) => a.id === id);
    if (!account || account.allowOverdraft) continue;
    const current = balances.get(id) || 0;
    const next = current + d;
    if (next < 0) {
      // "available" = what this change can draw on (current balance plus whatever the
      // edited record had already taken from this account).
      const available = current - (transactionEffects(before).get(id) || 0);
      const needed = -(transactionEffects(after).get(id) || 0);
      throw new LedgerError(
        needed > 0
          ? `Insufficient balance in "${account.name}". Available ${formatINR(Math.max(available, 0))}, needed ${formatINR(needed)}.`
          : `This change would make "${account.name}" negative (${formatINR(next)}). Enable overdraft for that account to allow it.`,
        'insufficient_funds',
      );
    }
  }
}

/** Validate an account create/update, including the effect of opening balance and overdraft changes. */
export function validateAccountChange(state, before, after) {
  const name = (after.name || '').trim();
  if (!name || name.length > 60) throw new LedgerError('Account name is required (max 60 characters).');
  if (!ACCOUNT_TYPES.includes(after.type)) throw new LedgerError('Choose an account type.');
  if (!Number.isInteger(after.openingBalance) || Math.abs(after.openingBalance) > MAX_PAISE)
    throw new LedgerError('Opening balance is invalid.');
  const dupe = state.accounts.find((a) => a.id !== after.id && a.name.trim().toLowerCase() === name.toLowerCase());
  if (dupe) throw new LedgerError(`An account named "${dupe.name}" already exists.`);

  const balance = before ? (computeBalances(state.accounts, state.transactions).get(before.id) || 0) : 0;
  const next = balance - (before?.openingBalance || 0) + after.openingBalance;
  const tightened = !before || after.openingBalance < before.openingBalance || (before.allowOverdraft && !after.allowOverdraft);
  if (next < 0 && !after.allowOverdraft && tightened)
    throw new LedgerError(`"${name}" would have a negative balance (${formatINR(next)}). Enable overdraft or adjust the opening balance.`, 'insufficient_funds');
  if (before && after.isArchived && !before.isArchived && next !== 0)
    throw new LedgerError(`Move the remaining ${formatINR(next)} out of "${name}" before archiving it.`);
}
