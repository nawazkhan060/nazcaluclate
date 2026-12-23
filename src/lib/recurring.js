// Recurring rules. The n-th occurrence is always computed from the start date
// (start + n periods), so monthly rules on the 31st land on the last day of
// short months without drifting. Mirrors public.recurring_due_date() in SQL.

import { addDays, addMonthsClamped } from './dates.js';

export const FREQUENCIES = { weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };

export function occurrenceDate(startDate, frequency, index) {
  switch (frequency) {
    case 'weekly': return addDays(startDate, 7 * index);
    case 'quarterly': return addMonthsClamped(startDate, 3 * index);
    case 'yearly': return addMonthsClamped(startDate, 12 * index);
    default: return addMonthsClamped(startDate, index);
  }
}

export function nextDueDate(rule) {
  return occurrenceDate(rule.startDate, rule.frequency, rule.periodIndex || 0);
}

export function isFinished(rule) {
  return !!rule.endDate && nextDueDate(rule) > rule.endDate;
}

/** Rules with an occurrence due on or before `today`. */
export function dueRules(rules, today) {
  return rules
    .filter((r) => r.isActive && !isFinished(r) && nextDueDate(r) <= today)
    .map((r) => ({ rule: r, dueDate: nextDueDate(r) }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** The transaction an occurrence turns into. */
export function transactionFromRule(rule, date) {
  return {
    type: rule.type,
    accountId: rule.accountId,
    toAccountId: null,
    sourceId: rule.type === 'income' ? rule.sourceId : null,
    categoryId: rule.type === 'expense' ? rule.categoryId : null,
    paymentMode: rule.type === 'expense' ? rule.paymentMode : null,
    amount: rule.amount,
    date,
    description: rule.description || rule.name,
    recurringRuleId: rule.id,
  };
}
