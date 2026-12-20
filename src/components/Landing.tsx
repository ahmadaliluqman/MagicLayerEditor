import { ArrowRight, FileJson, ImageUp, Layers3, ScanText, ShieldCheck, Sparkles, Wand2 } from 'lucide-react'
import { useRef, useState } from 'react'
import Logo from './Logo'

type Props = {
  onImage: (file: File) => void
  onSample: () => void
  onBlank: () => void
  onTemplate: (file: File) => void
  error: string | null
}

const TECH = [
  { icon: ScanText, title: 'Text recognition', body: 'LSTM OCR reads every line, then font size, weight, color and alignment are estimated from the pixels.' },
  { icon: Wand2, title: 'Alpha matting', body: 'Two-color unmixing pulls glyphs and edges off the backdrop with soft, halo-free anti-aliasing.' },
  { icon: Layers3, title: 'Segmentation', body: 'Color clustering and connected-component analysis isolate shapes, logos and photos as separate layers.' },
  { icon: Sparkles, title: 'Inpainting', body: 'A multi-scale pyramid rebuilds the pixels hidden behind each layer so nothing leaves a hole.' },
]

export default function Landing({ onImage, onSample, onBlank, onTemplate, error }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const jsonRef = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)

  return (
    <div
      className="min-h-screen bg-white text-zinc-900"
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        const f = e.dataTransfer.files?.[0]
        if (!f) return
        if (f.name.endsWith('.json')) onTemplate(f)
        else onImage(f)
      }}
    >
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Logo />
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => jsonRef.current?.click()} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900">
            <FileJson className="h-4 w-4" />
            Open template
          </button>
          <button type="button" onClick={onBlank} className="inline-flex h-9 items-center rounded-lg border border-zinc-200 px-3 text-[13px] font-medium text-zinc-800 hover:bg-zinc-50">
            Blank canvas
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl items-center gap-14 px-6 pb-16 pt-10 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-[12px] font-medium text-violet-700">
            <Sparkles className="h-3.5 w-3.5" /> Magic Layers
          </span>
          <h1 className="mt-5 text-[44px] font-semibold leading-[1.05] tracking-[-0.03em] text-zinc-950 sm:text-[56px]">
            Turn any image into an editable layered design.
          </h1>
          <p className="mt-5 max-w-lg text-[16px] leading-relaxed text-zinc-600">
            Upload a poster, flyer or photo. Strata separates text, logos, shapes and photos into layers you can recolor, replace,
            rewrite, move or delete, while every untouched pixel stays exactly as it was.
          </p>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={`mt-8 flex w-full max-w-lg items-center gap-4 rounded-2xl border-2 border-dashed p-5 text-left transition-colors ${
              drag ? 'border-violet-500 bg-violet-50' : 'border-zinc-200 hover:border-violet-400 hover:bg-violet-50/40'
            }`}
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white">
              <ImageUp className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-zinc-900">{drag ? 'Drop to analyze' : 'Upload an image'}</span>
              <span className="block text-[13px] text-zinc-500">or drag it anywhere · PNG, JPG or WebP up to 25 MB</span>
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onImage(f)
              e.target.value = ''
            }}
          />
          <input
            ref={jsonRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onTemplate(f)
              e.target.value = ''
            }}
          />
          {error && (
            <p className="mt-3 text-[13px] font-medium text-red-600" role="alert">
              {error}
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
            <button type="button" onClick={onSample} className="group inline-flex items-center gap-1.5 text-[14px] font-medium text-violet-700 hover:text-violet-800">
              Try it with a sample poster
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <span className="inline-flex items-center gap-1.5 text-[13px] text-zinc-500">
              <ShieldCheck className="h-4 w-4" /> Processed privately in your browser
            </span>
          </div>
        </div>

        <LayerIllustration />
      </main>

      <section className="border-t border-zinc-100 bg-zinc-50/60">
        <div className="mx-auto grid max-w-6xl gap-px px-6 py-14 sm:grid-cols-2 lg:grid-cols-4">
          {TECH.map((t) => (
            <div key={t.title} className="p-4">
              <t.icon className="h-5 w-5 text-violet-600" />
              <h3 className="mt-3 text-[14px] font-semibold text-zinc-900">{t.title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-500">{t.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function LayerIllustration() {
  const layers = [
    {
      label: 'Text',
      cls: '',
      content: (
        <div className="flex h-full flex-col items-center justify-center gap-2">
          <div className="h-4 w-40 rounded bg-white/90" />
          <div className="h-4 w-28 rounded bg-orange-400" />
          <div className="mt-14 h-2 w-32 rounded bg-white/50" />
        </div>
      ),
    },
    {
      label: 'Logo',
      cls: '',
      content: (
        <div className="flex h-full items-start p-5">
          <div className="flex items-center gap-1.5">
            <div className="h-5 w-5 rounded-full bg-violet-400" />
            <div className="h-2.5 w-10 rounded bg-white/80" />
          </div>
        </div>
      ),
    },
    {
      label: 'Graphics',
      cls: '',
      content: (
        <div className="flex h-full items-center justify-center">
          <div className="h-28 w-28 rounded-full bg-gradient-to-b from-orange-300 to-orange-500" />
        </div>
      ),
    },
    { label: 'Background', cls: 'bg-gradient-to-br from-slate-900 to-indigo-950', content: null },
  ]
  return (
    <div className="relative mx-auto h-[440px] w-full max-w-[460px] [perspective:1400px]" aria-hidden="true">
      <div className="absolute inset-0 [transform-style:preserve-3d] [transform:rotateX(54deg)_rotateZ(-38deg)]">
        {layers.map((l, i) => (
          <div
            key={l.label}
            className={`layer-float absolute left-1/2 top-1/2 h-[300px] w-[240px] rounded-xl border ${
              i === layers.length - 1 ? 'border-transparent shadow-2xl shadow-indigo-950/40' : 'border-violet-300/70 bg-violet-200/10'
            } ${l.cls}`}
            style={{ ['--z' as string]: `${(layers.length - 1 - i) * 62}px`, animationDelay: `${i * 0.12}s` }}
          >
            {l.content}
          </div>
        ))}
      </div>
    </div>
  )
}
