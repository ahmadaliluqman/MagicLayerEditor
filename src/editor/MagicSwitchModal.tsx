import { Languages, Loader2, RefreshCw, X } from 'lucide-react'
import { useState } from 'react'
import { relayout, toLive } from '../lib/text'
import { uid, type Doc, type Layer, type TextLayer } from '../lib/types'
import { Button } from './ui'

type Props = {
  doc: Doc
  onApply: (next: Doc, duplicateAsPage: boolean) => void
  onClose: () => void
  notify: (m: string) => void
}

const FORMATS = [
  { label: 'Instagram Post (1:1)', w: 1080, h: 1080 },
  { label: 'Poster Portrait (4:5)', w: 1080, h: 1350 },
  { label: 'Story / Reel (9:16)', w: 1080, h: 1920 },
  { label: 'Presentation Slide (16:9)', w: 1920, h: 1080 },
  { label: 'YouTube Cover (16:9)', w: 1280, h: 720 },
  { label: 'A4 Print Flyer', w: 1240, h: 1754 },
]

const LANGUAGES = [
  { value: 'keep', label: 'Keep current language' },
  { value: 'Urdu', label: 'Urdu (اردو RTL)' },
  { value: 'English', label: 'English' },
  { value: 'Arabic', label: 'Arabic (العربية RTL)' },
  { value: 'Hindi', label: 'Hindi (हिन्दी)' },
  { value: 'Spanish', label: 'Spanish (Español)' },
  { value: 'French', label: 'French (Français)' },
  { value: 'Turkish', label: 'Turkish (Türkçe)' },
]

export default function MagicSwitchModal({ doc, onApply, onClose, notify }: Props) {
  const [targetW, setTargetW] = useState(doc.width)
  const [targetH, setTargetH] = useState(doc.height)
  const [targetLang, setTargetLang] = useState('keep')
  const [duplicateAsPage, setDuplicateAsPage] = useState(true)
  const [busy, setBusy] = useState(false)

  const runSwitch = async () => {
    setBusy(true)
    try {
      const sx = targetW / Math.max(1, doc.width)
      const sy = targetH / Math.max(1, doc.height)
      const avgScale = Math.min(sx, sy)

      let aiUpdates: Map<
        string,
        { x: number; y: number; width: number; height: number; fontSize?: number; text?: string; dir?: 'ltr' | 'rtl' }
      > | null = null

      try {
        const res = await fetch('/api/ai/magic-switch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            width: doc.width,
            height: doc.height,
            targetWidth: targetW,
            targetHeight: targetH,
            targetLanguage: targetLang,
            layers: doc.layers.map((l) => ({
              id: l.id,
              type: l.type,
              name: l.name,
              x: Math.round(l.x),
              y: Math.round(l.y),
              width: Math.round(l.width),
              height: Math.round(l.height),
              text: l.type === 'text' ? l.text : undefined,
              fontSize: l.type === 'text' ? l.fontSize : undefined,
            })),
          }),
        })
        if (res.ok) {
          const data = await res.json()
          if (Array.isArray(data.updates) && data.updates.length > 0) {
            aiUpdates = new Map(data.updates.map((u: { id: string; x: number; y: number; width: number; height: number }) => [u.id, u]))
          }
        }
      } catch {
        // Fallback to proportional geometry reflow
      }

      const nextLayers: Layer[] = doc.layers.map((l) => {
        const u = aiUpdates?.get(l.id)
        const baseX = u ? u.x : Math.round(l.x * sx)
        const baseY = u ? u.y : Math.round(l.y * sy)
        const baseW = u ? Math.max(12, u.width) : Math.max(12, Math.round(l.width * (l.type === 'text' ? avgScale : sx)))
        const baseH = u ? Math.max(12, u.height) : Math.max(12, Math.round(l.height * (l.type === 'text' ? avgScale : sy)))

        if (l.type === 'text') {
          const nextDir = u?.dir ?? l.dir
          const nextText = u?.text ?? l.text
          const nextFontFamily =
            targetLang === 'Urdu'
              ? 'Noto Nastaliq Urdu'
              : targetLang === 'Arabic'
                ? 'Cairo'
                : l.fontFamily
          const updated: TextLayer = {
            ...l,
            id: duplicateAsPage ? uid() : l.id,
            x: baseX,
            y: baseY,
            width: baseW,
            height: baseH,
            fontSize: u?.fontSize ? Math.max(8, u.fontSize) : Math.max(8, Math.round(l.fontSize * avgScale * 10) / 10),
            text: nextText,
            dir: nextDir,
            fontFamily: nextFontFamily,
            align: nextDir === 'rtl' ? 'right' : l.align,
            raster: u?.text && u.text !== l.text ? null : l.raster,
          }
          return updated.raster ? (u?.text ? toLive(updated) : updated) : relayout(l, updated)
        }

        return {
          ...l,
          id: duplicateAsPage ? uid() : l.id,
          x: baseX,
          y: baseY,
          width: baseW,
          height: baseH,
        }
      })

      onApply(
        {
          ...doc,
          width: targetW,
          height: targetH,
          layers: nextLayers,
        },
        duplicateAsPage,
      )
      notify(
        targetLang !== 'keep'
          ? `Switched to ${targetW}×${targetH} and translated to ${targetLang}`
          : `Switched design to ${targetW}×${targetH}`,
      )
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-6" role="dialog" aria-modal="true" aria-label="Magic Switch">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <RefreshCw className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold text-zinc-900">Magic Switch · Resize & Translate</h2>
              <p className="text-[12px] text-zinc-500">Adapt layout geometry or translate all text layers in one step.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          <div>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Target Format</div>
            <div className="grid grid-cols-2 gap-2">
              {FORMATS.map((f) => {
                const active = targetW === f.w && targetH === f.h
                return (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() => {
                      setTargetW(f.w)
                      setTargetH(f.h)
                    }}
                    className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                      active ? 'border-[#146ef5] bg-blue-50 text-[#0e58cc]' : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    <div className="text-[12px] font-semibold">{f.label}</div>
                    <div className="font-mono-num text-[10px] opacity-75">
                      {f.w} × {f.h}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <Languages className="h-3.5 w-3.5 text-emerald-600" />
              Translate Copy (Optional)
            </label>
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-[13px] text-zinc-800 outline-none focus:border-[#146ef5]"
            >
              {LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-[12px] text-zinc-700">
            <input
              type="checkbox"
              checked={duplicateAsPage}
              onChange={(e) => setDuplicateAsPage(e.target.checked)}
              className="h-4 w-4 rounded accent-[#146ef5]"
            />
            <span>Add converted version as a new page (keeps original page intact)</span>
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-zinc-100 px-5 py-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={runSwitch} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Switch Format
          </Button>
        </div>
      </div>
    </div>
  )
}
