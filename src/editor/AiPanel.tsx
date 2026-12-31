import {
  FilePlus2,
  Film,
  LayoutGrid,
  Loader2,
  Palette,
  PenTool,
  RefreshCw,
  Replace,
  Sparkles,
  Sticker,
  Type,
  Wand2,
} from 'lucide-react'
import { useState } from 'react'
import { svgToDataUrl } from '../lib/elements'
import { CURATED_PAIRINGS, ensureFont, FONTS } from '../lib/fonts'
import { recordMotionClip, renderMotionPoster } from '../lib/motion'
import { measureText, relayout, toLive } from '../lib/text'
import {
  DEFAULT_ADJUST,
  uid,
  type Doc,
  type DocPage,
  type FontPairing,
  type ImageLayer,
  type Layer,
  type MotionSceneSpec,
  type ShapeLayer,
  type TextLayer,
  type VideoLayer,
} from '../lib/types'
import { getImage } from './imaging'
import { Button, Section } from './ui'

type Props = {
  doc: Doc
  selectedLayer: Layer | null
  hasSource: boolean
  onCommit: (fn: (d: Doc) => Doc, key?: string) => void
  onAddLayer: (l: Layer) => void
  onRescan: (hint?: string) => Promise<void>
  onOpenSwitch?: () => void
  onApplyGeneratedPage?: (page: DocPage, asNewPage: boolean, title: string) => void
  notify: (m: string) => void
}

type StudioSubTab = 'cora' | 'media' | 'write' | 'studio'

type LayoutSuggestion = {
  name?: string
  title?: string
  rationale: string
  placements: { id: string; x: number; y: number; width: number; height: number }[]
}

type WriteOption = { label: string; headline: string; body: string; caption: string }

type CoraPlan = {
  reply: string
  designName: string
  width: number
  height: number
  background: { mode: 'color' | 'gradient'; from: string; to: string; angle: number }
  layers: {
    type: 'shape' | 'text' | 'imageFrame'
    name: string
    xPct: number
    yPct: number
    wPct: number
    hPct: number
    shape?: 'rect' | 'ellipse' | 'pill' | 'badge' | 'star' | 'line'
    fill?: string
    opacity?: number
    cornerRadius?: number
    text?: string
    fontStyle?: 'sans' | 'serif' | 'display' | 'urdu' | 'arabic'
    fontWeight?: number
    fontSizePct?: number
    align?: 'left' | 'center' | 'right'
    dir?: 'ltr' | 'rtl'
    frame?: 'rounded' | 'circle' | 'arch' | 'polaroid'
  }[]
}

