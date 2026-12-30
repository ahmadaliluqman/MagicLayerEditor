import {
  ArrowRight,
  Award,
  Circle,
  Diamond,
  Heart,
  Hexagon,
  MessageSquare,
  Minus,
  Search,
  Square,
  Star,
  Triangle,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { DESIGN_ELEMENTS, ELEMENT_CATEGORIES, svgToDataUrl, type DesignElement, type ElementCategory } from '../lib/elements'
import { DEFAULT_ADJUST, uid, type Background, type Doc, type Layer, type ShapeKind } from '../lib/types'
import { getImage } from './imaging'

type Props = {
  doc: Doc
  onAdd: (l: Layer) => void
  onUpdateBg: (fn: (b: Background) => Background) => void
  notify: (m: string) => void
}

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

export default function ElementsPanel({ doc, onAdd, onUpdateBg, notify }: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<'All' | ElementCategory>('All')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return DESIGN_ELEMENTS.filter((el) => {
      if (category !== 'All' && el.category !== category) return false
      if (!q) return true
      return el.name.toLowerCase().includes(q) || el.category.toLowerCase().includes(q) || el.tags.some((t) => t.includes(q))
    })
  }, [query, category])

  const showShapes = (category === 'All' || category === 'Shapes') && (!query.trim() || VECTOR_SHAPES.some((s) => s.label.toLowerCase().includes(query.trim().toLowerCase())))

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
      fill: '#6d28d9',
      stroke: '#18181b',
      strokeWidth: 0,
      cornerRadius: shape === 'rect' ? Math.round(s * 0.08) : shape === 'pill' ? h / 2 : 0,
    })
  }

  const addDesignElement = async (el: DesignElement) => {
    if (el.kind === 'gradient' && el.gradient) {
      onUpdateBg((b) => ({ ...b, mode: 'gradient', gradient: el.gradient! }))
      notify(`Applied ${el.name} backdrop`)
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

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-zinc-100 p-4">
        <h2 className="text-[13px] font-semibold text-zinc-900">Design Elements</h2>
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search arrows, stickers, frames..."
            className="h-8 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-3 text-[12px] text-zinc-800 outline-none focus:border-violet-400 focus:bg-white"
          />
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1">
          {(['All', ...ELEMENT_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                category === cat ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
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
                  className="flex flex-col items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white py-2.5 text-zinc-700 transition-colors hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
                >
                  <s.icon className={`h-4 w-4 ${s.kind === 'pill' ? 'scale-x-125' : ''}`} />
                  <span className="text-[10px] font-medium">{s.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {filtered.length > 0 && (
          <div>
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              {category === 'All' ? 'Graphics, Stickers & Gradients' : category}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {filtered.map((el) => (
                <button
                  key={el.id}
                  type="button"
                  onClick={() => addDesignElement(el)}
                  className="group flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white text-left transition-colors hover:border-violet-400 hover:shadow-sm"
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
          </div>
        )}

        {!showShapes && filtered.length === 0 && (
          <p className="rounded-lg border border-dashed border-zinc-200 p-4 text-center text-[12px] text-zinc-500">
            No matching elements found. Try searching "arrow", "star", "urdu", or "gradient".
          </p>
        )}
      </div>
    </div>
  )
}
