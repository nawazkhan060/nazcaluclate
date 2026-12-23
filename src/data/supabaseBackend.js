// Supabase backend. All money rules are enforced by the database itself
// (constraints + triggers in supabase/schema.sql); this adapter only maps
// records and turns database errors into readable messages.

import { LedgerError } from '../lib/ledger.js';
import { TABLES, fromDb, toDb } from './mapping.js';
import { validateDelete } from './validate.js';

const PAGE = 1000;

function friendly(error) {
  if (!error) return null;
  const msg = error.message || String(error);
  if (error.code === '23505') return new LedgerError('That name is already in use.');
  if (error.code === '23503') return new LedgerError('This item is used by other records, so it cannot be deleted. Archive it instead.', 'in_use');
  if (error.code === '23514') return new LedgerError('Some values are invalid for this kind of record.');
  if (error.code === 'PGRST301' || /JWT/i.test(msg)) return new LedgerError('Your session expired. Please sign in again.', 'auth');
  if (/Failed to fetch|NetworkError/i.test(msg)) return new LedgerError('Cannot reach the server. Check your internet connection.', 'network');
  return new LedgerError(msg.replace(/^.*?ERROR:\s*/, ''), /Insufficient balance/.test(msg) ? 'insufficient_funds' : 'db');
}

async function fetchAll(client, table, order) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    let q = client.from(table).select('*').range(from, from + PAGE - 1);
    for (const [col, asc] of order) q = q.order(col, { ascending: asc });
    const { data, error } = await q;
    if (error) throw friendly(error);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

export function createSupabaseBackend(client) {
  let state = null; // last known state, used for friendly pre-delete checks

  return {
    kind: 'supabase',
    async load() {
      const order = { transactions: [['transaction_date', false], ['created_at', false], ['id', true]] };
      const entries = await Promise.all(
        Object.keys(TABLES).map(async (c) => [c, (await fetchAll(client, TABLES[c].table, order[c] || [['created_at', true], ['id', true]])).map((r) => fromDb(c, r))]),
      );
      state = Object.fromEntries(entries);
      return structuredClone(state);
    },

    async save(collection, record, { isNew } = {}) {
      const { table } = TABLES[collection];
      const row = toDb(collection, record);
      const q = isNew
        ? client.from(table).insert(row).select().single()
        : client.from(table).update(row).eq('id', record.id).select().single();
      const { data, error } = await q;
      if (error) throw friendly(error);
      const saved = fromDb(collection, data);
      if (state) {
        const rows = state[collection];
        state[collection] = isNew ? [...rows, saved] : rows.map((r) => (r.id === saved.id ? saved : r));
      }
      return saved;
    },

    async remove(collection, id) {
      const record = state?.[collection].find((r) => r.id === id);
      if (record && collection !== 'transactions') validateDelete(state, collection, record);
      const { error } = await client.from(TABLES[collection].table).delete().eq('id', id);
      if (error) throw friendly(error);
      if (state) state[collection] = state[collection].filter((r) => r.id !== id);
    },

    async postRecurring(ruleId, overrides = {}) {
      const params = { p_rule_id: ruleId };
      if (overrides.amount) params.p_amount = overrides.amount / 100;
      if (overrides.date) params.p_date = overrides.date;
      const { data, error } = await client.rpc('post_recurring', params);
      if (error) throw friendly(error);
      const transaction = fromDb('transactions', data);
      const { data: ruleRow, error: e2 } = await client.from('recurring_rules').select('*').eq('id', ruleId).single();
      if (e2) throw friendly(e2);
      const rule = fromDb('recurring', ruleRow);
      if (state) {
        state.transactions = [...state.transactions, transaction];
        state.recurring = state.recurring.map((r) => (r.id === ruleId ? rule : r));
      }
      return { transaction, rule };
    },

    async skipRecurring(ruleId) {
      const { data, error } = await client.rpc('skip_recurring', { p_rule_id: ruleId });
      if (error) throw friendly(error);
      const rule = fromDb('recurring', data);
      if (state) state.recurring = state.recurring.map((r) => (r.id === ruleId ? rule : r));
      return rule;
    },

    async restore(newState) {
      const payload = {};
      for (const c of Object.keys(TABLES)) payload[c] = (newState[c] || []).map((r) => toDb(c, r, { includeReadOnly: c === 'transactions' }));
      const { error } = await client.rpc('restore_backup', { p_data: payload });
      if (error) throw friendly(error);
      return this.load();
    },
  };
}
