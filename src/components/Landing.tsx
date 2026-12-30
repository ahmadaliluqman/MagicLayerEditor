import {
  ArrowRight,
  Copy,
  FileJson,
  FolderOpen,
  ImageUp,
  Languages,
  Layers3,
  Plus,
  ScanText,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import heroStudioUrl from '../assets/images/hero_studio_layers_1798642285143.jpg'
import { duplicateProject, getProject, listProjects, deleteProject, type SavedProjectMeta } from '../lib/projects'
import { STUDIO_TEMPLATES, type StudioTemplate } from '../lib/sample'
import type { Doc } from '../lib/types'
import type { InfoPageKind } from './InfoPages'
import Logo from './Logo'

type Props = {
  onImage: (file: File) => void
  onSample: () => void
  onUrduSample: () => void
  onBlank: (w?: number, h?: number, name?: string) => void
  onOpenDoc: (doc: Doc) => void
  onTemplateFile: (file: File) => void
  onNavigate: (page: InfoPageKind) => void
  error: string | null
}

const SIZE_PRESETS = [
  { label: 'Instagram Post', dims: '1080 × 1080', w: 1080, h: 1080 },
  { label: 'Poster & Flyer', dims: '1080 × 1350', w: 1080, h: 1350 },
  { label: 'Story & Reel', dims: '1080 × 1920', w: 1080, h: 1920 },
  { label: 'YouTube Cover', dims: '1280 × 720', w: 1280, h: 720 },
  { label: 'Presentation 16:9', dims: '1920 × 1080', w: 1920, h: 1080 },
]

const CAPABILITIES = [
  {
    icon: ScanText,
    title: 'Multilingual & Urdu RTL AI',
    body: 'Detects English, Urdu Nastaliq, and Arabic headlines as cohesive blocks with authentic right-to-left glyph shaping.',
  },
  {
    icon: Layers3,
    title: 'Cohesive Photo Protection',
    body: 'Keeps people, products, and complex photos intact while cleanly lifting overlapping graphics and rebuilding the backdrop.',
  },
  {
    icon: Wand2,
    title: 'Pro Studio Editing',
    body: 'Curved arc text, gradient typography, custom font uploads, 2×/4× upscaling, smart AI crop, and searchable design elements.',
  },
  {
    icon: Sparkles,
    title: 'Correct & Save Projects',
    body: 'Merge split text, split lines, re-extract original photo regions, and save reusable designs to your local Studio Library.',
  },
]

export default function Landing({ onImage, onSample, onUrduSample, onBlank, onOpenDoc, onTemplateFile, onNavigate, error }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const jsonRef = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [projects, setProjects] = useState<SavedProjectMeta[]>([])
  const [tplCat, setTplCat] = useState<'All' | StudioTemplate['category']>('All')
  const [openingTpl, setOpeningTpl] = useState<string | null>(null)

  const refreshProjects = () => {
    listProjects().then(setProjects).catch(() => setProjects([]))
  }

  useEffect(() => {
    refreshProjects()
  }, [])

  const openSaved = async (id: string) => {
    const p = await getProject(id)
    if (p) onOpenDoc(p.doc)
  }

  const filteredTemplates = STUDIO_TEMPLATES.filter((t) => tplCat === 'All' || t.category === tplCat)

  return (
    <div
      className="min-h-screen bg-[#FAF9F7] text-zinc-900"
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
        if (f.name.endsWith('.json')) onTemplateFile(f)
        else onImage(f)
      }}
    >
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Logo />

          <nav className="hidden items-center gap-7 text-[13px] font-medium text-zinc-600 md:flex">
            <a href="#magic-upload" className="hover:text-zinc-950">
              Magic Layer AI
            </a>
            <a href="#templates" className="hover:text-zinc-950">
              Templates
            </a>
            <button type="button" onClick={() => onNavigate('about')} className="hover:text-zinc-950">
              About Ahmad Strokes
            </button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-zinc-950">
              Terms & Privacy
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => jsonRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            >
              <FileJson className="h-4 w-4" />
              <span className="hidden sm:inline">Import project</span>
            </button>
            <button
              type="button"
              onClick={() => onBlank(1080, 1350, 'Untitled design')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-700 px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-violet-800"
            >
              <Plus className="h-4 w-4" />
              New Design
            </button>
          </div>
        </div>
      </header>

      {/* Hero + Magic Upload */}
      <section id="magic-upload" className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-14 pt-10 lg:grid-cols-[1.08fr_1fr] lg:pt-14">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-violet-700">
            AI Layer Reconstruction · Design Studio
          </p>
          <h1 className="font-display mt-3 text-[38px] font-bold leading-[1.06] tracking-[-0.03em] text-zinc-950 sm:text-[52px]">
            Turn flat posters into editable layered designs.
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-zinc-600">
            Upload any poster, flyer, or photo. Strata uses AI Vision to recognize English and Urdu RTL text, preserve photos intact, rebuild
            overlapping backgrounds, and open everything in a full studio workspace.
          </p>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={`mt-7 flex w-full max-w-xl items-center gap-4 rounded-2xl border-2 border-dashed bg-white p-5 text-left shadow-sm transition-all ${
              drag ? 'border-violet-600 bg-violet-50' : 'border-zinc-300 hover:border-violet-500 hover:shadow-md'
            }`}
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-700 text-white">
              <ImageUp className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-zinc-900">{drag ? 'Drop image to separate layers' : 'Upload poster or photo for Magic Layers'}</span>
              <span className="block text-[13px] text-zinc-500">Drag & drop or browse · PNG, JPG, WebP up to 25 MB</span>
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
              if (f) onTemplateFile(f)
              e.target.value = ''
            }}
          />

          {error && (
            <p className="mt-3 text-[13px] font-medium text-red-600" role="alert">
              {error}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-4">
            <button type="button" onClick={onSample} className="group inline-flex items-center gap-1.5 text-[13px] font-semibold text-violet-700 hover:text-violet-900">
              Try English festival poster
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <span className="text-zinc-300">|</span>
            <button type="button" onClick={onUrduSample} className="group inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald-700 hover:text-emerald-900">
              <Languages className="h-4 w-4" />
              Try Urdu + English RTL poster
            </button>
          </div>
        </div>

        {/* Visual Studio Card */}
        <div className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-900 shadow-2xl shadow-zinc-900/15">
          <img
            src={heroStudioUrl}
            alt="Strata layered poster composition showcase"
            referrerPolicy="no-referrer"
            className="aspect-[16/10] w-full object-cover"
          />
          <div className="border-t border-white/10 bg-zinc-950/90 px-5 py-3.5 text-white">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-zinc-200">Editable text · Protected photos · Pyramid backdrop fill</span>
              <span className="font-mono text-[11px] text-violet-300">2400px</span>
            </div>
          </div>
        </div>
      </section>

      {/* Create Blank Canvas Presets */}
      <section className="border-y border-zinc-200/80 bg-white py-10">
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[18px] font-bold text-zinc-950">Start designing from scratch</h2>
            <span className="text-[12px] text-zinc-500">Pick a canvas format</span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {SIZE_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => onBlank(p.w, p.h, p.label)}
                className="group flex flex-col justify-between rounded-xl border border-zinc-200 bg-[#FAF9F7] p-4 text-left transition-all hover:border-violet-400 hover:bg-violet-50/40"
              >
                <span className="text-[13px] font-semibold text-zinc-900 group-hover:text-violet-800">{p.label}</span>
                <span className="font-mono-num mt-2 text-[11px] text-zinc-500">{p.dims} px</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Saved Reusable Projects */}
      <section className="mx-auto max-w-6xl px-6 pt-12">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-[20px] font-bold text-zinc-950">Your Saved Projects</h2>
            <p className="text-[13px] text-zinc-500">Reconstruct a design once, save it locally, and edit anytime.</p>
          </div>
        </div>

        {projects.length === 0 ? (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-dashed border-zinc-300 bg-white px-5 py-6 text-[13px] text-zinc-500">
            <div className="flex items-center gap-3">
              <FolderOpen className="h-5 w-5 text-zinc-400" />
              <span>No saved projects yet. Click “Save project” inside the editor to store reusable designs here.</span>
            </div>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {projects.map((p) => (
              <div key={p.id} className="group overflow-hidden rounded-xl border border-zinc-200 bg-white transition-all hover:border-violet-300 hover:shadow-md">
                <button type="button" onClick={() => openSaved(p.id)} className="block w-full text-left">
                  <div className="flex h-36 w-full items-center justify-center bg-zinc-100">
                    {p.thumbnail ? (
                      <img src={p.thumbnail} alt={p.name} className="h-full w-full object-cover" />
                    ) : (
                      <Layers3 className="h-6 w-6 text-zinc-400" />
                    )}
                  </div>
                </button>
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <button type="button" onClick={() => openSaved(p.id)} className="min-w-0 flex-1 text-left">
                    <div className="truncate text-[13px] font-semibold text-zinc-900">{p.name}</div>
                    <div className="font-mono-num text-[11px] text-zinc-500">
                      {p.width}×{p.height} · {p.layerCount} layers
                    </div>
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Duplicate project"
                      onClick={async () => {
                        await duplicateProject(p.id)
                        refreshProjects()
                      }}
                      className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete project"
                      onClick={async () => {
                        await deleteProject(p.id)
                        refreshProjects()
                      }}
                      className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Studio Templates Gallery */}
      <section id="templates" className="mx-auto max-w-6xl px-6 py-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-[20px] font-bold text-zinc-950">Starter Templates</h2>
            <p className="text-[13px] text-zinc-500">Ready-to-customize layered layouts including Urdu RTL calligraphy.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['All', 'Poster', 'Product', 'Social', 'Urdu & RTL'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTplCat(cat)}
                className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  tplCat === cat ? 'bg-zinc-900 text-white' : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {filteredTemplates.map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={openingTpl === t.id}
              onClick={async () => {
                setOpeningTpl(t.id)
                try {
                  onOpenDoc(await t.buildDoc())
                } finally {
                  setOpeningTpl(null)
                }
              }}
              className="group overflow-hidden rounded-xl border border-zinc-200 bg-white text-left transition-all hover:border-violet-400 hover:shadow-lg"
            >
              <div className="h-44 w-full overflow-hidden bg-zinc-100">
                {t.imageUrl ? (
                  <img
                    src={t.imageUrl}
                    alt={t.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center bg-gradient-to-br from-emerald-900 to-teal-950 p-4 text-center">
                    <span className="text-[22px] font-bold text-amber-200" style={{ fontFamily: '"Noto Nastaliq Urdu", serif' }}>
                      خوبصورت اردو ڈیزائن
                    </span>
                    <span className="mt-2 text-[11px] font-medium tracking-widest text-emerald-200">RTL TYPOGRAPHY</span>
                  </div>
                )}
              </div>
              <div className="p-3.5">
                <div className="text-[13px] font-semibold text-zinc-900">{t.title}</div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-500">
                  <span>{t.category}</span>
                  <span className="font-mono-num">
                    {t.width}×{t.height}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Capabilities Grid */}
      <section className="border-t border-zinc-200/80 bg-white py-12">
        <div className="mx-auto grid max-w-6xl gap-6 px-6 sm:grid-cols-2 lg:grid-cols-4">
          {CAPABILITIES.map((c) => (
            <div key={c.title} className="rounded-xl border border-zinc-200/80 bg-[#FAF9F7] p-5">
              <c.icon className="h-5 w-5 text-violet-700" />
              <h3 className="mt-3 text-[14px] font-semibold text-zinc-900">{c.title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-600">{c.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Developer Credits & Legal Footer */}
      <footer className="border-t border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-8 text-[12px] text-zinc-500 sm:flex-row sm:items-center">
          <div>
            <strong className="font-semibold text-zinc-800">Strata · Magic Layer Editor</strong> — Crafted by{' '}
            <button type="button" onClick={() => onNavigate('about')} className="font-semibold text-violet-700 hover:underline">
              Ahmad Ali (Ahmad Strokes)
            </button>{' '}
            · UAF Sub-Campus Burewala
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => onNavigate('about')} className="hover:text-zinc-900">
              Developer & Story
            </button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-zinc-900">
              Terms of Service
            </button>
            <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-zinc-900">
              Privacy Policy
            </button>
            <a href="/sitemap.xml" className="hover:text-zinc-900">
              Sitemap
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
