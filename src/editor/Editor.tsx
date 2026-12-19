import type Konva from 'konva'
import {
  ChevronDown,
  Download,
  FileJson,
  FilePlus2,
  Image as ImageIcon,
  Layers,
  Maximize,
  Minus,
  Plus,
  Redo2,
  ScanEye,
  SquarePlus,
  Undo2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Logo from '../components/Logo'
import { ensureFont, nearestWeight } from '../lib/fonts'
import { relayout, toLive } from '../lib/text'
import { uid, type Background, type Doc, type Layer, type TextLayer } from '../lib/types'
import AddPanel from './AddPanel'
import BackgroundPanel from './BackgroundPanel'
import CanvasStage from './CanvasStage'
import { downloadURL, extractPalette, getImage } from './imaging'
import Inspector, { type Arrange } from './Inspector'
import LayersPanel from './LayersPanel'
import { IconBtn } from './ui'
import { useHistory } from './useHistory'

type Tab = 'layers' | 'add' | 'background'
const METRIC_KEYS = ['text', 'fontFamily', 'fontWeight', 'italic', 'fontSize', 'letterSpacing', 'lineHeight', 'underline', 'align']

export default function Editor({ initial, onExit }: { initial: Doc; onExit: () => void }) {
  const h = useHistory(initial)
  const doc = h.present
  const { commit } = h
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('layers')
  const [compare, setCompare] = useState(false)
  const [zoomMode, setZoomMode] = useState<'fit' | number>('fit')
  const [fitZoom, setFitZoom] = useState(0.5)
  const [toast, setToast] = useState<string | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [palette, setPalette] = useState<string[]>([])
  const mainRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const overlayRef = useRef<Konva.Layer>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const hasSource = initial.layers.some((l) => l.detected) || initial.background.mode === 'clean'

  const zoom = zoomMode === 'fit' ? fitZoom : zoomMode
  const selected = doc.layers.find((l) => l.id === selectedId) ?? null

  const notify = useCallback((m: string) => setToast(m), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2800)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    let alive = true
    extractPalette(initial.background.originalSrc)
      .then((p) => alive && setPalette(['#ffffff', '#18181b', ...p.filter((c) => c !== '#ffffff' && c !== '#000000')].slice(0, 10)))
      .catch(() => alive && setPalette(['#ffffff', '#18181b', '#7c3aed', '#db2777', '#f97316', '#10b981']))
    return () => {
      alive = false
    }
  }, [initial.background.originalSrc])

  useEffect(() => {
    const el = mainRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const pad = 96
      setFitZoom(Math.max(0.05, Math.min((el.clientWidth - pad) / doc.width, (el.clientHeight - pad) / doc.height, 2)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [doc.width, doc.height])

  const updateLayer = useCallback(
    (id: string, fn: (l: Layer) => Layer, key?: string) =>
      commit((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? fn(l) : l)) }), key),
    [commit],
  )

  const updateText = useCallback(
    async (id: string, patch: Partial<TextLayer>, key?: string) => {
      const cur = doc.layers.find((l) => l.id === id)
      if (!cur || cur.type !== 'text') return
      const family = patch.fontFamily ?? cur.fontFamily
      const weight = nearestWeight(family, patch.fontWeight ?? cur.fontWeight) as TextLayer['fontWeight']
      await ensureFont(family, weight, patch.italic ?? cur.italic)
      const metric = METRIC_KEYS.some((k) => k in patch)
      updateLayer(
        id,
        (l) => {
          if (l.type !== 'text') return l
          const next: TextLayer = { ...l, ...patch, fontWeight: weight }
          if (l.raster) return metric ? toLive(next) : next
          return metric ? relayout(l, next) : next
        },
        key,
      )
    },
    [doc.layers, updateLayer],
  )

  const updateBg = useCallback(
    (fn: (b: Background) => Background, key?: string) => commit((d) => ({ ...d, background: fn(d.background) }), key),
    [commit],
  )

  const addLayer = useCallback(
    (l: Layer) => {
      commit((d) => ({ ...d, layers: [...d.layers, l] }))
      setSelectedId(l.id)
    },
    [commit],
  )

  const deleteLayer = useCallback(
    (id: string) => {
      commit((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id) }))
      setSelectedId(null)
      setHoveredId(null)
    },
    [commit],
  )

  const duplicateLayer = useCallback(
    (id: string) => {
      const src = doc.layers.find((l) => l.id === id)
      if (!src) return
      const copy = { ...src, id: uid(), name: `${src.name} copy`, x: src.x + 24, y: src.y + 24, locked: false } as Layer
      commit((d) => {
        const i = d.layers.findIndex((l) => l.id === id)
        const layers = [...d.layers]
        layers.splice(i + 1, 0, copy)
        return { ...d, layers }
      })
      setSelectedId(copy.id)
    },
    [commit, doc.layers],
  )

  const moveLayer = useCallback(
    (id: string, to: number) =>
      commit((d) => {
        const from = d.layers.findIndex((l) => l.id === id)
        if (from < 0) return d
        const target = Math.max(0, Math.min(d.layers.length - 1, to))
        if (from === target) return d
        const layers = [...d.layers]
        const [item] = layers.splice(from, 1)
        layers.splice(target, 0, item)
        return { ...d, layers }
      }),
    [commit],
  )

  const arrange = useCallback(
    (id: string, a: Arrange) => {
      const i = doc.layers.findIndex((l) => l.id === id)
      const to = a === 'front' ? doc.layers.length - 1 : a === 'back' ? 0 : a === 'forward' ? i + 1 : i - 1
      moveLayer(id, to)
    },
    [doc.layers, moveLayer],
  )

  const focusText = useCallback((id: string) => {
    setSelectedId(id)
    setTimeout(() => {
      textRef.current?.focus()
      textRef.current?.select()
    }, 30)
  }, [])

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault()
        if (e.shiftKey) h.redo()
        else h.undo()
        return
      }
      if (mod && e.key.toLowerCase() === 'y' && !typing) {
        e.preventDefault()
        h.redo()
        return
      }
      if (typing) return
      if (e.key === 'Escape') setSelectedId(null)
      if (!selected) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteLayer(selected.id)
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        duplicateLayer(selected.id)
      } else if (e.key.startsWith('Arrow') && !selected.locked) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        updateLayer(selected.id, (l) => ({ ...l, x: l.x + dx, y: l.y + dy }), 'nudge-' + selected.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected, h, deleteLayer, duplicateLayer, updateLayer])

  const exportAs = async (type: 'png' | 'jpg' | 'json') => {
    setExportOpen(false)
    const base = doc.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'design'
    if (type === 'json') {
      const blob = new Blob([JSON.stringify({ app: 'strata', version: 1, doc }, null, 0)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      downloadURL(url, `${base}.strata.json`)
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      return
    }
    const stage = stageRef.current
    const overlay = overlayRef.current
    if (!stage) return
    setExporting(true)
    try {
      overlay?.visible(false)
      const target = Math.min(doc.exportScale, 8000 / Math.max(doc.width, doc.height))
      const url = stage.toDataURL({ pixelRatio: target / zoom, mimeType: 'image/png' })
      overlay?.visible(true)
      stage.batchDraw()
      if (type === 'png') {
        downloadURL(url, `${base}.png`)
      } else {
        const img = await getImage(url)
        const c = document.createElement('canvas')
        c.width = img.naturalWidth
        c.height = img.naturalHeight
        const ctx = c.getContext('2d')!
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, c.width, c.height)
        ctx.drawImage(img, 0, 0)
        downloadURL(c.toDataURL('image/jpeg', 0.93), `${base}.jpg`)
      }
      notify('Export complete')
    } catch (err) {
      console.error(err)
      overlay?.visible(true)
      notify('Export failed. Try a smaller design.')
    } finally {
      setExporting(false)
    }
  }

  const counts = useMemo(() => {
    const c = { text: 0, graphic: 0, logo: 0, photo: 0, shape: 0, upload: 0 }
    for (const l of doc.layers) {
      if (l.type === 'text') c.text++
      else if (l.type === 'shape') c.shape++
      else c[l.kind]++
    }
    return c
  }, [doc.layers])

  const zoomTo = (z: number) => setZoomMode(Math.max(0.05, Math.min(4, Math.round(z * 100) / 100)))

  return (
    <div className="flex h-screen flex-col bg-zinc-100 text-zinc-900">
      {/* top bar */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-3">
        <button type="button" onClick={onExit} className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-zinc-50" title="Back to start">
          <Logo />
        </button>
        <div className="h-5 w-px bg-zinc-200" />
        <input
          value={doc.name}
          onChange={(e) => commit((d) => ({ ...d, name: e.target.value }), 'name')}
          className="h-8 w-56 min-w-0 rounded-md border border-transparent px-2 text-[13px] font-medium text-zinc-800 outline-none hover:border-zinc-200 focus:border-violet-400"
          aria-label="Design name"
        />
        <div className="ml-auto flex items-center gap-1">
          <IconBtn label="Undo (Ctrl+Z)" onClick={h.undo} disabled={!h.canUndo}>
            <Undo2 className="h-4 w-4" />
          </IconBtn>
          <IconBtn label="Redo (Ctrl+Shift+Z)" onClick={h.redo} disabled={!h.canRedo}>
            <Redo2 className="h-4 w-4" />
          </IconBtn>
          <div className="mx-2 h-5 w-px bg-zinc-200" />
          <IconBtn label="Zoom out" onClick={() => zoomTo(zoom / 1.2)}>
            <Minus className="h-4 w-4" />
          </IconBtn>
          <button
            type="button"
            onClick={() => setZoomMode('fit')}
            className="h-8 w-14 rounded-md text-[12px] tabular-nums text-zinc-700 hover:bg-zinc-100"
            title="Fit to screen"
          >
            {Math.round(zoom * 100)}%
          </button>
          <IconBtn label="Zoom in" onClick={() => zoomTo(zoom * 1.2)}>
            <Plus className="h-4 w-4" />
          </IconBtn>
          <IconBtn label="Fit to screen" onClick={() => setZoomMode('fit')} active={zoomMode === 'fit'}>
            <Maximize className="h-4 w-4" />
          </IconBtn>
          <div className="mx-2 h-5 w-px bg-zinc-200" />
          {hasSource && (
            <button
              type="button"
              onPointerDown={() => setCompare(true)}
              onPointerUp={() => setCompare(false)}
              onPointerLeave={() => setCompare(false)}
              className={`inline-flex h-9 select-none items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors ${
                compare ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
              }`}
              title="Hold to compare with the original"
            >
              <ScanEye className="h-4 w-4" />
              Hold to compare
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              disabled={exporting}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-zinc-900 px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
              aria-expanded={exportOpen}
            >
              <Download className="h-4 w-4" />
              {exporting ? 'Exporting...' : 'Export'}
              <ChevronDown className="h-3.5 w-3.5 opacity-60" />
            </button>
            {exportOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setExportOpen(false)} />
                <div className="absolute right-0 top-11 z-40 w-64 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl shadow-zinc-900/10">
                  {[
                    { t: 'png' as const, title: 'PNG', desc: `Lossless · ${Math.round(doc.width * Math.min(doc.exportScale, 8000 / Math.max(doc.width, doc.height)))} px wide` },
                    { t: 'jpg' as const, title: 'JPG', desc: 'Smaller file · white backdrop' },
                    { t: 'json' as const, title: 'Editable template', desc: 'Re-open later in Strata' },
                  ].map((o) => (
                    <button
                      key={o.t}
                      type="button"
                      onClick={() => exportAs(o.t)}
                      className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-zinc-50"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-zinc-100 text-zinc-600">
                        {o.t === 'json' ? <FileJson className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
                      </span>
                      <span>
                        <span className="block text-[13px] font-medium text-zinc-900">{o.title}</span>
                        <span className="block text-[11px] text-zinc-500">{o.desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* rail */}
        <nav className="flex w-[68px] shrink-0 flex-col items-center gap-1 border-r border-zinc-200 bg-white py-3" aria-label="Panels">
          {(
            [
              ['layers', Layers, 'Layers'],
              ['add', SquarePlus, 'Add'],
              ['background', ImageIcon, 'Backdrop'],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-pressed={tab === id}
              className={`flex w-14 flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-medium transition-colors ${
                tab === id ? 'bg-violet-50 text-violet-700' : 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              {label}
            </button>
          ))}
          <div className="flex-1" />
          <button
            type="button"
            onClick={onExit}
            className="flex w-14 flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-medium text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800"
          >
            <FilePlus2 className="h-[18px] w-[18px]" />
            New
          </button>
        </nav>

        {/* left panel */}
        <aside className="w-[272px] shrink-0 overflow-y-auto border-r border-zinc-200 bg-white">
          {tab === 'layers' && (
            <LayersPanel
              layers={doc.layers}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onHover={setHoveredId}
              onUpdate={(id, fn) => updateLayer(id, fn)}
              onMove={moveLayer}
            />
          )}
          {tab === 'add' && <AddPanel doc={doc} onAdd={addLayer} notify={notify} />}
          {tab === 'background' && <BackgroundPanel bg={doc.background} palette={palette} hasSource={hasSource} onChange={updateBg} notify={notify} />}
        </aside>

        {/* canvas */}
        <main
          ref={mainRef}
          className="canvas-grid relative min-w-0 flex-1 overflow-auto"
          onWheel={(e) => {
            if (!(e.ctrlKey || e.metaKey)) return
            zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))
          }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedId(null)
          }}
        >
          <div className="flex min-h-full min-w-full items-center justify-center p-12" onMouseDown={(e) => e.target === e.currentTarget && setSelectedId(null)}>
            <div className={`shadow-[0_1px_2px_rgba(0,0,0,0.06),0_12px_40px_-12px_rgba(24,24,27,0.25)] ${doc.background.mode === 'transparent' ? 'checker' : 'bg-white'}`}>
              <CanvasStage
                doc={doc}
                zoom={zoom}
                selectedId={selectedId}
                hoveredId={hoveredId}
                compare={compare}
                stageRef={stageRef}
                overlayRef={overlayRef}
                onSelect={setSelectedId}
                onChange={(id, fn) => updateLayer(id, fn)}
                onTextEdit={focusText}
              />
            </div>
          </div>
          {compare && (
            <div className="pointer-events-none fixed left-1/2 top-20 z-20 -translate-x-1/2 rounded-full bg-zinc-900 px-3 py-1.5 text-[12px] font-medium text-white shadow-lg">
              Original image
            </div>
          )}
        </main>

        {/* inspector */}
        <aside className="w-[288px] shrink-0 overflow-y-auto border-l border-zinc-200 bg-white">
          {selected ? (
            <Inspector
              key={selected.id}
              layer={selected}
              palette={palette}
              update={(fn, key) => updateLayer(selected.id, fn, key)}
              updateText={(patch, key) => updateText(selected.id, patch, key)}
              onDelete={() => deleteLayer(selected.id)}
              onDuplicate={() => duplicateLayer(selected.id)}
              onArrange={(a) => arrange(selected.id, a)}
              textRef={textRef}
              notify={notify}
            />
          ) : (
            <DocSummary counts={counts} hasSource={hasSource} doc={doc} />
          )}
        </aside>
      </div>

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-zinc-900 px-4 py-2 text-[13px] font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  )
}

function DocSummary({ counts, hasSource, doc }: { counts: Record<string, number>; hasSource: boolean; doc: Doc }) {
  const rows = [
    ['Text blocks', counts.text],
    ['Graphics & shapes', counts.graphic + counts.shape],
    ['Logos', counts.logo],
    ['Photos', counts.photo],
    ['Uploads', counts.upload],
  ].filter(([, n]) => (n as number) > 0)
  return (
    <div className="p-4">
      <h2 className="text-[13px] font-semibold text-zinc-900">{hasSource ? 'Magic Layers' : 'Design'}</h2>
      <p className="mt-1 text-[12px] leading-relaxed text-zinc-500">
        {hasSource
          ? 'Your image has been separated into editable layers. Select anything on the canvas to edit it.'
          : 'Select an element on the canvas to edit it, or add new ones from the Add tab.'}
      </p>
      <dl className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
        {rows.map(([k, v]) => (
          <div key={k as string} className="flex items-center justify-between px-3 py-2.5 text-[12px]">
            <dt className="text-zinc-500">{k}</dt>
            <dd className="font-medium tabular-nums text-zinc-900">{v}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between px-3 py-2.5 text-[12px]">
          <dt className="text-zinc-500">Canvas</dt>
          <dd className="font-medium tabular-nums text-zinc-900">
            {Math.round(doc.width * doc.exportScale)} × {Math.round(doc.height * doc.exportScale)}
          </dd>
        </div>
      </dl>
      <h3 className="mb-2 mt-6 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Shortcuts</h3>
      <ul className="space-y-1.5 text-[12px] text-zinc-600">
        {[
          ['Undo / Redo', 'Ctrl Z / Ctrl ⇧ Z'],
          ['Duplicate', 'Ctrl D'],
          ['Delete', 'Del'],
          ['Nudge', 'Arrows (⇧ ×10)'],
          ['Edit text', 'Double-click'],
          ['Zoom', 'Ctrl + scroll'],
        ].map(([a, b]) => (
          <li key={a} className="flex justify-between">
            <span>{a}</span>
            <kbd className="rounded border border-zinc-200 bg-zinc-50 px-1.5 font-sans text-[11px] text-zinc-500">{b}</kbd>
          </li>
        ))}
      </ul>
    </div>
  )
}
