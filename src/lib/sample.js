// Generates a realistic, internally consistent sample year so the app can be
// explored. Every expense is checked against the running balance, so the
// result passes the same ledger rules as real data.

import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES, DEFAULT_SOURCES } from './defaults.js';
import { computeBalances, transactionEffects } from './ledger.js';
import { daysInMonth } from './dates.js';
import { verifyLedger } from './backup.js';

const pad = (n) => String(n).padStart(2, '0');

export function generateSampleState({ year, lastMonth = 12, newId = () => crypto.randomUUID() }) {
  const now = new Date().toISOString();
  const accounts = DEFAULT_ACCOUNTS.map((a, i) => ({
    id: newId(), ...a, openingBalance: [5000_00, 40000_00, 12000_00, 3000_00, 60000_00][i] ?? 0,
    allowOverdraft: false, isArchived: false, sortOrder: i, createdAt: now,
  }));
  const sources = DEFAULT_SOURCES.map((s, i) => ({ id: newId(), ...s, isArchived: false, sortOrder: i }));
  const categories = DEFAULT_CATEGORIES.map((c, i) => ({ id: newId(), ...c, isArchived: false, sortOrder: i }));
  const [cash, bank1, bank2, upi, savings] = accounts;
  const [shyno, convo, nash, extra] = sources;
  const [wifi, travelling, food, shopping, bills, trips, extraExp] = categories;

  const planned = [];
  const add = (t) => planned.push({ toAccountId: null, sourceId: null, categoryId: null, paymentMode: null, description: '', recurringRuleId: null, ...t });
  const d = (m, day) => `${year}-${pad(m)}-${pad(Math.min(day, daysInMonth(year, m)))}`;

  for (let m = 1; m <= lastMonth; m++) {
    add({ type: 'income', accountId: bank1.id, sourceId: shyno.id, amount: 45000_00, date: d(m, 1), description: 'Monthly salary' });
    if (m % 4 !== 0) add({ type: 'income', accountId: bank2.id, sourceId: convo.id, amount: 30000_00, date: d(m, 5), description: 'Salary' });
    add({ type: 'income', accountId: upi.id, sourceId: nash.id, amount: 12000_00 + ((m * 175000) % 900000), date: d(m, 15 + (m % 10)), description: 'Client payments' });
    if (m % 3 === 0) add({ type: 'income', accountId: cash.id, sourceId: extra.id, amount: 5500_00, date: d(m, 20), description: 'Freelance gig' });

    add({ type: 'transfer', accountId: bank1.id, toAccountId: cash.id, amount: 6000_00, date: d(m, 2), description: 'ATM withdrawal' });
    add({ type: 'transfer', accountId: bank1.id, toAccountId: savings.id, amount: 10000_00, date: d(m, 3), description: 'Monthly savings' });
    add({ type: 'transfer', accountId: bank2.id, toAccountId: upi.id, amount: 8000_00, date: d(m, 6), description: 'Top up UPI' });

    add({ type: 'expense', accountId: upi.id, categoryId: wifi.id, paymentMode: 'upi', amount: 799_00, date: d(m, 3), description: 'Broadband bill' });
    add({ type: 'expense', accountId: cash.id, categoryId: travelling.id, paymentMode: 'cash', amount: 1200_00 + ((m * 13000) % 80000), date: d(m, 10), description: 'Metro & auto' });
    add({ type: 'expense', accountId: upi.id, categoryId: food.id, paymentMode: 'upi', amount: 4200_00 + ((m * 41000) % 250000), date: d(m, 8), description: 'Groceries' });
    add({ type: 'expense', accountId: cash.id, categoryId: food.id, paymentMode: 'cash', amount: 1850_50 + ((m * 9500) % 90000), date: d(m, 22), description: 'Eating out' });
    add({ type: 'expense', accountId: bank1.id, categoryId: bills.id, paymentMode: 'bank', amount: 2400_00 + ((m * 21000) % 120000), date: d(m, 12), description: 'Electricity & phone' });
    if (m % 2 === 0) add({ type: 'expense', accountId: bank2.id, categoryId: shopping.id, paymentMode: 'card', amount: 3500_00 + ((m * 77000) % 400000), date: d(m, 18), description: 'Clothes & essentials' });
    add({ type: 'expense', accountId: cash.id, categoryId: extraExp.id, paymentMode: 'cash', amount: 900_00 + ((m * 27000) % 150000), date: d(m, 25), description: 'Miscellaneous' });
    if ([3, 7, 11].includes(m)) add({ type: 'expense', accountId: bank1.id, categoryId: trips.id, paymentMode: 'bank', amount: 14500_00, date: d(m, 26), description: 'Weekend trip' });
  }

  // Apply chronologically and drop anything that would overdraw an account.
  planned.sort((a, b) => a.date.localeCompare(b.date) || (a.type === 'expense') - (b.type === 'expense'));
  const transactions = [];
  const balances = computeBalances(accounts, []);
  for (const t of planned) {
    const fx = transactionEffects(t);
    if ([...fx].some(([id, v]) => (balances.get(id) || 0) + v < 0)) continue;
    for (const [id, v] of fx) balances.set(id, (balances.get(id) || 0) + v);
    transactions.push({ id: newId(), createdAt: now, ...t });
  }

  const budgets = [
    { id: newId(), categoryId: null, amount: 30000_00 },
    { id: newId(), categoryId: food.id, amount: 8000_00 },
    { id: newId(), categoryId: shopping.id, amount: 6000_00 },
  ];
  const goals = [
    { id: newId(), name: 'Emergency Fund', targetAmount: 300000_00, targetDate: `${year + 1}-06-30`, accountId: savings.id, savedAmount: 0, color: '#0891b2' },
    { id: newId(), name: 'New Laptop', targetAmount: 90000_00, targetDate: `${year + 1}-03-31`, accountId: null, savedAmount: 25000_00, color: '#6a4ce2' },
  ];
  const state = { accounts, sources, categories, transactions, budgets, goals, recurring: [] };
  verifyLedger(state);
  return state;
}
