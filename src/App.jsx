import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthProvider, useAuth } from './store/AuthContext.jsx';
import { FinanceProvider } from './store/FinanceContext.jsx';
import { UIProvider } from './store/UIContext.jsx';
import Layout from './components/Layout.jsx';
import { Spinner } from './components/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Accounts from './pages/Accounts.jsx';
import AccountDetail from './pages/AccountDetail.jsx';
import Transactions from './pages/Transactions.jsx';
import Reports from './pages/Reports.jsx';
import Budgets from './pages/Budgets.jsx';
import Goals from './pages/Goals.jsx';
import Recurring from './pages/Recurring.jsx';
import Settings from './pages/Settings.jsx';
import Login from './pages/Login.jsx';

function Gate() {
  const { mode, ready, user } = useAuth();
  if (!ready) return <Spinner />;
  if (mode === 'supabase' && !user) return <Login />;
  return (
    <FinanceProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="accounts/:id" element={<AccountDetail />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="reports" element={<Reports />} />
          <Route path="budgets" element={<Budgets />} />
          <Route path="goals" element={<Goals />} />
          <Route path="recurring" element={<Recurring />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Dashboard />} />
        </Route>
      </Routes>
    </FinanceProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <UIProvider>
          <Gate />
        </UIProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