function placeholderFrameDataUrl(label: string) {
  const safe = label.replace(/[<>&"]/g, '').slice(0, 24) || 'Photo Frame'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e0f2fe"/><stop offset="100%" stop-color="#c7d2fe"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><path d="M70 460l135-145 105 90 90-85 130 140H70z" fill="#ffffff" fill-opacity="0.72"/><circle cx="195" cy="195" r="46" fill="#ffffff" fill-opacity="0.88"/><text x="300" y="545" text-anchor="middle" font-family="Plus Jakarta Sans,sans-serif" font-size="24" font-weight="600" fill="#1e3a8a">${safe}</text></svg>`
  return svgToDataUrl(svg)
}

function mapFontStyle(style?: string, dir?: 'ltr' | 'rtl'): string {
  if (dir === 'rtl' || style === 'urdu') return 'Noto Nastaliq Urdu'
  if (style === 'arabic') return 'Cairo'
  if (style === 'serif') return 'Playfair Display'
  if (style === 'display') return 'Oswald'
  return 'Plus Jakarta Sans'
}

export default function AiPanel({
  doc,
  selectedLayer,
  hasSource,
  onCommit,
  onAddLayer,
  onRescan,
  onOpenSwitch,
  onApplyGeneratedPage,
  notify,
}: Props) {
  const [subTab, setSubTab] = useState<StudioSubTab>('cora')

  // Cora / Magic Design
  const [coraPrompt, setCoraPrompt] = useState('')
  const [useCanvasPhoto, setUseCanvasPhoto] = useState(true)
  const [coraBusy, setCoraBusy] = useState(false)
  const [coraPlan, setCoraPlan] = useState<CoraPlan | null>(null)

  // Magic Media
  const [mediaKind, setMediaKind] = useState<'illustration' | 'sticker' | 'motion'>('illustration')
  const [mediaPrompt, setMediaPrompt] = useState('')
  const [mediaBusy, setMediaBusy] = useState(false)
  const [mediaPreview, setMediaPreview] = useState<
    | { kind: 'illustration' | 'sticker'; title: string; svg: string }
    | { kind: 'motion'; title: string; spec: MotionSceneSpec; posterSrc: string }
    | null
  >(null)

  // Magic Write
  const [writeTopic, setWriteTopic] = useState('')
  const [writeFormat, setWriteFormat] = useState('Poster headline & slogan')
  const [writeTone, setWriteTone] = useState('Modern & bold')
  const [writeLang, setWriteLang] = useState('English')
  const [writeBusy, setWriteBusy] = useState(false)
  const [writeDir, setWriteDir] = useState<'ltr' | 'rtl'>('ltr')
  const [writeOptions, setWriteOptions] = useState<WriteOption[]>([])

  // Studio tools (Repair, Layout, Restyle, Font pairings)
  const [hint, setHint] = useState('')
  const [rescanning, setRescanning] = useState(false)
  const [layouts, setLayouts] = useState<LayoutSuggestion[]>([])
  const [loadingLayouts, setLoadingLayouts] = useState(false)
  const [pairings, setPairings] = useState<FontPairing[]>(doc.aiInsights?.fontPairings ?? [])
  const [loadingFonts, setLoadingFonts] = useState(false)
  const [restylePrompt, setRestylePrompt] = useState('')
  const [restyling, setRestyling] = useState(false)

  const activePhotoLayer =
    (selectedLayer?.type === 'image' ? selectedLayer : null) ||
    doc.layers.find((l): l is ImageLayer => l.type === 'image' && (l.kind === 'photo' || l.kind === 'upload')) ||
    null

  /* --------------------------------------------------- Cora / Magic Design */

  const runCoraDesign = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? coraPrompt).trim()
    if (!prompt) return notify('Describe the poster, card, or slide Cora should build')
    setCoraBusy(true)
    try {
      const res = await fetch('/api/ai/magic-design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          width: doc.width,
          height: doc.height,
          image: useCanvasPhoto && activePhotoLayer ? activePhotoLayer.src : undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Cora could not generate a design')
      setCoraPlan(data as CoraPlan)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Design generation failed')
    } finally {
      setCoraBusy(false)
    }
  }

  const applyCoraPlan = async (asNewPage: boolean) => {
    if (!coraPlan) return
    const W = doc.width
    const H = doc.height
    const builtLayers: Layer[] = []

    const families = new Set<string>()
    for (const item of coraPlan.layers) {
      if (item.type === 'text') families.add(mapFontStyle(item.fontStyle, item.dir))
    }
    await Promise.all([...families].map((f) => ensureFont(f, 700)))

    for (const item of coraPlan.layers) {
      const x = Math.round(((Number(item.xPct) || 5) / 100) * W)
      const y = Math.round(((Number(item.yPct) || 5) / 100) * H)
      const width = Math.max(36, Math.round(((Number(item.wPct) || 40) / 100) * W))
      const height = Math.max(20, Math.round(((Number(item.hPct) || 12) / 100) * H))

      if (item.type === 'shape') {
        const s: ShapeLayer = {
          id: uid(),
          type: 'shape',
          name: item.name || 'Shape',
          shape: item.shape || 'rect',
          x,
          y,
          width,
          height,
          rotation: 0,
          opacity: item.opacity ?? 1,
          visible: true,
          locked: false,
          fill: item.fill || '#146ef5',
          stroke: 'transparent',
          strokeWidth: 0,
          cornerRadius: item.cornerRadius ?? (item.shape === 'pill' ? 99 : 16),
        }
        builtLayers.push(s)
      } else if (item.type === 'imageFrame') {
        const src = useCanvasPhoto && activePhotoLayer ? activePhotoLayer.src : placeholderFrameDataUrl(item.name || 'Photo')
        await getImage(src)
        const imgLayer: ImageLayer = {
          id: uid(),
          type: 'image',
          kind: useCanvasPhoto && activePhotoLayer ? 'photo' : 'graphic',
          name: item.name || 'Photo Frame',
          src,
          pristineSrc: src,
          frame: item.frame || 'rounded',
          isPlaceholder: !(useCanvasPhoto && activePhotoLayer),
          x,
          y,
          width,
          height,
          rotation: 0,
          opacity: item.opacity ?? 1,
          visible: true,
          locked: false,
          flipX: false,
          adjust: { ...DEFAULT_ADJUST },
        }
        builtLayers.push(imgLayer)
      } else if (item.type === 'text' && item.text) {
        const dir = item.dir || 'ltr'
        const fontFamily = mapFontStyle(item.fontStyle, dir)
        const fontSize = Math.max(14, Math.round(((Number(item.fontSizePct) || 5) / 100) * W))
        const rawWeight = Number(item.fontWeight) || 700
        const fontWeight = (rawWeight >= 800 ? 800 : rawWeight >= 700 ? 700 : rawWeight >= 600 ? 600 : rawWeight >= 500 ? 500 : 400) as TextLayer['fontWeight']
        const base: TextLayer = {
          id: uid(),
          type: 'text',
          name: item.text.slice(0, 24),
          text: item.text,
          x,
          y,
          width,
          height,
          rotation: 0,
          opacity: item.opacity ?? 1,
          visible: true,
          locked: false,
          fontFamily,
          fontSize,
          fontWeight,
          italic: false,
          underline: false,
          fill: item.fill || '#ffffff',
          align: item.align || (dir === 'rtl' ? 'right' : 'left'),
          dir,
          letterSpacing: 0,
          lineHeight: dir === 'rtl' ? 1.45 : 1.15,
          raster: null,
        }
        const m = measureText(base)
        builtLayers.push({ ...base, height: Math.max(height, m.height) })
      }
    }

    const bg = {
      mode: coraPlan.background.mode === 'gradient' ? ('gradient' as const) : ('color' as const),
      color: coraPlan.background.from || '#0f172a',
      gradient: {
        from: coraPlan.background.from || '#0f172a',
        to: coraPlan.background.to || '#1e3a8a',
        angle: coraPlan.background.angle ?? 135,
      },
      image: null,
      cleanSrc: '',
      originalSrc: '',
    }

    const nextPage: DocPage = {
      id: uid(),
      name: coraPlan.designName || 'Cora Design',
      width: W,
      height: H,
      exportScale: doc.exportScale || 1,
      layers: builtLayers,
      background: bg,
    }

    if (onApplyGeneratedPage) {
      onApplyGeneratedPage(nextPage, asNewPage, coraPlan.designName || 'Cora Design')
    } else {
      onCommit((d) => ({ ...d, layers: builtLayers, background: bg }))
    }
    notify(asNewPage ? `Added "${coraPlan.designName}" as a new page` : `Applied "${coraPlan.designName}" to canvas`)
  }

  /* ----------------------------------------------------------- Magic Media */

  const runMagicMedia = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? mediaPrompt).trim()
    if (!prompt) return notify('Describe the graphic, sticker, or video scene')
    setMediaBusy(true)
    try {
      const res = await fetch('/api/ai/magic-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, kind: mediaKind }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Media generation failed')

      if (data.kind === 'motion' && data.spec) {
        const spec = data.spec as MotionSceneSpec
        const posterSrc = renderMotionPoster(spec, 720, 480)
        setMediaPreview({ kind: 'motion', title: spec.title || prompt.slice(0, 26), spec, posterSrc })
      } else {
        setMediaPreview({
          kind: mediaKind === 'sticker' ? 'sticker' : 'illustration',
          title: data.title || prompt.slice(0, 26),
          svg: data.svg,
        })
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Magic Media failed')
    } finally {
      setMediaBusy(false)
    }
  }

  const insertMediaPreview = async () => {
    if (!mediaPreview) return
    if (mediaPreview.kind === 'motion') {
      await getImage(mediaPreview.posterSrc)
      const w = Math.round(doc.width * 0.56)
      const h = Math.round(w * (480 / 720))
      const clipSrc = await recordMotionClip(mediaPreview.spec, 720, 480).catch(() => null)
      const v: VideoLayer = {
        id: uid(),
        type: 'video',
        name: mediaPreview.title,
        posterSrc: mediaPreview.posterSrc,
        src: clipSrc ?? undefined,
        motionSpec: mediaPreview.spec,
        playing: true,
        loop: true,
        muted: true,
        x: (doc.width - w) / 2,
        y: (doc.height - h) / 2,
        width: w,
        height: h,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
      }
      onAddLayer(v)
      notify(`Added "${mediaPreview.title}" animated clip`)
      return
    }

    const src = svgToDataUrl(mediaPreview.svg)
    await getImage(src)
    const size = Math.round(Math.min(doc.width, doc.height) * 0.34)
    onAddLayer({
      id: uid(),
      type: 'image',
      kind: mediaPreview.kind === 'sticker' ? 'icon' : 'graphic',
      name: mediaPreview.title,
      src,
      pristineSrc: src,
      x: (doc.width - size) / 2,
      y: (doc.height - size) / 2,
      width: size,
      height: size,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      flipX: false,
      adjust: { ...DEFAULT_ADJUST },
    })
    notify(`Added "${mediaPreview.title}"`)
  }

  /* ----------------------------------------------------------- Magic Write */

  const runMagicWrite = async (action: 'generate' | 'rewrite') => {
    const currentText = selectedLayer?.type === 'text' ? selectedLayer.text : ''
    if (action === 'generate' && !writeTopic.trim()) return notify('Enter a topic or prompt for copywriting')
    if (action === 'rewrite' && !currentText) return notify('Select a text layer to rewrite')
    setWriteBusy(true)
    try {
      const res = await fetch('/api/ai/magic-write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: writeTopic.trim() || currentText,
          format: writeFormat,
          tone: writeTone,
          language: writeLang,
          currentText,
          action,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Copywriter failed')
      setWriteDir(data.dir === 'rtl' ? 'rtl' : 'ltr')
      setWriteOptions(Array.isArray(data.options) ? data.options : [])
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Magic Write failed')
    } finally {
      setWriteBusy(false)
    }
  }

  const insertWriteOption = async (opt: WriteOption, replaceSelected: boolean) => {
    const isRtl = writeDir === 'rtl'
    const family = isRtl ? 'Noto Nastaliq Urdu' : 'Plus Jakarta Sans'
    await ensureFont(family, 700)

    if (replaceSelected && selectedLayer?.type === 'text') {
      const combined = opt.body ? `${opt.headline}\n${opt.body}` : opt.headline
      onCommit((d) => ({
        ...d,
        layers: d.layers.map((l) => {
          if (l.id !== selectedLayer.id || l.type !== 'text') return l
          const next: TextLayer = { ...l, text: combined, dir: writeDir, align: isRtl ? 'right' : l.align }
          return l.raster ? toLive(next) : relayout(l, next)
        }),
      }))
      notify(`Updated "${selectedLayer.name}"`)
      return
    }

    const fs = Math.round(doc.width * 0.062)
    const headBase: TextLayer = {
      id: uid(),
      type: 'text',
      name: opt.headline.slice(0, 24),
      text: opt.headline,
      x: Math.round(doc.width * 0.1),
      y: Math.round(doc.height * 0.22),
      width: Math.round(doc.width * 0.8),
      height: Math.round(fs * 2),
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fontFamily: family,
      fontSize: fs,
      fontWeight: 700,
      italic: false,
      underline: false,
      fill: '#0f172a',
      align: isRtl ? 'right' : 'center',
      dir: writeDir,
      letterSpacing: 0,
      lineHeight: isRtl ? 1.45 : 1.15,
      raster: null,
    }
    const hm = measureText(headBase)
    onAddLayer({ ...headBase, height: hm.height })

    if (opt.body) {
      const bodyFs = Math.round(doc.width * 0.028)
      const bodyBase: TextLayer = {
        ...headBase,
        id: uid(),
        name: 'Body Copy',
        text: opt.body,
        y: Math.round(doc.height * 0.22 + hm.height + 18),
        fontFamily: isRtl ? 'Gulzar' : 'Plus Jakarta Sans',
        fontSize: bodyFs,
        fontWeight: 400,
        lineHeight: 1.45,
      }
      const bm = measureText(bodyBase)
      onAddLayer({ ...bodyBase, height: bm.height })
    }
    notify('Added copy to canvas')
  }

  /* ---------------------------------------------------------- Studio Tools */

  const handleRescan = async () => {
    setRescanning(true)
    try {
      await onRescan(hint.trim() || undefined)
    } finally {
      setRescanning(false)
    }
  }

  const fetchLayouts = async () => {
    if (!doc.layers.length) return notify('Add at least one layer first')
    setLoadingLayouts(true)
    try {
      const res = await fetch('/api/ai/layout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          width: doc.width,
          height: doc.height,
          layers: doc.layers.map((l) => ({
            id: l.id,
            type: l.type,
            name: l.name,
            x: Math.round(l.x),
            y: Math.round(l.y),
            width: Math.round(l.width),
            height: Math.round(l.height),
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Layout suggestion failed')
      setLayouts(data.suggestions ?? [])
      if (!data.suggestions?.length) notify('No layout suggestions returned')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not fetch layout suggestions')
    } finally {
      setLoadingLayouts(false)
    }
  }

  const applyLayout = (s: LayoutSuggestion) => {
    const map = new Map(s.placements.map((p) => [p.id, p]))
    onCommit((d) => ({
      ...d,
      layers: d.layers.map((l) => {
        const p = map.get(l.id)
        if (!p) return l
        return {
          ...l,
          x: Math.max(0, Math.min(d.width - 20, p.x)),
          y: Math.max(0, Math.min(d.height - 20, p.y)),
          width: Math.max(24, p.width),
          height: Math.max(24, p.height),
        }
      }),
    }))
    notify(`Applied "${s.name}" layout`)
  }

  const fetchFontPairings = async () => {
    setLoadingFonts(true)
    try {
      const texts = doc.layers.filter((l): l is TextLayer => l.type === 'text').map((l) => l.text)
      const res = await fetch('/api/ai/fonts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: texts.join(' · ').slice(0, 200) || doc.name,
          mood: doc.aiInsights?.backgroundDesc || 'modern editorial poster',
          availableFonts: FONTS.map((f) => f.family),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Font suggestion failed')
      const normalized = (data.pairings ?? []).map((p: Record<string, string>) => ({
        headingFont: p.headingFont || p.heading || 'Playfair Display',
        bodyFont: p.bodyFont || p.body || 'Plus Jakarta Sans',
        mood: p.mood || p.note || 'Editorial balance',
      }))
      setPairings(normalized)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Font pairing lookup failed')
    } finally {
      setLoadingFonts(false)
    }
  }

  const applyPairing = async (headingFont: string, bodyFont: string) => {
    await Promise.all([ensureFont(headingFont, 700), ensureFont(bodyFont, 400)])
    onCommit((d) => {
      const textLayers = d.layers.filter((l): l is TextLayer => l.type === 'text')
      if (!textLayers.length) return d
      const maxSize = Math.max(...textLayers.map((t) => t.fontSize))
      return {
        ...d,
        layers: d.layers.map((l) => {
          if (l.type !== 'text') return l
          const isHeading = l.fontSize >= maxSize * 0.72
          const fontFamily = isHeading ? headingFont : bodyFont
          const next: TextLayer = { ...l, fontFamily }
          return l.raster ? toLive(next) : relayout(l, next)
        }),
      }
    })
    notify(`Applied ${headingFont} + ${bodyFont}`)
  }

  const restyleImage = async () => {
    if (!selectedLayer || selectedLayer.type !== 'image') return
    if (!restylePrompt.trim()) return notify('Describe the color grade or look')
    setRestyling(true)
    try {
      const res = await fetch('/api/ai/generate-element', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: restylePrompt.trim(), mode: 'restyle', image: selectedLayer.src }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Restyle failed')
      const adj = data.adjust || data
      onCommit((d) => ({
        ...d,
        layers: d.layers.map((l) =>
          l.id === selectedLayer.id && l.type === 'image'
            ? {
                ...l,
                adjust: {
                  ...l.adjust,
                  hue: Number(adj.hue) || 0,
                  saturation: Number(adj.saturation) || 0,
                  brightness: Number(adj.brightness) || 0,
                  contrast: Number(adj.contrast) || 0,
                  blur: Math.max(0, Number(adj.blur) || 0),
                  tint: adj.tint || null,
                  preserveShading: adj.preserveShading !== false,
                },
              }
            : l,
        ),
      }))
      notify(`Applied "${data.styleName || data.title || 'Color Grade'}"`)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Color grade failed')
    } finally {
      setRestyling(false)
    }
  }

  return (
    <div>
      <div className="border-b border-zinc-100 p-4 pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-violet-50 text-violet-600">
            <Wand2 className="h-3.5 w-3.5" />
          </span>
          <h2 className="text-[13px] font-semibold text-zinc-900">Magic Studio & Cora</h2>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-1 rounded-lg bg-zinc-100 p-1">
          {(
            [
              ['cora', 'Cora'],
              ['media', 'Media'],
              ['write', 'Write'],
              ['studio', 'Tools'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                subTab === id ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'cora' && (
        <Section title="Magic Design & Cora">
          <p className="text-[11px] leading-relaxed text-zinc-500">
            Describe any poster, flyer, or slide. Cora builds an editable multi-layer layout in seconds.
          </p>
          <textarea
            rows={3}
            value={coraPrompt}
            onChange={(e) => setCoraPrompt(e.target.value)}
            placeholder="e.g. Modern architectural exhibition poster in navy & gold with date & location badge"
            className="w-full resize-none rounded-lg border border-zinc-200 px-2.5 py-2 text-[12px] text-zinc-800 outline-none focus:border-violet-500"
          />

          {activePhotoLayer && (
            <label className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-[11px] text-zinc-700">
              <input
                type="checkbox"
                checked={useCanvasPhoto}
                onChange={(e) => setUseCanvasPhoto(e.target.checked)}
                className="accent-violet-600"
              />
              <span>Build layout around “{activePhotoLayer.name}”</span>
            </label>
          )}

          <div className="flex flex-wrap gap-1">
            {['Tech Summit Poster', 'Urdu Poetry Night Card', 'Minimal Skincare Launch', 'Startup Pitch Slide'].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  setCoraPrompt(chip)
                  runCoraDesign(chip)
                }}
                className="rounded-md bg-zinc-100 px-2 py-1 text-[10px] font-medium text-zinc-600 hover:bg-violet-50 hover:text-violet-700"
              >
                {chip}
              </button>
            ))}
          </div>

          <Button variant="primary" onClick={() => runCoraDesign()} disabled={coraBusy} className="w-full">
            {coraBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {coraBusy ? 'Cora is composing...' : 'Generate Editable Design'}
          </Button>

          {coraPlan && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-3">
              <div className="text-[12px] font-semibold text-zinc-900">{coraPlan.designName}</div>
              <p className="mt-0.5 text-[11px] leading-snug text-zinc-600">{coraPlan.reply}</p>
              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                <Button onClick={() => applyCoraPlan(false)} className="h-8 text-[11px]">
                  <Replace className="h-3.5 w-3.5" />
                  Apply Here
                </Button>
                <Button variant="primary" onClick={() => applyCoraPlan(true)} className="h-8 text-[11px]">
                  <FilePlus2 className="h-3.5 w-3.5" />
                  New Page
                </Button>
              </div>
            </div>
          )}
        </Section>
      )}

      {subTab === 'media' && (
        <Section title="Magic Media (Illustrations, Stickers & Clips)">
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['illustration', 'Vector Art', PenTool],
                ['sticker', 'Sticker', Sticker],
                ['motion', 'Video Clip', Film],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMediaKind(k)}
                className={`flex flex-col items-center gap-1 rounded-lg border py-2 text-[10px] font-medium transition-colors ${
                  mediaKind === k ? 'border-[#146ef5] bg-blue-50 text-[#146ef5]' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex gap-1.5">
            <input
              value={mediaPrompt}
              onChange={(e) => setMediaPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && runMagicMedia()}
              placeholder={
                mediaKind === 'motion'
                  ? 'e.g. Floating neon waves & launch text'
                  : mediaKind === 'sticker'
                    ? 'e.g. Retro lightning star badge'
                    : 'e.g. Gold crescent mosque silhouette'
              }
              className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-2.5 text-[12px] text-zinc-800 outline-none focus:border-[#146ef5]"
            />
            <Button variant="primary" onClick={() => runMagicMedia()} disabled={mediaBusy} className="px-3">
              {mediaBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            </Button>
          </div>

          <div className="flex flex-wrap gap-1">
            {(mediaKind === 'motion'
              ? ['Cosmic Orbit Loops', 'Bold Sale Pulse', 'Soft Ocean Waves']
              : mediaKind === 'sticker'
                ? ['100% Fresh Badge', 'Sparkle Stamp', 'Coffee Cup Sticker']
                : ['Botanical Leaf Wreath', 'Golden Crescent Emblem', 'Modern Geometry Badge']
            ).map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  setMediaPrompt(chip)
                  runMagicMedia(chip)
                }}
                className="rounded-md bg-zinc-100 px-2 py-1 text-[10px] font-medium text-zinc-600 hover:bg-blue-50 hover:text-blue-700"
              >
                {chip}
              </button>
            ))}
          </div>

          {mediaPreview && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-2.5">
              <div className="checker flex h-32 items-center justify-center overflow-hidden rounded-md bg-white p-2">
                {mediaPreview.kind === 'motion' ? (
                  <img src={mediaPreview.posterSrc} alt={mediaPreview.title} className="max-h-full max-w-full rounded object-contain" />
                ) : (
                  <img src={svgToDataUrl(mediaPreview.svg)} alt={mediaPreview.title} className="max-h-full max-w-full object-contain" />
                )}
              </div>
              <Button variant="primary" onClick={insertMediaPreview} className="mt-2 h-8 w-full text-[12px]">
                Add “{mediaPreview.title}” to canvas
              </Button>
            </div>
          )}
        </Section>
      )}

      {subTab === 'write' && (
        <Section title="Magic Write Copywriter">
          <textarea
            rows={2}
            value={writeTopic}
            onChange={(e) => setWriteTopic(e.target.value)}
            placeholder="Topic, event, or product (e.g. Grand opening discount in Lahore)"
            className="w-full resize-none rounded-lg border border-zinc-200 px-2.5 py-2 text-[12px] text-zinc-800 outline-none focus:border-[#146ef5]"
          />

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={writeFormat}
              onChange={(e) => setWriteFormat(e.target.value)}
              className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] text-zinc-800"
            >
              <option>Poster headline & slogan</option>
              <option>Social media caption</option>
              <option>Event invitation copy</option>
              <option>Short executive summary</option>
            </select>
            <select
              value={writeLang}
              onChange={(e) => setWriteLang(e.target.value)}
              className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] text-zinc-800"
            >
              <option value="English">English</option>
              <option value="Urdu">Urdu (اردو RTL)</option>
              <option value="Arabic">Arabic (العربية RTL)</option>
              <option value="Hindi">Hindi</option>
              <option value="Spanish">Spanish</option>
            </select>
          </div>

          <select
            value={writeTone}
            onChange={(e) => setWriteTone(e.target.value)}
            className="h-8 w-full rounded-lg border border-zinc-200 bg-white px-2 text-[11px] text-zinc-800"
          >
            <option>Modern & bold</option>
            <option>Warm & editorial</option>
            <option>Professional & crisp</option>
            <option>Poetic & cultural</option>
            <option>Minimal & direct</option>
          </select>

          <div className="grid grid-cols-2 gap-1.5">
            <Button variant="primary" onClick={() => runMagicWrite('generate')} disabled={writeBusy} className="h-8 text-[11px]">
              {writeBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PenTool className="h-3.5 w-3.5" />}
              Draft Copy
            </Button>
            <Button onClick={() => runMagicWrite('rewrite')} disabled={writeBusy || selectedLayer?.type !== 'text'} className="h-8 text-[11px]">
              <RefreshCw className="h-3.5 w-3.5" />
              Rewrite Selected
            </Button>
          </div>

          {writeOptions.length > 0 && (
            <div className="space-y-2 pt-1">
              {writeOptions.map((opt, idx) => (
                <div key={idx} dir={writeDir} className="rounded-lg border border-zinc-200 bg-white p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{opt.label}</div>
                  <div className="mt-0.5 text-[12px] font-bold text-zinc-900">{opt.headline}</div>
                  <div className="mt-0.5 text-[11px] text-zinc-600">{opt.body}</div>
                  <div className="mt-2 flex gap-1.5" dir="ltr">
                    <button
                      type="button"
                      onClick={() => insertWriteOption(opt, false)}
                      className="flex-1 rounded-md bg-blue-50 py-1 text-[11px] font-semibold text-[#146ef5] hover:bg-blue-100"
                    >
                      Add to canvas
                    </button>
                    {selectedLayer?.type === 'text' && (
                      <button
                        type="button"
                        onClick={() => insertWriteOption(opt, true)}
                        className="rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
                      >
                        Replace
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {subTab === 'studio' && (
        <>
          {onOpenSwitch && (
            <Section title="Magic Switch & Translate">
              <p className="text-[11px] leading-snug text-zinc-500">
                Convert this design into another aspect ratio (Story, Slide, Print A4) or translate all text layers.
              </p>
              <Button variant="primary" onClick={onOpenSwitch} className="w-full">
                <RefreshCw className="h-4 w-4" />
                Open Magic Switch
              </Button>
            </Section>
          )}

          {hasSource && (
            <Section title="Layer Separation Repair">
              {!doc.aiInsights?.aiUsed && doc.aiInsights?.aiError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-2.5 text-[11px] leading-relaxed text-amber-900">
                  {doc.aiInsights.aiError}
                </div>
              )}
              <textarea
                rows={2}
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder="Optional note: e.g. Keep the portrait whole and group the Urdu headline"
                className="w-full resize-none rounded-lg border border-zinc-200 px-2.5 py-2 text-[12px] text-zinc-800 outline-none focus:border-violet-500"
              />
              <Button onClick={handleRescan} disabled={rescanning} className="w-full hover:border-violet-200 hover:bg-violet-50/50">
                {rescanning ? <Loader2 className="h-4 w-4 animate-spin text-violet-600" /> : <RefreshCw className="h-4 w-4 text-violet-600" />}
                {rescanning ? 'Re-analyzing layers...' : 'Separate / Re-analyze Layers'}
              </Button>
            </Section>
          )}

          <Section title="Auto Arrange">
            <Button onClick={fetchLayouts} disabled={loadingLayouts} className="w-full hover:border-indigo-200 hover:bg-indigo-50/50">
              {loadingLayouts ? <Loader2 className="h-4 w-4 animate-spin text-indigo-600" /> : <LayoutGrid className="h-4 w-4 text-indigo-600" />}
              {loadingLayouts ? 'Arranging composition...' : 'Suggest 3 Compositions'}
            </Button>
            {layouts.length > 0 && (
              <div className="space-y-2">
                {layouts.map((s, idx) => {
                  const title = s.name || s.title || `Composition ${idx + 1}`
                  return (
                    <button
                      key={`${title}-${idx}`}
                      type="button"
                      onClick={() => applyLayout({ ...s, name: title })}
                      className="w-full rounded-lg border border-zinc-200 p-2.5 text-left transition-colors hover:border-[#146ef5] hover:bg-blue-50/40"
                    >
                      <div className="text-[12px] font-semibold text-zinc-900">{title}</div>
                      <div className="mt-0.5 text-[11px] leading-snug text-zinc-500">{s.rationale}</div>
                    </button>
                  )
                })}
              </div>
            )}
          </Section>

          {selectedLayer?.type === 'image' && (
            <Section title="Color Grade">
              <div className="flex gap-1.5">
                <input
                  value={restylePrompt}
                  onChange={(e) => setRestylePrompt(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && restyleImage()}
                  placeholder="Warm film, crisp noir, pastel..."
                  className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-2.5 text-[12px] text-zinc-800 outline-none focus:border-[#146ef5]"
                />
                <Button variant="primary" onClick={restyleImage} disabled={restyling} className="px-3">
                  {restyling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Palette className="h-4 w-4" />}
                </Button>
              </div>
            </Section>
          )}

          <Section title="Font Pairings">
            <Button onClick={fetchFontPairings} disabled={loadingFonts} className="w-full hover:border-teal-200 hover:bg-teal-50/50">
              {loadingFonts ? <Loader2 className="h-4 w-4 animate-spin text-teal-600" /> : <Type className="h-4 w-4 text-teal-600" />}
              {loadingFonts ? 'Matching fonts...' : 'Suggest Font Pairings'}
            </Button>
            <div className="space-y-1.5">
              {(pairings.length > 0 ? pairings : CURATED_PAIRINGS.map((p) => ({ headingFont: p.heading, bodyFont: p.body, mood: p.name }))).map((p, idx) => (
                <button
                  key={`${p.headingFont}-${idx}`}
                  type="button"
                  onClick={() => applyPairing(p.headingFont, p.bodyFont)}
                  className="w-full rounded-lg border border-zinc-200 px-2.5 py-2 text-left transition-colors hover:border-[#146ef5] hover:bg-blue-50/40"
                >
                  <div className="text-[12px] font-semibold text-zinc-900">
                    {p.headingFont} + {p.bodyFont}
                  </div>
                  <div className="text-[11px] text-zinc-500">{p.mood}</div>
                </button>
              ))}
            </div>
          </Section>
        </>
      )}
    </div>
  )
}
