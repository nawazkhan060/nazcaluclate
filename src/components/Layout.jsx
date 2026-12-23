import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import {
  LayoutDashboard, Wallet, ArrowLeftRight, ChartColumn, Target, Repeat, Settings, Plus, Moon, Sun, Menu, X, Lock,
  PiggyBank, ArrowDownLeft, ArrowUpRight, CloudOff,
} from 'lucide-react';
import { useAuth } from '../store/AuthContext.jsx';
import { useFinance } from '../store/FinanceContext.jsx';
import { useUI } from '../store/UIContext.jsx';
import { useTheme } from '../store/theme.js';
import { cx, IconButton, Money, Spinner, Button } from './ui.jsx';
import TransactionForm from './TransactionForm.jsx';
import { formatDate, todayISO } from '../lib/dates.js';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/reports', label: 'Monthly Reports', icon: ChartColumn },
  { to: '/budgets', label: 'Budgets', icon: PiggyBank },
  { to: '/goals', label: 'Savings Goals', icon: Target },
  { to: '/recurring', label: 'Recurring', icon: Repeat },
  { to: '/settings', label: 'Settings', icon: Settings },
];
const MOBILE_TABS = [NAV[0], NAV[2], null, NAV[1], NAV[3]];

function Brand({ light }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/favicon.svg" alt="" className="size-9 rounded-xl" />
      <div className="leading-tight">
        <div className={cx('text-[17px] font-extrabold tracking-tight', light ? 'text-white' : '')}>Ledgerly</div>
        <div className={cx('text-[11px] font-medium', light ? 'text-navy-200' : 'text-slate-500')}>Personal Finance</div>
      </div>
    </div>
  );
}

function SideNav({ onNavigate }) {
  const { user, mode, signOut } = useAuth();
  const { data } = useFinance();
  const { openTxForm } = useUI();
  const total = data ? [...data.stats.values()].reduce((s, x) => s + x.balance, 0) : 0;
  return (
    <div className="flex h-full flex-col bg-navy-900 text-navy-100 dark:bg-[#081027]">
      <div className="px-5 pt-6 pb-5"><Brand light /></div>
      <div className="mx-4 mb-4 rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
        <div className="text-[11px] font-semibold tracking-wider text-navy-200 uppercase">Total balance</div>
        <Money paise={total} className="mt-1 block text-xl font-bold text-white" />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={() => { openTxForm({ type: 'income' }); onNavigate?.(); }} className="flex items-center justify-center gap-1 rounded-lg bg-emerald-500/15 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25">
            <ArrowDownLeft className="size-3.5" />Income
          </button>
          <button onClick={() => { openTxForm({ type: 'expense' }); onNavigate?.(); }} className="flex items-center justify-center gap-1 rounded-lg bg-rose-500/15 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25">
            <ArrowUpRight className="size-3.5" />Expense
          </button>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} onClick={onNavigate}
            className={({ isActive }) => cx('group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
              isActive ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/40' : 'text-navy-200 hover:bg-white/5 hover:text-white')}>
            <n.icon className="size-[18px]" />{n.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 p-4">
        {mode === 'local' ? (
          <div className="flex items-center gap-2 text-xs text-navy-200"><CloudOff className="size-4" />Offline mode · this browser</div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-white">My Ledger</div>
              <div className="truncate text-xs text-navy-200">{user ? 'Cloud sync on' : ''}</div>
            </div>
            <button onClick={signOut} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-navy-200 transition hover:bg-white/10 hover:text-white">
              <Lock className="size-3.5" />Lock
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Layout() {
  const { data, loading, error, actions } = useFinance();
  const { txForm, closeTxForm, openTxForm } = useUI();
  const { isDark, toggle } = useTheme();
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();

  useEffect(() => { setDrawer(false); window.scrollTo({ top: 0 }); }, [location.pathname]);
  const current = NAV.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to))) || NAV[0];

  return (
    <div className="min-h-dvh lg:pl-[264px]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] lg:block"><SideNav /></aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-950/60" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-[84%] max-w-[300px] animate-[fade-up_0.25s_ease-out] shadow-2xl">
            <SideNav onNavigate={() => setDrawer(false)} />
            <IconButton label="Close menu" icon={X} onClick={() => setDrawer(false)} className="absolute top-5 right-3 text-navy-200 hover:bg-white/10" />
          </div>
        </div>
      )}

      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-[#f5f7fb]/85 backdrop-blur-xl dark:border-white/5 dark:bg-[#070d1d]/85">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-2 px-3 sm:h-16 sm:px-6 lg:px-8" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <IconButton label="Open menu" icon={Menu} onClick={() => setDrawer(true)} className="lg:hidden" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-base font-bold tracking-tight lg:hidden">{current.label}</div>
            <div className="hidden text-sm text-slate-500 lg:block dark:text-slate-400">{formatDate(todayISO())}</div>
          </div>
          <div className="hidden gap-2 sm:flex">
            <Button size="sm" variant="secondary" icon={ArrowLeftRight} onClick={() => openTxForm({ type: 'transfer' })}>Transfer</Button>
            <Button size="sm" variant="blue" icon={Plus} onClick={() => openTxForm({ type: 'expense' })}>Add transaction</Button>
          </div>
          <IconButton label={isDark ? 'Switch to light mode' : 'Switch to dark mode'} icon={isDark ? Sun : Moon} onClick={toggle} />
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-3 pt-4 pb-28 sm:px-6 sm:pt-6 lg:px-8 lg:pb-12">
        {error ? (
          <div className="card mx-auto mt-10 max-w-md p-6 text-center">
            <p className="font-semibold">Could not load your data</p>
            <p className="mt-1 text-sm text-slate-500">{error}</p>
            <Button className="mt-4" onClick={actions.reload}>Try again</Button>
          </div>
        ) : loading || !data ? <Spinner label="Loading your ledger…" /> : (
          <div key={location.pathname} className="animate-fade-up"><Outlet /></div>
        )}
      </main>

      {/* Mobile bottom tabs */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/95 backdrop-blur-xl lg:hidden dark:border-white/5 dark:bg-[#0a1228]/95" aria-label="Quick">
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          {MOBILE_TABS.map((n, i) => n ? (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-1 text-[10.5px] font-semibold transition', isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400')}>
              <n.icon className="size-[22px]" />{n.label.replace('Monthly ', '')}
            </NavLink>
          ) : (
            <div key={i} className="flex justify-center">
              <button aria-label="Add transaction" onClick={() => openTxForm({ type: 'expense' })}
                className="-mt-7 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-navy-900 text-white shadow-xl shadow-blue-900/30 ring-4 ring-[#f5f7fb] transition active:scale-95 dark:ring-[#070d1d]">
                <Plus className="size-7" />
              </button>
            </div>
          ))}
        </div>
      </nav>

      {data && txForm && <TransactionForm key={txForm.tx?.id || txForm.type + (txForm.accountId || '')} {...txForm} onClose={closeTxForm} />}
    </div>
  );
}
