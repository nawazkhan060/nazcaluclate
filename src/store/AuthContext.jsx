import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, supabaseConfigured } from '../data/supabaseClient.js';

const AuthContext = createContext(null);
const MODE_KEY = 'ledgerly:mode';
// The one Supabase Auth user this private app unlocks.
export const OWNER_EMAIL = import.meta.env.VITE_OWNER_EMAIL || 'owner@nazcaluclate.app';

/**
 * mode: 'supabase' (cloud, signed in) or 'local' (offline demo in this browser).
 * When Supabase is not configured the app runs in local mode only.
 */
export function AuthProvider({ children }) {
  const [mode, setModeState] = useState(() => (supabaseConfigured && localStorage.getItem(MODE_KEY) !== 'local' ? 'supabase' : 'local'));
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(!supabaseConfigured);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const value = useMemo(() => ({
    configured: supabaseConfigured,
    mode,
    ready,
    session,
    user: session?.user || null,
    setMode(m) {
      localStorage.setItem(MODE_KEY, m);
      setModeState(m);
    },
    /** Single-owner unlock: the password is verified by Supabase Auth (server side), never in the browser. */
    async unlock(password) {
      const { error } = await supabase.auth.signInWithPassword({ email: OWNER_EMAIL, password });
      if (error) throw new Error(/invalid/i.test(error.message) ? 'Wrong password.' : error.message);
    },
    async signIn(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    async signUp(email, password, name) {
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { data: { name }, emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      return data;
    },
    async resetPassword(email) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      if (error) throw error;
    },
    async signOut() {
      if (supabase) await supabase.auth.signOut();
    },
  }), [mode, ready, session]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
