import { describe, it, expect, beforeEach } from 'vitest';
import { createLocalBackend } from '../src/data/localBackend.js';
import { computeAccountStats } from '../src/lib/ledger.js';
import { dashboardSummary, monthlyReport, filterTransactions, budgetStatus, groupReport } from '../src/lib/finance.js';
import { buildBackup, prepareRestore } from '../src/lib/backup.js';
import { generateSampleState } from '../src/lib/sample.js';
import { occurrenceDate, dueRules } from '../src/lib/recurring.js';
import { toPaise, paiseToDecimalString, formatINR } from '../src/lib/money.js';
import { toDb, fromDb } from '../src/data/mapping.js';

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

let api, s;
const byName = (n) => s.accounts.find((a) => a.name === n);
const bal = () => {
  const st = computeAccountStats(s.accounts, s.transactions);
  return Object.fromEntries(s.accounts.map((a) => [a.name, st.get(a.id).balance]));
};
const reload = async () => { s = await api.load(); };
const income = (acc, rupees, date = '2026-03-01', src = 0) =>
  api.save('transactions', { id: crypto.randomUUID(), type: 'income', accountId: byName(acc).id, sourceId: s.sources[src].id, amount: rupees * 100, date, description: '' }).then(async (r) => { await reload(); return r; });
const expense = (acc, rupees, date = '2026-03-05', cat = 2) =>
  api.save('transactions', { id: crypto.randomUUID(), type: 'expense', accountId: byName(acc).id, categoryId: s.categories[cat].id, paymentMode: 'upi', amount: rupees * 100, date, description: '' }).then(async (r) => { await reload(); return r; });
const transfer = (from, to, rupees, date = '2026-03-06') =>
  api.save('transactions', { id: crypto.randomUUID(), type: 'transfer', accountId: byName(from).id, toAccountId: byName(to).id, amount: rupees * 100, date, description: '' }).then(async (r) => { await reload(); return r; });

beforeEach(async () => {
  api = createLocalBackend(memoryStorage());
  await reload();
});

describe('money helpers', () => {
  it('parses and formats without floating-point drift', () => {
    expect(toPaise('1,234.5')).toBe(123450);
    expect(toPaise('0.1')).toBe(10);
    expect(toPaise(0.1 + 0.2)).toBe(30);
    expect(toPaise('12.345')).toBeNull();
    expect(toPaise('abc')).toBeNull();
    expect(paiseToDecimalString(-5)).toBe('-0.05');
    expect(formatINR(200000)).toBe('₹2,000.00');
    expect(formatINR(1234567_89)).toBe('₹12,34,567.89');
  });
});

