// Reporting: every figure here is computed from the transaction records.
// Transfers move money between the user's own accounts, so they never count
// as income or expenses and they cancel out of the overall balance.

import { computeAccountStats } from './ledger.js';
import { daysInMonth } from './dates.js';

const pad = (n) => String(n).padStart(2, '0');
export const monthRange = (year, month) => [`${year}-${pad(month)}-01`, `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`];

export function inRange(t, from, to) {
  return (!from || t.date >= from) && (!to || t.date <= to);
}

export function sumIncomeExpense(transactions, from, to) {
  let income = 0, expense = 0;
  for (const t of transactions) {
    if (!inRange(t, from, to)) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
  }
  return { income, expense, net: income - expense };
}

export const TYPE_GROUP = { cash: 'cash', bank: 'bank', upi: 'upi', wallet: 'upi', savings: 'savings', card: 'other', other: 'other' };

export function dashboardSummary(state, { year, month }) {
  const stats = computeAccountStats(state.accounts, state.transactions);
  const byGroup = { cash: 0, bank: 0, upi: 0, savings: 0, other: 0 };
  let total = 0;
  const accounts = state.accounts
    .filter((a) => !a.isArchived || (stats.get(a.id)?.balance || 0) !== 0)
    .map((a) => ({ ...a, ...stats.get(a.id) }));
  for (const a of accounts) {
    total += a.balance;
    byGroup[TYPE_GROUP[a.type] || 'other'] += a.balance;
  }
  const [from, to] = monthRange(year, month);
  const m = sumIncomeExpense(state.transactions, from, to);
  const recent = [...state.transactions].sort(compareTxDesc).slice(0, 8);
  return { total, byGroup, accounts, monthIncome: m.income, monthExpense: m.expense, monthSavings: m.net, recent };
}

export function compareTxDesc(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return (b.createdAt || '').localeCompare(a.createdAt || '');
}

/**
 * Jan–Dec report for a year.
 * Opening(Jan) = all account opening balances + every income − expense dated before Jan 1.
 * Closing(m)   = Opening(m) + Income(m) − Expenses(m);  Opening(m+1) = Closing(m).
 */
export function monthlyReport(state, year) {
  const openingTotal = state.accounts.reduce((s, a) => s + (a.openingBalance || 0), 0);
  let running = openingTotal + sumIncomeExpense(state.transactions, null, `${year - 1}-12-31`).net;

  const months = [];
  for (let m = 1; m <= 12; m++) {
    const [from, to] = monthRange(year, m);
    const incomeBySource = {}, expenseByCategory = {};
    let income = 0, expense = 0, transfers = 0;
    for (const t of state.transactions) {
      if (t.date < from || t.date > to) continue;
      if (t.type === 'income') {
        income += t.amount;
        incomeBySource[t.sourceId] = (incomeBySource[t.sourceId] || 0) + t.amount;
      } else if (t.type === 'expense') {
        expense += t.amount;
        expenseByCategory[t.categoryId] = (expenseByCategory[t.categoryId] || 0) + t.amount;
      } else if (t.type === 'transfer') transfers += t.amount;
    }
    const opening = running;
    const closing = opening + income - expense;
    running = closing;
    months.push({ month: m, opening, income, expense, remaining: income - expense, closing, incomeBySource, expenseByCategory, transfers });
  }
  const totals = months.reduce(
    (acc, r) => {
      acc.income += r.income; acc.expense += r.expense;
      for (const [k, v] of Object.entries(r.incomeBySource)) acc.incomeBySource[k] = (acc.incomeBySource[k] || 0) + v;
      for (const [k, v] of Object.entries(r.expenseByCategory)) acc.expenseByCategory[k] = (acc.expenseByCategory[k] || 0) + v;
      return acc;
    },
    { income: 0, expense: 0, incomeBySource: {}, expenseByCategory: {} },
  );
  totals.remaining = totals.income - totals.expense;
  totals.opening = months[0].opening;
  totals.closing = months[11].closing;
  return { year, months, totals };
}

/** Group expense (or income) transactions by category (or source). */
export function groupReport(transactions, type, items) {
  const key = type === 'income' ? 'sourceId' : 'categoryId';
  const map = new Map();
  let total = 0;
  for (const t of transactions) {
    if (t.type !== type) continue;
    const r = map.get(t[key]) || { id: t[key], amount: 0, count: 0 };
    r.amount += t.amount; r.count++; total += t.amount;
    map.set(t[key], r);
  }
  return {
    total,
    rows: [...map.values()]
      .map((r) => {
        const item = items.find((i) => i.id === r.id);
        return { ...r, name: item?.name || 'Unknown', color: item?.color, share: total ? r.amount / total : 0 };
      })
      .sort((a, b) => b.amount - a.amount),
  };
}

export function filterTransactions(transactions, f, lookup) {
  const q = (f.search || '').trim().toLowerCase();
  return transactions
    .filter((t) => {
      if (f.type && f.type !== 'all' && t.type !== f.type) return false;
      if (f.accountId && f.accountId !== 'all' && t.accountId !== f.accountId && t.toAccountId !== f.accountId) return false;
      if (f.categoryId && f.categoryId !== 'all' && t.categoryId !== f.categoryId && t.sourceId !== f.categoryId) return false;
      if (f.month && t.date.slice(0, 7) !== f.month) return false;
      if (!inRange(t, f.from, f.to)) return false;
      if (q) {
        const hay = [t.description, lookup.label(t), lookup.accountName(t.accountId), lookup.accountName(t.toAccountId),
          t.paymentMode, (t.amount / 100).toFixed(2)].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort(compareTxDesc);
}

/** Spending vs. budget for one month. budget.categoryId === null is the overall budget. */
export function budgetStatus(state, year, month) {
  const [from, to] = monthRange(year, month);
  const spentByCat = {};
  let totalSpent = 0;
  for (const t of state.transactions) {
    if (t.type !== 'expense' || t.date < from || t.date > to) continue;
    spentByCat[t.categoryId] = (spentByCat[t.categoryId] || 0) + t.amount;
    totalSpent += t.amount;
  }
  return state.budgets.map((b) => {
    const spent = b.categoryId ? spentByCat[b.categoryId] || 0 : totalSpent;
    return { ...b, spent, remaining: b.amount - spent, pct: b.amount ? spent / b.amount : 0 };
  });
}

export function goalProgress(goal, balances) {
  const saved = goal.accountId ? Math.max(balances.get(goal.accountId) || 0, 0) : goal.savedAmount || 0;
  return { saved, pct: goal.targetAmount ? Math.min(saved / goal.targetAmount, 1) : 0, remaining: Math.max(goal.targetAmount - saved, 0) };
}
