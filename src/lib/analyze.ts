import { createWorker } from 'tesseract.js'
import { toHex } from './color'
import { ensureFont, nearestWeight } from './fonts'
import { fitFontSize } from './text'
import { DEFAULT_ADJUST, uid, type Doc, type ImageLayer, type Layer, type TextLayer } from './types'
import {
  dilate,
  drawableToRaster,
  inpaint,
  loadImage,
  matteText,
  nextFrame,
  rasterToCanvas,
  segmentObjects,
  type Box,
} from './vision'

export const STEPS = [
  'Preparing image',
  'Reading text with OCR',
  'Separating text from background',
  'Detecting graphics, logos and photos',
  'Reconstructing hidden background',
  'Assembling editable template',
] as const

export type Progress = { step: number; pct: number; note?: string }

type OcrLine = { text: string; box: Box; conf: number }

const WORK_MAX = 1400

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(msg)), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e) => {
        clearTimeout(t)
        reject(e)
      },
    )
  })
}

async function runOcr(canvas: HTMLCanvasElement, onPct: (p: number) => void): Promise<OcrLine[][]> {
  const scale = Math.min(2.5, Math.max(1, 1800 / Math.max(canvas.width, canvas.height)))
  const up = document.createElement('canvas')
  up.width = Math.round(canvas.width * scale)
  up.height = Math.round(canvas.height * scale)
  const c = up.getContext('2d')!
  c.imageSmoothingQuality = 'high'
  c.drawImage(canvas, 0, 0, up.width, up.height)
  const base = new URL(`${import.meta.env.BASE_URL}tesseract`, location.href).href
  const worker = await withTimeout(
    createWorker('eng', 1, {
      workerPath: `${base}/worker.min.js`,
      corePath: base,
      workerBlobURL: false,
      logger: (m) => {
        // first half of the bar covers engine + language model download, second half recognition
        if (m.status === 'recognizing text') onPct(0.5 + m.progress * 0.5)
        else if (m.status.startsWith('loading')) onPct(Math.min(0.5, m.progress * 0.5))
      },
    }),
    90000,
    'OCR engine load timed out',
  )
  try {
    const { data } = await withTimeout(worker.recognize(up, {}, { blocks: true }), 120000, 'OCR timed out')
    const paragraphs: OcrLine[][] = []
    for (const block of data.blocks ?? [])
      for (const para of block.paragraphs) {
        const lines: OcrLine[] = []
        for (const line of para.lines) {
          const text = line.words
            .filter((w) => w.confidence > 35)
            .map((w) => w.text)
            .join(' ')
            .trim()
          const alnum = (text.match(/[\p{L}\p{N}]/gu) ?? []).length
          const b = line.bbox
          const box = { x: b.x0 / scale, y: b.y0 / scale, w: (b.x1 - b.x0) / scale, h: (b.y1 - b.y0) / scale }
          if (!text || alnum < Math.max(1, text.replace(/\s/g, '').length * 0.6)) continue
          if (line.confidence < 55 || box.h < 7 || box.w < 6) continue
          if (box.w * box.h > canvas.width * canvas.height * 0.35) continue
          lines.push({ text, box, conf: line.confidence })
        }
        if (lines.length) paragraphs.push(lines)
      }
    return paragraphs
  } finally {
    await worker.terminate().catch(() => null)
  }
}

/** Splits OCR paragraphs into visually consistent groups (same size, tight leading). */
function groupLines(paragraphs: OcrLine[][]) {
  const groups: OcrLine[][] = []
  for (const para of paragraphs) {
    let cur: OcrLine[] = []
    for (const line of para) {
      const prev = cur[cur.length - 1]
      if (prev) {
        const sizeJump = Math.abs(line.box.h - prev.box.h) > prev.box.h * 0.3
        const gap = line.box.y - (prev.box.y + prev.box.h) > prev.box.h * 0.9
        const noOverlap = line.box.x > prev.box.x + prev.box.w || prev.box.x > line.box.x + line.box.w
        if (sizeJump || gap || noOverlap) {
          groups.push(cur)
          cur = []
        }
      }
      cur.push(line)
    }
    if (cur.length) groups.push(cur)
  }
  return groups
}

