import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

const UIContext = createContext(null);

/** Global UI: toasts and the shared "add / edit transaction" sheet. */
export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [txForm, setTxForm] = useState(null); // { type, tx, accountId } or null
  const seq = useRef(0);

  const toast = useCallback((message, kind = 'success') => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3200);
  }, []);

  const value = useMemo(() => ({
    toast,
    txForm,
    openTxForm: (opts = {}) => setTxForm({ type: 'expense', ...opts }),
    closeTxForm: () => setTxForm(null),
  }), [toast, txForm]);

  return (
    <UIContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[100] flex flex-col items-center gap-2 px-3 sm:top-auto sm:bottom-6 sm:right-6 sm:left-auto sm:items-end" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex w-full max-w-sm animate-pop items-start gap-3 rounded-2xl px-4 py-3 text-sm font-medium shadow-xl ring-1 ${
              t.kind === 'error' ? 'bg-rose-600 text-white ring-rose-700' : 'bg-navy-900 text-white ring-white/10'}`}>
            {t.kind === 'error' ? <AlertCircle className="mt-0.5 size-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />}
            <span className="flex-1">{t.message}</span>
            <button className="-m-1 rounded p-1 opacity-70 hover:opacity-100" aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </UIContext.Provider>
  );
}

export const useUI = () => useContext(UIContext);
