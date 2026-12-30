import { LayoutGrid, Loader2, RefreshCw, Sparkles, Type, Wand2 } from 'lucide-react'
import { useState } from 'react'
import { svgToDataUrl } from '../lib/elements'
import { CURATED_PAIRINGS, ensureFont } from '../lib/fonts'
import { relayout, toLive } from '../lib/text'
import { DEFAULT_ADJUST, uid, type Doc, type FontPairing, type ImageLayer, type Layer, type TextLayer } from '../lib/types'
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
  name: string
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
      notify(e instanceof Error ? e.message : 'Could not fetch auto layout suggestions')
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
          sampleText: texts.join(' · ').slice(0, 200) || doc.name,
          mood: doc.aiInsights?.backgroundDesc || 'modern editorial poster',
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Font suggestion failed')
      setPairings(data.pairings ?? [])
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
    if (!prompt) return notify('Describe the vector graphic or sticker you want')
    setGenerating(true)
    try {
      const res = await fetch('/api/ai/generate-element', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, mode: 'svg' }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Generation failed')
      setGenPreview({ name: data.name || prompt.slice(0, 24), svg: data.svg })
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not generate artwork')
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
    if (!restylePrompt.trim()) return notify('Describe the color grade or mood')
    setRestyling(true)
    try {
      const res = await fetch('/api/ai/generate-element', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: restylePrompt.trim(), mode: 'restyle' }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Restyle failed')
      const adj = data.adjust || {}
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
                  tint: adj.tint || null,
                },
              }
            : l,
        ),
      }))
      notify(`Applied "${data.styleName || 'AI Restyle'}"`)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Restyle failed')
    } finally {
      setRestyling(false)
    }
  }

  return (
    <div>
      <div className="border-b border-zinc-100 p-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-violet-600" />
          <h2 className="text-[13px] font-semibold text-zinc-900">Magic AI Studio</h2>
        </div>
        <p className="mt-1 text-[12px] text-zinc-500">Free-tier AI layout, typography, vector graphics & detection repair.</p>
      </div>

      {hasSource && (
        <Section title="Correct Magic Layer Detection">
          <textarea
            rows={2}
            value={hint}
            onChange={(e) => setHint(e.target.value)}
            placeholder="Optional hint: e.g. Keep the portrait whole and group the Urdu headline"
            className="w-full resize-none rounded-lg border border-zinc-200 px-2.5 py-2 text-[12px] text-zinc-800 outline-none focus:border-violet-400"
          />
          <Button onClick={handleRescan} disabled={rescanning} className="w-full">
            {rescanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {rescanning ? 'Re-scanning with AI...' : 'Re-scan with AI Vision'}
          </Button>
        </Section>
      )}

      <Section title="Auto Layout Suggestions">
        <Button onClick={fetchLayouts} disabled={loadingLayouts} className="w-full">
          {loadingLayouts ? <Loader2 className="h-4 w-4 animate-spin" /> : <LayoutGrid className="h-4 w-4" />}
          {loadingLayouts ? 'Analyzing composition...' : 'Suggest 3 Pro Layouts'}
        </Button>
        {layouts.length > 0 && (
          <div className="space-y-2">
            {layouts.map((s) => (
              <button
                key={s.name}
                type="button"
                onClick={() => applyLayout(s)}
                className="w-full rounded-lg border border-zinc-200 p-2.5 text-left transition-colors hover:border-violet-400 hover:bg-violet-50/40"
              >
                <div className="text-[12px] font-semibold text-zinc-900">{s.name}</div>
                <div className="mt-0.5 text-[11px] leading-snug text-zinc-500">{s.rationale}</div>
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title="Generative Vector Artwork">
        <div className="flex gap-1.5">
          <input
            value={genPrompt}
            onChange={(e) => setGenPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && generateSvg()}
            placeholder="e.g. Gold crescent crest badge"
            className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-2.5 text-[12px] text-zinc-800 outline-none focus:border-violet-400"
          />
          <Button variant="primary" onClick={() => generateSvg()} disabled={generating} className="px-3">
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
          </Button>
        </div>
        <div className="flex flex-wrap gap-1">
          {['Golden Eid Crescent', 'Botanical Wreath', 'Retro Burst Badge', 'Modern Geometric Frame'].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setGenPrompt(chip)
                generateSvg(chip)
              }}
              className="rounded-md bg-zinc-100 px-2 py-1 text-[10px] font-medium text-zinc-600 hover:bg-violet-50 hover:text-violet-700"
            >
              {chip}
            </button>
          ))}
        </div>
        {genPreview && (
          <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-2.5">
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
        <Section title="AI Image Color Restyle">
          <div className="flex gap-1.5">
            <input
              value={restylePrompt}
              onChange={(e) => setRestylePrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && restyleImage()}
              placeholder="Warm sunset, crisp noir, pastel..."
              className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-2.5 text-[12px] text-zinc-800 outline-none focus:border-violet-400"
            />
            <Button variant="primary" onClick={restyleImage} disabled={restyling} className="px-3">
              {restyling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            </Button>
          </div>
        </Section>
      )}

      <Section title="Font Pairing Suggestions">
        <Button onClick={fetchFontPairings} disabled={loadingFonts} className="w-full">
          {loadingFonts ? <Loader2 className="h-4 w-4 animate-spin" /> : <Type className="h-4 w-4" />}
          {loadingFonts ? 'Matching typography...' : 'Get AI Font Pairings'}
        </Button>
        <div className="space-y-1.5">
          {(pairings.length > 0 ? pairings : CURATED_PAIRINGS.map((p) => ({ headingFont: p.heading, bodyFont: p.body, mood: p.name }))).map((p, idx) => (
            <button
              key={`${p.headingFont}-${idx}`}
              type="button"
              onClick={() => applyPairing(p.headingFont, p.bodyFont)}
              className="w-full rounded-lg border border-zinc-200 px-2.5 py-2 text-left transition-colors hover:border-violet-400 hover:bg-violet-50/40"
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