const union = (boxes: Box[]): Box => {
  const x0 = Math.min(...boxes.map((b) => b.x))
  const y0 = Math.min(...boxes.map((b) => b.y))
  const x1 = Math.max(...boxes.map((b) => b.x + b.w))
  const y1 = Math.max(...boxes.map((b) => b.y + b.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

const std = (v: number[]) => {
  const m = v.reduce((a, b) => a + b, 0) / v.length
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length)
}

export async function analyzeImage(src: string, name: string, onProgress: (p: Progress) => void): Promise<Doc> {
  const report = (step: number, pct = 0, note?: string) => onProgress({ step, pct, note })
  report(0)
  await Promise.all([ensureFont('Inter', 400), ensureFont('Inter', 700), ensureFont('Inter', 600)])
  const img = await loadImage(src)
  const k = Math.min(1, WORK_MAX / Math.max(img.naturalWidth, img.naturalHeight))
  const W = Math.round(img.naturalWidth * k)
  const H = Math.round(img.naturalHeight * k)
  const work = drawableToRaster(img, W, H)
  const workCanvas = rasterToCanvas(work)
  const hole = new Uint8Array(W * H)
  await nextFrame()

  report(1)
  let paragraphs: OcrLine[][] = []
  let ocrNote: string | undefined
  try {
    paragraphs = await runOcr(workCanvas, (p) => report(1, p))
  } catch (e) {
    console.warn('OCR unavailable', e)
    ocrNote = 'Text recognition engine could not be loaded. Graphics were still separated.'
  }

  report(2, 0, ocrNote)
  await nextFrame()
  const layers: Layer[] = []
  const textLayers: TextLayer[] = []
  const textInfo: { box: Box; bg: [number, number, number] }[] = []
  const textHole = new Uint8Array(W * H)
  const groups = groupLines(paragraphs)
  for (const [gi, group] of groups.entries()) {
    const box = union(group.map((l) => l.box))
    const matte = matteText(work, box)
    report(2, (gi + 1) / groups.length, ocrNote)
    if (!matte || matte.inkRatio < 0.03 || matte.inkRatio > 0.75 || matte.contrast < 20) continue
    textInfo.push({ box: matte.box, bg: matte.bg })
    for (const i of matte.holeIdx) textHole[i] = 1
    const avgH = group.reduce((a, l) => a + l.box.h, 0) / group.length
    const weight = nearestWeight('Inter', matte.inkRatio > 0.3 ? 800 : matte.inkRatio > 0.22 ? 700 : matte.inkRatio > 0.16 ? 600 : 400)
    const widest = group.reduce((a, l) => (l.box.w > a.box.w ? l : a), group[0])
    let fontSize = fitFontSize(widest.text, 'Inter', weight, widest.box.w)
    fontSize = Math.max(avgH * 0.7, Math.min(avgH * 1.8, fontSize || avgH))
    const lineHeight = group.length > 1 ? (group[group.length - 1].box.y - group[0].box.y) / (group.length - 1) / fontSize : 1.15
    let align: TextLayer['align'] = 'left'
    if (group.length > 1) {
      const lefts = std(group.map((l) => l.box.x))
      const centers = std(group.map((l) => l.box.x + l.box.w / 2))
      const rights = std(group.map((l) => l.box.x + l.box.w))
      align = centers <= lefts && centers <= rights ? 'center' : rights < lefts ? 'right' : 'left'
    } else if (Math.abs(box.x + box.w / 2 - W / 2) < W * 0.08) align = 'center'
    const text = group.map((l) => l.text).join('\n')
    textLayers.push({
      id: uid(),
      type: 'text',
      name: text.split('\n')[0].slice(0, 28),
      x: matte.box.x,
      y: matte.box.y,
      width: matte.box.w,
      height: matte.box.h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      detected: true,
      text,
      fontFamily: 'Inter',
      fontSize: Math.round(fontSize * 10) / 10,
      fontWeight: weight as TextLayer['fontWeight'],
      italic: false,
      underline: false,
      fill: toHex(matte.color),
      align,
      letterSpacing: 0,
      lineHeight: Math.round(Math.max(0.8, Math.min(2.2, lineHeight)) * 100) / 100,
      raster: matte.canvas.toDataURL('image/png'),
      originalFill: toHex(matte.color),
    })
    if (gi % 3 === 0) await nextFrame()
  }

  report(3)
  await nextFrame()
  const segments = segmentObjects(work, textInfo, textHole, hole)
  for (let i = 0; i < hole.length; i++) if (textHole[i]) hole[i] = 1
  const counts = { photo: 0, logo: 0, graphic: 0 }
  for (const seg of segments) {
    const cy = (seg.box.y + seg.box.h / 2) / H
    const aspect = seg.box.w / seg.box.h
    let kind: ImageLayer['kind'] = 'graphic'
    if (seg.areaRatio > 0.06 && seg.colorStd > 38) kind = 'photo'
    else if (seg.areaRatio < 0.04 && (cy < 0.22 || cy > 0.78) && aspect > 0.25 && aspect < 6) kind = 'logo'
    counts[kind as 'photo' | 'logo' | 'graphic']++
    const label = kind === 'photo' ? 'Photo' : kind === 'logo' ? 'Logo' : seg.colorStd < 10 ? 'Shape' : 'Graphic'
    layers.push({
      id: uid(),
      type: 'image',
      kind,
      name: `${label} ${counts[kind as 'photo' | 'logo' | 'graphic']}`,
      x: seg.box.x,
      y: seg.box.y,
      width: seg.box.w,
      height: seg.box.h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      detected: true,
      src: seg.canvas.toDataURL('image/png'),
      flipX: false,
      adjust: { ...DEFAULT_ADJUST },
    })
  }
  report(3, 1)

  report(4)
  await nextFrame()
  const grown = dilate(hole, W, H, 3)
  const clean = inpaint(work, grown)
  const cleanSrc = rasterToCanvas(clean).toDataURL('image/png')
  report(4, 1)

  report(5)
  await nextFrame()
  // large components at the bottom of the stack, text always on top
  layers.sort((a, b) => b.width * b.height - a.width * a.height)

  return {
    width: W,
    height: H,
    exportScale: 1 / k,
    name,
    layers: [...layers, ...textLayers],
    background: {
      mode: 'clean',
      color: '#ffffff',
      gradient: { from: '#6d28d9', to: '#db2777', angle: 135 },
      image: null,
      cleanSrc,
      originalSrc: workCanvas.toDataURL('image/jpeg', 0.95),
    },
  }
}

export function blankDoc(width = 1080, height = 1350): Doc {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  const url = c.toDataURL('image/png')
  return {
    width,
    height,
    exportScale: 1,
    name: 'Untitled design',
    layers: [],
    background: {
      mode: 'color',
      color: '#ffffff',
      gradient: { from: '#6d28d9', to: '#db2777', angle: 135 },
      image: null,
      cleanSrc: url,
      originalSrc: url,
    },
  }
}
