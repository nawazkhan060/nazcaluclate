// Starting reference data for a new user. Mirrors public.handle_new_user() in SQL.

export const PALETTE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#6a4ce2', '#0e7490', '#64748b'];

export const DEFAULT_ACCOUNTS = [
  { name: 'Cash in Hand', type: 'cash', color: '#0f766e' },
  { name: 'Bank Account 1', type: 'bank', color: '#1e3a8a' },
  { name: 'Bank Account 2', type: 'bank', color: '#2563eb' },
  { name: 'UPI Account', type: 'upi', color: '#7c3aed' },
  { name: 'Savings Account', type: 'savings', color: '#0891b2' },
];

export const DEFAULT_SOURCES = [
  { name: 'Shyno Tech Salary', color: '#257de0' },
  { name: 'Convomax Salary', color: '#00b894' },
  { name: 'Nashthetics Revenue', color: '#6a4ce2' },
  { name: 'Extra Revenue', color: '#f47230' },
];

export const DEFAULT_CATEGORIES = [
  { name: 'Wi-Fi', color: '#257de0', icon: 'wifi' },
  { name: 'Travelling', color: '#f47230', icon: 'bus' },
  { name: 'Food', color: '#00b894', icon: 'utensils' },
  { name: 'Shopping', color: '#f2a600', icon: 'shopping-bag' },
  { name: 'Bills', color: '#ee7fac', icon: 'receipt' },
  { name: 'Travel / Trips', color: '#6a4ce2', icon: 'plane' },
  { name: 'Extra Expenses', color: '#64748b', icon: 'wallet' },
];

export const ACCOUNT_TYPE_LABELS = {
  cash: 'Cash', bank: 'Bank', upi: 'UPI', savings: 'Savings', wallet: 'Wallet', card: 'Card', other: 'Other',
};

export const PAYMENT_MODE_LABELS = { cash: 'Cash', upi: 'UPI', bank: 'Bank', card: 'Card' };

/** Sensible default payment mode for the account an expense is paid from. */
export function defaultPaymentMode(accountType) {
  return { cash: 'cash', upi: 'upi', wallet: 'upi', card: 'card' }[accountType] || 'bank';
}