describe('ledger (local backend)', () => {
  it('starts with the five default accounts at zero', () => {
    expect(s.accounts.map((a) => a.name)).toEqual(['Cash in Hand', 'Bank Account 1', 'Bank Account 2', 'UPI Account', 'Savings Account']);
    expect(Object.values(bal()).every((v) => v === 0)).toBe(true);
  });

  it('income credits the receiving account; expense debits the paying account', async () => {
    await income('Bank Account 1', 50000);
    await expense('Bank Account 1', 1200);
    expect(bal()['Bank Account 1']).toBe(48800_00);
    expect(bal()['Cash in Hand']).toBe(0);
  });

  it('transfer ₹2,000 bank → cash moves money and is not income or expense', async () => {
    await income('Bank Account 1', 10000);
    await transfer('Bank Account 1', 'Cash in Hand', 2000);
    expect(bal()['Bank Account 1']).toBe(8000_00);
    expect(bal()['Cash in Hand']).toBe(2000_00);
    const d = dashboardSummary(s, { year: 2026, month: 3 });
    expect(d.monthIncome).toBe(10000_00);
    expect(d.monthExpense).toBe(0);
    expect(d.total).toBe(10000_00);
    expect(d.byGroup.cash).toBe(2000_00);
    expect(d.byGroup.bank).toBe(8000_00);
  });

  it('blocks overspending and over-transferring; nothing is saved', async () => {
    await income('Cash in Hand', 500);
    await expect(expense('Cash in Hand', 500.01)).rejects.toThrow(/Insufficient balance in "Cash in Hand"/);
    await expect(transfer('Cash in Hand', 'UPI Account', 501)).rejects.toThrow(/Insufficient balance/);
    await reload();
    expect(s.transactions.length).toBe(1);
    expect(bal()['Cash in Hand']).toBe(500_00);
  });

  it('allows overdraft only when enabled on that account', async () => {
    await api.save('accounts', { ...byName('UPI Account'), allowOverdraft: true }); await reload();
    await expense('UPI Account', 300);
    expect(bal()['UPI Account']).toBe(-300_00);
    await expect(api.save('accounts', { ...byName('UPI Account'), allowOverdraft: false })).rejects.toThrow(/negative/);
  });

  it('editing recalculates balances and is rejected when it would overdraw', async () => {
    const inc = await income('Bank Account 2', 10000);
    await expense('Bank Account 2', 6000);
    await api.save('transactions', { ...inc, amount: 7000_00 }); await reload();
    expect(bal()['Bank Account 2']).toBe(1000_00);
    await expect(api.save('transactions', { ...inc, amount: 5000_00 })).rejects.toThrow(/negative|Insufficient/);
    await expect(api.save('transactions', { ...inc, accountId: byName('Savings Account').id })).rejects.toThrow(/Bank Account 2/);
    await reload();
    expect(bal()['Bank Account 2']).toBe(1000_00);
    expect(bal()['Savings Account']).toBe(0);
  });

  it('editing an expense to a larger amount uses the money it already took', async () => {
    await income('Cash in Hand', 1000);
    const e = await expense('Cash in Hand', 600);
    await api.save('transactions', { ...e, amount: 1000_00 }); await reload(); // 1000 available incl. the 600
    expect(bal()['Cash in Hand']).toBe(0);
    await expect(api.save('transactions', { ...e, amount: 1000_01 })).rejects.toThrow(/Available ₹1,000.00/);
  });

  it('changing a transaction type (expense → transfer) moves balances correctly', async () => {
    await income('Bank Account 1', 5000);
    const e = await expense('Bank Account 1', 1000);
    await api.save('transactions', { ...e, type: 'transfer', categoryId: null, paymentMode: null, toAccountId: byName('Cash in Hand').id }); await reload();
    expect(bal()['Bank Account 1']).toBe(4000_00);
    expect(bal()['Cash in Hand']).toBe(1000_00);
    expect(dashboardSummary(s, { year: 2026, month: 3 }).monthExpense).toBe(0);
  });

  it('deleting recalculates; deleting already-spent income is refused', async () => {
    const inc = await income('Cash in Hand', 400);
    const e = await expense('Cash in Hand', 300);
    await expect(api.remove('transactions', inc.id)).rejects.toThrow(/negative/);
    await api.remove('transactions', e.id); await reload();
    expect(bal()['Cash in Hand']).toBe(400_00);
    await api.remove('transactions', inc.id); await reload();
    expect(bal()['Cash in Hand']).toBe(0);
  });

  it('validates shapes: same-account transfer, missing category, zero amount', async () => {
    await income('Cash in Hand', 100);
    await expect(transfer('Cash in Hand', 'Cash in Hand', 10)).rejects.toThrow(/two different accounts/);
    await expect(api.save('transactions', { id: crypto.randomUUID(), type: 'expense', accountId: byName('Cash in Hand').id, paymentMode: 'cash', amount: 100, date: '2026-01-01' })).rejects.toThrow(/category/);
    await expect(income('Cash in Hand', 0)).rejects.toThrow(/greater than zero/);
    await expect(income('Cash in Hand', 10, '2026-02-30')).rejects.toThrow(/valid date/);
  });

  it('account rules: opening balance, archive and delete', async () => {
    await api.save('accounts', { ...byName('Savings Account'), openingBalance: 20000_00 }); await reload();
    expect(bal()['Savings Account']).toBe(20000_00);
    await expense('Savings Account', 15000);
    await expect(api.save('accounts', { ...byName('Savings Account'), openingBalance: 10000_00 })).rejects.toThrow(/negative/);
    await expect(api.save('accounts', { ...byName('Savings Account'), isArchived: true })).rejects.toThrow(/before archiving/);
    await expect(api.remove('accounts', byName('Savings Account').id)).rejects.toThrow(/has transactions/);
    await expect(api.save('accounts', { id: crypto.randomUUID(), name: 'cash in hand', type: 'cash', openingBalance: 0 })).rejects.toThrow(/already exists/);
    await api.remove('accounts', byName('Bank Account 2').id); await reload();
    expect(byName('Bank Account 2')).toBeUndefined();
  });

  it('archived accounts reject new activity', async () => {
    await api.save('accounts', { ...byName('Bank Account 2'), isArchived: true }); await reload();
    await expect(income('Bank Account 2', 10)).rejects.toThrow(/archived/);
  });

  it('categories in use cannot be deleted', async () => {
    await income('Cash in Hand', 100);
    await expense('Cash in Hand', 10, '2026-03-05', 2);
    await expect(api.remove('categories', s.categories[2].id)).rejects.toThrow(/Archive it instead/);
    await api.remove('categories', s.categories[0].id);
  });
});

