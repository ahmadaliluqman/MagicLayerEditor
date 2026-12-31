import type { User } from 'firebase/auth'
import type { QueryDocumentSnapshot } from 'firebase/firestore'
import {
  ArrowRight,
  Award,
  Circle,
  Cloud,
  Diamond,
  Heart,
  Hexagon,
  Loader2,
  MessageSquare,
  Minus,
  Search,
  Square,
  Star,
  Triangle,
  UploadCloud,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { isCatalogAdmin, onCatalogAuthChanged, signInCatalogAdmin } from '../firebase'
import {
  fetchCloudCatalogElements,
  getStudioCatalog,
  publishStarterPackToCloud,
  type CatalogCategory,
  type CatalogItem,
  type FrameMaskKind,
} from '../lib/catalog'
import { svgToDataUrl } from '../lib/elements'
import { DEFAULT_ADJUST, uid, type Background, type Doc, type Layer, type ShapeKind } from '../lib/types'
import { getImage } from './imaging'

type Props = {
  doc: Doc
  onAdd: (l: Layer) => void
  onCommit?: (fn: (d: Doc) => Doc) => void
  onUpdateBg: (fn: (b: Background) => Background) => void
  notify: (m: string) => void
}

const CATEGORIES: ('All' | CatalogCategory)[] = ['All', 'Frames', 'Grids', 'Shapes', 'Icons', 'Arrows', 'Stickers', 'Decorative', 'Gradients']

const VECTOR_SHAPES: { kind: ShapeKind; label: string; icon: typeof Square }[] = [
  { kind: 'rect', label: 'Rectangle', icon: Square },
  { kind: 'pill', label: 'Pill', icon: Square },
  { kind: 'ellipse', label: 'Circle', icon: Circle },
  { kind: 'triangle', label: 'Triangle', icon: Triangle },
  { kind: 'star', label: 'Star', icon: Star },
  { kind: 'polygon', label: 'Hexagon', icon: Hexagon },
  { kind: 'diamond', label: 'Diamond', icon: Diamond },
  { kind: 'heart', label: 'Heart', icon: Heart },
  { kind: 'arrow', label: 'Arrow', icon: ArrowRight },
  { kind: 'bubble', label: 'Bubble', icon: MessageSquare },
  { kind: 'badge', label: 'Seal', icon: Award },
  { kind: 'line', label: 'Line', icon: Minus },
]

function placeholderImageDataUrl(label: string, accent = '#93c5fd') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e0f2fe"/><stop offset="100%" stop-color="${accent}"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><path d="M50 310l85-95 72 62 56-56 87 89H50z" fill="#ffffff" fill-opacity="0.72"/><circle cx="132" cy="136" r="32" fill="#ffffff" fill-opacity="0.85"/><text x="200" y="368" text-anchor="middle" font-family="Plus Jakarta Sans,sans-serif" font-size="18" font-weight="600" fill="#1e3a8a">${label}</text></svg>`
  return svgToDataUrl(svg)
}

