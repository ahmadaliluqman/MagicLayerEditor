import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  CaseUpper,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  ImageUp,
  Italic,
  Link2,
  Link2Off,
  Loader2,
  Lock,
  LockOpen,
  RotateCcw,
  Scissors,
  Shapes,
  Sparkles,
  Trash2,
  Underline,
} from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { FONTS } from '../lib/fonts'
import { BLEND_MODES, DEFAULT_ADJUST, DEFAULT_SHADOW, type Crop, type ImageLayer, type Layer, type ShapeLayer, type TextLayer } from '../lib/types'
import { removeFlatBackground } from '../lib/vision'
import AlignBar, { type AlignKind } from './AlignBar'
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
  onAlign: (k: AlignKind) => void
  onRefine: () => void
  onToGraphic: () => void
  textRef: RefObject<HTMLTextAreaElement | null>
  notify: (msg: string) => void
}

const KIND_LABEL: Record<string, string> = {
  text: 'Text',
  shape: 'Shape',
  graphic: 'Graphic',
  logo: 'Logo',
  photo: 'Photo',
  icon: 'Icon',
  upload: 'Image',
}

const BLEND_LABEL: Record<string, string> = {
  'source-over': 'Normal',
  multiply: 'Multiply',
  screen: 'Screen',
  overlay: 'Overlay',
  darken: 'Darken',
  lighten: 'Lighten',
  'color-burn': 'Color burn',
  'color-dodge': 'Color dodge',
  difference: 'Difference',
}

export default function Inspector(p: Props) {
  const { layer } = p
  const kind = layer.type === 'image' ? layer.kind : layer.type
  const [ratioLock, setRatioLock] = useState(layer.type !== 'shape')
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

      <EffectsControls {...p} />

      <Section title="Layout">
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="X" value={layer.x} onChange={(v) => p.update((l) => ({ ...l, x: v }))} />
          <NumberField label="Y" value={layer.y} onChange={(v) => p.update((l) => ({ ...l, y: v }))} />
          {layer.type !== 'text' && (
            <>
              <NumberField
                label="W"
                value={layer.width}
                min={4}
                onChange={(v) => p.update((l) => ({ ...l, width: v, height: ratioLock ? (l.height * v) / l.width : l.height }))}
              />
              <div className="flex items-center gap-1">
                <NumberField
                  label="H"
                  value={layer.height}
                  min={4}
                  onChange={(v) => p.update((l) => ({ ...l, height: v, width: ratioLock ? (l.width * v) / l.height : l.width }))}
                />
                <IconBtn label={ratioLock ? 'Unlock proportions' : 'Lock proportions'} active={ratioLock} onClick={() => setRatioLock((v) => !v)} className="shrink-0">
                  {ratioLock ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
                </IconBtn>
              </div>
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
          <Label>Align to canvas</Label>
          <div className="mt-1.5">
            <AlignBar onAlign={p.onAlign} target="canvas" />
          </div>
        </div>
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

function Select<T extends string | number>({ value, onChange, options, label, style }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string; style?: CSSProperties }) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => {
          const raw = e.target.value
          onChange((typeof value === 'number' ? Number(raw) : raw) as T)
        }}
        className="h-8 w-full appearance-none rounded-md border border-zinc-200 bg-white px-2 pr-7 text-[12px] text-zinc-800 outline-none focus:border-violet-400"
        aria-label={label}
        style={style}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 top-2 h-4 w-4 text-zinc-400" />
    </div>
  )
}

