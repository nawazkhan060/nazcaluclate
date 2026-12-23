import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, Wallet, Landmark, Smartphone, PiggyBank, CreditCard, Banknote, CircleDollarSign } from 'lucide-react';
import { formatINR } from '../lib/money.js';

export const cx = (...c) => c.filter(Boolean).join(' ');

const BTN = {
  primary: 'bg-navy-900 text-white hover:bg-navy-800 shadow-sm shadow-navy-900/20 dark:bg-blue-600 dark:hover:bg-blue-500',
  blue: 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm shadow-blue-600/25',
  income: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20',
  expense: 'bg-rose-600 text-white hover:bg-rose-700 shadow-sm shadow-rose-600/20',
  secondary: 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/5 dark:text-slate-200 dark:ring-white/10 dark:hover:bg-white/10',
  ghost: 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5',
  danger: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/20',
};

export function Button({ variant = 'primary', size = 'md', loading, className, children, icon: Icon, ...props }) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={cx(
        'inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-9 px-3 text-sm' : size === 'lg' ? 'h-12 px-5 text-base' : 'h-11 px-4 text-sm',
        BTN[variant], className,
      )}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : Icon ? <Icon className="size-4" /> : null}
      {children}
    </button>
  );
}

export function IconButton({ label, icon: Icon, className, ...props }) {
  return (
    <button aria-label={label} title={label} {...props}
      className={cx('inline-flex size-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white', className)}>
      <Icon className="size-[18px]" />
    </button>
  );
}

export function Field({ label, hint, error, children, className }) {
  const id = useId();
  return (
    <div className={cx('min-w-0', className)}>
      {label && <label htmlFor={id} className="label">{label}</label>}
      {typeof children === 'function' ? children(id) : children}
      {error ? <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
        : hint ? <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p> : null}
    </div>
  );
}

export const Input = (props) => <input {...props} className={cx('input', props.className)} />;
export const Select = ({ children, ...props }) => (
  <select {...props} className={cx('input appearance-none bg-[url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%2216%22%20height%3D%2216%22%20fill%3D%22none%22%20stroke%3D%22%2394a3b8%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22m4%206%204%204%204-4%22/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat pr-9', props.className)}>
    {children}
  </select>
);
export const Textarea = (props) => <textarea rows={2} {...props} className={cx('input resize-none', props.className)} />;

/** Segmented control (pill tabs). options: [{ value, label, tone }] */
export function Segmented({ value, onChange, options, className, size = 'md' }) {
  return (
    <div role="tablist" className={cx('flex rounded-xl bg-slate-100 p-1 dark:bg-white/5', className)}>
      {options.map((o) => {
        const active = o.value === value;
        const tone = o.tone === 'income' ? 'text-emerald-700 dark:text-emerald-400' : o.tone === 'expense' ? 'text-rose-700 dark:text-rose-400' : 'text-navy-900 dark:text-white';
        return (
          <button key={o.value} role="tab" aria-selected={active} type="button" onClick={() => onChange(o.value)}
            className={cx('flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg font-semibold whitespace-nowrap transition',
              size === 'sm' ? 'px-1.5 py-1.5 text-xs sm:px-2.5' : 'px-2 py-2 text-sm sm:px-3',
              active ? cx('bg-white shadow-sm dark:bg-white/10', tone) : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}>
            {o.icon && <o.icon className="size-4 shrink-0 max-[359px]:hidden" />}<span className="truncate">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Centered dialog on desktop, bottom sheet on phones. */
export function Modal({ open, onClose, title, subtitle, children, footer, wide }) {
  const panel = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setTimeout(() => panel.current?.querySelector('input:not([type=hidden]),select,textarea')?.focus({ preventScroll: true }), 60);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  // Portal to <body>: a modal opened from inside another (animated, transformed) modal
  // would otherwise be positioned and clipped relative to that parent instead of the screen.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 animate-fade-in bg-slate-950/50 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={panel}
        className={cx('relative flex max-h-[94dvh] w-full min-w-0 animate-sheet-up flex-col rounded-t-3xl bg-white shadow-2xl sm:max-h-[88vh] sm:animate-pop sm:rounded-3xl dark:bg-[#0d1630] dark:ring-1 dark:ring-white/10',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg')}>
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden dark:bg-white/15" />
        <div className="flex items-start justify-between gap-4 px-5 pt-3 pb-3 sm:px-6 sm:pt-5">
          <div>
            <h2 className="text-lg font-bold tracking-tight">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          <IconButton label="Close" icon={X} onClick={onClose} className="-mt-1 -mr-2" />
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">{children}</div>
        {footer && <div className="pb-safe border-t border-slate-100 px-5 py-3 sm:px-6 sm:py-4 dark:border-white/5"><div className="flex gap-2">{footer}</div></div>}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', onConfirm, onClose, loading, tone = 'danger' }) {
  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={<>
        <Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button>
        <Button variant={tone === 'danger' ? 'expense' : 'primary'} className="flex-1" loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
      </>}>
      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{message}</p>
    </Modal>
  );
}

export function EmptyState({ icon: Icon = CircleDollarSign, title, text, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400"><Icon className="size-6" /></div>
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-7 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Money({ paise, className, sign, short }) {
  const v = formatINR(Math.abs(paise), { short });
  const prefix = sign === 'income' ? '+' : sign === 'expense' ? '−' : paise < 0 ? '−' : '';
  return <span className={cx('num whitespace-nowrap', className)}>{prefix}{v}</span>;
}

export function ProgressBar({ value, tone = 'blue', className }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const color = tone === 'red' ? 'bg-rose-500' : tone === 'amber' ? 'bg-amber-500' : tone === 'green' ? 'bg-emerald-500' : 'bg-blue-600';
  return (
    <div className={cx('h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10', className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-[width] duration-700 ease-out', color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-sm text-slate-500">
      <Loader2 className="size-6 animate-spin text-blue-600" />{label}
    </div>
  );
}

export const ACCOUNT_ICONS = { cash: Banknote, bank: Landmark, upi: Smartphone, savings: PiggyBank, wallet: Wallet, card: CreditCard, other: CircleDollarSign };

export function AccountIcon({ type, color, className }) {
  const Icon = ACCOUNT_ICONS[type] || CircleDollarSign;
  return (
    <span className={cx('inline-flex shrink-0 items-center justify-center rounded-xl text-white', className || 'size-10')} style={{ background: color || '#1e3a8a' }}>
      <Icon className="size-[45%]" />
    </span>
  );
}

export function Badge({ children, tone = 'slate', className }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
    green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
    red: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
    blue: 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', tones[tone], className)}>{children}</span>;
}

export function ColorPicker({ value, onChange, colors }) {
  return (
    <div className="flex flex-wrap gap-2">
      {colors.map((c) => (
        <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => onChange(c)}
          className={cx('size-8 rounded-full ring-offset-2 transition dark:ring-offset-[#0d1630]', value === c ? 'ring-2 ring-slate-900 dark:ring-white' : 'hover:scale-110')}
          style={{ background: c }} />
      ))}
    </div>
  );
}
