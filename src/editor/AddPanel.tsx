import { ImagePlus, Type, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { CURATED_PAIRINGS, ensureFont, registerCustomFont } from '../lib/fonts'
import { measureText } from '../lib/text'
import { DEFAULT_ADJUST, uid, type Doc, type Layer, type TextLayer } from '../lib/types'
import { removeFlatBackground } from '../lib/vision'
import { getImage, readFileAsDataURL } from './imaging'
import { Button, Section, Toggle } from './ui'

type Props = {
  doc: Doc
  mode?: 'text' | 'uploads' | 'both'
  onAdd: (l: Layer) => void
  onCommit?: (fn: (d: Doc) => Doc) => void
  notify: (m: string) => void
}

const PRESETS: {
  label: string
  size: number
  weight: TextLayer['fontWeight']
  family: string
  cls: string
  text: string
  italic?: boolean
  dir?: 'ltr' | 'rtl'
  curve?: number
  fillMode?: 'solid' | 'gradient'
  gradient?: { from: string; to: string; angle: number }
}[] = [
  { label: 'Add a heading', size: 0.085, weight: 800, family: 'Outfit', cls: 'text-[20px] font-extrabold', text: 'Add a heading' },
  { label: 'Add a subheading', size: 0.05, weight: 600, family: 'Plus Jakarta Sans', cls: 'text-[15px] font-semibold', text: 'Add a subheading' },
  { label: 'Add body text', size: 0.032, weight: 400, family: 'Plus Jakarta Sans', cls: 'text-[13px]', text: 'Add a little bit of body text' },
  {
    label: 'Gradient Display Title',
    size: 0.08,
    weight: 800,
    family: 'Montserrat',
    cls: 'text-[18px] font-extrabold text-blue-700',
    text: 'STUDIO EDITION',
    fillMode: 'gradient',
    gradient: { from: '#6d28d9', to: '#db2777', angle: 90 },
  },
  {
    label: 'Curved Badge Text',
    size: 0.048,
    weight: 700,
    family: 'Outfit',
    cls: 'text-[14px] font-bold tracking-wider',
    text: 'LIMITED EDITION',
    curve: 40,
  },
  {
    label: 'اردو عنوان (Nastaliq)',
    size: 0.082,
    weight: 700,
    family: 'Noto Nastaliq Urdu',
    cls: 'text-[20px] font-bold text-right',
    text: 'خوبصورت اردو عنوان',
    dir: 'rtl',
  },
  {
    label: 'اردو ذیلی متن (Gulzar RTL)',
    size: 0.046,
    weight: 400,
    family: 'Gulzar',
    cls: 'text-[15px] text-right',
    text: 'نستعلیق خطاطی اور جدید ڈیزائن',
    dir: 'rtl',
  },
]

export default function AddPanel({ doc, mode = 'both', onAdd, onCommit, notify }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const fontRef = useRef<HTMLInputElement>(null)
  const [autoCutout, setAutoCutout] = useState(false)
  const [uploadingFont, setUploadingFont] = useState(false)

  const addText = async (pr: (typeof PRESETS)[number]) => {
    await ensureFont(pr.family, pr.weight, !!pr.italic)
    const dir = pr.dir ?? 'ltr'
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
      fillMode: pr.fillMode ?? 'solid',
      gradient: pr.gradient,
      align: dir === 'rtl' ? 'right' : 'center',
      dir,
      curve: pr.curve ?? 0,
      letterSpacing: 0,
      lineHeight: dir === 'rtl' ? 1.65 : 1.2,
      raster: null,
    }
    const m = measureText(base)
    onAdd({ ...base, width: m.width, height: m.height, x: (doc.width - m.width) / 2, y: (doc.height - m.height) / 2 })
  }

  const addPairing = async (p: (typeof CURATED_PAIRINGS)[number]) => {
    await Promise.all([ensureFont(p.heading, 700), ensureFont(p.body, 400)])
    const dir = p.rtl ? 'rtl' : 'ltr'
    const hBase: TextLayer = {
      id: uid(),
      type: 'text',
      name: p.name,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: p.rtl ? 'عنوانِ خاص' : p.name.toUpperCase(),
      fontFamily: p.heading,
      fontSize: Math.round(doc.width * 0.075),
      fontWeight: 700,
      italic: false,
      underline: false,
      fill: '#18181b',
      align: 'center',
      dir,
      letterSpacing: 0,
      lineHeight: p.rtl ? 1.65 : 1.15,
      raster: null,
    }
    const bBase: TextLayer = {
      id: uid(),
      type: 'text',
      name: 'Paired subtitle',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: p.rtl ? 'خوبصورت ڈیزائن کے لیے بہترین جوڑی' : 'Balanced typography pairing',
      fontFamily: p.body,
      fontSize: Math.round(doc.width * 0.036),
      fontWeight: 400,
      italic: false,
      underline: false,
      fill: '#52525b',
      align: 'center',
      dir,
      letterSpacing: 0,
      lineHeight: p.rtl ? 1.6 : 1.3,
      raster: null,
    }
    const mh = measureText(hBase)
    const mb = measureText(bBase)
    const topY = (doc.height - (mh.height + mb.height + 16)) / 2
    const hLayer: TextLayer = { ...hBase, width: mh.width, height: mh.height, x: (doc.width - mh.width) / 2, y: topY }
    const bLayer: TextLayer = { ...bBase, width: mb.width, height: mb.height, x: (doc.width - mb.width) / 2, y: topY + mh.height + 16 }
    if (onCommit) {
      onCommit((d) => ({ ...d, layers: [...d.layers, hLayer, bLayer] }))
      notify(`Added ${p.name} pairing`)
    } else {
      onAdd(hLayer)
    }
  }

  const handleFontUpload = async (file: File) => {
    setUploadingFont(true)
    try {
      const dataUrl = await readFileAsDataURL(file)
      const family = file.name.replace(/\.(ttf|otf|woff2?|eot)$/i, '').replace(/[-_]+/g, ' ')
      const def = await registerCustomFont(family, dataUrl)
      notify(`Installed custom font "${def.family}"`)
    } catch {
      notify('Could not load that font file. Try .ttf, .otf, or .woff2')
    } finally {
      setUploadingFont(false)
    }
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
      const max = Math.min(doc.width, doc.height) * 0.55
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
      {mode !== 'uploads' && (
        <>
          <div className="border-b border-zinc-100 px-4 py-4">
            <div className="flex items-center gap-2">
              <Type className="h-4 w-4 text-[#146ef5]" />
              <h2 className="text-[13px] font-semibold text-zinc-900">Typography & Urdu RTL</h2>
            </div>
            <p className="mt-0.5 text-[12px] text-zinc-500">Add headings, curved badges, gradient titles, or Urdu Nastaliq text.</p>
          </div>

          <Section title="Text Presets">
            <div className="space-y-2">
              {PRESETS.map((pr) => (
                <button
                  key={pr.label}
                  type="button"
                  onClick={() => addText(pr)}
                  dir={pr.dir}
                  className={`block w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-left text-zinc-900 transition-colors hover:border-[#146ef5] hover:bg-blue-50/40 ${pr.cls}`}
                  style={{ fontFamily: `"${pr.family}"` }}
                >
                  {pr.label}
                </button>
              ))}
            </div>
          </Section>

          <Section title="Font Pairings">
            <div className="space-y-1.5">
              {CURATED_PAIRINGS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => addPairing(p)}
                  className="w-full rounded-lg border border-zinc-200 p-2.5 text-left transition-colors hover:border-[#146ef5] hover:bg-blue-50/40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-zinc-900">{p.name}</span>
                    {p.rtl && <span className="text-[10px] font-medium text-emerald-700">RTL / Urdu</span>}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-500">
                    {p.heading} + {p.body}
                  </div>
                </button>
              ))}
            </div>
          </Section>

          <Section title="Custom Fonts">
            <Button onClick={() => fontRef.current?.click()} disabled={uploadingFont} className="w-full">
              <Upload className="h-4 w-4" />
              {uploadingFont ? 'Installing font...' : 'Upload .TTF / .OTF / .WOFF2'}
            </Button>
            <input
              ref={fontRef}
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) handleFontUpload(f)
                e.target.value = ''
              }}
            />
            <p className="text-[11px] leading-snug text-zinc-400">Custom fonts stay saved in your browser for future projects.</p>
          </Section>
        </>
      )}

      {mode !== 'text' && (
        <>
          {mode === 'uploads' && (
            <div className="border-b border-zinc-100 px-4 py-4">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-50 text-amber-600">
                  <ImagePlus className="h-3.5 w-3.5" />
                </span>
                <h2 className="text-[13px] font-semibold text-zinc-900">Uploads & Assets</h2>
              </div>
              <p className="mt-0.5 text-[12px] text-zinc-500">Insert photos, transparent logos, or SVG graphics onto the canvas.</p>
            </div>
          )}
          <Section title="Upload Image">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-zinc-300 px-3 py-7 text-[12px] text-zinc-600 transition-colors hover:border-amber-400 hover:bg-amber-50/40"
            >
              <ImagePlus className="h-6 w-6 text-amber-600" />
              <span className="font-semibold text-zinc-800">Upload image or logo</span>
              <span>PNG, JPG, WebP or SVG</span>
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
            <Toggle label="Auto-remove flat background" checked={autoCutout} onChange={setAutoCutout} />
          </Section>
        </>
      )}
    </div>
  )
}
