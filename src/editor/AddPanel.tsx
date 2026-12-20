import { Circle, ImagePlus, Minus, Square, Star, Triangle } from 'lucide-react'
import { useRef, useState } from 'react'
import { ensureFont } from '../lib/fonts'
import { measureText } from '../lib/text'
import { DEFAULT_ADJUST, uid, type Doc, type Layer, type ShapeLayer, type TextLayer } from '../lib/types'
import { removeFlatBackground } from '../lib/vision'
import { getImage, readFileAsDataURL } from './imaging'
import { Section, Toggle } from './ui'

type Props = { doc: Doc; onAdd: (l: Layer) => void; notify: (m: string) => void }

const PRESETS = [
  { label: 'Add a heading', size: 0.085, weight: 800 as const, family: 'Montserrat', cls: 'text-[20px] font-extrabold', text: 'Add a heading' },
  { label: 'Add a subheading', size: 0.05, weight: 600 as const, family: 'Inter', cls: 'text-[15px] font-semibold', text: 'Add a subheading' },
  { label: 'Add body text', size: 0.03, weight: 400 as const, family: 'Inter', cls: 'text-[13px]', text: 'Add a little bit of body text' },
  { label: 'Elegant serif', size: 0.06, weight: 400 as const, family: 'Playfair Display', cls: 'text-[18px] italic', text: 'Elegant title', italic: true },
]

export default function AddPanel({ doc, onAdd, notify }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [autoCutout, setAutoCutout] = useState(false)

  const addText = async (pr: (typeof PRESETS)[number]) => {
    await ensureFont(pr.family, pr.weight, !!pr.italic)
    const base: TextLayer = {
      id: uid(),
      type: 'text',
      name: pr.text,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: pr.text,
      fontFamily: pr.family,
      fontSize: Math.round(doc.width * pr.size),
      fontWeight: pr.weight,
      italic: !!pr.italic,
      underline: false,
      fill: '#18181b',
      align: 'center',
      letterSpacing: 0,
      lineHeight: 1.2,
      raster: null,
    }
    const m = measureText(base)
    onAdd({ ...base, width: m.width, height: m.height, x: (doc.width - m.width) / 2, y: (doc.height - m.height) / 2 })
  }

  const addShape = (shape: ShapeLayer['shape']) => {
    const s = Math.round(Math.min(doc.width, doc.height) * 0.3)
    const isLine = shape === 'line'
    const lw = Math.round(doc.width * 0.4)
    const lh = Math.max(4, Math.round(doc.width * 0.006))
    onAdd({
      id: uid(),
      type: 'shape',
      shape,
      name: { rect: 'Rectangle', ellipse: 'Circle', triangle: 'Triangle', star: 'Star', line: 'Line' }[shape],
      x: (doc.width - (isLine ? lw : s)) / 2,
      y: (doc.height - (isLine ? lh : s)) / 2,
      width: isLine ? lw : s,
      height: isLine ? lh : s,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fill: '#7c3aed',
      stroke: '#18181b',
      strokeWidth: 0,
      cornerRadius: shape === 'rect' ? Math.round(s * 0.08) : isLine ? lh / 2 : 0,
    })
  }

  const addImage = async (file: File) => {
    if (!file.type.startsWith('image/')) return notify('Please choose an image file')
    try {
      let src = await readFileAsDataURL(file)
      let img = await getImage(src)
      if (autoCutout) {
        const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
        src = removeFlatBackground(img, img.naturalWidth * s, img.naturalHeight * s).toDataURL('image/png')
        img = await getImage(src)
      }
      const max = Math.min(doc.width, doc.height) * 0.5
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
      const w = img.naturalWidth * k
      const h = img.naturalHeight * k
      onAdd({
        id: uid(),
        type: 'image',
        kind: 'upload',
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 28) || 'Image',
        src,
        pristineSrc: src,
        x: (doc.width - w) / 2,
        y: (doc.height - h) / 2,
        width: w,
        height: h,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        flipX: false,
        adjust: { ...DEFAULT_ADJUST },
      })
    } catch {
      notify('That image could not be loaded')
    }
  }

  return (
    <div>
      <div className="px-4 pb-1 pt-4">
        <h2 className="text-[13px] font-semibold text-zinc-900">Add elements</h2>
      </div>
      <Section title="Text">
        {PRESETS.map((pr) => (
          <button
            key={pr.label}
            type="button"
            onClick={() => addText(pr)}
            className={`block w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-left text-zinc-900 transition-colors hover:border-zinc-300 hover:bg-zinc-50 ${pr.cls}`}
            style={{ fontFamily: `"${pr.family}"` }}
          >
            {pr.label}
          </button>
        ))}
      </Section>
      <Section title="Shapes">
        <div className="grid grid-cols-5 gap-2">
          {(
            [
              ['rect', Square, 'Rectangle'],
              ['ellipse', Circle, 'Circle'],
              ['triangle', Triangle, 'Triangle'],
              ['star', Star, 'Star'],
              ['line', Minus, 'Line'],
            ] as const
          ).map(([shape, Icon, label]) => (
            <button
              key={shape}
              type="button"
              title={label}
              aria-label={`Add ${label}`}
              onClick={() => addShape(shape)}
              className="flex aspect-square items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 transition-colors hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
            >
              <Icon className="h-5 w-5" />
            </button>
          ))}
        </div>
      </Section>
      <Section title="Images & logos">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex w-full flex-col items-center gap-1.5 rounded-lg border border-dashed border-zinc-300 px-3 py-5 text-[12px] text-zinc-600 transition-colors hover:border-violet-400 hover:bg-violet-50/50"
        >
          <ImagePlus className="h-5 w-5 text-zinc-500" />
          <span className="font-medium text-zinc-800">Upload image</span>
          PNG, JPG, WebP or SVG
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) addImage(f)
            e.target.value = ''
          }}
        />
        <Toggle label="Remove flat background on upload" checked={autoCutout} onChange={setAutoCutout} />
      </Section>
    </div>
  )
}
