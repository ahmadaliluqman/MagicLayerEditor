import { LayoutGrid, Loader2, Palette, PenTool, RefreshCw, Type, Wand2 } from 'lucide-react'
import { useState } from 'react'
import { svgToDataUrl } from '../lib/elements'
import { CURATED_PAIRINGS, ensureFont, FONTS } from '../lib/fonts'
import { relayout, toLive } from '../lib/text'
import { DEFAULT_ADJUST, uid, type Doc, type FontPairing, type Layer, type TextLayer } from '../lib/types'
import { getImage } from './imaging'
import { Button, Section } from './ui'

type Props = {
  doc: Doc
  selectedLayer: Layer | null
  hasSource: boolean
  onCommit: (fn: (d: Doc) => Doc, key?: string) => void
  onAddLayer: (l: Layer) => void
  onRescan: (hint?: string) => Promise<void>
  notify: (m: string) => void
}

type LayoutSuggestion = {
  name?: string
  title?: string
  rationale: string
  placements: { id: string; x: number; y: number; width: number; height: number }[]
}

export default function AiPanel({ doc, selectedLayer, hasSource, onCommit, onAddLayer, onRescan, notify }: Props) {
  const [hint, setHint] = useState('')
  const [rescanning, setRescanning] = useState(false)
  const [layouts, setLayouts] = useState<LayoutSuggestion[]>([])
  const [loadingLayouts, setLoadingLayouts] = useState(false)
  const [pairings, setPairings] = useState<FontPairing[]>(doc.aiInsights?.fontPairings ?? [])
  const [loadingFonts, setLoadingFonts] = useState(false)
  const [genPrompt, setGenPrompt] = useState('')
  const [genPreview, setGenPreview] = useState<{ name: string; svg: string } | null>(null)
  const [generating, setGenerating] = useState(false)
  const [restylePrompt, setRestylePrompt] = useState('')
  const [restyling, setRestyling] = useState(false)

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

  const generateSvg = async (promptOverride?: string) => {
    const prompt = (promptOverride ?? genPrompt).trim()
    if (!prompt) return notify('Describe the vector shape or badge you want')
    setGenerating(true)
    try {
      const res = await fetch('/api/ai/generate-element', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, mode: 'svg' }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Generation failed')
      setGenPreview({ name: data.name || data.title || prompt.slice(0, 24), svg: data.svg })
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not build vector artwork')
    } finally {
      setGenerating(false)
    }
  }

  const insertPreview = async () => {
    if (!genPreview) return
    const src = svgToDataUrl(genPreview.svg)
    await getImage(src)
    const size = Math.round(Math.min(doc.width, doc.height) * 0.3)
    onAddLayer({
      id: uid(),
      type: 'image',
      kind: 'graphic',
      name: genPreview.name,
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
    notify(`Added ${genPreview.name}`)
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
      <div className="border-b border-zinc-100 p-4">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-violet-50 text-violet-600">
            <Wand2 className="h-3.5 w-3.5" />
          </span>
          <h2 className="text-[13px] font-semibold text-zinc-900">Smart Tools</h2>
        </div>
        <p className="mt-1 text-[12px] text-zinc-500">Layout arrangement, typography pairing, vector builder & detection repair.</p>
      </div>

      {hasSource && (
        <Section title="Refine Layer Detection">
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
            {rescanning ? 'Re-analyzing layers...' : 'Re-analyze Layers'}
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

      <Section title="Vector & Badge Builder">
        <div className="flex gap-1.5">
          <input
            value={genPrompt}
            onChange={(e) => setGenPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && generateSvg()}
            placeholder="e.g. Gold crescent crest badge"
            className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-2.5 text-[12px] text-zinc-800 outline-none focus:border-[#146ef5]"
          />
          <Button variant="primary" onClick={() => generateSvg()} disabled={generating} className="px-3">
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenTool className="h-4 w-4" />}
          </Button>
        </div>
        <div className="flex flex-wrap gap-1">
          {['Golden Eid Crescent', 'Botanical Wreath', 'Retro Burst Badge', 'Geometric Frame'].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setGenPrompt(chip)
                generateSvg(chip)
              }}
              className="rounded-md bg-zinc-100 px-2 py-1 text-[10px] font-medium text-zinc-600 hover:bg-blue-50 hover:text-blue-700"
            >
              {chip}
            </button>
          ))}
        </div>
        {genPreview && (
          <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-2.5">
            <div className="flex h-28 items-center justify-center rounded-md bg-white p-2">
              <img src={svgToDataUrl(genPreview.svg)} alt={genPreview.name} className="max-h-full max-w-full object-contain" />
            </div>
            <Button variant="primary" onClick={insertPreview} className="mt-2 h-8 w-full text-[12px]">
              Add “{genPreview.name}” to canvas
            </Button>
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
    </div>
  )
}
