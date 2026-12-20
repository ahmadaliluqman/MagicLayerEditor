import { Pipette } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-zinc-100 px-4 py-4 last:border-b-0">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">{title}</h3>
        {action}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

export function IconBtn({
  label,
  onClick,
  active,
  disabled,
  children,
  className = '',
}: {
  label: string
  onClick?: () => void
  active?: boolean
  disabled?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:pointer-events-none disabled:opacity-35 ${
        active ? 'bg-violet-50 text-violet-700 hover:bg-violet-100 hover:text-violet-800' : ''
      } ${className}`}
    >
      {children}
    </button>
  )
}

export function Button({
  children,
  onClick,
  variant = 'secondary',
  className = '',
  disabled,
  type = 'button',
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  className?: string
  disabled?: boolean
  type?: 'button' | 'submit'
}) {
  const styles = {
    primary: 'bg-zinc-900 text-white hover:bg-zinc-800',
    secondary: 'border border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50',
    ghost: 'text-zinc-700 hover:bg-zinc-100',
    danger: 'border border-zinc-200 bg-white text-red-600 hover:border-red-200 hover:bg-red-50',
  }[variant]
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-colors disabled:opacity-40 ${styles} ${className}`}
    >
      {children}
    </button>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return <span className="text-[12px] text-zinc-500">{children}</span>
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
}) {
  const [text, setText] = useState(String(round(value)))
  useEffect(() => setText(String(round(value))), [value])
  const commit = () => {
    let v = parseFloat(text)
    if (Number.isNaN(v)) return setText(String(round(value)))
    if (min !== undefined) v = Math.max(min, v)
    if (max !== undefined) v = Math.min(max, v)
    if (v !== value) onChange(v)
    else setText(String(round(value)))
  }
  return (
    <label className="flex h-8 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2 focus-within:border-violet-400 focus-within:ring-2 focus-within:ring-violet-100">
      <span className="w-3 shrink-0 text-[11px] font-medium text-zinc-400">{label}</span>
      <input
        className="w-full min-w-0 bg-transparent text-[12px] tabular-nums text-zinc-800 outline-none"
        value={text}
        inputMode="decimal"
        step={step}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const d = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)
            let v = value + d
            if (min !== undefined) v = Math.max(min, v)
            if (max !== undefined) v = Math.min(max, v)
            onChange(v)
          }
        }}
      />
      {suffix && <span className="text-[11px] text-zinc-400">{suffix}</span>}
    </label>
  )
}

const round = (v: number) => Math.round(v * 10) / 10

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format = (v: number) => String(Math.round(v)),
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  format?: (v: number) => string
}) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <label className="block">
      <div className="mb-1.5 flex items-center justify-between">
        <Label>{label}</Label>
        <span className="text-[12px] tabular-nums text-zinc-700">{format(value)}</span>
      </div>
      <input
        type="range"
        className="range w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--pct' as string]: `${pct}%` }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  )
}

const hasEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window

export function ColorField({
  value,
  onChange,
  palette = [],
  label,
}: {
  value: string
  onChange: (v: string) => void
  palette?: string[]
  label?: string
}) {
  const [hex, setHex] = useState(value)
  useEffect(() => setHex(value), [value])
  return (
    <div className="space-y-2">
      {label && <Label>{label}</Label>}
      <div className="flex items-center gap-2">
        <label className="relative h-8 w-8 shrink-0 cursor-pointer overflow-hidden rounded-md border border-zinc-200 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.04)]" style={{ background: value }}>
          <input
            type="color"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'}
            onChange={(e) => onChange(e.target.value)}
            aria-label={label ?? 'Color'}
          />
        </label>
        {hasEyeDropper && (
          <button
            type="button"
            title="Pick a color from the screen"
            aria-label="Eyedropper"
            onClick={async () => {
              try {
                const ED = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper
                const r = await new ED().open()
                onChange(r.sRGBHex)
              } catch {
                /* cancelled */
              }
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-200 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800"
          >
            <Pipette className="h-3.5 w-3.5" />
          </button>
        )}
        <input
          className="h-8 w-full min-w-0 rounded-md border border-zinc-200 px-2 font-mono text-[12px] uppercase text-zinc-800 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
          value={hex}
          onChange={(e) => setHex(e.target.value)}
          onBlur={() => (/^#?[0-9a-f]{6}$/i.test(hex) ? onChange(hex.startsWith('#') ? hex : '#' + hex) : setHex(value))}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </div>
      {palette.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {palette.map((c) => (
            <button
              key={c}
              type="button"
              title={c}
              aria-label={`Use ${c}`}
              onClick={() => onChange(c)}
              className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 ${
                c.toLowerCase() === value.toLowerCase() ? 'border-zinc-900 ring-2 ring-zinc-900/10' : 'border-black/10'
              }`}
              style={{ background: c }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: ReactNode; title: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex rounded-lg bg-zinc-100 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          aria-label={o.title}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`flex h-7 flex-1 items-center justify-center rounded-md text-[12px] transition-colors ${
            o.value === value ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3">
      <span className="text-[12px] text-zinc-600">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 rounded-full transition-colors ${checked ? 'bg-violet-600' : 'bg-zinc-300'}`}
      >
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
    </label>
  )
}