describe('reports', () => {
  it('monthly report: opening/closing carry forward and transfers are excluded', async () => {
    await api.save('accounts', { ...byName('Cash in Hand'), openingBalance: 1000_00 }); await reload();
    await income('Bank Account 1', 2000, '2025-12-15');          // before the year → part of Jan opening
    await income('Bank Account 1', 45000, '2026-01-01', 0);       // Shyno
    await income('UPI Account', 12000, '2026-01-20', 2);          // Nashthetics
    await expense('UPI Account', 799, '2026-01-03', 0);           // Wi-Fi
    await transfer('Bank Account 1', 'Cash in Hand', 2000, '2026-01-05');
    await expense('Cash in Hand', 500, '2026-02-10', 2);          // Food
    const r = monthlyReport(s, 2026);
    const [jan, feb, mar] = r.months;
    expect(jan.opening).toBe(3000_00);
    expect(jan.income).toBe(57000_00);
    expect(jan.incomeBySource[s.sources[0].id]).toBe(45000_00);
    expect(jan.incomeBySource[s.sources[2].id]).toBe(12000_00);
    expect(jan.expense).toBe(799_00);
    expect(jan.transfers).toBe(2000_00);
    expect(jan.closing).toBe(3000_00 + 57000_00 - 799_00);
    expect(feb.opening).toBe(jan.closing);
    expect(feb.closing).toBe(jan.closing - 500_00);
    expect(mar.opening).toBe(feb.closing);
    expect(r.totals.closing).toBe(dashboardSummary(s, { year: 2026, month: 1 }).total); // matches real balances
    expect(monthlyReport(s, 2027).months[0].opening).toBe(r.totals.closing);
  });

  it('filters, category report and budgets', async () => {
    await income('Cash in Hand', 5000, '2026-03-01');
    await expense('Cash in Hand', 100, '2026-03-02', 2);
    await expense('Cash in Hand', 300, '2026-03-03', 3);
    await expense('Cash in Hand', 50, '2026-04-03', 2);
    const lookup = { label: (t) => (t.type === 'expense' ? s.categories.find((c) => c.id === t.categoryId).name : ''), accountName: () => '' };
    expect(filterTransactions(s.transactions, { type: 'expense', month: '2026-03' }, lookup).length).toBe(2);
    expect(filterTransactions(s.transactions, { search: 'shopping' }, lookup).length).toBe(1);
    expect(filterTransactions(s.transactions, { from: '2026-03-02', to: '2026-03-31' }, lookup).length).toBe(2);
    const g = groupReport(s.transactions, 'expense', s.categories);
    expect(g.total).toBe(450_00);
    expect(g.rows[0].name).toBe('Shopping');
    await api.save('budgets', { id: crypto.randomUUID(), categoryId: s.categories[2].id, amount: 120_00 }); await reload();
    expect(budgetStatus(s, 2026, 3)[0]).toMatchObject({ spent: 100_00, remaining: 20_00 });
    await expect(api.save('budgets', { id: crypto.randomUUID(), categoryId: s.categories[2].id, amount: 1 })).rejects.toThrow(/already exists/);
  });
});

