import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUpRight,
  Copy,
  Crop,
  Eraser,
  FlipHorizontal2,
  Italic,
  LayoutGrid,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Scissors,
  Trash2,
  Underline,
} from 'lucide-react'
import { useState } from 'react'
import { FONTS } from '../lib/fonts'
import { effectiveDir } from '../lib/text'
import type { Doc, ImageLayer, Layer, TextLayer } from '../lib/types'
import { IconBtn } from './ui'

type Props = {
  doc: Doc
  layer: Layer | null
  selectedCount: number
  onUpdateText: (patch: Partial<TextLayer>, key?: string) => void
  onUpdateLayer: (fn: (l: Layer) => Layer, key?: string) => void
  onDelete: () => void
  onDuplicate: () => void
  onCutout: (l: ImageLayer) => Promise<void>
  onUpscale: (l: ImageLayer, factor: 2 | 4) => Promise<void>
  onSmartCrop: (l: ImageLayer, ratio: string) => Promise<void>
  onReextract: (l: ImageLayer) => Promise<void>
  onRefine: () => void
  onOpenAiLayout: () => void
  onOpenResize: () => void
}

export default function ContextToolbar({
  doc,
  layer,
  selectedCount,
  onUpdateText,
  onUpdateLayer,
  onDelete,
  onDuplicate,
  onCutout,
  onUpscale,
  onSmartCrop,
  onReextract,
  onRefine,
  onOpenAiLayout,
  onOpenResize,
}: Props) {
  const [busy, setBusy] = useState<string | null>(null)

  if (!layer && selectedCount <= 1) {
    return (
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-zinc-200 bg-white px-4 text-[12px] text-zinc-600">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenResize}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 font-mono text-[11px] font-medium text-zinc-800 hover:bg-zinc-100"
          >
            {Math.round(doc.width)} × {Math.round(doc.height)} px
          </button>
          <span className="hidden text-zinc-400 sm:inline">Backdrop: {doc.background.mode}</span>
        </div>
        <button
          type="button"
          onClick={onOpenAiLayout}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 font-medium text-blue-700 hover:bg-blue-100"
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          Auto Arrange
        </button>
      </div>
    )
  }

  if (!layer) {
    return (
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-zinc-200 bg-white px-4 text-[12px]">
        <span className="font-medium text-zinc-700">{selectedCount} layers selected</span>
        <div className="flex items-center gap-1">
          <IconBtn label="Duplicate" onClick={onDuplicate}>
            <Copy className="h-4 w-4" />
          </IconBtn>
          <IconBtn label="Delete" onClick={onDelete}>
            <Trash2 className="h-4 w-4 text-red-600" />
          </IconBtn>
        </div>
      </div>
    )
  }

  if (layer.type === 'text') {
    const dir = effectiveDir(layer)
    return (
      <div className="flex h-11 shrink-0 items-center gap-1.5 overflow-x-auto border-b border-zinc-200 bg-white px-3">
        <select
          aria-label="Quick font"
          value={layer.fontFamily}
          onChange={(e) => onUpdateText({ fontFamily: e.target.value })}
          className="h-7 max-w-[160px] rounded-md border border-zinc-200 bg-white px-2 text-[12px] font-medium text-zinc-800 outline-none focus:border-[#146ef5]"
        >
          {FONTS.map((f) => (
            <option key={f.family} value={f.family}>
              {f.family}
            </option>
          ))}
        </select>
        <div className="flex items-center rounded-md border border-zinc-200">
          <button
            type="button"
            aria-label="Decrease font size"
            onClick={() => onUpdateText({ fontSize: Math.max(6, Math.round(layer.fontSize - 2)) })}
            className="flex h-7 w-7 items-center justify-center text-zinc-600 hover:bg-zinc-50"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="w-9 text-center text-[12px] font-medium tabular-nums text-zinc-800">{Math.round(layer.fontSize)}</span>
          <button
            type="button"
            aria-label="Increase font size"
            onClick={() => onUpdateText({ fontSize: Math.min(800, Math.round(layer.fontSize + 2)) })}
            className="flex h-7 w-7 items-center justify-center text-zinc-600 hover:bg-zinc-50"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>

        <label className="relative h-7 w-7 shrink-0 cursor-pointer overflow-hidden rounded-md border border-zinc-200" style={{ background: layer.fill }} title="Text color">
          <input
            type="color"
            value={/^#[0-9a-f]{6}$/i.test(layer.fill) ? layer.fill : '#18181b'}
            onChange={(e) => onUpdateText({ fill: e.target.value }, 'fill')}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>

        <div className="mx-0.5 h-4 w-px bg-zinc-200" />
        <IconBtn label="Bold" active={layer.fontWeight >= 700} onClick={() => onUpdateText({ fontWeight: layer.fontWeight >= 700 ? 400 : 700 })}>
          <span className="text-[12px] font-bold">B</span>
        </IconBtn>
        <IconBtn label="Italic" active={layer.italic} onClick={() => onUpdateText({ italic: !layer.italic })}>
          <Italic className="h-3.5 w-3.5" />
        </IconBtn>
        <IconBtn label="Underline" active={layer.underline} onClick={() => onUpdateText({ underline: !layer.underline })}>
          <Underline className="h-3.5 w-3.5" />
        </IconBtn>
        <IconBtn
          label="Cycle alignment"
          onClick={() => onUpdateText({ align: layer.align === 'left' ? 'center' : layer.align === 'center' ? 'right' : 'left' })}
        >
          {layer.align === 'center' ? <AlignCenter className="h-3.5 w-3.5" /> : layer.align === 'right' ? <AlignRight className="h-3.5 w-3.5" /> : <AlignLeft className="h-3.5 w-3.5" />}
        </IconBtn>

        <button
          type="button"
          onClick={() => onUpdateText({ dir: dir === 'rtl' ? 'ltr' : 'rtl', align: dir === 'rtl' ? 'left' : 'right', letterSpacing: 0 })}
          className={`h-7 rounded-md border px-2 text-[11px] font-semibold ${
            dir === 'rtl' ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
          }`}
          title="Toggle Right-to-Left (Urdu/Arabic) direction"
        >
          {dir.toUpperCase()}
        </button>

        <button
          type="button"
          onClick={() => onUpdateText({ curve: (layer.curve ?? 0) === 0 ? 35 : 0 })}
          className={`h-7 rounded-md border px-2 text-[11px] font-medium ${
            (layer.curve ?? 0) !== 0 ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
          }`}
        >
          Curve
        </button>

        <div className="ml-auto flex items-center gap-0.5">
          <IconBtn label="Duplicate" onClick={onDuplicate}>
            <Copy className="h-3.5 w-3.5" />
          </IconBtn>
          <IconBtn label="Delete" onClick={onDelete}>
            <Trash2 className="h-3.5 w-3.5 text-red-600" />
          </IconBtn>
        </div>
      </div>
    )
  }

  if (layer.type === 'image') {
    const run = async (k: string, fn: () => Promise<void>) => {
      setBusy(k)
      try {
        await fn()
      } finally {
        setBusy(null)
      }
    }
    return (
      <div className="flex h-11 shrink-0 items-center gap-1.5 overflow-x-auto border-b border-zinc-200 bg-white px-3">
        <button
          type="button"
          disabled={!!busy}
          onClick={() => run('cutout', () => onCutout(layer))}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
        >
          {busy === 'cutout' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eraser className="h-3.5 w-3.5" />}
          BG Remove
        </button>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => run('up', () => onUpscale(layer, 2))}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
        >
          {busy === 'up' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowUpRight className="h-3.5 w-3.5 text-[#146ef5]" />}
          Upscale 2×
        </button>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => run('crop', () => onSmartCrop(layer, '1:1'))}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
        >
          {busy === 'crop' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crop className="h-3.5 w-3.5" />}
          Focal Crop
        </button>
        <button
          type="button"
          onClick={onRefine}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
        >
          <Scissors className="h-3.5 w-3.5" />
          Mask
        </button>
        {layer.originBox && (
          <button
            type="button"
            disabled={!!busy}
            onClick={() => run('reex', () => onReextract(layer))}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
          >
            {busy === 'reex' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Re-extract
          </button>
        )}
        <IconBtn label="Flip horizontal" active={layer.flipX} onClick={() => onUpdateLayer((l) => (l.type === 'image' ? { ...l, flipX: !l.flipX } : l))}>
          <FlipHorizontal2 className="h-3.5 w-3.5" />
        </IconBtn>
        <div className="ml-auto flex items-center gap-0.5">
          <IconBtn label="Duplicate" onClick={onDuplicate}>
            <Copy className="h-3.5 w-3.5" />
          </IconBtn>
          <IconBtn label="Delete" onClick={onDelete}>
            <Trash2 className="h-3.5 w-3.5 text-red-600" />
          </IconBtn>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-zinc-200 bg-white px-3 text-[12px]">
      <span className="font-medium text-zinc-700">{layer.name}</span>
      <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-md border border-zinc-200" style={{ background: layer.fill }} title="Shape fill">
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(layer.fill) ? layer.fill : '#146ef5'}
          onChange={(e) => onUpdateLayer((l) => (l.type === 'shape' ? { ...l, fill: e.target.value, gradient: null } : l), 'fill')}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
      <div className="ml-auto flex items-center gap-0.5">
        <IconBtn label="Duplicate" onClick={onDuplicate}>
          <Copy className="h-3.5 w-3.5" />
        </IconBtn>
        <IconBtn label="Delete" onClick={onDelete}>
          <Trash2 className="h-3.5 w-3.5 text-red-600" />
        </IconBtn>
      </div>
    </div>
  )
}
