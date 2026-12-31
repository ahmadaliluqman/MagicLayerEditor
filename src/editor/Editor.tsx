import type Konva from 'konva'
import {
  ArrowLeft,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Download,
  FileJson,
  FileText,
  Image as ImageIcon,
  Info,
  Layers,
  LayoutTemplate,
  Maximize,
  Minus,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  ScanEye,
  Shapes,
  SlidersHorizontal,
  Trash2,
  Type,
  Undo2,
  Upload,
  Wand2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Logo from '../components/Logo'
import { analyzeImage, grabFromPhoto, reextractLayerFromOriginal } from '../lib/analyze'
import { ensureFont, nearestWeight } from '../lib/fonts'
import { exportPagesToPdf } from '../lib/pdf'
import { getProject, listProjects, saveProject, type SavedProjectMeta } from '../lib/projects'
import { STUDIO_TEMPLATES } from '../lib/sample'
import { effectiveDir, measureText, relayout, toLive } from '../lib/text'
import {
  DEFAULT_ADJUST,
  ensureDocPages,
  switchDocPage,
  uid,
  type Background,
  type Doc,
  type DocPage,
  type ImageLayer,
  type Layer,
  type TextLayer,
} from '../lib/types'
import { removeFlatBackground, upscaleCanvas } from '../lib/vision'
import AddPanel from './AddPanel'
import AiPanel from './AiPanel'
import type { AlignKind } from './AlignBar'
import BackgroundPanel from './BackgroundPanel'
import CanvasStage from './CanvasStage'
import ContextToolbar from './ContextToolbar'
import ElementsPanel from './ElementsPanel'
import { downloadURL, extractPalette, getImage, readFileAsDataURL } from './imaging'
import Inspector, { type Arrange } from './Inspector'
import LayersPanel from './LayersPanel'
import MagicExpandModal from './MagicExpandModal'
import MagicSwitchModal from './MagicSwitchModal'
import MaskEditor, { type BrushTool, type RefineResult, type Trimmed } from './MaskEditor'
import MultiInspector from './MultiInspector'
import { IconBtn } from './ui'
import { useHistory } from './useHistory'

type Tab = 'ai' | 'templates' | 'elements' | 'text' | 'uploads' | 'layers' | 'background'

const RELAYOUT_KEYS = ['text', 'fontFamily', 'fontWeight', 'italic', 'fontSize', 'letterSpacing', 'lineHeight', 'underline', 'align', 'uppercase', 'dir', 'curve']
const LIVE_KEYS = [...RELAYOUT_KEYS, 'strokeWidth', 'stroke', 'fillMode', 'gradient']

const CANVAS_PRESETS = [
  { label: 'Instagram Post (1:1)', w: 1080, h: 1080 },
  { label: 'Poster / Portrait (4:5)', w: 1080, h: 1350 },
  { label: 'Story / Reel (9:16)', w: 1080, h: 1920 },
  { label: 'YouTube / Wide (16:9)', w: 1280, h: 720 },
  { label: 'Presentation HD (16:9)', w: 1920, h: 1080 },
  { label: 'A4 Flyer (Print)', w: 1240, h: 1754 },
]

export default function Editor({ initial, onExit }: { initial: Doc; onExit: () => void }) {
  const h = useHistory(ensureDocPages(initial))
  const doc = h.present
  const { commit } = h
  const normalizedPagesDoc = useMemo(() => ensureDocPages(doc), [doc])
  const pages = normalizedPagesDoc.pages!
  const activePageIndex = normalizedPagesDoc.activePageIndex ?? 0
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>(initial.layers.some((l) => l.detected) ? 'layers' : 'elements')
  const [compare, setCompare] = useState(false)
  const [zoomMode, setZoomMode] = useState<'fit' | number>('fit')
  const [fitZoom, setFitZoom] = useState(0.5)
  const [toast, setToast] = useState<string | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [resizeOpen, setResizeOpen] = useState(false)
  const [customW, setCustomW] = useState(String(initial.width))
  const [customH, setCustomH] = useState(String(initial.height))
  const [exporting, setExporting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(initial.updatedAt ?? null)
  const [savedProjects, setSavedProjects] = useState<SavedProjectMeta[]>([])
  const [palette, setPalette] = useState<string[]>([])
  const [refineId, setRefineId] = useState<string | null>(null)
  const [refineTool, setRefineTool] = useState<BrushTool>('erase')
  const [expandId, setExpandId] = useState<string | null>(null)
  const [switchOpen, setSwitchOpen] = useState(false)
  const [leftWidth, setLeftWidth] = useState(276)
  const [leftCollapsed, setLeftCollapsed] = useState(false)
  const [rightWidth, setRightWidth] = useState(292)
  const [docSummaryOpen, setDocSummaryOpen] = useState(false)
  const [resizingSide, setResizingSide] = useState<'left' | 'right' | null>(null)
  const clipboard = useRef<Layer[]>([])
  const mainRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const overlayRef = useRef<Konva.Layer>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const hasSource = doc.layers.some((l) => l.detected) || doc.background.mode === 'clean' || !!doc.background.originalSrc

  const zoom = zoomMode === 'fit' ? fitZoom : zoomMode
  const selectedLayers = useMemo(() => doc.layers.filter((l) => selectedIds.includes(l.id)), [doc.layers, selectedIds])
  const selected = selectedLayers.length === 1 ? selectedLayers[0] : null
  const refineLayer = doc.layers.find((l) => l.id === refineId) ?? null
  const expandLayer = useMemo(() => {
    const l = doc.layers.find((x) => x.id === expandId)
    return l && l.type === 'image' ? l : null
  }, [doc.layers, expandId])
  const showRightPanel = Boolean(selected || selectedLayers.length > 1 || docSummaryOpen)

  const notify = useCallback((m: string) => setToast(m), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(t)
  }, [toast])

  const startResize = useCallback(
    (side: 'left' | 'right', e: React.PointerEvent) => {
      e.preventDefault()
      const startX = e.clientX
      const startW = side === 'left' ? (leftCollapsed ? 0 : leftWidth) : rightWidth
      setResizingSide(side)
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX
        if (side === 'left') {
          const next = startW + dx
          if (next < 145) {
            setLeftCollapsed(true)
          } else {
            setLeftCollapsed(false)
            setLeftWidth(Math.max(210, Math.min(440, next)))
          }
        } else {
          const next = startW - dx
          setRightWidth(Math.max(240, Math.min(440, next)))
        }
      }

      const onUp = () => {
        setResizingSide(null)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [leftCollapsed, leftWidth, rightWidth],
  )

  useEffect(() => {
    setCustomW(String(Math.round(doc.width)))
    setCustomH(String(Math.round(doc.height)))
  }, [doc.width, doc.height])

  useEffect(() => {
    if (tab === 'templates') {
      listProjects().then(setSavedProjects).catch(() => {})
    }
  }, [tab])

  useEffect(() => {
    let alive = true
    const src = doc.background.originalSrc || doc.background.image
    if (!src) {
      setPalette(['#ffffff', '#18181b', '#146ef5', '#0ea5e9', '#f97316', '#10b981', '#0f172a', '#fbbf24'])
      return
    }
    extractPalette(src)
      .then((p) => alive && setPalette(['#ffffff', '#18181b', ...p.filter((c) => c !== '#ffffff' && c !== '#000000')].slice(0, 10)))
      .catch(() => alive && setPalette(['#ffffff', '#18181b', '#146ef5', '#0ea5e9', '#f97316', '#10b981']))
    return () => {
      alive = false
    }
  }, [doc.background.originalSrc, doc.background.image])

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

  /* ------------------------------------------------------------ updates */

  const updateLayer = useCallback(
    (id: string, fn: (l: Layer) => Layer, key?: string) => commit((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? fn(l) : l)) }), key),
    [commit],
  )
  const updateMany = useCallback(
    (ids: string[], fn: (l: Layer) => Layer, key?: string) => commit((d) => ({ ...d, layers: d.layers.map((l) => (ids.includes(l.id) ? fn(l) : l)) }), key),
    [commit],
  )

  const updateText = useCallback(
    async (id: string, patch: Partial<TextLayer>, key?: string) => {
      const cur = doc.layers.find((l) => l.id === id)
      if (!cur || cur.type !== 'text') return
      const family = patch.fontFamily ?? cur.fontFamily
      const weight = nearestWeight(family, patch.fontWeight ?? cur.fontWeight) as TextLayer['fontWeight']
      await ensureFont(family, weight, patch.italic ?? cur.italic)
      updateLayer(
        id,
        (l) => {
          if (l.type !== 'text') return l
          const nextDir = patch.dir ?? l.dir
          const next: TextLayer = {
            ...l,
            ...patch,
            fontWeight: weight,
            dir: nextDir,
            letterSpacing: effectiveDir({ dir: nextDir, text: patch.text ?? l.text }) === 'rtl' ? 0 : (patch.letterSpacing ?? l.letterSpacing),
          }
          if (l.raster) return LIVE_KEYS.some((k) => k in patch) ? toLive(next) : next
          return RELAYOUT_KEYS.some((k) => k in patch) ? relayout(l, next) : next
        },
        key,
      )
    },
    [doc.layers, updateLayer],
  )

  const updateBg = useCallback((fn: (b: Background) => Background, key?: string) => commit((d) => ({ ...d, background: fn(d.background) }), key), [commit])

  /* ---------------------------------------------------------- selection */

  const select = useCallback((id: string | null, additive: boolean) => {
    if (!id) {
      if (!additive) setSelectedIds([])
      return
    }
    setSelectedIds((cur) => (additive ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : [id]))
  }, [])

  /* ------------------------------------------------------------ actions */

  const addLayer = useCallback(
    (l: Layer) => {
      commit((d) => ({ ...d, layers: [...d.layers, l] }))
      setSelectedIds([l.id])
    },
    [commit],
  )

  const deleteLayers = useCallback(
    (ids: string[]) => {
      if (!ids.length) return
      commit((d) => ({ ...d, layers: d.layers.filter((l) => !ids.includes(l.id)) }))
      setSelectedIds([])
      setHoveredId(null)
    },
    [commit],
  )

  const insertCopies = useCallback(
    (sources: Layer[], offset: number) => {
      if (!sources.length) return
      const copies = sources.map((s) => ({ ...s, id: uid(), name: `${s.name} copy`, x: s.x + offset, y: s.y + offset, locked: false }) as Layer)
      commit((d) => ({ ...d, layers: [...d.layers, ...copies] }))
      setSelectedIds(copies.map((c) => c.id))
    },
    [commit],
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
      moveLayer(id, a === 'front' ? doc.layers.length - 1 : a === 'back' ? 0 : a === 'forward' ? i + 1 : i - 1)
    },
    [doc.layers, moveLayer],
  )

  const align = useCallback(
    (k: AlignKind) => {
      const sel = selectedLayers.filter((l) => !l.locked)
      if (!sel.length) return
      const b =
        sel.length === 1
          ? { x: 0, y: 0, w: doc.width, h: doc.height }
          : (() => {
              const x0 = Math.min(...sel.map((l) => l.x))
              const y0 = Math.min(...sel.map((l) => l.y))
              const x1 = Math.max(...sel.map((l) => l.x + l.width))
              const y1 = Math.max(...sel.map((l) => l.y + l.height))
              return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
            })()
      updateMany(
        sel.map((l) => l.id),
        (l) => {
          if (k === 'left') return { ...l, x: b.x }
          if (k === 'hcenter') return { ...l, x: b.x + b.w / 2 - l.width / 2 }
          if (k === 'right') return { ...l, x: b.x + b.w - l.width }
          if (k === 'top') return { ...l, y: b.y }
          if (k === 'vcenter') return { ...l, y: b.y + b.h / 2 - l.height / 2 }
          return { ...l, y: b.y + b.h - l.height }
        },
      )
    },
    [selectedLayers, doc.width, doc.height, updateMany],
  )

  const distribute = useCallback(
    (axis: 'h' | 'v') => {
      const sel = selectedLayers.filter((l) => !l.locked)
      if (sel.length < 3) return
      const c = (l: Layer) => (axis === 'h' ? l.x + l.width / 2 : l.y + l.height / 2)
      const sorted = [...sel].sort((a, b) => c(a) - c(b))
      const first = c(sorted[0])
      const step = (c(sorted[sorted.length - 1]) - first) / (sorted.length - 1)
      const target = new Map(sorted.map((l, i) => [l.id, first + step * i]))
      updateMany(
        sel.map((l) => l.id),
        (l) => (axis === 'h' ? { ...l, x: target.get(l.id)! - l.width / 2 } : { ...l, y: target.get(l.id)! - l.height / 2 }),
      )
    },
    [selectedLayers, updateMany],
  )

  const rasterize = useCallback(
    (ids: string[]) => {
      const stage = stageRef.current
      if (!stage) return null
      const nodes = ids.map((id) => stage.findOne('#' + id)).filter((n): n is Konva.Node => !!n && n.visible())
      if (!nodes.length) return null
      const layer = nodes[0].getLayer()
      if (!layer) return null
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const n of nodes) {
        const r = n.getClientRect({ relativeTo: layer })
        x0 = Math.min(x0, r.x)
        y0 = Math.min(y0, r.y)
        x1 = Math.max(x1, r.x + r.width)
        y1 = Math.max(y1, r.y + r.height)
      }
      x0 = Math.floor(x0)
      y0 = Math.floor(y0)
      x1 = Math.ceil(x1)
      y1 = Math.ceil(y1)
      const hidden = layer.getChildren().filter((ch) => !ids.includes(ch.id()) && ch.visible())
      hidden.forEach((ch) => ch.visible(false))
      try {
        const canvas = layer.toCanvas({ x: x0 * zoom, y: y0 * zoom, width: (x1 - x0) * zoom, height: (y1 - y0) * zoom, pixelRatio: 1 / zoom })
        return { src: canvas.toDataURL('image/png'), box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } }
      } finally {
        hidden.forEach((ch) => ch.visible(true))
        layer.batchDraw()
      }
    },
    [zoom],
  )

  const mergeSelection = useCallback(() => {
    const ids = doc.layers.filter((l) => selectedIds.includes(l.id) && l.visible).map((l) => l.id)
    if (ids.length < 2) return notify('Select two or more visible layers to merge')
    const r = rasterize(ids)
    if (!r) return
    const top = Math.max(...ids.map((id) => doc.layers.findIndex((l) => l.id === id)))
    const merged: ImageLayer = {
      id: uid(),
      type: 'image',
      kind: 'graphic',
      name: 'Merged layer',
      x: r.box.x,
      y: r.box.y,
      width: r.box.w,
      height: r.box.h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      src: r.src,
      pristineSrc: r.src,
      flipX: false,
      adjust: { ...DEFAULT_ADJUST },
    }
    commit((d) => {
      const pos = d.layers.slice(0, top).filter((l) => !ids.includes(l.id)).length
      const layers = d.layers.filter((l) => !ids.includes(l.id))
      layers.splice(pos, 0, merged)
      return { ...d, layers }
    })
    setSelectedIds([merged.id])
    notify(`Merged ${ids.length} layers`)
  }, [doc.layers, selectedIds, rasterize, commit, notify])

  const mergeTextSelection = useCallback(() => {
    const texts = doc.layers.filter((l): l is TextLayer => selectedIds.includes(l.id) && l.type === 'text')
    if (texts.length < 2) return
    const sorted = [...texts].sort((a, b) => a.y - b.y || a.x - b.x)
    const primary = sorted[0]
    const combinedText = sorted.map((t) => t.text).join('\n')
    const x0 = Math.min(...sorted.map((t) => t.x))
    const y0 = Math.min(...sorted.map((t) => t.y))
    const mergedBase: TextLayer = {
      ...primary,
      id: uid(),
      name: sorted[0].text.split('\n')[0].slice(0, 28) || 'Combined text',
      text: combinedText,
      x: x0,
      y: y0,
      raster: null,
    }
    const m = measureText(mergedBase)
    const merged: TextLayer = { ...mergedBase, width: m.width, height: m.height }
    const ids = new Set(texts.map((t) => t.id))
    commit((d) => {
      const firstIdx = d.layers.findIndex((l) => ids.has(l.id))
      const rest = d.layers.filter((l) => !ids.has(l.id))
      rest.splice(Math.max(0, firstIdx), 0, merged)
      return { ...d, layers: rest }
    })
    setSelectedIds([merged.id])
    notify(`Merged ${texts.length} text blocks into one editable layer`)
  }, [doc.layers, selectedIds, commit, notify])

  const splitTextLines = useCallback(
    (id: string) => {
      const l = doc.layers.find((x) => x.id === id)
      if (!l || l.type !== 'text' || !l.text.includes('\n')) return
      const lines = l.text.split(/\r?\n/).filter((line) => line.trim().length > 0)
      if (lines.length < 2) return
      const lh = l.fontSize * l.lineHeight
      const created: TextLayer[] = lines.map((line, i) => {
        const base: TextLayer = {
          ...l,
          id: uid(),
          name: line.slice(0, 28),
          text: line,
          y: l.y + i * lh,
          raster: null,
        }
        const m = measureText(base)
        return { ...base, width: m.width, height: m.height }
      })
      commit((d) => {
        const idx = d.layers.findIndex((x) => x.id === id)
        const next = [...d.layers]
        next.splice(idx, 1, ...created)
        return { ...d, layers: next }
      })
      setSelectedIds(created.map((c) => c.id))
      notify(`Split into ${created.length} text layers`)
    },
    [doc.layers, commit, notify],
  )

  const toGraphic = useCallback(
    (id: string) => {
      const l = doc.layers.find((x) => x.id === id)
      if (!l || l.type !== 'text') return
      const keepRaster = !!l.raster && (!l.originalFill || l.fill.toLowerCase() === l.originalFill.toLowerCase())
      const r = keepRaster ? null : rasterize([id])
      if (!keepRaster && !r) return
      const img: ImageLayer = {
        id: uid(),
        type: 'image',
        kind: 'graphic',
        name: `${l.name} (graphic)`,
        x: r ? r.box.x : l.x,
        y: r ? r.box.y : l.y,
        width: r ? r.box.w : l.width,
        height: r ? r.box.h : l.height,
        rotation: r ? 0 : l.rotation,
        opacity: r ? 1 : l.opacity,
        visible: true,
        locked: false,
        detected: l.detected,
        originBox: r ? undefined : l.originBox,
        shadow: r ? undefined : l.shadow,
        blend: r ? undefined : l.blend,
        src: r ? r.src : l.raster!,
        pristineSrc: r ? r.src : undefined,
        flipX: false,
        adjust: { ...DEFAULT_ADJUST },
      }
      commit((d) => ({ ...d, layers: d.layers.map((x) => (x.id === id ? img : x)) }))
      setSelectedIds([img.id])
      notify('Converted to a graphic layer')
    },
    [doc.layers, rasterize, commit, notify],
  )

  const openRefine = useCallback(
    (id: string, tool: BrushTool = 'erase') => {
      const l = doc.layers.find((x) => x.id === id)
      if (!l) return
      if (l.type === 'image' && l.crop && (l.crop.t || l.crop.r || l.crop.b || l.crop.l)) return notify('Reset the crop before refining this layer')
      if (l.type === 'text' && !l.raster) return notify('Refine works on original-pixel text. Use “Is a graphic” first.')
      if (l.type !== 'image' && l.type !== 'text') return
      setRefineTool(tool)
      setRefineId(id)
    },
    [doc.layers, notify],
  )

  const applyRefine = useCallback(
    (res: RefineResult) => {
      const l = refineLayer
      setRefineId(null)
      if (!l || (l.type !== 'image' && l.type !== 'text')) return
      const sx = l.width / res.natW
      const sy = l.height / res.natH
      const th = (l.rotation * Math.PI) / 180
      const place = (t: Trimmed) => {
        const dx = t.x * sx
        const dy = t.y * sy
        return { x: l.x + dx * Math.cos(th) - dy * Math.sin(th), y: l.y + dx * Math.sin(th) + dy * Math.cos(th), width: t.w * sx, height: t.h * sy }
      }
      const origin = (t: Trimmed) => {
        const ob = l.originBox
        if (!ob) return undefined
        const kx = ob.w / res.natW
        const ky = ob.h / res.natH
        return { x: ob.x + t.x * kx, y: ob.y + t.y * ky, w: t.w * kx, h: t.h * ky }
      }
      const main = res.main
      let updated: Layer | null = null
      if (main) {
        const geo = res.trimmed ? { ...place(main), originBox: origin(main) } : {}
        updated = l.type === 'image' ? ({ ...l, src: main.src, ...geo } as Layer) : ({ ...l, raster: main.src, ...geo } as Layer)
      }
      const piece: ImageLayer | null = res.split
        ? {
            id: uid(),
            type: 'image',
            kind: 'graphic',
            name: `${l.name} (split)`,
            ...place(res.split),
            rotation: l.rotation,
            opacity: l.opacity,
            visible: true,
            locked: false,
            detected: l.detected,
            originBox: origin(res.split),
            src: res.split.src,
            pristineSrc: l.originBox ? undefined : res.split.src,
            flipX: false,
            adjust: l.type === 'image' ? { ...l.adjust } : { ...DEFAULT_ADJUST },
          }
        : null
      commit((d) => {
        const layers: Layer[] = []
        for (const x of d.layers) {
          if (x.id !== l.id) {
            layers.push(x)
            continue
          }
          if (updated) layers.push(updated)
          if (piece) layers.push(piece)
        }
        return { ...d, layers }
      })
      setSelectedIds(piece ? [piece.id] : updated ? [updated.id] : [])
      if (piece) notify('Split into a new layer')
    },
    [refineLayer, commit, notify],
  )

  const focusText = useCallback((id: string) => {
    setSelectedIds([id])
    setTimeout(() => {
      textRef.current?.focus()
      textRef.current?.select()
    }, 30)
  }, [])

  const reextractLayer = useCallback(
    async (l: ImageLayer) => {
      if (!l.originBox || !doc.background.originalSrc) return notify('No original region linked to this layer')
      try {
        const src = await reextractLayerFromOriginal(doc.background.originalSrc, l.originBox, l.kind, l.kind !== 'photo')
        updateLayer(l.id, (cur) => (cur.type === 'image' ? { ...cur, src } : cur))
        notify('Restored intact cutout from original photo')
      } catch {
        notify('Could not re-extract region')
      }
    },
    [doc.background.originalSrc, updateLayer, notify],
  )

  const handleCutout = useCallback(
    async (l: ImageLayer) => {
      const img = await getImage(l.src)
      const c = removeFlatBackground(img, img.naturalWidth, img.naturalHeight)
      updateLayer(l.id, (cur) => (cur.type === 'image' ? { ...cur, src: c.toDataURL('image/png') } : cur))
      notify('Background removed')
    },
    [updateLayer, notify],
  )

  const handleUpscale = useCallback(
    async (l: ImageLayer, factor: 2 | 4) => {
      const img = await getImage(l.src)
      const c = upscaleCanvas(img, img.naturalWidth, img.naturalHeight, factor)
      const src = c.toDataURL('image/png')
      updateLayer(l.id, (cur) => (cur.type === 'image' ? { ...cur, src, pristineSrc: cur.pristineSrc ?? src } : cur))
      notify(`Upscaled ${factor}× (${c.width} × ${c.height} px)`)
    },
    [updateLayer, notify],
  )

  const handleSmartCrop = useCallback(
    async (l: ImageLayer, ratio: string) => {
      try {
        const [rw, rh] = ratio.split(':').map(Number)
        const targetAspect = rw / rh
        const res = await fetch('/api/ai/smart-crop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: l.src, targetRatio: ratio }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || `Focal crop failed (${res.status})`)
        const boxRaw = Array.isArray(data.focalBox) ? data.focalBox : data.subjectBox
        const focalBox = Array.isArray(boxRaw) && boxRaw.length === 4 ? boxRaw : [150, 150, 850, 850]
        const cx = (Number(focalBox[1]) + Number(focalBox[3])) / 2000 || 0.5
        const cy = (Number(focalBox[0]) + Number(focalBox[2])) / 2000 || 0.5
        const img = await getImage(l.src)
        const ir = img.naturalWidth / img.naturalHeight
        let left = 0, right = 0, top = 0, bottom = 0
        if (ir > targetAspect) {
          const keepW = targetAspect / ir
          const x0 = Math.max(0, Math.min(1 - keepW, cx - keepW / 2))
          left = x0
          right = Math.max(0, 1 - (x0 + keepW))
        } else {
          const keepH = ir / targetAspect
          const y0 = Math.max(0, Math.min(1 - keepH, cy - keepH / 2))
          top = y0
          bottom = Math.max(0, 1 - (y0 + keepH))
        }
        updateLayer(l.id, (cur) => {
          if (cur.type !== 'image') return cur
          const c0 = cur.crop ?? { t: 0, r: 0, b: 0, l: 0 }
          const fullW = cur.width / (1 - c0.l - c0.r)
          const fullH = cur.height / (1 - c0.t - c0.b)
          const fullX = cur.x - c0.l * fullW
          const fullY = cur.y - c0.t * fullH
          return {
            ...cur,
            crop: { t: top, r: right, b: bottom, l: left },
            x: fullX + left * fullW,
            y: fullY + top * fullH,
            width: fullW * (1 - left - right),
            height: fullH * (1 - top - bottom),
          }
        })
        notify(`Focal cropped to ${ratio}`)
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Focal crop failed')
      }
    },
    [updateLayer, notify],
  )

  const handleGrabPhoto = useCallback(
    async (l: ImageLayer, mode: 'subject' | 'text') => {
      try {
        notify(mode === 'text' ? 'Grabbing editable text from photo...' : 'Separating main subject from photo...')
        const { layers: grabbed, updatedBackgroundSrc } = await grabFromPhoto(l, mode)
        if (!grabbed.length) {
          return notify(mode === 'text' ? 'No crisp printed text detected on that photo' : 'No distinct foreground subject found to grab')
        }
        commit((d) => {
          const idx = d.layers.findIndex((x) => x.id === l.id)
          const updated = updatedBackgroundSrc
            ? d.layers.map((x) => (x.id === l.id && x.type === 'image' ? { ...x, src: updatedBackgroundSrc } : x))
            : [...d.layers]
          updated.splice(idx >= 0 ? idx + 1 : updated.length, 0, ...grabbed)
          return { ...d, layers: updated }
        })
        setSelectedIds(grabbed.map((g) => g.id))
        notify(`Grabbed ${grabbed.length} editable ${mode === 'text' ? 'text' : 'subject'} layer${grabbed.length > 1 ? 's' : ''}`)
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Magic Grab failed')
      }
    },
    [commit, notify],
  )

  /* -------------------------------------------------------------- pages */

  const selectPage = useCallback(
    (idx: number) => {
      setSelectedIds([])
      setHoveredId(null)
      commit((d) => switchDocPage(d, idx), 'page-switch')
    },
    [commit],
  )

  const addBlankPage = useCallback(() => {
    setSelectedIds([])
    commit((d) => {
      const norm = ensureDocPages(d)
      const list = norm.pages!
      const newPage: DocPage = {
        id: uid(),
        name: `Page ${list.length + 1}`,
        width: d.width,
        height: d.height,
        exportScale: d.exportScale,
        layers: [],
        background: {
          mode: 'color',
          color: '#ffffff',
          gradient: { from: '#146ef5', to: '#6d28d9', angle: 135 },
          image: null,
          cleanSrc: '',
          originalSrc: '',
        },
      }
      const nextPages = [...list, newPage]
      return switchDocPage({ ...norm, pages: nextPages }, nextPages.length - 1)
    })
    notify('Added new page')
  }, [commit, notify])

  const duplicateActivePage = useCallback(() => {
    setSelectedIds([])
    commit((d) => {
      const norm = ensureDocPages(d)
      const list = norm.pages!
      const curIdx = norm.activePageIndex ?? 0
      const cur = list[curIdx]
      const copy: DocPage = {
        ...cur,
        id: uid(),
        name: `${cur.name} copy`,
        layers: cur.layers.map((l) => ({ ...l, id: uid() }) as Layer),
      }
      const nextPages = [...list]
      nextPages.splice(curIdx + 1, 0, copy)
      return switchDocPage({ ...norm, pages: nextPages }, curIdx + 1)
    })
    notify('Duplicated page')
  }, [commit, notify])

  const deletePage = useCallback(
    (idx: number) => {
      if (pages.length <= 1) return notify('Design must keep at least 1 page')
      setSelectedIds([])
      commit((d) => {
        const norm = ensureDocPages(d)
        const nextPages = norm.pages!.filter((_, i) => i !== idx)
        const nextIdx = Math.max(0, Math.min(idx, nextPages.length - 1))
        return switchDocPage({ ...norm, pages: nextPages }, nextIdx)
      })
      notify('Deleted page')
    },
    [pages.length, commit, notify],
  )

  const handleApplyCoraPage = useCallback(
    (page: DocPage, asNewPage: boolean, title: string) => {
      setSelectedIds([])
      commit((d) => {
        const norm = ensureDocPages(d)
        const list = [...norm.pages!]
        const curIdx = norm.activePageIndex ?? 0
        if (asNewPage) {
          list.push(page)
          return switchDocPage({ ...norm, name: d.name === 'Untitled design' ? title : d.name, pages: list }, list.length - 1)
        }
        list[curIdx] = { ...page, id: list[curIdx].id, name: list[curIdx].name }
        return switchDocPage({ ...norm, name: d.name === 'Untitled design' ? title : d.name, pages: list }, curIdx)
      })
    },
    [commit],
  )

  const handleSaveProject = useCallback(async () => {
    setSaving(true)
    try {
      let thumb = ''
      const stage = stageRef.current
      const overlay = overlayRef.current
      if (stage) {
        overlay?.visible(false)
        thumb = stage.toDataURL({ pixelRatio: Math.min(0.45, 360 / Math.max(doc.width, doc.height)) / zoom, mimeType: 'image/jpeg', quality: 0.78 })
        overlay?.visible(true)
        stage.batchDraw()
      }
      const saved = await saveProject(doc, thumb)
      commit((d) => ({ ...d, id: saved.id, updatedAt: saved.updatedAt }), 'save-meta')
      setSavedAt(saved.updatedAt)
      notify('Project saved to your Studio Library')
    } catch {
      notify('Could not save project locally')
    } finally {
      setSaving(false)
    }
  }, [doc, zoom, commit, notify])

  const handleRescan = useCallback(
    async (hint?: string) => {
      if (!doc.background.originalSrc) return notify('No source photo to re-scan')
      const nextDoc = await analyzeImage(doc.background.originalSrc, doc.name, () => {}, { hint })
      commit(() => ({ ...nextDoc, id: doc.id, updatedAt: Date.now() }))
      setSelectedIds([])
      notify(nextDoc.aiInsights?.aiUsed ? 'Re-analyzed design layers' : nextDoc.aiInsights?.aiError || 'Re-analyzed in local mode')
    },
    [doc.background.originalSrc, doc.name, doc.id, commit, notify],
  )

  const resizeCanvas = (w: number, h: number) => {
    const nw = Math.max(100, Math.min(6000, Math.round(w)))
    const nh = Math.max(100, Math.min(6000, Math.round(h)))
    commit((d) => ({ ...d, width: nw, height: nh }))
    setResizeOpen(false)
    setZoomMode('fit')
    notify(`Canvas resized to ${nw} × ${nh} px`)
  }

  const addImageFromFile = useCallback(
    async (file: File) => {
      try {
        const src = await readFileAsDataURL(file)
        const img = await getImage(src)
        const max = Math.min(doc.width, doc.height) * 0.5
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
        const w = img.naturalWidth * k
        const hh = img.naturalHeight * k
        addLayer({
          id: uid(),
          type: 'image',
          kind: 'upload',
          name: 'Pasted image',
          src,
          pristineSrc: src,
          x: (doc.width - w) / 2,
          y: (doc.height - hh) / 2,
          width: w,
          height: hh,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          flipX: false,
          adjust: { ...DEFAULT_ADJUST },
        })
      } catch {
        notify('That image could not be pasted')
      }
    },
    [doc.width, doc.height, addLayer, notify],
  )

  /* ----------------------------------------------------------- keyboard */

  useEffect(() => {
    const isTyping = (t: EventTarget | null) => {
      const el = t as HTMLElement | null
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
    }
    const onKey = (e: KeyboardEvent) => {
      if (refineId) return
      const typing = isTyping(e.target)
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()
      if (mod && key === 's') {
        e.preventDefault()
        handleSaveProject()
        return
      }
      if (mod && key === 'z' && !typing) {
        e.preventDefault()
        if (e.shiftKey) h.redo()
        else h.undo()
        return
      }
      if (mod && key === 'y' && !typing) {
        e.preventDefault()
        h.redo()
        return
      }
      if (typing) return
      if (mod && key === 'a') {
        e.preventDefault()
        setSelectedIds(doc.layers.filter((l) => l.visible && !l.locked).map((l) => l.id))
        return
      }
      if (e.key === 'Escape') setSelectedIds([])
      if (!selectedLayers.length) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteLayers(selectedLayers.map((l) => l.id))
      } else if (mod && key === 'd') {
        e.preventDefault()
        insertCopies(selectedLayers, 24)
      } else if (mod && key === 'c') {
        clipboard.current = selectedLayers.map((l) => ({ ...l }))
        notify(`Copied ${selectedLayers.length} layer${selectedLayers.length > 1 ? 's' : ''}`)
      } else if (mod && key === 'x') {
        clipboard.current = selectedLayers.map((l) => ({ ...l }))
        deleteLayers(selectedLayers.map((l) => l.id))
      } else if (mod && key === 'e') {
        e.preventDefault()
        mergeSelection()
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        const ids = selectedLayers.filter((l) => !l.locked).map((l) => l.id)
        updateMany(ids, (l) => ({ ...l, x: l.x + dx, y: l.y + dy }), 'nudge-' + ids.join())
      }
    }
    const onPaste = (e: ClipboardEvent) => {
      if (refineId || isTyping(e.target)) return
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      if (file) {
        e.preventDefault()
        addImageFromFile(file)
      } else if (clipboard.current.length) {
        e.preventDefault()
        insertCopies(clipboard.current, 24)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('paste', onPaste)
    }
  }, [refineId, selectedLayers, doc.layers, h, deleteLayers, insertCopies, mergeSelection, updateMany, notify, addImageFromFile, handleSaveProject])

  /* ------------------------------------------------------------- export */

  const exportAs = async (type: 'png' | 'png2x' | 'jpg' | 'pdf' | 'json') => {
    setExportOpen(false)
    const base = doc.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'design'
    if (type === 'json') {
      const payload = ensureDocPages(doc)
      const blob = new Blob([JSON.stringify({ app: 'strata', version: 3, doc: payload })], { type: 'application/json' })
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
      if (type === 'pdf') {
        const origIdx = activePageIndex
        await exportPagesToPdf(base, pages, async (pageIdx) => {
          commit((d) => switchDocPage(d, pageIdx), 'pdf-export-step')
          const pg = pages[pageIdx]
          await Promise.all(
            pg.layers
              .filter((l): l is ImageLayer => l.type === 'image')
              .map((l) => getImage(l.src).catch(() => null)),
          )
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 85))))
          overlay?.visible(false)
          const el = mainRef.current
          const pgZoom =
            zoomMode === 'fit' && el
              ? Math.max(0.05, Math.min((el.clientWidth - 96) / pg.width, (el.clientHeight - 96) / pg.height, 2))
              : zoom
          const url = stage.toDataURL({
            pixelRatio: Math.min(2, pg.exportScale || 1) / pgZoom,
            mimeType: 'image/jpeg',
            quality: 0.92,
          })
          overlay?.visible(true)
          return url
        })
        commit((d) => switchDocPage(d, origIdx), 'pdf-export-restore')
        stage.batchDraw()
        notify(`Exported ${pages.length}-page PDF`)
        return
      }

      overlay?.visible(false)
      const mult = type === 'png2x' ? 2 : 1
      const target = Math.min(doc.exportScale * mult, 8000 / Math.max(doc.width, doc.height))
      const url = stage.toDataURL({ pixelRatio: target / zoom, mimeType: 'image/png' })
      overlay?.visible(true)
      stage.batchDraw()
      if (type === 'png' || type === 'png2x') downloadURL(url, `${base}${type === 'png2x' ? '@2x' : ''}.png`)
      else {
        const img = await getImage(url)
        const c = document.createElement('canvas')
        c.width = img.naturalWidth
        c.height = img.naturalHeight
        const ctx = c.getContext('2d')!
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, c.width, c.height)
        ctx.drawImage(img, 0, 0)
        downloadURL(c.toDataURL('image/jpeg', 0.95), `${base}.jpg`)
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
    const c: Record<string, number> = { text: 0, graphic: 0, logo: 0, photo: 0, shape: 0, upload: 0, icon: 0, video: 0 }
    for (const l of doc.layers) {
      if (l.type === 'text') c.text++
      else if (l.type === 'shape') c.shape++
      else if (l.type === 'video') c.video++
      else c[l.kind] = (c[l.kind] ?? 0) + 1
    }
    return c
  }, [doc.layers])

  const zoomTo = (z: number) => setZoomMode(Math.max(0.05, Math.min(4, Math.round(z * 100) / 100)))

  const navItems: {
    id: Tab
    Icon: typeof Layers
    label: string
    activeCls: string
    iconCls: string
  }[] = [
    { id: 'layers', Icon: Layers, label: 'Layers', activeCls: 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/80', iconCls: 'group-hover:text-indigo-600' },
    { id: 'elements', Icon: Shapes, label: 'Elements', activeCls: 'bg-teal-50 text-teal-600 ring-1 ring-teal-200/80', iconCls: 'group-hover:text-teal-600' },
    { id: 'text', Icon: Type, label: 'Text', activeCls: 'bg-blue-50 text-[#146ef5] ring-1 ring-blue-200/80', iconCls: 'group-hover:text-[#146ef5]' },
    { id: 'uploads', Icon: Upload, label: 'Uploads', activeCls: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/80', iconCls: 'group-hover:text-amber-600' },
    { id: 'background', Icon: ImageIcon, label: 'Backdrop', activeCls: 'bg-sky-50 text-sky-600 ring-1 ring-sky-200/80', iconCls: 'group-hover:text-sky-600' },
    { id: 'ai', Icon: Wand2, label: 'Smart Tools', activeCls: 'bg-violet-50 text-violet-600 ring-1 ring-violet-200/80', iconCls: 'group-hover:text-violet-600' },
    { id: 'templates', Icon: LayoutTemplate, label: 'Templates', activeCls: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/80', iconCls: 'group-hover:text-emerald-600' },
  ]

  return (
    <div className="flex h-screen flex-col bg-[#F1F3F6] text-slate-900">
      <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-slate-200 bg-white px-3">
        <button type="button" onClick={onExit} className="flex items-center gap-2 rounded-lg px-2 py-1 text-slate-700 hover:bg-slate-100" title="Back to Studio Hub">
          <ArrowLeft className="h-4 w-4 text-slate-500" />
          <Logo />
        </button>
        <div className="h-5 w-px bg-slate-200" />
        <input
          value={doc.name}
          onChange={(e) => commit((d) => ({ ...d, name: e.target.value }), 'name')}
          className="h-8 w-44 min-w-0 rounded-md border border-transparent px-2 text-[13px] font-semibold text-slate-800 outline-none hover:border-slate-200 focus:border-[#146ef5] sm:w-56"
          aria-label="Design name"
        />
        <div className="flex items-center gap-0.5">
          <IconBtn label="Undo (Ctrl+Z)" onClick={h.undo} disabled={!h.canUndo}>
            <Undo2 className="h-4 w-4" />
          </IconBtn>
          <IconBtn label="Redo (Ctrl+Shift+Z)" onClick={h.redo} disabled={!h.canRedo}>
            <Redo2 className="h-4 w-4" />
          </IconBtn>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSwitchOpen(true)}
            className="hidden h-8 items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-[12px] font-medium text-zinc-700 hover:border-violet-200 hover:bg-violet-50/40 md:inline-flex whitespace-nowrap"
            title="Magic Switch: resize format & translate"
          >
            <RefreshCw className="h-3.5 w-3.5 text-violet-600" />
            Magic Switch
          </button>

          <div className="relative hidden md:block">
            <button
              type="button"
              onClick={() => setResizeOpen((v) => !v)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-[12px] font-medium text-zinc-700 hover:border-indigo-200 hover:bg-indigo-50/40 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-500" />
              Resize
            </button>
            {resizeOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setResizeOpen(false)} />
                <div className="absolute left-0 top-10 z-40 w-64 rounded-xl border border-zinc-200 bg-white p-3 shadow-xl">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Canvas Presets</div>
                  <div className="space-y-1">
                    {CANVAS_PRESETS.map((pr) => (
                      <button
                        key={pr.label}
                        type="button"
                        onClick={() => resizeCanvas(pr.w, pr.h)}
                        className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[12px] text-zinc-800 hover:bg-blue-50 hover:text-[#146ef5]"
                      >
                        <span>{pr.label}</span>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {pr.w}×{pr.h}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 border-t border-zinc-100 pt-2.5">
                    <div className="mb-1.5 text-[11px] font-semibold text-zinc-600">Custom (px)</div>
                    <div className="flex items-center gap-1.5">
                      <input
                        value={customW}
                        onChange={(e) => setCustomW(e.target.value)}
                        className="h-7 w-20 rounded border border-zinc-200 px-2 font-mono text-[12px]"
                        aria-label="Width"
                      />
                      <span className="text-zinc-400">×</span>
                      <input
                        value={customH}
                        onChange={(e) => setCustomH(e.target.value)}
                        className="h-7 w-20 rounded border border-zinc-200 px-2 font-mono text-[12px]"
                        aria-label="Height"
                      />
                      <button
                        type="button"
                        onClick={() => resizeCanvas(Number(customW) || doc.width, Number(customH) || doc.height)}
                        className="h-7 rounded bg-zinc-900 px-2.5 text-[11px] font-medium text-white hover:bg-zinc-800"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          {hasSource && (
            <button
              type="button"
              onPointerDown={() => setCompare(true)}
              onPointerUp={() => setCompare(false)}
              onPointerLeave={() => setCompare(false)}
              className={`hidden h-9 select-none items-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium transition-colors lg:inline-flex ${
                compare ? 'border-violet-400 bg-violet-50 text-violet-700' : 'border-zinc-200 text-zinc-700 hover:border-violet-200 hover:bg-violet-50/40'
              }`}
              title="Hold to compare with original photo"
            >
              <ScanEye className="h-4 w-4 text-violet-600" />
              Compare
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveProject}
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-[12px] font-medium text-zinc-800 transition-colors hover:border-emerald-200 hover:bg-emerald-50/40 disabled:opacity-50"
            title="Save reusable project (Ctrl+S)"
          >
            {savedAt ? <BookmarkCheck className="h-4 w-4 text-emerald-600" /> : <Save className="h-4 w-4 text-emerald-600" />}
            <span className="hidden sm:inline">{saving ? 'Saving...' : 'Save project'}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              disabled={exporting}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#146ef5] to-indigo-600 px-3.5 text-[12px] font-semibold text-white shadow-sm transition-all hover:from-[#0e58cc] hover:to-indigo-700 disabled:opacity-50"
              aria-expanded={exportOpen}
            >
              <Download className="h-4 w-4" />
              {exporting ? 'Exporting...' : 'Export'}
              <ChevronDown className="h-3.5 w-3.5 opacity-75" />
            </button>
            {exportOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setExportOpen(false)} />
                <div className="absolute right-0 top-11 z-40 w-68 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl shadow-zinc-900/10">
                  {[
                    { t: 'pdf' as const, title: `PDF Document (${pages.length} page${pages.length > 1 ? 's' : ''})`, desc: 'Print-ready multi-page PDF file' },
                    { t: 'png' as const, title: 'PNG (Standard)', desc: `Lossless · ${Math.round(doc.width * doc.exportScale)} px wide` },
                    { t: 'png2x' as const, title: 'PNG (2× Ultra Crisp)', desc: `Retina print · up to ${Math.min(8000, Math.round(doc.width * doc.exportScale * 2))} px` },
                    { t: 'jpg' as const, title: 'JPG (95% Quality)', desc: 'Compact shareable image' },
                    { t: 'json' as const, title: 'Strata Project (.json)', desc: 'Reusable layered file' },
                  ].map((o) => (
                    <button key={o.t} type="button" onClick={() => exportAs(o.t)} className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-zinc-50">
                      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-zinc-100 text-zinc-600">
                        {o.t === 'json' ? (
                          <FileJson className="h-4 w-4 text-amber-600" />
                        ) : o.t === 'pdf' ? (
                          <FileText className="h-4 w-4 text-rose-600" />
                        ) : (
                          <ImageIcon className="h-4 w-4 text-[#146ef5]" />
                        )}
                      </span>
                      <span>
                        <span className="block text-[12px] font-semibold text-zinc-900">{o.title}</span>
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

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <nav className="flex w-[72px] shrink-0 flex-col items-center gap-1 border-r border-zinc-200 bg-white py-2.5" aria-label="Studio tools">
          {navItems.map(({ id, Icon, label, activeCls, iconCls }) => {
            const active = !leftCollapsed && tab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (tab === id) setLeftCollapsed((c) => !c)
                  else {
                    setTab(id)
                    setLeftCollapsed(false)
                  }
                }}
                aria-pressed={active}
                title={active ? `Collapse ${label}` : `Open ${label}`}
                className={`group flex w-[58px] flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition-all ${
                  active ? activeCls : 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900'
                }`}
              >
                <Icon className={`h-[18px] w-[18px] transition-colors ${active ? '' : iconCls}`} />
                <span className="leading-tight">{label}</span>
              </button>
            )
          })}
        </nav>

        {!leftCollapsed && (
          <aside
            style={{ width: leftWidth }}
            className="shrink-0 overflow-y-auto border-r border-zinc-200 bg-white"
          >
          {tab === 'ai' && (
            <AiPanel
              doc={doc}
              selectedLayer={selected}
              hasSource={hasSource}
              onCommit={commit}
              onAddLayer={addLayer}
              onRescan={handleRescan}
              onOpenSwitch={() => setSwitchOpen(true)}
              onApplyGeneratedPage={handleApplyCoraPage}
              notify={notify}
            />
          )}
          {tab === 'templates' && (
            <div className="p-4">
              <h2 className="text-[13px] font-semibold text-zinc-900">Templates & Saved</h2>
              <p className="mt-0.5 text-[12px] text-zinc-500">Load a starter template or reopen a saved design.</p>
              <div className="mt-4 space-y-2.5">
                {STUDIO_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={async () => {
                      const nextDoc = ensureDocPages(await t.buildDoc())
                      commit(() => nextDoc)
                      setSelectedIds([])
                      setZoomMode('fit')
                      notify(`Loaded "${t.title}"`)
                    }}
                    className="w-full overflow-hidden rounded-xl border border-zinc-200 text-left transition-colors hover:border-[#146ef5]"
                  >
                    {t.imageUrl ? (
                      <img src={t.imageUrl} alt={t.title} referrerPolicy="no-referrer" className="h-24 w-full object-cover" />
                    ) : (
                      <div className="flex h-20 items-center justify-center bg-gradient-to-br from-emerald-900 to-teal-950 font-semibold text-amber-200">
                        اردو ڈیزائن · RTL
                      </div>
                    )}
                    <div className="flex items-center justify-between px-2.5 py-2">
                      <span className="text-[12px] font-semibold text-zinc-900">{t.title}</span>
                      <span className="text-[10px] text-zinc-400">{t.category}</span>
                    </div>
                  </button>
                ))}
              </div>
              {savedProjects.length > 0 && (
                <div className="mt-6 border-t border-zinc-100 pt-4">
                  <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Saved Projects</h3>
                  <div className="space-y-1.5">
                    {savedProjects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={async () => {
                          const loaded = await getProject(p.id)
                          if (loaded) {
                            commit(() => loaded.doc)
                            setSelectedIds([])
                            setZoomMode('fit')
                            notify(`Loaded "${loaded.name}"`)
                          }
                        }}
                        className="w-full rounded-lg border border-zinc-200 px-2.5 py-2 text-left text-[12px] transition-colors hover:border-[#146ef5] hover:bg-blue-50/40"
                      >
                        <div className="truncate font-medium text-zinc-900">{p.name}</div>
                        <div className="text-[10px] text-zinc-400">
                          {p.width}×{p.height} · {p.layerCount} layers
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          {tab === 'elements' && <ElementsPanel doc={doc} onAdd={addLayer} onCommit={commit} onUpdateBg={updateBg} notify={notify} />}
          {tab === 'text' && <AddPanel doc={doc} mode="text" onAdd={addLayer} onCommit={commit} notify={notify} />}
          {tab === 'uploads' && <AddPanel doc={doc} mode="uploads" onAdd={addLayer} notify={notify} />}
          {tab === 'layers' && (
            <LayersPanel layers={doc.layers} selectedIds={selectedIds} onSelect={select} onHover={setHoveredId} onUpdate={(id, fn) => updateLayer(id, fn)} onMove={moveLayer} />
          )}
          {tab === 'background' && <BackgroundPanel bg={doc.background} palette={palette} hasSource={hasSource} onChange={updateBg} notify={notify} />}
        </aside>
        )}

        {/* Left Drawer Drag Splitter & Collapse Handle */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize left panel"
          onPointerDown={(e) => startResize('left', e)}
          className={`group relative z-20 flex w-2 -mx-1 shrink-0 cursor-col-resize items-center justify-center transition-colors ${
            resizingSide === 'left' ? 'bg-[#146ef5]/25' : 'hover:bg-[#146ef5]/15'
          }`}
        >
          <div className={`h-full w-px transition-colors ${resizingSide === 'left' ? 'bg-[#146ef5]' : 'group-hover:bg-[#146ef5]'}`} />
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setLeftCollapsed((c) => !c)}
            title={leftCollapsed ? 'Expand tool panel' : 'Collapse tool panel'}
            aria-label={leftCollapsed ? 'Expand tool panel' : 'Collapse tool panel'}
            className="absolute left-1/2 top-1/2 flex h-11 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-500 opacity-75 shadow-sm transition-all hover:border-[#146ef5] hover:text-[#146ef5] hover:opacity-100 group-hover:opacity-100"
          >
            {leftCollapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronLeft className="h-3 w-3" />}
          </button>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <ContextToolbar
            layer={selected}
            selectedCount={selectedLayers.length}
            onUpdateText={(patch, key) => selected && updateText(selected.id, patch, key)}
            onUpdateLayer={(fn, key) => selected && updateLayer(selected.id, fn, key)}
            onDelete={() => deleteLayers(selectedIds)}
            onDuplicate={() => insertCopies(selectedLayers, 24)}
            onCutout={handleCutout}
            onUpscale={handleUpscale}
            onSmartCrop={handleSmartCrop}
            onReextract={reextractLayer}
            onGrabPhoto={handleGrabPhoto}
            onOpenBrushTool={(tool) => selected && openRefine(selected.id, tool)}
            onOpenExpand={() => selected?.type === 'image' && setExpandId(selected.id)}
            onRefine={() => selected && openRefine(selected.id, 'erase')}
          />

          <main
            ref={mainRef}
            className="canvas-grid relative min-h-0 min-w-0 flex-1 overflow-auto"
            onWheel={(e) => {
              if (!(e.ctrlKey || e.metaKey)) return
              zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))
            }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSelectedIds([])
            }}
          >
            <div className="flex min-h-full min-w-full items-center justify-center p-10" onMouseDown={(e) => e.target === e.currentTarget && setSelectedIds([])}>
              <div className={`shadow-[0_1px_2px_rgba(0,0,0,0.06),0_12px_40px_-12px_rgba(24,24,27,0.25)] ${doc.background.mode === 'transparent' ? 'checker' : 'bg-white'}`}>
                <CanvasStage
                  doc={doc}
                  zoom={zoom}
                  selectedIds={selectedIds}
                  hoveredId={hoveredId}
                  compare={compare}
                  stageRef={stageRef}
                  overlayRef={overlayRef}
                  onSelect={select}
                  onSelectMany={setSelectedIds}
                  onChange={updateLayer}
                  onTextEdit={focusText}
                />
              </div>
            </div>
            {compare && (
              <div className="pointer-events-none fixed left-1/2 top-28 z-20 -translate-x-1/2 rounded-full bg-zinc-900 px-3 py-1.5 text-[12px] font-medium text-white shadow-lg">
                Original image
              </div>
            )}
          </main>

          {/* Multi-page Strip for Presentations, Brochures & Multi-page PDFs */}
          <div className="flex h-10 shrink-0 items-center gap-1.5 overflow-x-auto border-t border-zinc-200 bg-zinc-50/90 px-3">
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Pages</span>
            <div className="flex items-center gap-1">
              {pages.map((pg, idx) => {
                const active = idx === activePageIndex
                return (
                  <div
                    key={pg.id}
                    className={`group flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-[#146ef5] bg-blue-50 text-[#146ef5]'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                    }`}
                  >
                    <button type="button" onClick={() => selectPage(idx)} className="whitespace-nowrap">
                      {idx + 1}. {pg.name}
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deletePage(idx)}
                        title="Delete page"
                        className="rounded p-0.5 text-zinc-400 opacity-70 hover:bg-red-50 hover:text-red-600 hover:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
            <button
              type="button"
              onClick={addBlankPage}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-dashed border-zinc-300 bg-white px-2 text-[11px] font-medium text-zinc-700 hover:border-[#146ef5] hover:text-[#146ef5] whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              Add page
            </button>
            <button
              type="button"
              onClick={duplicateActivePage}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 whitespace-nowrap"
              title="Duplicate current page"
            >
              <CopyPlus className="h-3 w-3" />
              Duplicate
            </button>
          </div>

          <footer className="flex h-9 shrink-0 items-center justify-between border-t border-zinc-200 bg-white px-4 text-[11px] text-zinc-500">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setResizeOpen(true)}
                className="rounded px-1.5 py-0.5 font-mono tabular-nums text-zinc-700 hover:bg-zinc-100"
                title="Resize canvas"
              >
                {Math.round(doc.width)} × {Math.round(doc.height)} px
              </button>
              <span className="text-zinc-300">·</span>
              <span>{doc.layers.length} layers</span>
              {!selected && selectedLayers.length <= 1 && (
                <>
                  <span className="text-zinc-300">·</span>
                  <button
                    type="button"
                    onClick={() => setDocSummaryOpen((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors ${
                      docSummaryOpen ? 'bg-indigo-50 text-indigo-700' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                    }`}
                  >
                    <Info className="h-3 w-3" />
                    {docSummaryOpen ? 'Hide info' : 'Canvas info & shortcuts'}
                  </button>
                </>
              )}
            </div>
            <div className="flex items-center gap-1">
              <IconBtn label="Zoom out" onClick={() => zoomTo(zoom / 1.15)} className="h-7 min-w-7">
                <Minus className="h-3.5 w-3.5" />
              </IconBtn>
              <button type="button" onClick={() => setZoomMode('fit')} className="h-7 w-12 rounded text-[11px] font-medium tabular-nums text-zinc-700 hover:bg-zinc-100">
                {Math.round(zoom * 100)}%
              </button>
              <IconBtn label="Zoom in" onClick={() => zoomTo(zoom * 1.15)} className="h-7 min-w-7">
                <Plus className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn label="Fit to screen" onClick={() => setZoomMode('fit')} active={zoomMode === 'fit'} className="h-7 min-w-7">
                <Maximize className="h-3.5 w-3.5" />
              </IconBtn>
            </div>
          </footer>
        </div>

        {showRightPanel && (
          <>
            {/* Right Inspector Drag Splitter */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize inspector panel"
              onPointerDown={(e) => startResize('right', e)}
              className={`group relative z-20 flex w-2 -mx-1 shrink-0 cursor-col-resize items-center justify-center transition-colors ${
                resizingSide === 'right' ? 'bg-indigo-500/25' : 'hover:bg-indigo-500/15'
              }`}
            >
              <div className={`h-full w-px transition-colors ${resizingSide === 'right' ? 'bg-indigo-500' : 'group-hover:bg-indigo-500'}`} />
              <span className="pointer-events-none h-8 w-1 rounded-full bg-zinc-300 opacity-0 transition-opacity group-hover:opacity-100" />
            </div>

            <aside
              style={{ width: rightWidth }}
              className="shrink-0 overflow-y-auto border-l border-zinc-200 bg-white"
            >
              {selected ? (
                <Inspector
                  key={selected.id}
                  layer={selected}
                  palette={palette}
                  update={(fn, key) => updateLayer(selected.id, fn, key)}
                  updateText={(patch, key) => updateText(selected.id, patch, key)}
                  onDelete={() => deleteLayers([selected.id])}
                  onDuplicate={() => insertCopies([selected], 24)}
                  onArrange={(a) => arrange(selected.id, a)}
                  onAlign={align}
                  onRefine={() => openRefine(selected.id)}
                  onToGraphic={() => toGraphic(selected.id)}
                  onSplitTextLines={() => splitTextLines(selected.id)}
                  onReextract={reextractLayer}
                  textRef={textRef}
                  notify={notify}
                />
              ) : selectedLayers.length > 1 ? (
                <MultiInspector
                  layers={selectedLayers}
                  onAlign={align}
                  onDistribute={distribute}
                  onMerge={mergeSelection}
                  onMergeText={mergeTextSelection}
                  onDuplicate={() => insertCopies(selectedLayers, 24)}
                  onDelete={() => deleteLayers(selectedLayers.map((l) => l.id))}
                  onOpacity={(v) => updateMany(selectedLayers.map((l) => l.id), (l) => ({ ...l, opacity: v }), 'multi-opacity')}
                />
              ) : (
                <DocSummary
                  counts={counts}
                  hasSource={hasSource}
                  doc={doc}
                  onOpenAi={() => {
                    setTab('ai')
                    setLeftCollapsed(false)
                  }}
                  onClose={() => setDocSummaryOpen(false)}
                />
              )}
            </aside>
          </>
        )}
      </div>

      {refineLayer && (refineLayer.type === 'image' || refineLayer.type === 'text') && (
        <MaskEditor
          layer={refineLayer}
          originalSrc={doc.background.originalSrc}
          initialTool={refineTool}
          onApply={applyRefine}
          onClose={() => setRefineId(null)}
        />
      )}

      {expandLayer && (
        <MagicExpandModal
          layer={expandLayer}
          onApply={({ src, dx, dy, width, height }) => {
            updateLayer(expandLayer.id, (cur) =>
              cur.type === 'image'
                ? {
                    ...cur,
                    src,
                    pristineSrc: src,
                    x: cur.x + dx,
                    y: cur.y + dy,
                    width,
                    height,
                    crop: undefined,
                  }
                : cur,
            )
            setExpandId(null)
            notify('Extended photo boundaries cleanly')
          }}
          onClose={() => setExpandId(null)}
        />
      )}

      {switchOpen && (
        <MagicSwitchModal
          doc={doc}
          onApply={(next, duplicateAsPage) => {
            setSwitchOpen(false)
            setSelectedIds([])
            if (duplicateAsPage) {
              commit((d) => {
                const norm = ensureDocPages(d)
                const list = [...norm.pages!]
                const pageCopy: DocPage = {
                  id: uid(),
                  name: `${next.width}×${next.height}`,
                  width: next.width,
                  height: next.height,
                  exportScale: next.exportScale,
                  layers: next.layers,
                  background: next.background,
                }
                list.push(pageCopy)
                return switchDocPage({ ...norm, pages: list }, list.length - 1)
              })
              notify(`Added ${next.width}×${next.height} adaptation as new page`)
            } else {
              commit((d) => {
                const norm = ensureDocPages(d)
                const curIdx = norm.activePageIndex ?? 0
                const list = [...norm.pages!]
                list[curIdx] = {
                  ...list[curIdx],
                  width: next.width,
                  height: next.height,
                  exportScale: next.exportScale,
                  layers: next.layers,
                  background: next.background,
                }
                return switchDocPage({ ...norm, pages: list }, curIdx)
              })
              setZoomMode('fit')
              notify(`Switched design to ${next.width}×${next.height}`)
            }
          }}
          onClose={() => setSwitchOpen(false)}
          notify={notify}
        />
      )}

      {toast && (
        <div role="status" className="fixed bottom-12 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-zinc-900 px-4 py-2 text-[12px] font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  )
}

function DocSummary({
  counts,
  hasSource,
  doc,
  onOpenAi,
  onClose,
}: {
  counts: Record<string, number>
  hasSource: boolean
  doc: Doc
  onOpenAi: () => void
  onClose: () => void
}) {
  const rows = [
    ['Text blocks', counts.text],
    ['Graphics & shapes', counts.graphic + counts.shape],
    ['Logos', counts.logo],
    ['Icons & stickers', counts.icon],
    ['Photos', counts.photo],
    ['Uploads', counts.upload],
    ['Motion & video clips', counts.video],
  ].filter(([, n]) => (n as number) > 0)
  return (
    <div className="p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-zinc-900">{hasSource ? 'Extracted Layers' : 'Design Canvas'}</h2>
        <button
          type="button"
          onClick={onClose}
          title="Hide panel"
          aria-label="Hide panel"
          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="mt-1 text-[12px] leading-relaxed text-zinc-500">
        {hasSource
          ? 'Click any layer to edit Urdu/English text, curve titles, upscale photos, or fix detections.'
          : 'Select an element on the canvas or add shapes, vectors, and graphics from the left rail.'}
      </p>
      {hasSource && !doc.aiInsights?.aiUsed && doc.aiInsights?.aiError && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-900">
          {doc.aiInsights.aiError}
        </div>
      )}
      {hasSource && (
        <button
          type="button"
          onClick={onOpenAi}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-[12px] font-semibold text-violet-700 hover:bg-violet-100"
        >
          <Wand2 className="h-3.5 w-3.5" />
          Open Smart Tools & Auto Arrange
        </button>
      )}
      <dl className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
        {rows.map(([k, v]) => (
          <div key={k as string} className="flex items-center justify-between px-3 py-2.5 text-[12px]">
            <dt className="text-zinc-500">{k}</dt>
            <dd className="font-medium tabular-nums text-zinc-900">{v}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between px-3 py-2.5 text-[12px]">
          <dt className="text-zinc-500">Canvas</dt>
          <dd className="font-mono text-[11px] font-medium tabular-nums text-zinc-900">
            {Math.round(doc.width * doc.exportScale)} × {Math.round(doc.height * doc.exportScale)}
          </dd>
        </div>
      </dl>
      <h3 className="mb-2 mt-6 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Shortcuts</h3>
      <ul className="space-y-1.5 text-[12px] text-zinc-600">
        {[
          ['Save project', 'Ctrl S'],
          ['Undo / Redo', 'Ctrl Z / Ctrl ⇧ Z'],
          ['Duplicate', 'Ctrl D'],
          ['Copy / Paste', 'Ctrl C / V'],
          ['Multi-select', '⇧ Click or drag'],
          ['Merge selection', 'Ctrl E'],
          ['Delete', 'Del'],
          ['Nudge', 'Arrows (⇧ ×10)'],
          ['Zoom', 'Ctrl + scroll'],
        ].map(([a, b]) => (
          <li key={a} className="flex justify-between">
            <span>{a}</span>
            <kbd className="rounded border border-zinc-200 bg-zinc-50 px-1.5 font-mono text-[10px] text-zinc-500">{b}</kbd>
          </li>
        ))}
      </ul>
    </div>
  )
}
