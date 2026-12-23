import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart } from 'recharts';
import { useTheme } from '../store/theme.js';
import { formatCompact, formatINR } from '../lib/money.js';

// Semantic colours (user spec: green = income, red = expense), stepped for each surface.
const C = {
  light: { income: '#16a34a', expense: '#e11d48', line: '#1d4ed8', grid: '#eef2f7', axis: '#64748b', surface: '#ffffff' },
  dark: { income: '#22c55e', expense: '#fb7185', line: '#60a5fa', grid: 'rgba(255,255,255,0.06)', axis: '#94a3b8', surface: '#0d1630' },
};
const usePalette = () => C[useTheme().isDark ? 'dark' : 'light'];

function TooltipBox({ active, payload, label, names }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-white px-3 py-2 text-xs shadow-xl ring-1 ring-slate-200 dark:bg-[#111c3a] dark:ring-white/10">
      <div className="mb-1 font-semibold text-slate-900 dark:text-white">{label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 py-0.5 text-slate-600 dark:text-slate-300">
          <span className="size-2 rounded-full" style={{ background: p.color || p.payload.fill }} />
          <span className="flex-1">{names?.[p.dataKey] || p.name}</span>
          <span className="num font-semibold text-slate-900 dark:text-white">{formatINR(Math.round(p.value * 100))}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: i.color }} />{i.label}</span>
      ))}
    </div>
  );
}

/** data: [{ label, income, expense }] in rupees */
export function IncomeExpenseChart({ data, height = 260 }) {
  const p = usePalette();
  return (
    <div>
      <Legend items={[{ label: 'Income', color: p.income }, { label: 'Expenses', color: p.expense }]} />
      <div style={{ height }} className="mt-3 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke={p.grid} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: p.axis, fontSize: 11 }} interval={0} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} tick={{ fill: p.axis, fontSize: 11 }} tickFormatter={formatCompact} width={52} />
            <Tooltip cursor={{ fill: p.grid, opacity: 0.6 }} content={<TooltipBox names={{ income: 'Income', expense: 'Expenses' }} />} />
            <Bar dataKey="income" fill={p.income} radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={700} />
            <Bar dataKey="expense" fill={p.expense} radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={700} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** data: [{ label, value }] in rupees */
export function TrendChart({ data, height = 220, name = 'Closing balance' }) {
  const p = usePalette();
  return (
    <div style={{ height }} className="-ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 5, right: 16, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="trend" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={p.line} stopOpacity={0.22} />
              <stop offset="100%" stopColor={p.line} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={p.grid} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: p.axis, fontSize: 11 }} interval={0} tickMargin={8} />
          <YAxis tickLine={false} axisLine={false} tick={{ fill: p.axis, fontSize: 11 }} tickFormatter={formatCompact} width={52} />
          <Tooltip content={<TooltipBox names={{ value: name }} />} cursor={{ stroke: p.axis, strokeDasharray: '3 3' }} />
          <Area type="monotone" dataKey="value" stroke={p.line} strokeWidth={2} fill="url(#trend)" dot={false}
            activeDot={{ r: 5, stroke: p.surface, strokeWidth: 2 }} animationDuration={700} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** rows: [{ name, amount (paise), color }]; at most 6 slices, the rest fold into "Other". */
export function DonutChart({ rows, total, centerLabel = 'Total' }) {
  const p = usePalette();
  const top = rows.slice(0, 6);
  const rest = rows.slice(6).reduce((s, r) => s + r.amount, 0);
  const slices = [...top, ...(rest ? [{ name: 'Other', amount: rest, color: '#94a3b8' }] : [])];
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center xl:flex-col 2xl:flex-row">
      <div className="relative size-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={slices.map((s) => ({ ...s, value: s.amount / 100 }))} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%"
              paddingAngle={slices.length > 1 ? 2 : 0} stroke={p.surface} strokeWidth={2} cornerRadius={4} animationDuration={700}>
              {slices.map((s) => <Cell key={s.name} fill={s.color} />)}
            </Pie>
            <Tooltip content={<TooltipBox />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{centerLabel}</span>
          <span className="num text-base font-bold">{formatINR(total, { short: true })}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-2">
        {slices.map((s) => (
          <li key={s.name} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">{s.name}</span>
            <span className="num text-xs text-slate-400">{total ? Math.round((s.amount / total) * 100) : 0}%</span>
            <span className="num w-24 text-right font-semibold">{formatINR(s.amount, { short: true })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