function TextControls({ layer, updateText, palette, textRef, onRefine, onToGraphic }: Props & { layer: TextLayer }) {
  const [val, setVal] = useState(layer.text)
  useEffect(() => setVal(layer.text), [layer.text, layer.id])
  const fontDef = FONTS.find((f) => f.family === layer.fontFamily)
  return (
    <>
      <Section title="Text">
        {layer.raster && (
          <div className="space-y-2 rounded-lg border border-violet-100 bg-violet-50/60 p-2.5">
            <div className="flex gap-2 text-[12px] leading-snug text-violet-900">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-600" />
              <span>Original pixels are preserved. Editing words, font, size or outline switches to live text (estimated: {layer.fontFamily}).</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Button onClick={onRefine} className="h-8 text-[12px]">
                <Scissors className="h-3.5 w-3.5" /> Refine
              </Button>
              <Button onClick={onToGraphic} className="h-8 text-[12px]">
                <Shapes className="h-3.5 w-3.5" /> Is a graphic
              </Button>
            </div>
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
        <Select
          label="Font family"
          value={layer.fontFamily}
          onChange={(v) => updateText({ fontFamily: v })}
          options={FONTS.map((f) => ({ value: f.family, label: f.family }))}
          style={{ fontFamily: `"${layer.fontFamily}"`, height: 36, fontSize: 13 }}
        />
        <div className="grid grid-cols-2 gap-2">
          <Select
            label="Font weight"
            value={layer.fontWeight}
            onChange={(v) => updateText({ fontWeight: v as TextLayer['fontWeight'] })}
            options={(fontDef?.weights ?? [400, 700]).map((w) => ({
              value: w,
              label: ({ 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold' } as Record<number, string>)[w] ?? String(w),
            }))}
          />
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
            <IconBtn label="Uppercase" active={!!layer.uppercase} onClick={() => updateText({ uppercase: !layer.uppercase })} className="h-7">
              <CaseUpper className="h-4 w-4" />
            </IconBtn>
          </div>
        </div>
        <ColorField label="Color" value={layer.fill} palette={palette} onChange={(v) => updateText({ fill: v }, 'fill')} />
      </Section>
      <Section title="Outline">
        <Slider label="Width" value={layer.strokeWidth ?? 0} min={0} max={Math.max(10, Math.round(layer.fontSize / 6))} step={0.5} onChange={(v) => updateText({ strokeWidth: v }, 'stroke-w')} format={(v) => v.toFixed(1)} />
        {!!layer.strokeWidth && (
          <ColorField value={layer.stroke ?? '#000000'} palette={palette} onChange={(v) => updateText({ stroke: v }, 'stroke-c')} />
        )}
      </Section>
      <Section title="Spacing">
        <Slider label="Letter spacing" value={layer.letterSpacing} min={-10} max={60} step={0.5} onChange={(v) => updateText({ letterSpacing: v }, 'ls')} format={(v) => v.toFixed(1)} />
        <Slider label="Line height" value={layer.lineHeight} min={0.7} max={2.5} step={0.05} onChange={(v) => updateText({ lineHeight: v }, 'lh')} format={(v) => v.toFixed(2)} />
      </Section>
    </>
  )
}

function ImageControls({ layer, update, palette, notify, onRefine }: Props & { layer: ImageLayer }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<null | 'replace' | 'cutout'>(null)
  const a = layer.adjust
  const setAdjust = (patch: Partial<ImageLayer['adjust']>, key?: string) =>
    update((l) => (l.type === 'image' ? { ...l, adjust: { ...l.adjust, ...patch } } : l), key)
  const crop: Crop = layer.crop ?? { t: 0, r: 0, b: 0, l: 0 }

  const setCrop = (side: keyof Crop, v: number) =>
    update((l) => {
      if (l.type !== 'image') return l
      const c0 = l.crop ?? { t: 0, r: 0, b: 0, l: 0 }
      const c1 = { ...c0, [side]: v }
      if (c1.l + c1.r > 0.9 || c1.t + c1.b > 0.9) return l
      const fullW = l.width / (1 - c0.l - c0.r)
      const fullH = l.height / (1 - c0.t - c0.b)
      const fullX = l.x - c0.l * fullW
      const fullY = l.y - c0.t * fullH
      return { ...l, crop: c1, x: fullX + c1.l * fullW, y: fullY + c1.t * fullH, width: fullW * (1 - c1.l - c1.r), height: fullH * (1 - c1.t - c1.b) }
    }, 'crop-' + side)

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
        return {
          ...l,
          src,
          pristineSrc: src,
          originBox: undefined,
          crop: undefined,
          x: l.x + (l.width - w) / 2,
          y: l.y + (l.height - h) / 2,
          width: w,
          height: h,
          adjust: { ...DEFAULT_ADJUST },
          flipX: false,
          flipY: false,
        } as Layer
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
      const c = removeFlatBackground(img, img.naturalWidth, img.naturalHeight)
      const src = c.toDataURL('image/png')
      update((l) => ({ ...l, src }) as Layer)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Section title={KIND_LABEL[layer.kind]}>
        <div className="grid grid-cols-3 gap-1.5">
          <Button onClick={() => fileRef.current?.click()} disabled={!!busy} className="h-9 px-1 text-[12px]">
            {busy === 'replace' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageUp className="h-4 w-4" />}
            Replace
          </Button>
          <Button onClick={onRefine} disabled={!!busy} className="h-9 px-1 text-[12px]">
            <Scissors className="h-4 w-4" />
            Refine
          </Button>
          <Button onClick={cutout} disabled={!!busy} className="h-9 px-1 text-[12px]">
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
          Refine lets you erase, restore or split parts into a new layer. Cut out removes a flat backdrop.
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
            <IconBtn label="Flip vertical" active={!!layer.flipY} onClick={() => update((l) => (l.type === 'image' ? { ...l, flipY: !l.flipY } : l))}>
              <FlipVertical2 className="h-4 w-4" />
            </IconBtn>
            <IconBtn label="Reset adjustments" onClick={() => setAdjust({ hue: 0, saturation: 0, brightness: 0, contrast: 0, blur: 0 })}>
              <RotateCcw className="h-3.5 w-3.5" />
            </IconBtn>
          </div>
        }
      >
        <Slider label="Hue" value={a.hue} min={-180} max={180} onChange={(v) => setAdjust({ hue: v }, 'hue')} format={(v) => `${Math.round(v)}°`} />
        <Slider label="Saturation" value={a.saturation} min={-100} max={100} onChange={(v) => setAdjust({ saturation: v }, 'sat')} />
        <Slider label="Brightness" value={a.brightness} min={-100} max={100} onChange={(v) => setAdjust({ brightness: v }, 'bri')} />
        <Slider label="Contrast" value={a.contrast ?? 0} min={-100} max={100} onChange={(v) => setAdjust({ contrast: v }, 'con')} />
        <Slider label="Blur" value={a.blur ?? 0} min={0} max={30} step={0.5} onChange={(v) => setAdjust({ blur: v }, 'blur')} format={(v) => `${v.toFixed(1)} px`} />
      </Section>
      <Section title="Crop & corners">
        <div className="grid grid-cols-2 gap-x-3 gap-y-3">
          {(['t', 'b', 'l', 'r'] as const).map((side) => (
            <Slider
              key={side}
              label={{ t: 'Top', b: 'Bottom', l: 'Left', r: 'Right' }[side]}
              value={crop[side] * 100}
              min={0}
              max={80}
              onChange={(v) => setCrop(side, v / 100)}
              format={(v) => `${Math.round(v)}%`}
            />
          ))}
        </div>
        <Slider
          label="Corner radius"
          value={layer.cornerRadius ?? 0}
          min={0}
          max={Math.round(Math.min(layer.width, layer.height) / 2)}
          onChange={(v) => update((l) => (l.type === 'image' ? { ...l, cornerRadius: v } : l), 'radius')}
        />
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
      {(layer.shape === 'rect' || layer.shape === 'line') && (
        <Slider label="Corner radius" value={layer.cornerRadius} min={0} max={Math.max(1, Math.round(Math.min(layer.width, layer.height) / 2))} onChange={(v) => set({ cornerRadius: v }, 'cr')} />
      )}
    </Section>
  )
}

function EffectsControls({ layer, update, palette }: Props) {
  const sh = layer.shadow ?? DEFAULT_SHADOW
  const setShadow = (patch: Partial<typeof sh>, key?: string) => update((l) => ({ ...l, shadow: { ...(l.shadow ?? DEFAULT_SHADOW), ...patch } }), key)
  return (
    <Section title="Effects">
      <Toggle label="Drop shadow" checked={sh.enabled} onChange={(v) => setShadow({ enabled: v })} />
      {sh.enabled && (
        <>
          <ColorField value={sh.color} palette={palette} onChange={(v) => setShadow({ color: v }, 'sh-c')} />
          <Slider label="Blur" value={sh.blur} min={0} max={100} onChange={(v) => setShadow({ blur: v }, 'sh-b')} />
          <div className="grid grid-cols-2 gap-3">
            <Slider label="Offset X" value={sh.x} min={-60} max={60} onChange={(v) => setShadow({ x: v }, 'sh-x')} />
            <Slider label="Offset Y" value={sh.y} min={-60} max={60} onChange={(v) => setShadow({ y: v }, 'sh-y')} />
          </div>
          <Slider label="Shadow opacity" value={sh.opacity * 100} min={0} max={100} onChange={(v) => setShadow({ opacity: v / 100 }, 'sh-o')} format={(v) => `${Math.round(v)}%`} />
        </>
      )}
      <div>
        <Label>Blend mode</Label>
        <div className="mt-1.5">
          <Select
            label="Blend mode"
            value={layer.blend ?? 'source-over'}
            onChange={(v) => update((l) => ({ ...l, blend: v }))}
            options={BLEND_MODES.map((b) => ({ value: b, label: BLEND_LABEL[b] }))}
          />
        </div>
      </div>
    </Section>
  )
}
