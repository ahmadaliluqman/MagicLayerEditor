import { Check, Loader2 } from 'lucide-react'
import { STEPS, type Progress } from '../lib/analyze'
import Logo from './Logo'

export default function AnalyzingView({ src, progress, onCancel }: { src: string; progress: Progress; onCancel: () => void }) {
  const overall = Math.min(100, ((progress.step + Math.min(1, progress.pct)) / STEPS.length) * 100)
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F7]">
      <header className="flex h-16 items-center justify-between border-b border-zinc-200 bg-white px-6">
        <Logo />
        <button type="button" onClick={onCancel} className="h-9 rounded-lg px-3 text-[13px] font-medium text-zinc-600 hover:bg-zinc-100">
          Cancel
        </button>
      </header>
      <div className="flex flex-1 items-center justify-center px-6 pb-16 pt-8">
        <div className="grid w-full max-w-4xl items-center gap-10 md:grid-cols-[1fr_360px]">
          <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-xl bg-white shadow-[0_12px_40px_-12px_rgba(24,24,27,0.25)]">
            <img src={src} alt="Uploaded image being analyzed" className="block max-h-[70vh] w-full object-contain" />
            <div className="scan-line pointer-events-none absolute inset-x-0 h-24" />
            <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(124,58,237,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(124,58,237,0.08)_1px,transparent_1px)] bg-[size:24px_24px]" />
          </div>
          <div>
            <h1 className="font-display text-[24px] font-bold tracking-tight text-zinc-950">Separating Magic Layers</h1>
            <p className="mt-1 text-[13px] text-zinc-500">
              AI Vision + local pixel matting detect Urdu & English text, keep photos whole, and rebuild hidden backgrounds.
            </p>
            <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-zinc-200">
              <div className="h-full rounded-full bg-violet-700 transition-[width] duration-300" style={{ width: `${overall}%` }} />
            </div>
            <ol className="mt-6 space-y-3">
              {STEPS.map((s, i) => {
                const done = i < progress.step
                const active = i === progress.step
                return (
                  <li key={s} className={`flex items-center gap-3 text-[13px] ${done ? 'text-zinc-500' : active ? 'font-semibold text-zinc-900' : 'text-zinc-400'}`}>
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                        done ? 'bg-violet-700 text-white' : active ? 'bg-violet-100 text-violet-700' : 'border border-zinc-300'
                      }`}
                    >
                      {done ? <Check className="h-3 w-3" /> : active ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                    </span>
                    {s}
                    {active && i === 1 && progress.pct > 0 && progress.pct < 1 && <span className="ml-auto font-mono-num text-zinc-400">{Math.round(progress.pct * 100)}%</span>}
                  </li>
                )
              })}
            </ol>
            {progress.note && <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900">{progress.note}</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
