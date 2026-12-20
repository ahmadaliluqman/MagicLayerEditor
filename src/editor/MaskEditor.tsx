import { Brush, Eraser, Eye, EyeOff, Loader2, Scissors, Undo2, Wand2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { colorDist } from '../lib/color'
import type { ImageLayer, TextLayer } from '../lib/types'
import { getImage } from './imaging'
import { Button, Slider } from './ui'

export type Trimmed = { src: string; x: number; y: number; w: number; h: number }
export type RefineResult = { natW: number; natH: number; main: Trimmed | null; split: Trimmed | null; trimmed: boolean }

type Tool = 'erase' | 'restore' | 'split' | 'wand'

type Props = {
  layer: ImageLayer | TextLayer
  originalSrc: string
  onApply: (r: RefineResult) => void
  onClose: () => void
}

const TOOLS: { id: Tool; label: string; icon: typeof Eraser; hint: string }[] = [
  { id: 'erase', label: 'Erase', icon: Eraser, hint: 'Paint to remove pixels that do not belong to this layer.' },
  { id: 'restore', label: 'Restore', icon: Brush, hint: 'Paint to bring back original pixels that were cut off.' },
  { id: 'split', label: 'Split brush', icon: Scissors, hint: 'Paint over a part to move it into its own new layer.' },
  { id: 'wand', label: 'Split wand', icon: Wand2, hint: 'Click a colored region to select it for a new layer.' },
]

/**
 * Manual mask refinement. Works at the layer's native resolution; Restore
 * samples the untouched original so edits always stay faithful to the upload.
 */
export default function MaskEditor({ layer, originalSrc, onApply, onClose }: Props) {
  const src = layer.type === 'image' ? layer.src : layer.raster!
  const displayRef = useRef<HTMLCanvasElement>(null)
  const work = useRef<HTMLCanvasElement | null>(null)
  const split = useRef<HTMLCanvasElement | null>(null)
  const restoreSrc = useRef<HTMLCanvasElement | null>(null)
  const history = useRef<{ work: ImageData; split: ImageData }[]>([])
  const last = useRef<{ x: number; y: number } | null>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const [tool, setTool] = useState<Tool>('erase')
  const [brush, setBrush] = useState(20)
  const [tolerance, setTolerance] = useState(40)
  const [ghost, setGhost] = useState(true)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const [busy, setBusy] = useState(false)
  const canRestore = !!layer.originBox || (layer.type === 'image' && !!layer.pristineSrc)

  useEffect(() => {
    let alive = true
    ;(async () => {
      const img = await getImage(src)
      if (!alive) return
      const w = img.naturalWidth
      const h = img.naturalHeight
      const wc = document.createElement('canvas')
      wc.width = w
      wc.height = h
      wc.getContext('2d')!.drawImage(img, 0, 0)
      work.current = wc
      const sc = document.createElement('canvas')
      sc.width = w
      sc.height = h
      split.current = sc
      if (layer.originBox) {
        const o = await getImage(originalSrc)
        const rc = document.createElement('canvas')
        rc.width = w
        rc.height = h
        const b = layer.originBox
        rc.getContext('2d')!.drawImage(o, b.x, b.y, b.w, b.h, 0, 0, w, h)
        restoreSrc.current = rc
      } else if (layer.type === 'image' && layer.pristineSrc) {
        const o = await getImage(layer.pristineSrc)
        const rc = document.createElement('canvas')
        rc.width = w
        rc.height = h
        rc.getContext('2d')!.drawImage(o, 0, 0, w, h)
        restoreSrc.current = rc
      }
      if (!alive) return
      setBrush(Math.max(4, Math.round(Math.max(w, h) * 0.04)))
      setSize({ w, h })
    })()
    return () => {
      alive = false
    }
  }, [src, originalSrc, layer])

  const redraw = useCallback(() => {
    const d = displayRef.current
    if (!d || !work.current || !split.current) return
    const ctx = d.getContext('2d')!
    ctx.clearRect(0, 0, d.width, d.height)
    if (ghost && restoreSrc.current) {
      ctx.globalAlpha = 0.22
      ctx.drawImage(restoreSrc.current, 0, 0)
      ctx.globalAlpha = 1
    }
    ctx.drawImage(work.current, 0, 0)
    ctx.globalAlpha = 0.5
    ctx.drawImage(split.current, 0, 0)
    ctx.globalAlpha = 1
  }, [ghost])

  useEffect(() => {
    if (size) redraw()
  }, [size, redraw])

  const snapshot = () => {
    if (!work.current || !split.current) return
    const w = work.current.width
    const h = work.current.height
    history.current.push({
      work: work.current.getContext('2d')!.getImageData(0, 0, w, h),
      split: split.current.getContext('2d')!.getImageData(0, 0, w, h),
    })
    if (history.current.length > 20) history.current.shift()
    setCanUndo(true)
  }

  const undo = () => {
    const s = history.current.pop()
    if (!s || !work.current || !split.current) return
    work.current.getContext('2d')!.putImageData(s.work, 0, 0)
    split.current.getContext('2d')!.putImageData(s.split, 0, 0)
    setCanUndo(history.current.length > 0)
    redraw()
  }

  const toLocal = (e: React.PointerEvent) => {
    const d = displayRef.current!
    const r = d.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * d.width, y: ((e.clientY - r.top) / r.height) * d.height }
  }

  const stamp = (x: number, y: number) => {
    const wc = work.current
    const sc = split.current
    if (!wc || !sc) return
    const r = brush / 2
    if (tool === 'erase') {
      const c = wc.getContext('2d')!
      c.save()
      c.globalCompositeOperation = 'destination-out'
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fill()
      c.restore()
      const s = sc.getContext('2d')!
      s.save()
      s.globalCompositeOperation = 'destination-out'
      s.beginPath()
      s.arc(x, y, r, 0, Math.PI * 2)
      s.fill()
      s.restore()
    } else if (tool === 'restore' && restoreSrc.current) {
      const c = wc.getContext('2d')!
      c.save()
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.clip()
      c.clearRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2)
      c.drawImage(restoreSrc.current, 0, 0)
      c.restore()
    } else if (tool === 'split') {
      const s = sc.getContext('2d')!
      s.fillStyle = '#ef4444'
      s.beginPath()
      s.arc(x, y, r, 0, Math.PI * 2)
      s.fill()
    }
  }

  const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dist = Math.hypot(b.x - a.x, b.y - a.y)
    const step = Math.max(1, brush / 5)
    const n = Math.ceil(dist / step)
    for (let i = 1; i <= n; i++) stamp(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)
  }

  const wand = (x: number, y: number) => {
    const wc = work.current
    const sc = split.current
    if (!wc || !sc) return
    const w = wc.width
    const h = wc.height
    const px = Math.floor(x)
    const py = Math.floor(y)
    if (px < 0 || py < 0 || px >= w || py >= h) return
    const d = wc.getContext('2d')!.getImageData(0, 0, w, h).data
    const i0 = (py * w + px) * 4
    if (d[i0 + 3] < 20) return
    const ref = [d[i0], d[i0 + 1], d[i0 + 2]]
    const seen = new Uint8Array(w * h)
    const stack = [py * w + px]
    seen[py * w + px] = 1
    const sctx = sc.getContext('2d')!
    const sd = sctx.getImageData(0, 0, w, h)
    while (stack.length) {
      const i = stack.pop()!
      sd.data[i * 4] = 239
      sd.data[i * 4 + 1] = 68
      sd.data[i * 4 + 2] = 68
      sd.data[i * 4 + 3] = 255
      const cx = i % w
      const cy = (i / w) | 0
      const nb = [cx > 0 ? i - 1 : -1, cx < w - 1 ? i + 1 : -1, cy > 0 ? i - w : -1, cy < h - 1 ? i + w : -1]
      for (const j of nb) {
        if (j < 0 || seen[j]) continue
        seen[j] = 1
        const p = j * 4
        if (d[p + 3] < 20) continue
        if (colorDist(d[p], d[p + 1], d[p + 2], ref[0], ref[1], ref[2]) > tolerance) continue
        stack.push(j)
      }
    }
    sctx.putImageData(sd, 0, 0)
  }

  const onDown = (e: React.PointerEvent) => {
    if (!size) return
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    snapshot()
    const p = toLocal(e)
    if (tool === 'wand') {
      wand(p.x, p.y)
      redraw()
      return
    }
    last.current = p
    stamp(p.x, p.y)
    redraw()
  }
  const onMove = (e: React.PointerEvent) => {
    const d = displayRef.current
    if (d) {
      const r = d.getBoundingClientRect()
      setCursor({ x: e.clientX - r.left, y: e.clientY - r.top })
    }
    if (!last.current) return
    const p = toLocal(e)
    line(last.current, p)
    last.current = p
    redraw()
  }
  const onUp = () => {
    last.current = null
  }

  const trim = (c: HTMLCanvasElement): Trimmed | null => {
    const w = c.width
    const h = c.height
    const d = c.getContext('2d')!.getImageData(0, 0, w, h).data
    let x0 = w, y0 = h, x1 = -1, y1 = -1
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (d[(y * w + x) * 4 + 3] > 2) {
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
    if (x1 < 0) return null
    const out = document.createElement('canvas')
    out.width = x1 - x0 + 1
    out.height = y1 - y0 + 1
    out.getContext('2d')!.drawImage(c, -x0, -y0)
    return { src: out.toDataURL('image/png'), x: x0, y: y0, w: out.width, h: out.height }
  }

  const apply = () => {
    const wc = work.current
    const sc = split.current
    if (!wc || !sc || !size) return
    setBusy(true)
    setTimeout(() => {
      const hasSplit = sc.getContext('2d')!.getImageData(0, 0, size.w, size.h).data.some((v, i) => i % 4 === 3 && v > 0)
      // uploads without an origin keep full size so Restore stays aligned
      const mayTrim = !!layer.originBox
      const full = (c: HTMLCanvasElement): Trimmed => ({ src: c.toDataURL('image/png'), x: 0, y: 0, w: c.width, h: c.height })
      let main: Trimmed | null
      let part: Trimmed | null = null
      if (hasSplit) {
        const piece = document.createElement('canvas')
        piece.width = size.w
        piece.height = size.h
        const pc = piece.getContext('2d')!
        pc.drawImage(wc, 0, 0)
        pc.globalCompositeOperation = 'destination-in'
        pc.drawImage(sc, 0, 0)
        const rest = document.createElement('canvas')
        rest.width = size.w
        rest.height = size.h
        const rc = rest.getContext('2d')!
        rc.drawImage(wc, 0, 0)
        rc.globalCompositeOperation = 'destination-out'
        rc.drawImage(sc, 0, 0)
        part = trim(piece)
        main = mayTrim ? trim(rest) : full(rest)
      } else main = mayTrim ? trim(wc) : full(wc)
      onApply({ natW: size.w, natH: size.h, main, split: part, trimmed: mayTrim })
    }, 20)
  }

  const fit = size ? Math.min(1, 760 / size.w, 500 / size.h) : 1
  const active = TOOLS.find((t) => t.id === tool)!

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-6" role="dialog" aria-modal="true" aria-label="Refine layer">
      <div className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
          <div>
            <h2 className="text-[14px] font-semibold text-zinc-900">Refine “{layer.name}”</h2>
            <p className="text-[12px] text-zinc-500">{active.hint}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="w-60 shrink-0 space-y-5 border-r border-zinc-100 p-4">
            <div className="grid grid-cols-2 gap-1.5">
              {TOOLS.map((t) => {
                const disabled = t.id === 'restore' && !canRestore
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setTool(t.id)}
                    className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-[11px] font-medium transition-colors disabled:opacity-35 ${
                      tool === t.id ? 'border-violet-400 bg-violet-50 text-violet-800' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                    }`}
                  >
                    <t.icon className="h-4 w-4" />
                    {t.label}
                  </button>
                )
              })}
            </div>
            {tool === 'wand' ? (
              <Slider label="Color tolerance" value={tolerance} min={5} max={120} onChange={setTolerance} />
            ) : (
              <Slider label="Brush size" value={brush} min={2} max={Math.max(40, Math.round(Math.max(size?.w ?? 100, size?.h ?? 100) * 0.3))} onChange={setBrush} format={(v) => `${Math.round(v)} px`} />
            )}
            <div className="flex gap-2">
              <Button onClick={undo} disabled={!canUndo} className="flex-1">
                <Undo2 className="h-4 w-4" /> Undo
              </Button>
              {canRestore && (
                <Button onClick={() => setGhost((g) => !g)} className="flex-1">
                  {ghost ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} Ghost
                </Button>
              )}
            </div>
            <p className="text-[11px] leading-relaxed text-zinc-400">
              Red areas become a separate layer when you apply. The faint ghost shows the original pixels you can restore.
            </p>
          </div>
          <div className="checker relative flex min-h-[360px] flex-1 items-center justify-center overflow-hidden p-6">
            {!size && <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />}
            {size && (
              <div className="relative" style={{ width: size.w * fit, height: size.h * fit }}>
                <canvas
                  ref={displayRef}
                  width={size.w}
                  height={size.h}
                  style={{ width: size.w * fit, height: size.h * fit, cursor: tool === 'wand' ? 'crosshair' : 'none', touchAction: 'none' }}
                  className="block outline outline-1 outline-zinc-300"
                  onPointerDown={onDown}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerLeave={() => setCursor(null)}
                />
                {cursor && tool !== 'wand' && (
                  <span
                    className="pointer-events-none absolute rounded-full border border-zinc-900 shadow-[0_0_0_1px_white]"
                    style={{ width: brush * fit, height: brush * fit, left: cursor.x - (brush * fit) / 2, top: cursor.y - (brush * fit) / 2 }}
                  />
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-zinc-100 px-5 py-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={apply} disabled={!size || busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Apply
          </Button>
        </div>
      </div>
    </div>
  )
}