describe('recurring', () => {
  it('computes occurrences from the start date without month-end drift', () => {
    expect([0, 1, 2, 3].map((i) => occurrenceDate('2026-01-31', 'monthly', i))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(occurrenceDate('2024-02-29', 'yearly', 1)).toBe('2025-02-28');
    expect(occurrenceDate('2026-01-01', 'weekly', 2)).toBe('2026-01-15');
  });

  it('posts a due salary into the chosen account and advances the rule', async () => {
    const rule = { id: crypto.randomUUID(), name: 'Shyno salary', type: 'income', accountId: byName('Bank Account 1').id, sourceId: s.sources[0].id,
      categoryId: null, paymentMode: null, amount: 45000_00, description: '', frequency: 'monthly', startDate: '2026-01-01', endDate: null, periodIndex: 0, isActive: true };
    await api.save('recurring', rule); await reload();
    expect(dueRules(s.recurring, '2026-02-15').length).toBe(1);
    await api.postRecurring(rule.id); await api.postRecurring(rule.id); await reload();
    expect(bal()['Bank Account 1']).toBe(90000_00);
    expect(s.transactions.map((t) => t.date).sort()).toEqual(['2026-01-01', '2026-02-01']);
    expect(dueRules(s.recurring, '2026-02-15').length).toBe(0);
  });

  it('a recurring expense that would overdraw is refused and the rule does not advance', async () => {
    const rule = { id: crypto.randomUUID(), name: 'Rent', type: 'expense', accountId: byName('Cash in Hand').id, categoryId: s.categories[4].id,
      sourceId: null, paymentMode: 'cash', amount: 100_00, frequency: 'monthly', startDate: '2026-01-01', periodIndex: 0, isActive: true };
    await api.save('recurring', rule);
    await expect(api.postRecurring(rule.id)).rejects.toThrow(/Insufficient/);
    await reload();
    expect(s.recurring[0].periodIndex).toBe(0);
  });
});

describe('backup & restore', () => {
  it('round-trips with new ids and identical balances', async () => {
    await income('Bank Account 1', 1234.56);
    await transfer('Bank Account 1', 'Cash in Hand', 234.56);
    const before = bal();
    const backup = JSON.stringify(buildBackup(s));
    const prepared = prepareRestore(backup);
    expect(prepared.accounts[0].id).not.toBe(s.accounts[0].id);
    const fresh = createLocalBackend(memoryStorage());
    await fresh.load();
    s = await fresh.restore(prepared);
    expect(bal()).toEqual(before);
  });

  it('rejects inconsistent or foreign files', () => {
    expect(() => prepareRestore('{oops')).toThrow(/not valid JSON/);
    expect(() => prepareRestore({ app: 'other' })).toThrow(/not a Ledgerly backup/);
    const b = buildBackup(s);
    b.data.transactions = [{ id: 'x', type: 'expense', accountId: s.accounts[0].id, categoryId: s.categories[0].id, paymentMode: 'cash', amount: 5, date: '2026-01-01' }];
    expect(() => prepareRestore(b)).toThrow(/negative balance/);
  });

  it('sample data is internally consistent and survives DB mapping', () => {
    const sample = generateSampleState({ year: 2026, lastMonth: 12 });
    expect(sample.transactions.length).toBeGreaterThan(150);
    const st = computeAccountStats(sample.accounts, sample.transactions);
    for (const a of sample.accounts) expect(st.get(a.id).balance).toBeGreaterThanOrEqual(0);
    for (const t of sample.transactions) expect(fromDb('transactions', { ...toDb('transactions', t), created_at: t.createdAt })).toEqual({ ...t, id: t.id });
  });
});
