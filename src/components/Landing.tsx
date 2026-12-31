import {
  Copy,
  FileJson,
  FileText,
  FolderOpen,
  Grid2x2,
  Home,
  ImageUp,
  Info,
  Languages,
  Layers,
  LayoutTemplate,
  List,
  Maximize2,
  Monitor,
  Plus,
  Search,
  SlidersHorizontal,
  Smartphone,
  Square,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchCloudCatalogTemplates, type CloudTemplateSummary } from '../lib/catalog'
import { deleteProject, duplicateProject, getProject, listProjects, type SavedProjectMeta } from '../lib/projects'
import { STUDIO_TEMPLATES, type StudioTemplate } from '../lib/sample'
import { ensureDocPages, uid, type Doc } from '../lib/types'
import type { InfoPageKind } from './InfoPages'
import Logo from './Logo'

type Props = {
  onImage: (file: File, forceSplit?: boolean) => void
  onSample: () => void
  onUrduSample: () => void
  onBlank: (w?: number, h?: number, name?: string) => void
  onOpenDoc: (doc: Doc) => void
  onTemplateFile: (file: File) => void
  onNavigate: (page: InfoPageKind) => void
  error: string | null
}

type RailView = 'home' | 'projects' | 'split' | 'templates'

const CANVAS_FORMATS = [
  { label: 'Poster', dims: '1080 × 1350', w: 1080, h: 1350, icon: Layers, iconBg: 'bg-indigo-50 text-indigo-600', hoverBorder: 'hover:border-indigo-300 hover:bg-indigo-50/25' },
  { label: 'Square Post', dims: '1080 × 1080', w: 1080, h: 1080, icon: Square, iconBg: 'bg-teal-50 text-teal-600', hoverBorder: 'hover:border-teal-300 hover:bg-teal-50/25' },
  { label: 'Story / Reel', dims: '1080 × 1920', w: 1080, h: 1920, icon: Smartphone, iconBg: 'bg-rose-50 text-rose-600', hoverBorder: 'hover:border-rose-300 hover:bg-rose-50/25' },
  { label: 'Widescreen', dims: '1280 × 720', w: 1280, h: 720, icon: Monitor, iconBg: 'bg-amber-50 text-amber-600', hoverBorder: 'hover:border-amber-300 hover:bg-amber-50/25' },
  { label: 'Presentation', dims: '1920 × 1080', w: 1920, h: 1080, icon: Maximize2, iconBg: 'bg-sky-50 text-sky-600', hoverBorder: 'hover:border-sky-300 hover:bg-sky-50/25' },
  { label: 'PDF Document', dims: '1240 × 1754', w: 1240, h: 1754, icon: FileText, iconBg: 'bg-orange-50 text-orange-600', hoverBorder: 'hover:border-orange-300 hover:bg-orange-50/25' },
]

