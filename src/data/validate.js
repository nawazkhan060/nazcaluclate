// Pre-save validation shared by both backends. In Supabase mode the database
// is the final authority (it re-checks everything inside a DB transaction);
// running these checks first gives instant, friendly feedback.

import { LedgerError, checkBalanceImpact, validateAccountChange, validateTransactionShape } from '../lib/ledger.js';
import { MAX_PAISE } from '../lib/money.js';
import { isValidISODate } from '../lib/dates.js';

const uniqueName = (rows, rec, label) => {
  const name = (rec.name || '').trim();
  if (!name) throw new LedgerError(`${label} name is required.`);
  if (name.length > 100) throw new LedgerError(`${label} name is too long.`);
  if (rows.some((r) => r.id !== rec.id && r.name.trim().toLowerCase() === name.toLowerCase()))
    throw new LedgerError(`A ${label.toLowerCase()} named "${name}" already exists.`);
};
const money = (v, label, { allowZero = false } = {}) => {
  if (!Number.isInteger(v) || v < 0 || (!allowZero && v === 0) || v > MAX_PAISE) throw new LedgerError(`${label} must be greater than zero.`);
};

export function validateSave(state, collection, before, after) {
  switch (collection) {
    case 'transactions':
      validateTransactionShape(after, state, { isNew: !before });
      checkBalanceImpact(state, before, after);
      return;
    case 'accounts':
      return validateAccountChange(state, before, after);
    case 'sources':
      return uniqueName(state.sources, after, 'Income source');
    case 'categories':
      return uniqueName(state.categories, after, 'Category');
    case 'budgets':
      money(after.amount, 'Budget');
      if (after.categoryId && !state.categories.some((c) => c.id === after.categoryId)) throw new LedgerError('Choose a category.');
      if (state.budgets.some((b) => b.id !== after.id && (b.categoryId || null) === (after.categoryId || null)))
        throw new LedgerError('A budget for this category already exists — edit it instead.');
      return;
    case 'goals':
      if (!(after.name || '').trim()) throw new LedgerError('Goal name is required.');
      money(after.targetAmount, 'Target amount');
      money(after.savedAmount || 0, 'Saved amount', { allowZero: true });
      if (after.targetDate && !isValidISODate(after.targetDate)) throw new LedgerError('Enter a valid target date.');
      return;
    case 'recurring': {
      if (!(after.name || '').trim()) throw new LedgerError('Give this recurring item a name.');
      money(after.amount, 'Amount');
      if (!isValidISODate(after.startDate)) throw new LedgerError('Enter a valid start date.');
      if (after.endDate && (!isValidISODate(after.endDate) || after.endDate < after.startDate)) throw new LedgerError('End date must be after the start date.');
      if (!state.accounts.some((a) => a.id === after.accountId)) throw new LedgerError('Choose an account.');
      if (after.type === 'income' && !state.sources.some((s) => s.id === after.sourceId)) throw new LedgerError('Choose an income source.');
      if (after.type === 'expense' && !state.categories.some((c) => c.id === after.categoryId)) throw new LedgerError('Choose a category.');
      if (after.type === 'expense' && !after.paymentMode) throw new LedgerError('Choose a payment mode.');
      return;
    }
    default:
  }
}

/** Mirrors the database's ON DELETE RESTRICT rules. */
export function validateDelete(state, collection, record) {
  if (collection === 'transactions') return checkBalanceImpact(state, record, null);
  if (collection === 'accounts') {
    if (state.transactions.some((t) => t.accountId === record.id || t.toAccountId === record.id))
      throw new LedgerError(`"${record.name}" has transactions. Archive it instead (after moving its balance out).`, 'in_use');
  }
  if (collection === 'categories') {
    if (state.transactions.some((t) => t.categoryId === record.id) || state.recurring.some((r) => r.categoryId === record.id))
      throw new LedgerError(`"${record.name}" is used by transactions. Archive it instead.`, 'in_use');
  }
  if (collection === 'sources') {
    if (state.transactions.some((t) => t.sourceId === record.id) || state.recurring.some((r) => r.sourceId === record.id))
      throw new LedgerError(`"${record.name}" is used by transactions. Archive it instead.`, 'in_use');
  }
}
