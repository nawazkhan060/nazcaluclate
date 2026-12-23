import { useEffect, useState } from 'react';

const KEY = 'ledgerly:theme';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

function apply(pref) {
  const dark = pref === 'dark' || (pref === 'system' && media().matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#070d1d' : '#0b1736');
  return dark;
}

/** Theme preference: 'light' | 'dark' | 'system'. Shared through localStorage + a window event. */
export function useTheme() {
  const [pref, setPref] = useState(() => localStorage.getItem(KEY) || 'system');
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains('dark'));

  useEffect(() => {
    setIsDark(apply(pref));
    const onMedia = () => setIsDark(apply(pref));
    const onSync = (e) => setPref(e.detail);
    media().addEventListener('change', onMedia);
    window.addEventListener('ledgerly:theme', onSync);
    return () => { media().removeEventListener('change', onMedia); window.removeEventListener('ledgerly:theme', onSync); };
  }, [pref]);

  const set = (p) => {
    localStorage.setItem(KEY, p);
    window.dispatchEvent(new CustomEvent('ledgerly:theme', { detail: p }));
  };
  return { pref, isDark, setTheme: set, toggle: () => set(isDark ? 'light' : 'dark') };
}
