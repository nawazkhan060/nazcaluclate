import { useState } from 'react';
import { ShieldCheck, Wallet, ChartColumn, ArrowLeftRight, TriangleAlert, MailCheck } from 'lucide-react';
import { useAuth } from '../store/AuthContext.jsx';
import { Button, Field, Input, Segmented } from '../components/ui.jsx';

export default function Login() {
  const auth = useAuth();
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setInfo(''); setBusy(true);
    try {
      if (mode === 'signin') await auth.signIn(email, password);
      else if (mode === 'signup') {
        const res = await auth.signUp(email, password, name);
        if (!res.session) setInfo('Check your inbox to confirm your email, then sign in.');
      } else { await auth.resetPassword(email); setInfo('Password reset link sent. Check your email.'); }
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-blue-800 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -top-32 -right-32 size-[28rem] rounded-full bg-blue-500/20 blur-3xl" />
        <div className="flex items-center gap-3"><img src="/favicon.svg" alt="" className="size-10 rounded-xl" /><span className="text-xl font-extrabold">Ledgerly</span></div>
        <div className="relative max-w-md">
          <h1 className="text-4xl leading-tight font-extrabold tracking-tight">Every rupee, in the right account.</h1>
          <p className="mt-4 text-navy-100">Multi-account ledger with exact balances, transfers that never inflate income, and monthly statements you can trust.</p>
          <ul className="mt-8 space-y-3 text-sm text-navy-100">
            {[[Wallet, 'Cash, banks, UPI and savings — each with its own balance'], [ArrowLeftRight, 'Transfers move money without counting as income or expense'],
              [ChartColumn, 'January–December reports with opening and closing balances'], [ShieldCheck, 'Balances enforced by the database — no overspending by accident']].map(([I, t]) => (
              <li key={t} className="flex items-center gap-3"><span className="flex size-8 items-center justify-center rounded-lg bg-white/10"><I className="size-4" /></span>{t}</li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-navy-300">Secured with Supabase Auth · row-level security</p>
      </div>

      <div className="flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-sm animate-fade-up">
          <div className="mb-8 flex items-center gap-3 lg:hidden"><img src="/favicon.svg" alt="" className="size-10 rounded-xl" /><span className="text-xl font-extrabold">Ledgerly</span></div>
          <h2 className="text-2xl font-bold tracking-tight">{mode === 'signin' ? 'Welcome back' : mode === 'signup' ? 'Create your account' : 'Reset password'}</h2>
          <p className="mt-1 mb-6 text-sm text-slate-500">{mode === 'reset' ? 'We will email you a reset link.' : 'Your finances, synced securely across devices.'}</p>
          {mode !== 'reset' && <Segmented className="mb-5" value={mode} onChange={(m) => { setMode(m); setErr(''); setInfo(''); }} options={[{ value: 'signin', label: 'Sign in' }, { value: 'signup', label: 'Sign up' }]} />}
          <form onSubmit={submit} className="space-y-4">
            {mode === 'signup' && <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}</Field>}
            <Field label="Email">{(id) => <Input id={id} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />}</Field>
            {mode !== 'reset' && <Field label="Password">{(id) => <Input id={id} type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />}</Field>}
            {err && <p role="alert" className="flex gap-2 rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{err}</p>}
            {info && <p className="flex gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"><MailCheck className="mt-0.5 size-4 shrink-0" />{info}</p>}
            <Button type="submit" size="lg" className="w-full" loading={busy}>{mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}</Button>
          </form>
          <div className="mt-4 flex justify-between text-sm">
            <button className="font-semibold text-blue-600 hover:underline" onClick={() => setMode(mode === 'reset' ? 'signin' : 'reset')}>{mode === 'reset' ? 'Back to sign in' : 'Forgot password?'}</button>
          </div>
          <div className="mt-8 border-t border-slate-200 pt-5 text-center dark:border-white/10">
            <button className="text-sm font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white" onClick={() => auth.setMode('local')}>Try it offline first (data stays in this browser) →</button>
          </div>
        </div>
      </div>
    </div>
  );
}
