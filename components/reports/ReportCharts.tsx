'use client'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { format } from 'date-fns'
import type { Granularity } from '@/lib/report'
import type { Forecast } from '@/lib/forecast'
import type { Income } from '@/lib/income'
import { compactAmount, fullAmount } from './format'
import { seriesColor } from './series'

const AXIS = { fill: 'var(--color-text-secondary)', fontSize: 11 }
const ANIM = { animationDuration: 450, animationEasing: 'ease-out' as const }

export function bucketLabel(key: string, g: Granularity, long = false) {
  const d = new Date(`${key}T00:00:00`)
  if (g === 'month') return format(d, long ? 'MMMM yyyy' : 'MMM yy')
  if (g === 'week') return long ? `Week of ${format(d, 'd MMM yyyy')}` : format(d, 'd MMM')
  return format(d, long ? 'EEE, d MMM yyyy' : 'd MMM')
}

function TipBox({ title, rows }: { title: string; rows: { label: string; value: number; color: string }[] }) {
  return (
    <div className="rounded-xl border border-hairline bg-surface px-3 py-2 text-xs shadow-[var(--shadow-elevated)] min-w-40">
      <p className="mb-1 font-semibold text-text-primary">{title}</p>
      {rows.map(r => (
        <div key={r.label} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-text-secondary">
            <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />
            {r.label}
          </span>
          <span className="font-medium tabular-nums text-text-primary">{fullAmount(r.value)}</span>
        </div>
      ))}
    </div>
  )
}

export interface TrendPoint { key: string; income: number; expense: number; net: number; balance: number | null }

export function CashFlowChart({ data, granularity }: { data: TrendPoint[]; granularity: Granularity }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2} barCategoryGap="20%">
        <CartesianGrid vertical={false} stroke="var(--color-border-hairline)" />
        <XAxis dataKey="key" tickFormatter={k => bucketLabel(k, granularity)} tick={AXIS} tickLine={false} axisLine={false} minTickGap={16} />
        <YAxis tickFormatter={compactAmount} tick={AXIS} tickLine={false} axisLine={false} width={44} />
        <Tooltip
          cursor={{ fill: 'var(--color-primary-soft)', opacity: 0.5 }}
          content={({ active, payload, label }) =>
            active && payload?.length ? (
              <TipBox
                title={bucketLabel(String(label), granularity, true)}
                rows={[
                  { label: 'Income', value: Number(payload[0].payload.income), color: 'var(--color-success)' },
                  { label: 'Expense', value: Number(payload[0].payload.expense), color: 'var(--color-danger)' },
                  { label: 'Net', value: Number(payload[0].payload.net), color: 'var(--color-primary)' },
                ]}
              />
            ) : null
          }
        />
        <Bar dataKey="income" name="Income" fill="var(--color-success)" radius={[4, 4, 0, 0]} maxBarSize={18} {...ANIM} />
        <Bar dataKey="expense" name="Expense" fill="var(--color-danger)" radius={[4, 4, 0, 0]} maxBarSize={18} {...ANIM} />
        <Line dataKey="net" name="Net" type="monotone" stroke="var(--color-primary)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} {...ANIM} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function BalanceChart({ data, granularity }: { data: TrendPoint[]; granularity: Granularity }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="balanceGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--color-border-hairline)" />
        <XAxis dataKey="key" tickFormatter={k => bucketLabel(k, granularity)} tick={AXIS} tickLine={false} axisLine={false} minTickGap={16} />
        <YAxis tickFormatter={compactAmount} tick={AXIS} tickLine={false} axisLine={false} width={44} domain={['auto', 'auto']} />
        <Tooltip
          cursor={{ stroke: 'var(--color-text-secondary)', strokeDasharray: '3 3' }}
          content={({ active, payload, label }) =>
            active && payload?.length && payload[0].value != null ? (
              <TipBox
                title={`End of ${bucketLabel(String(label), granularity, true)}`}
                rows={[{ label: 'Balance', value: Number(payload[0].value), color: 'var(--color-primary)' }]}
              />
            ) : null
          }
        />
        <Area dataKey="balance" type="monotone" stroke="var(--color-primary)" strokeWidth={2} fill="url(#balanceGrad)" dot={false} activeDot={{ r: 4 }} {...ANIM} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export interface Slice { id: string; name: string; color: string; amount: number }

