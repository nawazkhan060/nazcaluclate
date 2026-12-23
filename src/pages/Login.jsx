import { useState } from 'react';
import { Lock, TriangleAlert, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../store/AuthContext.jsx';
import { Button } from '../components/ui.jsx';

/** Private lock screen: one password, checked by Supabase Auth on the server. */
export default function Login() {
  const auth = useAuth();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!password) return;
    setErr(''); setBusy(true);
    try {
      await auth.unlock(password);
    } catch (e2) {
      setErr(e2.message);
      setPassword('');
    } finally { setBusy(false); }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-blue-800 p-5">
      <div className="pointer-events-none absolute -top-40 -right-32 size-[30rem] rounded-full bg-blue-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -left-24 size-[26rem] rounded-full bg-emerald-400/10 blur-3xl" />

      <form onSubmit={submit} className="relative w-full max-w-sm animate-pop rounded-3xl bg-white p-7 shadow-2xl sm:p-8 dark:bg-[#0d1630] dark:ring-1 dark:ring-white/10">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src="/favicon.svg" alt="" className="mb-4 size-14 rounded-2xl shadow-lg shadow-navy-900/30" />
          <h1 className="text-xl font-bold tracking-tight">Ledgerly</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Enter your password to unlock</p>
        </div>

        <label htmlFor="pw" className="sr-only">Password</label>
        <div className="relative">
          <Lock className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-slate-400" />
          <input id="pw" type={show ? 'text' : 'password'} inputMode="numeric" autoComplete="current-password" autoFocus
            value={password} onChange={(e) => { setPassword(e.target.value); setErr(''); }} placeholder="Password"
            className="input h-14 pr-12 pl-11 text-center text-xl tracking-[0.4em] placeholder:tracking-normal" />
          <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}
            className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white">
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>

        {err && (
          <p role="alert" className="mt-3 flex items-center justify-center gap-1.5 text-sm font-medium text-rose-600 dark:text-rose-400">
            <TriangleAlert className="size-4" />{err}
          </p>
        )}

        <Button type="submit" size="lg" className="mt-5 w-full" loading={busy} disabled={!password}>Unlock</Button>
      </form>
    </div>
  );
}
