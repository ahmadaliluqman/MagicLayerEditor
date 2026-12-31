import { Expand, Loader2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { expandPhotoEdges } from '../lib/inpaint'
import type { ImageLayer } from '../lib/types'
import { getImage } from './imaging'
import { Button, Slider } from './ui'

type Props = {
  layer: ImageLayer
  onApply: (res: { src: string; dx: number; dy: number; width: number; height: number }) => void
  onClose: () => void
}

export default function MagicExpandModal({ layer, onApply, onClose }: Props) {
  const previewRef = useRef<HTMLCanvasElement>(null)
  const [padTop, setPadTop] = useState(0)
  const [padRight, setPadRight] = useState(18)
  const [padBottom, setPadBottom] = useState(0)
  const [padLeft, setPadLeft] = useState(18)
  const [busy, setBusy] = useState(false)
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    let alive = true
    getImage(layer.src).then((img) => {
      if (!alive) return
      imgRef.current = img
      setImgSize({ w: img.naturalWidth, h: img.naturalHeight })
    })
    return () => {
      alive = false
    }
  }, [layer.src])

  useEffect(() => {
    const img = imgRef.current
    const canvas = previewRef.current
    if (!img || !canvas || !imgSize) return
    const pLeft = Math.round((padLeft / 100) * imgSize.w)
    const pRight = Math.round((padRight / 100) * imgSize.w)
    const pTop = Math.round((padTop / 100) * imgSize.h)
    const pBottom = Math.round((padBottom / 100) * imgSize.h)
    const expanded = expandPhotoEdges(img, { left: pLeft, right: pRight, top: pTop, bottom: pBottom })
    const scale = Math.min(1, 560 / Math.max(expanded.width, expanded.height))
    canvas.width = Math.max(1, Math.round(expanded.width * scale))
    canvas.height = Math.max(1, Math.round(expanded.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(expanded, 0, 0, canvas.width, canvas.height)
  }, [imgSize, padTop, padRight, padBottom, padLeft])

  const applyPreset = (ratioW: number, ratioH: number) => {
    if (!imgSize) return
    const curRatio = imgSize.w / imgSize.h
    const targetRatio = ratioW / ratioH
    if (targetRatio > curRatio) {
      const extraPct = Math.min(80, Math.round(((targetRatio / curRatio - 1) * 100) / 2))
      setPadLeft(extraPct)
      setPadRight(extraPct)
      setPadTop(0)
      setPadBottom(0)
    } else {
      const extraPct = Math.min(80, Math.round(((curRatio / targetRatio - 1) * 100) / 2))
      setPadTop(extraPct)
      setPadBottom(extraPct)
      setPadLeft(0)
      setPadRight(0)
    }
  }

  const applyExpand = () => {
    const img = imgRef.current
    if (!img || !imgSize) return
    setBusy(true)
    setTimeout(() => {
      const pLeft = Math.round((padLeft / 100) * imgSize.w)
      const pRight = Math.round((padRight / 100) * imgSize.w)
      const pTop = Math.round((padTop / 100) * imgSize.h)
      const pBottom = Math.round((padBottom / 100) * imgSize.h)
      const out = expandPhotoEdges(img, { left: pLeft, right: pRight, top: pTop, bottom: pBottom })
      const scaleX = layer.width / imgSize.w
      const scaleY = layer.height / imgSize.h
      onApply({
        src: out.toDataURL('image/png'),
        dx: -pLeft * scaleX,
        dy: -pTop * scaleY,
        width: out.width * scaleX,
        height: out.height * scaleY,
      })
      setBusy(false)
    }, 15)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-6" role="dialog" aria-modal="true" aria-label="Magic Expand">
      <div className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <Expand className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold text-zinc-900">Magic Expand</h2>
              <p className="text-[12px] text-zinc-500">Extend borders seamlessly to reframe cropped edges or match wide layouts.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div className="w-full shrink-0 space-y-5 border-b border-zinc-100 p-4 md:w-64 md:border-b-0 md:border-r">
            <div>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Framing Presets</div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  ['1:1 Square', 1, 1],
                  ['4:5 Portrait', 4, 5],
                  ['16:9 Wide', 16, 9],
                  ['9:16 Story', 9, 16],
                ].map(([label, rw, rh]) => (
                  <button
                    key={String(label)}
                    type="button"
                    onClick={() => applyPreset(Number(rw), Number(rh))}
                    className="rounded-lg border border-zinc-200 px-2 py-1.5 text-[11px] font-medium text-zinc-700 hover:border-sky-300 hover:bg-sky-50"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <Slider label="Expand Top" value={padTop} min={0} max={80} onChange={setPadTop} format={(v) => `+${v}%`} />
              <Slider label="Expand Right" value={padRight} min={0} max={80} onChange={setPadRight} format={(v) => `+${v}%`} />
              <Slider label="Expand Bottom" value={padBottom} min={0} max={80} onChange={setPadBottom} format={(v) => `+${v}%`} />
              <Slider label="Expand Left" value={padLeft} min={0} max={80} onChange={setPadLeft} format={(v) => `+${v}%`} />
            </div>
          </div>

          <div className="checker flex flex-1 items-center justify-center overflow-auto p-6">
            {!imgSize ? <Loader2 className="h-5 w-5 animate-spin text-zinc-400" /> : <canvas ref={previewRef} className="max-h-full max-w-full rounded-lg shadow-md" />}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-zinc-100 px-5 py-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={applyExpand} disabled={!imgSize || busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Apply Expansion
          </Button>
        </div>
      </div>
    </div>
  )
}