export function CategoryDonut({
  slices, total, hovered, onHover, onSelect, centerLabel,
}: {
  slices: Slice[]
  total: number
  hovered: string | null
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
  centerLabel: string
}) {
  return (
    <div className="relative mx-auto h-[220px] w-full max-w-[260px]">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={slices}
            dataKey="amount"
            nameKey="name"
            innerRadius="64%"
            outerRadius="96%"
            paddingAngle={slices.length > 1 ? 1.5 : 0}
            stroke="var(--color-surface)"
            strokeWidth={2}
            onMouseLeave={() => onHover(null)}
            {...ANIM}
          >
            {slices.map(s => (
              <Cell
                key={s.id}
                fill={s.color}
                opacity={hovered && hovered !== s.id ? 0.35 : 1}
                style={{ cursor: s.id === 'other' ? 'default' : 'pointer', transition: 'opacity 150ms' }}
                onMouseEnter={() => onHover(s.id)}
                onClick={() => s.id !== 'other' && onSelect(s.id)}
              />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {(() => {
          const h = slices.find(s => s.id === hovered)
          return (
            <>
              <span className="max-w-[60%] truncate text-xs text-text-secondary">{h ? h.name : centerLabel}</span>
              <span className="text-lg font-bold tabular-nums text-text-primary">{compactAmount(h ? h.amount : total)}</span>
              {h && total > 0 && <span className="text-xs text-text-secondary">{Math.round((h.amount / total) * 100)}%</span>}
            </>
          )
        })()}
      </div>
    </div>
  )
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function WeekdayChart({ data }: { data: { day: number; total: number; average: number; occurrences: number }[] }) {
  const max = Math.max(...data.map(d => d.average))
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-border-hairline)" />
        <XAxis dataKey="day" tickFormatter={d => WEEKDAYS[d]} tick={AXIS} tickLine={false} axisLine={false} />
        <YAxis tickFormatter={compactAmount} tick={AXIS} tickLine={false} axisLine={false} width={44} />
        <Tooltip
          cursor={{ fill: 'var(--color-primary-soft)', opacity: 0.5 }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TipBox
                title={`${WEEKDAYS[payload[0].payload.day]} · ${payload[0].payload.occurrences} day(s)`}
                rows={[
                  { label: 'Average', value: Number(payload[0].payload.average), color: 'var(--color-primary)' },
                  { label: 'Total', value: Number(payload[0].payload.total), color: 'var(--color-text-secondary)' },
                ]}
              />
            ) : null
          }
        />
        <Bar dataKey="average" radius={[4, 4, 0, 0]} maxBarSize={32} {...ANIM}>
          {data.map(d => (
            <Cell key={d.day} fill="var(--color-primary)" opacity={max > 0 && d.average === max ? 1 : 0.45} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

export interface NetWorthSeries {
  accounts: { key: string; name: string; color: string; latest: number }[]
  points: { t: number; total: number; values: Record<string, number> }[]
}

/** Net worth over time: one stacked area per account (largest at the bottom), on a time axis. */
export function NetWorthChart({ data, hidden }: { data: NetWorthSeries; hidden: string[] }) {
  const shown = data.accounts.filter(a => !hidden.includes(a.key))
  const rows = data.points.map(p => {
    const row: Record<string, number> = { t: p.t, total: 0 }
    for (const a of shown) {
      row[a.key] = p.values[a.key] ?? 0
      row.total += row[a.key]
    }
    return row
  })
  const spanDays = rows.length > 1 ? (rows[rows.length - 1].t - rows[0].t) / 86_400_000 : 0
  const tick = (t: number) => format(new Date(t), spanDays > 400 ? 'MMM yy' : 'd MMM')
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-border-hairline)" />
        <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={tick} tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis tickFormatter={compactAmount} tick={AXIS} tickLine={false} axisLine={false} width={44} />
        <Tooltip
          cursor={{ stroke: 'var(--color-text-secondary)', strokeDasharray: '3 3' }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null
            const row = payload[0].payload as Record<string, number>
            return (
              <TipBox
                title={`${format(new Date(row.t), 'EEE, d MMM yyyy')} · ${fullAmount(row.total)}`}
                rows={shown.filter(a => row[a.key]).map(a => ({ label: a.name, value: row[a.key], color: a.color }))}
              />
            )
          }}
        />
        {shown.map(a => (
          <Area
            key={a.key}
            dataKey={a.key}
            name={a.name}
            stackId="nw"
            type="stepAfter"
            stroke={a.color}
            strokeWidth={1}
            fill={a.color}
            fillOpacity={0.55}
            dot={false}
            activeDot={false}
            {...ANIM}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  )
}

const monthLabel = (m: string, long = false) => format(new Date(`${m}-01T12:00:00`), long ? 'MMMM yyyy' : 'MMM yy')

/** Solid where recorded, dashed where estimated, with the likely range behind. */
export function ForecastChart({ history, points }: { history: Forecast['history']; points: Forecast['points'] }) {
  const last = history[history.length - 1]
  const rows = [
    ...history.map(h => ({ month: h.month, actual: h.total, mid: h === last ? h.total : undefined, range: h === last ? [h.total, h.total] : undefined })),
    ...points.map(p => ({ month: p.month, actual: undefined, mid: p.mid, range: [p.low, p.high] })),
  ]
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={rows} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-border-hairline)" />
        <XAxis dataKey="month" tickFormatter={m => monthLabel(m)} tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis domain={['auto', 'auto']} tickFormatter={compactAmount} tick={AXIS} tickLine={false} axisLine={false} width={44} />
        <Tooltip
          cursor={{ stroke: 'var(--color-text-secondary)', strokeDasharray: '3 3' }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null
            const r = payload[0].payload as (typeof rows)[number]
            const color = 'var(--color-primary)'
            return (
              <TipBox title={monthLabel(r.month, true)} rows={r.actual !== undefined ? [{ label: 'Recorded', value: r.actual, color }] : [
                { label: 'High', value: r.range![1], color }, { label: 'Estimate', value: r.mid!, color }, { label: 'Low', value: r.range![0], color },
              ]} />
            )
          }}
        />
        <Area dataKey="range" stroke="none" fill="var(--color-primary)" fillOpacity={0.14} activeDot={false} {...ANIM} />
        <Line dataKey="actual" stroke="var(--color-primary)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} {...ANIM} />
        <Line dataKey="mid" stroke="var(--color-primary)" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4 }} {...ANIM} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function IncomeChart({ data }: { data: Income }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data.months} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="25%">
        <CartesianGrid vertical={false} stroke="var(--color-border-hairline)" />
        <XAxis dataKey="month" tickFormatter={m => monthLabel(m)} tick={AXIS} tickLine={false} axisLine={false} minTickGap={16} />
        <YAxis tickFormatter={compactAmount} tick={AXIS} tickLine={false} axisLine={false} width={44} />
        <Tooltip
          cursor={{ fill: 'var(--color-primary-soft)', opacity: 0.5 }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null
            const m = payload[0].payload as Income['months'][number]
            return (
              <TipBox title={`${monthLabel(m.month, true)} · ${fullAmount(m.total)}`}
                rows={data.sources.map((s, i) => ({ label: s.name, value: m.values[s.name] ?? 0, color: seriesColor(i) })).filter(r => r.value > 0)} />
            )
          }}
        />
        {data.sources.map((s, i) => (
          <Bar key={s.name} name={s.name} dataKey={(m: Income['months'][number]) => m.values[s.name] ?? 0} stackId="income"
            fill={seriesColor(i)} stroke="var(--color-surface)" strokeWidth={1} maxBarSize={24} {...ANIM} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}
