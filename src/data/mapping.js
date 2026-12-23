// Converts between app records (camelCase, integer paise) and database rows
// (snake_case, numeric rupees).
import { paiseToDecimalString, toPaise } from '../lib/money.js';

const M = 'money';
export const TABLES = {
  accounts: {
    table: 'accounts',
    fields: [['name', 'name'], ['type', 'account_type'], ['openingBalance', 'opening_balance', M], ['allowOverdraft', 'allow_overdraft'],
      ['color', 'color'], ['isArchived', 'is_archived'], ['sortOrder', 'sort_order'], ['createdAt', 'created_at', 'ro']],
  },
  sources: {
    table: 'income_sources',
    fields: [['name', 'name'], ['color', 'color'], ['isArchived', 'is_archived'], ['sortOrder', 'sort_order']],
  },
  categories: {
    table: 'expense_categories',
    fields: [['name', 'name'], ['color', 'color'], ['icon', 'icon'], ['isArchived', 'is_archived'], ['sortOrder', 'sort_order']],
  },
  transactions: {
    table: 'transactions',
    fields: [['type', 'transaction_type'], ['accountId', 'account_id'], ['toAccountId', 'to_account_id'], ['sourceId', 'income_source_id'],
      ['categoryId', 'category_id'], ['paymentMode', 'payment_mode'], ['amount', 'amount', M], ['date', 'transaction_date'],
      ['description', 'description'], ['recurringRuleId', 'recurring_rule_id'], ['createdAt', 'created_at', 'ro']],
  },
  budgets: {
    table: 'budgets',
    fields: [['categoryId', 'category_id'], ['amount', 'amount', M]],
  },
  goals: {
    table: 'savings_goals',
    fields: [['name', 'name'], ['targetAmount', 'target_amount', M], ['targetDate', 'target_date'], ['accountId', 'account_id'],
      ['savedAmount', 'saved_amount', M], ['color', 'color']],
  },
  recurring: {
    table: 'recurring_rules',
    fields: [['name', 'name'], ['type', 'transaction_type'], ['accountId', 'account_id'], ['sourceId', 'income_source_id'],
      ['categoryId', 'category_id'], ['paymentMode', 'payment_mode'], ['amount', 'amount', M], ['description', 'description'],
      ['frequency', 'frequency'], ['startDate', 'start_date'], ['endDate', 'end_date'], ['periodIndex', 'period_index'], ['isActive', 'is_active']],
  },
};

export function fromDb(collection, row) {
  const out = { id: row.id };
  for (const [app, db, kind] of TABLES[collection].fields) {
    const v = row[db];
    out[app] = kind === M ? (v == null ? 0 : toPaise(Number(v))) : v ?? null;
  }
  if (out.description === null && 'description' in out) out.description = '';
  return out;
}

export function toDb(collection, rec, { includeReadOnly = false } = {}) {
  const out = { id: rec.id };
  for (const [app, db, kind] of TABLES[collection].fields) {
    if (kind === 'ro' && !includeReadOnly) continue;
    if (!(app in rec)) continue;
    let v = rec[app];
    if (kind === M) v = paiseToDecimalString(v || 0);
    if (v === '' && (db.endsWith('_id') || db.endsWith('_date'))) v = null;
    out[db] = v === undefined ? null : v;
  }
  return out;
}
