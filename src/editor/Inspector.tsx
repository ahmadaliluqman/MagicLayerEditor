import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  FlipHorizontal2,
  ImageUp,
  Italic,
  Loader2,
  Lock,
  LockOpen,
  RotateCcw,
  Sparkles,
  Trash2,
  Underline,
} from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { FONTS } from '../lib/fonts'
import { DEFAULT_ADJUST, type ImageLayer, type Layer, type ShapeLayer, type TextLayer } from '../lib/types'
import { removeFlatBackground } from '../lib/vision'
import { getImage, readFileAsDataURL } from './imaging'
import { Button, ColorField, IconBtn, Label, NumberField, Section, Segmented, Slider, Toggle } from './ui'

export type Arrange = 'front' | 'forward' | 'backward' | 'back'

type Props = {
  layer: Layer
  palette: string[]
  update: (fn: (l: Layer) => Layer, key?: string) => void
  updateText: (patch: Partial<TextLayer>, key?: string) => void
  onDelete: () => void
  onDuplicate: () => void
  onArrange: (a: Arrange) => void
  textRef: RefObject<HTMLTextAreaElement | null>
  notify: (msg: string) => void
}

const KIND_LABEL: Record<string, string> = {
  text: 'Text',
  shape: 'Shape',
  graphic: 'Graphic',
  logo: 'Logo',
  photo: 'Photo',
  upload: 'Image',
}

export default function Inspector(p: Props) {
  const { layer } = p
  const kind = layer.type === 'image' ? layer.kind : layer.type
  return (
    <div>
      <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
            {KIND_LABEL[kind]}
            {layer.detected && (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                <Sparkles className="h-2.5 w-2.5" /> Detected
              </span>
            )}
          </div>
          <div className="truncate text-[13px] font-semibold text-zinc-900">{layer.name}</div>
        </div>
        <div className="flex shrink-0">
          <IconBtn label={layer.locked ? 'Unlock' : 'Lock'} onClick={() => p.update((l) => ({ ...l, locked: !l.locked }))} active={layer.locked}>
            {layer.locked ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}
          </IconBtn>
          <IconBtn label="Duplicate (Ctrl+D)" onClick={p.onDuplicate}>
            <Copy className="h-4 w-4" />
          </IconBtn>
          <IconBtn label="Delete (Del)" onClick={p.onDelete}>
            <Trash2 className="h-4 w-4" />
          </IconBtn>
        </div>
      </div>

      {layer.type === 'text' && <TextControls {...p} layer={layer} />}
      {layer.type === 'image' && <ImageControls {...p} layer={layer} />}
      {layer.type === 'shape' && <ShapeControls {...p} layer={layer} />}

      <Section title="Layout">
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="X" value={layer.x} onChange={(v) => p.update((l) => ({ ...l, x: v }))} />
          <NumberField label="Y" value={layer.y} onChange={(v) => p.update((l) => ({ ...l, y: v }))} />
          {layer.type !== 'text' && (
            <>
              <NumberField label="W" value={layer.width} min={4} onChange={(v) => p.update((l) => ({ ...l, width: v }))} />
              <NumberField label="H" value={layer.height} min={4} onChange={(v) => p.update((l) => ({ ...l, height: v }))} />
            </>
          )}
          <NumberField label="R" value={layer.rotation} suffix="°" onChange={(v) => p.update((l) => ({ ...l, rotation: v }))} />
        </div>
        <Slider
          label="Opacity"
          value={layer.opacity * 100}
          min={0}
          max={100}
          onChange={(v) => p.update((l) => ({ ...l, opacity: v / 100 }), 'opacity')}
          format={(v) => `${Math.round(v)}%`}
        />
        <div>
          <Label>Arrange</Label>
          <div className="mt-1.5 grid grid-cols-4 gap-1 rounded-lg border border-zinc-200 p-0.5">
            <IconBtn label="Bring to front" onClick={() => p.onArrange('front')}>
              <ArrowUpToLine className="h-4 w-4" />
            </IconBtn>
            <IconBtn label="Bring forward" onClick={() => p.onArrange('forward')}>
              <ChevronUp className="h-4 w-4" />
            </IconBtn>
            <IconBtn label="Send backward" onClick={() => p.onArrange('backward')}>
              <ChevronDown className="h-4 w-4" />
            </IconBtn>
            <IconBtn label="Send to back" onClick={() => p.onArrange('back')}>
              <ArrowDownToLine className="h-4 w-4" />
            </IconBtn>
          </div>
        </div>
      </Section>
    </div>
  )
}

