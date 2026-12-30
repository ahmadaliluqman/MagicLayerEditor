import { Ban, Blend, ImagePlus, Paintbrush, Sparkles, Undo2 } from 'lucide-react'
import { useRef } from 'react'
import { DESIGN_ELEMENTS } from '../lib/elements'
import type { Background } from '../lib/types'
import { readFileAsDataURL } from './imaging'
import { ColorField, Section, Slider } from './ui'

type Props = {
  bg: Background
  palette: string[]
  hasSource: boolean
  onChange: (fn: (b: Background) => Background, key?: string) => void
  notify: (m: string) => void
}

const GRADIENT_PRESETS = DESIGN_ELEMENTS.filter((e) => e.kind === 'gradient' && e.gradient)

export default function BackgroundPanel({ bg, palette, hasSource, onChange, notify }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const modes = [
    ...(hasSource
      ? [
          { mode: 'clean' as const, label: 'Reconstructed', desc: 'AI-filled behind layers', icon: Sparkles, thumb: bg.cleanSrc },
          { mode: 'original' as const, label: 'Original', desc: 'Untouched photo', icon: Undo2, thumb: bg.originalSrc },
        ]
      : []),
    { mode: 'color' as const, label: 'Solid color', desc: 'Any flat color', icon: Paintbrush },
    { mode: 'gradient' as const, label: 'Gradient', desc: 'Two-color blend', icon: Blend },
    { mode: 'image' as const, label: 'Image', desc: 'Upload a photo', icon: ImagePlus, thumb: bg.image ?? undefined },
    { mode: 'transparent' as const, label: 'Transparent', desc: 'PNG export', icon: Ban },
  ]
  return (
    <div>
      <div className="border-b border-zinc-100 px-4 pb-3 pt-4">
        <h2 className="text-[13px] font-semibold text-zinc-900">Backdrop</h2>
        <p className="mt-0.5 text-[12px] text-zinc-500">Swap the backdrop without touching your layers.</p>
      </div>
      <Section title="Style">
        <div className="grid grid-cols-2 gap-2">
          {modes.map((m) => {
            const active = bg.mode === m.mode
            return (
              <button
                key={m.mode}
                type="button"
                onClick={() => {
                  if (m.mode === 'image' && !bg.image) return fileRef.current?.click()
                  onChange((b) => ({ ...b, mode: m.mode }))
                }}
                className={`overflow-hidden rounded-lg border text-left transition-colors ${
                  active ? 'border-violet-500 ring-2 ring-violet-100' : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <div
                  className={`flex h-16 items-center justify-center ${m.mode === 'transparent' ? 'checker' : 'bg-zinc-50'}`}
                  style={
                    m.thumb
                      ? { backgroundImage: `url(${m.thumb})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                      : m.mode === 'color'
                        ? { background: bg.color }
                        : m.mode === 'gradient'
                          ? { background: `linear-gradient(${bg.gradient.angle}deg, ${bg.gradient.from}, ${bg.gradient.to})` }
                          : undefined
                  }
                >
                  {!m.thumb && m.mode !== 'color' && m.mode !== 'gradient' && <m.icon className="h-4 w-4 text-zinc-400" />}
                </div>
                <div className="px-2 py-1.5">
                  <div className="text-[12px] font-medium text-zinc-900">{m.label}</div>
                  <div className="text-[11px] text-zinc-500">{m.desc}</div>
                </div>
              </button>
            )
          })}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            if (!f.type.startsWith('image/')) return notify('Please choose an image file')
            const src = await readFileAsDataURL(f)
            onChange((b) => ({ ...b, mode: 'image', image: src }))
          }}
        />
      </Section>
      {bg.mode === 'clean' && (
        <Section title="Background reconstruction">
          <p className="text-[12px] leading-relaxed text-zinc-500">
            Pixels hidden behind every detected object and text block were rebuilt with multi-scale pyramid inpainting so you can move or delete anything cleanly.
          </p>
        </Section>
      )}
      {bg.mode === 'color' && (
        <Section title="Color">
          <ColorField value={bg.color} palette={palette} onChange={(v) => onChange((b) => ({ ...b, color: v }), 'bg-color')} />
        </Section>
      )}
      {bg.mode === 'gradient' && (
        <Section title="Gradient">
          <div className="grid grid-cols-6 gap-1.5">
            {GRADIENT_PRESETS.map((g) => (
              <button
                key={g.id}
                type="button"
                title={g.name}
                onClick={() => onChange((b) => ({ ...b, mode: 'gradient', gradient: g.gradient! }))}
                className="h-7 rounded-md border border-black/10 transition-transform hover:scale-105"
                style={{ background: `linear-gradient(${g.gradient!.angle}deg, ${g.gradient!.from}, ${g.gradient!.to})` }}
              />
            ))}
          </div>
          <ColorField label="From" value={bg.gradient.from} palette={palette} onChange={(v) => onChange((b) => ({ ...b, gradient: { ...b.gradient, from: v } }), 'g-from')} />
          <ColorField label="To" value={bg.gradient.to} palette={palette} onChange={(v) => onChange((b) => ({ ...b, gradient: { ...b.gradient, to: v } }), 'g-to')} />
          <Slider label="Angle" value={bg.gradient.angle} min={0} max={360} onChange={(v) => onChange((b) => ({ ...b, gradient: { ...b.gradient, angle: v } }), 'g-angle')} format={(v) => `${Math.round(v)}°`} />
        </Section>
      )}
      {bg.mode === 'image' && (
        <Section title="Image">
          <button type="button" onClick={() => fileRef.current?.click()} className="text-[12px] font-medium text-violet-700 hover:underline">
            Choose a different image
          </button>
        </Section>
      )}
    </div>
  )
}