export default function ElementsPanel({ doc, onAdd, onCommit, onUpdateBg, notify }: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<'All' | CatalogCategory>('All')
  const [sourceTab, setSourceTab] = useState<'studio' | 'cloud'>('studio')
  const [visibleLimit, setVisibleLimit] = useState(48)
  const [cloudItems, setCloudItems] = useState<CatalogItem[]>([])
  const [cloudCursor, setCloudCursor] = useState<QueryDocumentSnapshot | null>(null)
  const [cloudHasMore, setCloudHasMore] = useState(false)
  const [loadingCloud, setLoadingCloud] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [user, setUser] = useState<User | null>(null)

  const studioCatalog = useMemo(() => getStudioCatalog(), [])

  useEffect(() => onCatalogAuthChanged(setUser), [])

  useEffect(() => {
    setVisibleLimit(48)
    if (sourceTab !== 'cloud') return
    let alive = true
    setLoadingCloud(true)
    fetchCloudCatalogElements(category, 24)
      .then((res) => {
        if (!alive) return
        setCloudItems(res.items)
        setCloudCursor(res.nextCursor)
        setCloudHasMore(res.hasMore)
      })
      .catch(() => {
        if (alive) setCloudItems([])
      })
      .finally(() => {
        if (alive) setLoadingCloud(false)
      })
    return () => {
      alive = false
    }
  }, [sourceTab, category])

  const loadMoreCloud = async () => {
    if (!cloudCursor || loadingCloud) return
    setLoadingCloud(true)
    try {
      const res = await fetchCloudCatalogElements(category, 24, cloudCursor)
      setCloudItems((prev) => [...prev, ...res.items])
      setCloudCursor(res.nextCursor)
      setCloudHasMore(res.hasMore)
    } finally {
      setLoadingCloud(false)
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const pool = sourceTab === 'cloud' ? cloudItems : studioCatalog
    return pool.filter((el) => {
      if (category !== 'All' && el.category !== category) return false
      if (!q) return true
      return el.name.toLowerCase().includes(q) || el.category.toLowerCase().includes(q) || el.tags.some((t) => t.includes(q))
    })
  }, [query, category, sourceTab, cloudItems, studioCatalog])

  const shownItems = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit])
  const showShapes =
    sourceTab === 'studio' &&
    (category === 'All' || category === 'Shapes') &&
    (!query.trim() || VECTOR_SHAPES.some((s) => s.label.toLowerCase().includes(query.trim().toLowerCase())))

  const addShape = (shape: ShapeKind, label: string) => {
    const s = Math.round(Math.min(doc.width, doc.height) * 0.28)
    const isLine = shape === 'line'
    const isPill = shape === 'pill'
    const w = isLine ? Math.round(doc.width * 0.42) : isPill ? Math.round(s * 1.35) : s
    const h = isLine ? Math.max(6, Math.round(doc.width * 0.008)) : isPill ? Math.round(s * 0.52) : s
    onAdd({
      id: uid(),
      type: 'shape',
      shape,
      name: label,
      x: (doc.width - w) / 2,
      y: (doc.height - h) / 2,
      width: w,
      height: h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fill: '#146ef5',
      stroke: '#18181b',
      strokeWidth: 0,
      cornerRadius: shape === 'rect' ? Math.round(s * 0.08) : shape === 'pill' ? h / 2 : 0,
    })
  }

  const addCatalogItem = async (el: CatalogItem) => {
    if (el.kind === 'gradient' && el.gradient) {
      onUpdateBg((b) => ({ ...b, mode: 'gradient', gradient: el.gradient! }))
      notify(`Applied ${el.name} backdrop`)
      return
    }

    if (el.kind === 'frame') {
      const size = Math.round(Math.min(doc.width, doc.height) * 0.42)
      const src = placeholderImageDataUrl('Drop / Replace Photo')
      onAdd({
        id: uid(),
        type: 'image',
        kind: 'photo',
        name: el.name,
        src,
        pristineSrc: src,
        frame: (el.frameShape || 'circle') as FrameMaskKind,
        isPlaceholder: true,
        x: (doc.width - size) / 2,
        y: (doc.height - size) / 2,
        width: size,
        height: el.frameShape === 'polaroid' ? Math.round(size * 1.15) : size,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        flipX: false,
        adjust: { ...DEFAULT_ADJUST },
      })
      notify(`Added ${el.name} — select & click Replace to insert your photo`)
      return
    }

    if (el.kind === 'grid' && el.gridCells?.length) {
      const gridW = Math.round(doc.width * 0.84)
      const gridH = Math.round(doc.height * 0.56)
      const gx = (doc.width - gridW) / 2
      const gy = (doc.height - gridH) / 2
      const accents = ['#bfdbfe', '#99f6e4', '#ddd6fe', '#fde68a', '#fbcfe8', '#bae6fd']
      const layers: Layer[] = el.gridCells.map((cell, i) => {
        const src = placeholderImageDataUrl(`Slot ${i + 1}`, accents[i % accents.length])
        return {
          id: uid(),
          type: 'image',
          kind: 'photo',
          name: `Grid Slot ${i + 1}`,
          src,
          pristineSrc: src,
          frame: 'rounded',
          isPlaceholder: true,
          x: Math.round(gx + cell.x * gridW),
          y: Math.round(gy + cell.y * gridH),
          width: Math.max(40, Math.round(cell.w * gridW)),
          height: Math.max(40, Math.round(cell.h * gridH)),
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          flipX: false,
          adjust: { ...DEFAULT_ADJUST },
        }
      })
      if (onCommit) {
        onCommit((d) => ({ ...d, layers: [...d.layers, ...layers] }))
      } else {
        layers.forEach(onAdd)
      }
      notify(`Added ${el.name} (${layers.length} photo frames)`)
      return
    }

    if (!el.svg) return
    try {
      const src = svgToDataUrl(el.svg)
      await getImage(src)
      const size = Math.round(Math.min(doc.width, doc.height) * 0.26)
      onAdd({
        id: uid(),
        type: 'image',
        kind: el.category === 'Icons' ? 'icon' : 'graphic',
        name: el.name,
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
    } catch {
      notify('Could not add element')
    }
  }

  const handlePublishStarterPack = async () => {
    setPublishing(true)
    try {
      if (!isCatalogAdmin(user)) {
        await signInCatalogAdmin()
      }
      const n = await publishStarterPackToCloud(80)
      notify(`Synced ${n} catalog assets to Firestore`)
      if (sourceTab === 'cloud') {
        const res = await fetchCloudCatalogElements(category, 24)
        setCloudItems(res.items)
        setCloudCursor(res.nextCursor)
        setCloudHasMore(res.hasMore)
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cloud sync requires verified admin sign-in')
    } finally {
      setPublishing(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-zinc-100 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-zinc-900">Elements & Frames</h2>
          <span className="font-mono-num text-[10px] font-medium text-zinc-400">
            {sourceTab === 'studio' ? `${studioCatalog.length}+` : `${cloudItems.length} cloud`}
          </span>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setSourceTab('studio')}
            className={`rounded-md py-1 transition-colors ${sourceTab === 'studio' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'}`}
          >
            All Studio ({studioCatalog.length})
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('cloud')}
            className={`inline-flex items-center justify-center gap-1 rounded-md py-1 transition-colors ${
              sourceTab === 'cloud' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'
            }`}
          >
            <Cloud className="h-3 w-3 text-[#146ef5]" />
            Firebase Cloud
          </button>
        </div>

        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search frames, grids, stickers, arrows..."
            className="h-8 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-3 text-[12px] text-zinc-800 outline-none focus:border-teal-500 focus:bg-white"
          />
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                category === cat ? 'bg-teal-600 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {showShapes && (
          <div>
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Vector Shapes</h3>
            <div className="grid grid-cols-4 gap-2">
              {VECTOR_SHAPES.filter((s) => !query.trim() || s.label.toLowerCase().includes(query.trim().toLowerCase())).map((s) => (
                <button
                  key={s.kind}
                  type="button"
                  title={s.label}
                  onClick={() => addShape(s.kind, s.label)}
                  className="flex flex-col items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white py-2.5 text-zinc-700 transition-colors hover:border-teal-300 hover:bg-teal-50/40 hover:text-teal-700"
                >
                  <s.icon className={`h-4 w-4 ${s.kind === 'pill' ? 'scale-x-125' : ''}`} />
                  <span className="text-[10px] font-medium">{s.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {sourceTab === 'cloud' && loadingCloud && cloudItems.length === 0 && (
          <div className="flex items-center justify-center gap-2 py-8 text-[12px] text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin text-[#146ef5]" />
            Loading Firebase catalog...
          </div>
        )}

        {shownItems.length > 0 && (
          <div>
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              {category === 'All' ? 'Frames, Grids, Graphics & Gradients' : category}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {shownItems.map((el) => (
                <button
                  key={el.id}
                  type="button"
                  onClick={() => addCatalogItem(el)}
                  className="group flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white text-left transition-colors hover:border-[#146ef5]"
                >
                  <div className="flex h-20 w-full items-center justify-center bg-zinc-50/70 p-2">
                    {el.kind === 'gradient' && el.gradient ? (
                      <div
                        className="h-full w-full rounded-md"
                        style={{ background: `linear-gradient(${el.gradient.angle}deg, ${el.gradient.from}, ${el.gradient.to})` }}
                      />
                    ) : el.svg ? (
                      <img src={svgToDataUrl(el.svg)} alt={el.name} className="max-h-full max-w-full object-contain transition-transform group-hover:scale-105" />
                    ) : null}
                  </div>
                  <div className="truncate px-2 py-1.5 text-[11px] font-medium text-zinc-700">{el.name}</div>
                </button>
              ))}
            </div>

            {sourceTab === 'studio' && filtered.length > visibleLimit && (
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 48)}
                className="mt-3 w-full rounded-lg border border-zinc-200 bg-zinc-50 py-2 text-[12px] font-medium text-zinc-700 hover:bg-zinc-100"
              >
                Show more ({filtered.length - visibleLimit} remaining)
              </button>
            )}

            {sourceTab === 'cloud' && cloudHasMore && (
              <button
                type="button"
                onClick={loadMoreCloud}
                disabled={loadingCloud}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 py-2 text-[12px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
              >
                {loadingCloud && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Load more from Firebase
              </button>
            )}
          </div>
        )}

        {sourceTab === 'cloud' && !loadingCloud && shownItems.length === 0 && (
          <div className="space-y-3 rounded-xl border border-dashed border-zinc-200 p-4 text-center">
            <p className="text-[12px] text-zinc-600">No published cloud assets found in this category yet.</p>
            <button
              type="button"
              onClick={handlePublishStarterPack}
              disabled={publishing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#146ef5] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#0e58cc] disabled:opacity-50"
            >
              {publishing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
              Sync Starter Catalog Pack
            </button>
          </div>
        )}

        {sourceTab === 'studio' && !showShapes && filtered.length === 0 && (
          <p className="rounded-lg border border-dashed border-zinc-200 p-4 text-center text-[12px] text-zinc-500">
            No matching elements found. Try "frame", "grid", "arrow", "urdu", or "gradient".
          </p>
        )}
      </div>
    </div>
  )
}