function TextControls({ layer, updateText, palette, textRef }: Props & { layer: TextLayer }) {
  const [val, setVal] = useState(layer.text)
  useEffect(() => setVal(layer.text), [layer.text, layer.id])
  const fontDef = FONTS.find((f) => f.family === layer.fontFamily)
  return (
    <>
      <Section title="Text">
        {layer.raster && (
          <div className="flex gap-2 rounded-lg border border-violet-100 bg-violet-50/60 p-2.5 text-[12px] leading-snug text-violet-900">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-600" />
            <span>Showing the original pixels. Editing the words, font or size switches this layer to live text.</span>
          </div>
        )}
        <textarea
          ref={textRef}
          value={val}
          rows={Math.min(6, Math.max(2, val.split('\n').length + 1))}
          onChange={(e) => {
            setVal(e.target.value)
            updateText({ text: e.target.value }, 'text-' + layer.id)
          }}
          className="w-full resize-none rounded-lg border border-zinc-200 px-3 py-2 text-[13px] leading-relaxed text-zinc-900 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
          aria-label="Text content"
        />
        <div className="relative">
          <select
            value={layer.fontFamily}
            onChange={(e) => updateText({ fontFamily: e.target.value })}
            className="h-9 w-full appearance-none rounded-lg border border-zinc-200 bg-white px-3 text-[13px] text-zinc-900 outline-none focus:border-violet-400"
            style={{ fontFamily: `"${layer.fontFamily}"` }}
            aria-label="Font family"
          >
            {FONTS.map((f) => (
              <option key={f.family} value={f.family} style={{ fontFamily: `"${f.family}"` }}>
                {f.family}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-zinc-400" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="relative">
            <select
              value={layer.fontWeight}
              onChange={(e) => updateText({ fontWeight: Number(e.target.value) as TextLayer['fontWeight'] })}
              className="h-8 w-full appearance-none rounded-md border border-zinc-200 bg-white px-2 text-[12px] text-zinc-800 outline-none focus:border-violet-400"
              aria-label="Font weight"
            >
              {(fontDef?.weights ?? [400, 700]).map((w) => (
                <option key={w} value={w}>
                  {{ 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold' }[w] ?? w}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-2 h-4 w-4 text-zinc-400" />
          </div>
          <NumberField label="S" value={layer.fontSize} min={4} max={1000} onChange={(v) => updateText({ fontSize: v })} />
        </div>
        <div className="flex items-center gap-2">
          <Segmented
            value={layer.align}
            onChange={(v) => updateText({ align: v })}
            options={[
              { value: 'left', label: <AlignLeft className="h-4 w-4" />, title: 'Align left' },
              { value: 'center', label: <AlignCenter className="h-4 w-4" />, title: 'Align center' },
              { value: 'right', label: <AlignRight className="h-4 w-4" />, title: 'Align right' },
            ]}
          />
          <div className="flex rounded-lg bg-zinc-100 p-0.5">
            <IconBtn label="Italic" active={layer.italic} onClick={() => updateText({ italic: !layer.italic })} className="h-7">
              <Italic className="h-4 w-4" />
            </IconBtn>
            <IconBtn label="Underline" active={layer.underline} onClick={() => updateText({ underline: !layer.underline })} className="h-7">
              <Underline className="h-4 w-4" />
            </IconBtn>
          </div>
        </div>
        <ColorField label="Color" value={layer.fill} palette={palette} onChange={(v) => updateText({ fill: v }, 'fill')} />
      </Section>
      <Section title="Spacing">
        <Slider
          label="Letter spacing"
          value={layer.letterSpacing}
          min={-5}
          max={40}
          step={0.5}
          onChange={(v) => updateText({ letterSpacing: v }, 'ls')}
          format={(v) => v.toFixed(1)}
        />
        <Slider
          label="Line height"
          value={layer.lineHeight}
          min={0.7}
          max={2.5}
          step={0.05}
          onChange={(v) => updateText({ lineHeight: v }, 'lh')}
          format={(v) => v.toFixed(2)}
        />
      </Section>
    </>
  )
}

function ImageControls({ layer, update, palette, notify }: Props & { layer: ImageLayer }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<null | 'replace' | 'cutout'>(null)
  const a = layer.adjust
  const setAdjust = (patch: Partial<ImageLayer['adjust']>, key?: string) =>
    update((l) => (l.type === 'image' ? { ...l, adjust: { ...l.adjust, ...patch } } : l), key)

  const replace = async (file: File) => {
    if (!file.type.startsWith('image/')) return notify('Please choose an image file')
    setBusy('replace')
    try {
      const src = await readFileAsDataURL(file)
      const img = await getImage(src)
      const ir = img.naturalWidth / img.naturalHeight
      update((l) => {
        // contain-fit the new artwork inside the existing slot
        const w = ir > l.width / l.height ? l.width : l.height * ir
        const h = w / ir
        return { ...l, src, x: l.x + (l.width - w) / 2, y: l.y + (l.height - h) / 2, width: w, height: h, adjust: { ...DEFAULT_ADJUST }, flipX: false } as Layer
      })
    } catch {
      notify('That image could not be loaded')
    } finally {
      setBusy(null)
    }
  }

  const cutout = async () => {
    setBusy('cutout')
    try {
      const img = await getImage(layer.src)
      const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
      const c = removeFlatBackground(img, img.naturalWidth * s, img.naturalHeight * s)
      const src = c.toDataURL('image/png')
      update((l) => ({ ...l, src }) as Layer)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Section title={layer.kind === 'logo' ? 'Logo' : 'Image'}>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => fileRef.current?.click()} disabled={!!busy}>
            {busy === 'replace' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageUp className="h-4 w-4" />}
            Replace
          </Button>
          <Button onClick={cutout} disabled={!!busy}>
            {busy === 'cutout' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eraser className="h-4 w-4" />}
            Cut out
          </Button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) replace(f)
            e.target.value = ''
          }}
        />
        <p className="text-[11px] leading-snug text-zinc-400">
          Replace keeps the position and proportions of this {layer.kind === 'logo' ? 'logo' : 'element'}. Cut out removes a flat backdrop.
        </p>
      </Section>
      <Section
        title="Recolor"
        action={
          a.tint ? (
            <button className="text-[11px] font-medium text-violet-700 hover:underline" onClick={() => setAdjust({ tint: null })}>
              Reset
            </button>
          ) : null
        }
      >
        <ColorField value={a.tint ?? '#7c3aed'} palette={palette} onChange={(v) => setAdjust({ tint: v }, 'tint')} />
        {!a.tint && <p className="text-[11px] text-zinc-400">Pick a color to repaint this element.</p>}
        <Toggle label="Preserve shading" checked={a.preserveShading} onChange={(v) => setAdjust({ preserveShading: v })} />
      </Section>
      <Section
        title="Adjust"
        action={
          <div className="flex items-center gap-1">
            <IconBtn label="Flip horizontal" active={layer.flipX} onClick={() => update((l) => (l.type === 'image' ? { ...l, flipX: !l.flipX } : l))}>
              <FlipHorizontal2 className="h-4 w-4" />
            </IconBtn>
            <IconBtn label="Reset adjustments" onClick={() => setAdjust({ hue: 0, saturation: 0, brightness: 0 })}>
              <RotateCcw className="h-3.5 w-3.5" />
            </IconBtn>
          </div>
        }
      >
        <Slider label="Hue" value={a.hue} min={-180} max={180} onChange={(v) => setAdjust({ hue: v }, 'hue')} format={(v) => `${Math.round(v)}°`} />
        <Slider label="Saturation" value={a.saturation} min={-100} max={100} onChange={(v) => setAdjust({ saturation: v }, 'sat')} />
        <Slider label="Brightness" value={a.brightness} min={-100} max={100} onChange={(v) => setAdjust({ brightness: v }, 'bri')} />
      </Section>
    </>
  )
}

function ShapeControls({ layer, update, palette }: Props & { layer: ShapeLayer }) {
  const set = (patch: Partial<ShapeLayer>, key?: string) => update((l) => (l.type === 'shape' ? { ...l, ...patch } : l), key)
  return (
    <Section title="Shape">
      <ColorField label="Fill" value={layer.fill} palette={palette} onChange={(v) => set({ fill: v }, 'fill')} />
      <ColorField label="Stroke" value={layer.stroke} palette={palette} onChange={(v) => set({ stroke: v }, 'stroke')} />
      <Slider label="Stroke width" value={layer.strokeWidth} min={0} max={40} onChange={(v) => set({ strokeWidth: v }, 'sw')} />
      {layer.shape === 'rect' && (
        <Slider label="Corner radius" value={layer.cornerRadius} min={0} max={Math.round(Math.min(layer.width, layer.height) / 2)} onChange={(v) => set({ cornerRadius: v }, 'cr')} />
      )}
    </Section>
  )
}