export default function Landing({ onImage, onSample, onUrduSample, onBlank, onOpenDoc, onTemplateFile, onNavigate, error }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const jsonRef = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [rail, setRail] = useState<RailView>('home')
  const [query, setQuery] = useState('')
  const [projects, setProjects] = useState<SavedProjectMeta[]>([])
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [tplCat, setTplCat] = useState<'All' | StudioTemplate['category']>('All')
  const [cloudTemplates, setCloudTemplates] = useState<CloudTemplateSummary[]>([])
  const [openingTpl, setOpeningTpl] = useState<string | null>(null)
  const [customOpen, setCustomOpen] = useState(false)
  const [cw, setCw] = useState('1080')
  const [ch, setCh] = useState('1350')

  const refreshProjects = () => {
    listProjects().then(setProjects).catch(() => setProjects([]))
  }

  useEffect(() => {
    refreshProjects()
    fetchCloudCatalogTemplates(12)
      .then(setCloudTemplates)
      .catch(() => setCloudTemplates([]))
  }, [])

  const openSaved = async (id: string) => {
    const p = await getProject(id)
    if (p) onOpenDoc(ensureDocPages(p.doc))
  }

  const openCloudTemplate = (ct: CloudTemplateSummary) => {
    const w = ct.width || 1080
    const h = ct.height || 1350
    const bg = {
      mode: ct.bgGradientFrom ? ('gradient' as const) : ('color' as const),
      color: ct.bgColor || '#ffffff',
      gradient: { from: ct.bgGradientFrom || ct.bgColor || '#0f172a', to: ct.bgGradientTo || ct.accentColor || '#146ef5', angle: 135 },
      image: null,
      cleanSrc: '',
      originalSrc: '',
    }
    const headline = {
      id: uid(),
      type: 'text' as const,
      name: ct.headline.slice(0, 24) || 'Headline',
      text: ct.headline || ct.title,
      x: Math.round(w * 0.08),
      y: Math.round(h * 0.16),
      width: Math.round(w * 0.84),
      height: Math.round(h * 0.22),
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fontFamily: ct.rtl ? 'Noto Nastaliq Urdu' : 'Plus Jakarta Sans',
      fontSize: Math.round(w * 0.075),
      fontWeight: 700 as const,
      italic: false,
      underline: false,
      fill: '#ffffff',
      align: ct.rtl ? ('right' as const) : ('left' as const),
      dir: ct.rtl ? ('rtl' as const) : ('ltr' as const),
      letterSpacing: 0,
      lineHeight: 1.2,
      raster: null,
    }
    const sub = {
      id: uid(),
      type: 'text' as const,
      name: 'Subheadline',
      text: ct.subheadline || 'Edit text, frames, and pages directly inside Strata.',
      x: Math.round(w * 0.08),
      y: Math.round(h * 0.4),
      width: Math.round(w * 0.84),
      height: Math.round(h * 0.14),
      rotation: 0,
      opacity: 0.9,
      visible: true,
      locked: false,
      fontFamily: ct.rtl ? 'Gulzar' : 'Plus Jakarta Sans',
      fontSize: Math.round(w * 0.032),
      fontWeight: 400 as const,
      italic: false,
      underline: false,
      fill: '#e2e8f0',
      align: ct.rtl ? ('right' as const) : ('left' as const),
      dir: ct.rtl ? ('rtl' as const) : ('ltr' as const),
      letterSpacing: 0,
      lineHeight: 1.4,
      raster: null,
    }
    const accent = {
      id: uid(),
      type: 'shape' as const,
      name: 'Accent Bar',
      shape: 'pill' as const,
      x: Math.round(w * 0.08),
      y: Math.round(h * 0.11),
      width: Math.round(w * 0.18),
      height: Math.max(12, Math.round(h * 0.015)),
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fill: ct.accentColor || '#38bdf8',
      stroke: 'transparent',
      strokeWidth: 0,
      cornerRadius: 99,
    }
    onOpenDoc(
      ensureDocPages({
        id: uid(),
        updatedAt: Date.now(),
        width: w,
        height: h,
        exportScale: 1,
        name: ct.title,
        layers: [accent, headline, sub],
        background: bg,
      }),
    )
  }

  const openUrduWorkspace = async () => {
    const urduTpl = STUDIO_TEMPLATES.find((t) => t.id === 'tpl-urdu-calligraphy')
    if (urduTpl) onOpenDoc(await urduTpl.buildDoc())
    else onBlank(1080, 1350, 'Urdu Design')
  }

  const q = query.trim().toLowerCase()

  const filteredFormats = useMemo(
    () => (q ? CANVAS_FORMATS.filter((f) => f.label.toLowerCase().includes(q) || f.dims.includes(q)) : CANVAS_FORMATS),
    [q],
  )

  const filteredProjects = useMemo(
    () => (q ? projects.filter((p) => p.name.toLowerCase().includes(q)) : projects),
    [projects, q],
  )

  const filteredTemplates = useMemo(
    () =>
      STUDIO_TEMPLATES.filter((t) => {
        if (tplCat !== 'All' && t.category !== tplCat) return false
        if (!q) return true
        return t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)
      }),
    [tplCat, q],
  )

  return (
    <div
      className="flex min-h-screen flex-col bg-[#F7F8FA] text-slate-900"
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
        else onImage(f, rail === 'split')
      }}
    >
      {/* Clean Studio Top Bar */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setRail('home')} className="rounded-md px-1 py-1 hover:bg-slate-50">
            <Logo />
          </button>
        </div>

        <div className="relative hidden max-w-md flex-1 sm:block">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools, sizes, recent designs..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-[13px] text-slate-800 outline-none transition-colors focus:border-[#146ef5] focus:bg-white"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => jsonRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <FileJson className="h-3.5 w-3.5 text-slate-500" />
            <span className="hidden md:inline">Open project</span>
          </button>
          <button
            type="button"
            onClick={() => onBlank(1080, 1350, 'Untitled design')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#146ef5] px-3.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#0e58cc] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            New Canvas
          </button>
        </div>
      </header>

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onImage(f, rail === 'split')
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

      <div className="flex min-h-0 flex-1">
        {/* Left Navigation Rail (Canva + Express + Word workspace style) */}
        <aside className="hidden w-[76px] shrink-0 flex-col items-center gap-1.5 border-r border-slate-200 bg-white py-3 sm:flex">
          <button
            type="button"
            onClick={() => onBlank(1080, 1350, 'Untitled design')}
            className="mb-2 flex h-10 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#146ef5] to-indigo-600 text-white shadow-sm transition-all hover:from-[#0e58cc] hover:to-indigo-700"
            title="Create blank design"
          >
            <Plus className="h-5 w-5" />
          </button>

          {(
            [
              ['home', Home, 'Home', 'bg-blue-50 text-[#146ef5] ring-1 ring-blue-200/80'],
              ['projects', FolderOpen, 'Projects', 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/80'],
              ['split', Layers, 'Split', 'bg-teal-50 text-teal-600 ring-1 ring-teal-200/80'],
              ['templates', LayoutTemplate, 'Templates', 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/80'],
            ] as const
          ).map(([id, Icon, label, activeCls]) => (
            <button
              key={id}
              type="button"
              onClick={() => setRail(id)}
              aria-pressed={rail === id}
              className={`flex w-[60px] flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition-all ${
                rail === id ? activeCls : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              {label}
            </button>
          ))}

          <div className="flex-1" />

          <button
            type="button"
            onClick={() => onNavigate('about')}
            className="flex w-[60px] flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            title="Credits, Terms & Privacy"
          >
            <Info className="h-[17px] w-[17px]" />
            Credits
          </button>
        </aside>

        {/* Main Workspace Canvas */}
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="mx-auto w-full max-w-[1280px] flex-1 space-y-8 px-6 py-6">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium text-red-700" role="alert">
                {error}
              </div>
            )}

            {/* HOME & SPLIT: Useful Tools Front-and-Center */}
            {(rail === 'home' || rail === 'split') && (
              <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <div className="border-b border-slate-100 bg-gradient-to-r from-[#EEF4FF] via-[#F7F4FF] to-[#ECFAF6] px-6 py-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h1 className="font-display text-[24px] font-bold tracking-tight text-slate-950 sm:text-[28px]">
                        {rail === 'split' ? 'Separate an image into editable layers' : 'What will you design today?'}
                      </h1>
                      <p className="mt-1 text-[13px] text-slate-600">
                        {rail === 'split'
                          ? 'Upload a flat poster or graphic to automatically separate text, logos, and background layers.'
                          : 'Edit any photo directly, build multi-page PDFs & graphics, or optionally extract editable layers.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onSample}
                        className="rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40 whitespace-nowrap"
                      >
                        Sample English poster
                      </button>
                      <button
                        type="button"
                        onClick={onUrduSample}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-1.5 text-[12px] font-medium text-emerald-800 hover:bg-emerald-100/70 whitespace-nowrap"
                      >
                        <Languages className="h-3.5 w-3.5 text-emerald-600" />
                        Sample Urdu RTL poster
                      </button>
                    </div>
                  </div>
                </div>

                {/* Front-and-Center Primary Tools Strip */}
                <div className="p-5">
                  <div className="grid gap-3 lg:grid-cols-[1.55fr_2fr]">
                    {/* Primary Upload / Dropzone Tool */}
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className={`flex items-center gap-4 rounded-xl border-2 border-dashed p-4 text-left transition-colors ${
                        drag
                          ? 'border-[#146ef5] bg-blue-50/70'
                          : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/30'
                      }`}
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#146ef5] to-indigo-600 text-white shadow-sm">
                        <ImageUp className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-slate-900">
                          {drag ? 'Drop image to open' : rail === 'split' ? 'Upload image to split layers' : 'Start from your image'}
                        </div>
                        <div className="mt-0.5 text-[12px] text-slate-500">
                          {rail === 'split'
                            ? 'Extract text, subjects & clean backdrop · PNG, JPG, WebP'
                            : 'Edit intact photo or optionally split layers · PNG, JPG, WebP'}
                        </div>
                      </div>
                    </button>

                    {/* Quick Canvas & Tool Launchers */}
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                      {filteredFormats.map((f) => (
                        <button
                          key={f.label}
                          type="button"
                          onClick={() => onBlank(f.w, f.h, f.label)}
                          className={`group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors ${f.hoverBorder}`}
                        >
                          <div className="flex items-center justify-between">
                            <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${f.iconBg}`}>
                              <f.icon className="h-3.5 w-3.5" />
                            </span>
                            <Plus className="h-3.5 w-3.5 text-slate-300 group-hover:text-slate-600" />
                          </div>
                          <div className="mt-2.5">
                            <div className="text-[12px] font-semibold text-slate-900">{f.label}</div>
                            <div className="font-mono-num text-[10px] text-slate-500">{f.dims}</div>
                          </div>
                        </button>
                      ))}

                      <button
                        type="button"
                        onClick={openUrduWorkspace}
                        className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-emerald-300 hover:bg-emerald-50/25"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                            <Languages className="h-3.5 w-3.5" />
                          </span>
                          <Plus className="h-3.5 w-3.5 text-slate-300 group-hover:text-emerald-600" />
                        </div>
                        <div className="mt-2.5">
                          <div className="text-[12px] font-semibold text-slate-900">Urdu RTL</div>
                          <div className="font-mono-num text-[10px] text-slate-500">Nastaliq studio</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCustomOpen((v) => !v)}
                        className={`group flex flex-col justify-between rounded-xl border p-3 text-left transition-colors ${
                          customOpen ? 'border-violet-300 bg-violet-50/40' : 'border-slate-200 bg-white hover:border-violet-300 hover:bg-violet-50/25'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                          </span>
                          <Plus className="h-3.5 w-3.5 text-slate-300 group-hover:text-violet-600" />
                        </div>
                        <div className="mt-2.5">
                          <div className="text-[12px] font-semibold text-slate-900">Custom Size</div>
                          <div className="text-[10px] text-slate-500">Width × Height</div>
                        </div>
                      </button>
                    </div>
                  </div>

                  {customOpen && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5">
                      <span className="text-[12px] font-medium text-slate-700">Custom dimensions (px):</span>
                      <input
                        value={cw}
                        onChange={(e) => setCw(e.target.value)}
                        className="h-8 w-24 rounded-md border border-slate-200 bg-white px-2.5 font-mono text-[12px] outline-none focus:border-[#146ef5]"
                        aria-label="Custom width"
                      />
                      <span className="text-slate-400">×</span>
                      <input
                        value={ch}
                        onChange={(e) => setCh(e.target.value)}
                        className="h-8 w-24 rounded-md border border-slate-200 bg-white px-2.5 font-mono text-[12px] outline-none focus:border-[#146ef5]"
                        aria-label="Custom height"
                      />
                      <button
                        type="button"
                        onClick={() => onBlank(Math.max(100, Number(cw) || 1080), Math.max(100, Number(ch) || 1350), 'Custom design')}
                        className="h-8 rounded-md bg-[#146ef5] px-3.5 text-[12px] font-semibold text-white hover:bg-[#0e58cc]"
                      >
                        Create Canvas
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* RECENT PROJECTS (Primary User Workspace Content) */}
            {(rail === 'home' || rail === 'projects') && (
              <section>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-display text-[17px] font-bold text-slate-950">Recent designs</h2>
                    <span className="text-[12px] text-slate-500 tabular-nums">{filteredProjects.length}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => jsonRef.current?.click()}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Import .strata.json
                    </button>
                    <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
                      <button
                        type="button"
                        aria-label="Grid view"
                        onClick={() => setViewMode('grid')}
                        className={`rounded-md p-1.5 ${viewMode === 'grid' ? 'bg-slate-100 text-slate-900' : 'text-slate-400 hover:text-slate-700'}`}
                      >
                        <Grid2x2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="List view"
                        onClick={() => setViewMode('list')}
                        className={`rounded-md p-1.5 ${viewMode === 'list' ? 'bg-slate-100 text-slate-900' : 'text-slate-400 hover:text-slate-700'}`}
                      >
                        <List className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {filteredProjects.length === 0 ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-6">
                    <div className="flex items-center gap-3">
                      <FolderOpen className="h-5 w-5 text-slate-400" />
                      <div>
                        <div className="text-[13px] font-medium text-slate-800">
                          {q ? 'No saved designs match your search' : 'No recent saved designs yet'}
                        </div>
                        <div className="text-[12px] text-slate-500">
                          Save any design inside the editor to keep all its editable layers ready here.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onBlank(1080, 1350, 'Untitled design')}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[12px] font-medium text-slate-800 hover:bg-slate-100"
                    >
                      Create blank design
                    </button>
                  </div>
                ) : viewMode === 'grid' ? (
                  <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {filteredProjects.map((p) => (
                      <div key={p.id} className="group overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-[#146ef5]">
                        <button type="button" onClick={() => openSaved(p.id)} className="block w-full text-left">
                          <div className="flex h-36 w-full items-center justify-center bg-slate-100">
                            {p.thumbnail ? (
                              <img src={p.thumbnail} alt={p.name} className="h-full w-full object-cover" />
                            ) : (
                              <Layers className="h-6 w-6 text-slate-400" />
                            )}
                          </div>
                        </button>
                        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                          <button type="button" onClick={() => openSaved(p.id)} className="min-w-0 flex-1 text-left">
                            <div className="truncate text-[13px] font-semibold text-slate-900">{p.name}</div>
                            <div className="font-mono-num text-[11px] text-slate-500">
                              {p.width}×{p.height}
                              {p.pageCount && p.pageCount > 1 ? ` · ${p.pageCount} pages` : ''} · {p.layerCount} layers
                            </div>
                          </button>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              title="Duplicate"
                              onClick={async () => {
                                await duplicateProject(p.id)
                                refreshProjects()
                              }}
                              className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete"
                              onClick={async () => {
                                await deleteProject(p.id)
                                refreshProjects()
                              }}
                              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {filteredProjects.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-4 px-4 py-2.5 hover:bg-slate-50">
                        <button type="button" onClick={() => openSaved(p.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-slate-100">
                            {p.thumbnail ? (
                              <img src={p.thumbnail} alt={p.name} className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex h-full items-center justify-center">
                                <Layers className="h-4 w-4 text-slate-400" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-semibold text-slate-900">{p.name}</div>
                            <div className="font-mono-num text-[11px] text-slate-500">
                              {p.width}×{p.height}
                              {p.pageCount && p.pageCount > 1 ? ` · ${p.pageCount} pages` : ''} · {p.layerCount} layers
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await duplicateProject(p.id)
                              refreshProjects()
                            }}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-800"
                            title="Duplicate"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteProject(p.id)
                              refreshProjects()
                            }}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* SECONDARY FEATURE: Starter Templates placed quietly below user tools & recents */}
            {(rail === 'home' || rail === 'templates') && (
              <section className={rail === 'home' ? 'border-t border-slate-200/80 pt-6' : ''}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-[15px] font-semibold text-slate-800">Starter templates</h2>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(['All', 'Poster', 'Product', 'Social', 'Urdu & RTL'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setTplCat(cat)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          tplCat === cat ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200/70'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {cloudTemplates.map((ct) => (
                    <button
                      key={`cloud-${ct.id}`}
                      type="button"
                      onClick={() => openCloudTemplate(ct)}
                      className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition-colors hover:border-[#146ef5]"
                    >
                      <div
                        className="flex h-36 w-full flex-col justify-between p-4 text-white"
                        style={{
                          background: ct.bgGradientFrom
                            ? `linear-gradient(135deg, ${ct.bgGradientFrom}, ${ct.bgGradientTo || ct.accentColor})`
                            : ct.bgColor || '#0f172a',
                        }}
                      >
                        <span className="h-2 w-10 rounded-full" style={{ backgroundColor: ct.accentColor }} />
                        <div dir={ct.rtl ? 'rtl' : 'ltr'}>
                          <div className="line-clamp-2 text-[15px] font-bold leading-tight">{ct.headline}</div>
                          <div className="mt-1 line-clamp-1 text-[11px] opacity-80">{ct.subheadline}</div>
                        </div>
                      </div>
                      <div className="px-3 py-2.5">
                        <div className="truncate text-[12px] font-semibold text-slate-900">{ct.title}</div>
                        <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500">
                          <span>{ct.category} · Cloud</span>
                          <span className="font-mono-num">
                            {ct.width}×{ct.height}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                  {filteredTemplates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      disabled={openingTpl === t.id}
                      onClick={async () => {
                        setOpeningTpl(t.id)
                        try {
                          onOpenDoc(ensureDocPages(await t.buildDoc()))
                        } finally {
                          setOpeningTpl(null)
                        }
                      }}
                      className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition-colors hover:border-[#146ef5]"
                    >
                      <div className="h-36 w-full overflow-hidden bg-slate-100">
                        {t.imageUrl ? (
                          <img
                            src={t.imageUrl}
                            alt={t.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="flex h-full flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 p-4 text-center">
                            <span className="text-[20px] font-bold text-amber-200" style={{ fontFamily: '"Noto Nastaliq Urdu", serif' }}>
                              خوبصورت اردو ڈیزائن
                            </span>
                            <span className="mt-1.5 text-[10px] font-medium tracking-wider text-slate-300">RTL TYPOGRAPHY</span>
                          </div>
                        )}
                      </div>
                      <div className="px-3 py-2.5">
                        <div className="truncate text-[12px] font-semibold text-slate-900">{t.title}</div>
                        <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500">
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
            )}
          </div>

          {/* Quiet Legal & Developer Credits tucked unobtrusively at the very end */}
          <footer className="mt-auto border-t border-slate-200/80 bg-white/70 px-6 py-4 text-[11px] text-slate-500">
            <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3">
              <span>
                Strata · Built by{' '}
                <button type="button" onClick={() => onNavigate('about')} className="font-medium text-slate-700 hover:text-[#146ef5] hover:underline">
                  Ahmad Ali (Ahmad Strokes)
                </button>{' '}
                · UAF Sub-Campus Burewala
              </span>
              <div className="flex items-center gap-4">
                <button type="button" onClick={() => onNavigate('about')} className="hover:text-slate-900">
                  About
                </button>
                <button type="button" onClick={() => onNavigate('terms')} className="hover:text-slate-900">
                  Terms
                </button>
                <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-slate-900">
                  Privacy
                </button>
                <a href="/sitemap.xml" className="hover:text-slate-900">
                  Sitemap
                </a>
              </div>
            </div>
          </footer>
        </main>
      </div>
    </div>
  )
}
