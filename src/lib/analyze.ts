import { createWorker } from 'tesseract.js'
import { colorDist, toHex, type RGB } from './color'
import { composeExact, holeFromMattes, type Matte } from './compose'
import { ensureFont, nearestWeight } from './fonts'
import { matteWord, unionMattes, type WordMatte } from './matting'
import { segmentObjects, type Segment } from './segment'
import { DEFAULT_ADJUST, uid, type Doc, type ImageLayer, type Layer, type TextLayer } from './types'
import { drawableToRaster, inpaint, loadImage, nextFrame, rasterToCanvas, type Box } from './vision'

export const STEPS = [
  'Preparing image',
  'Reading text (two-pass OCR)',
  'Validating and grouping text',
  'Segmenting graphics, logos and photos',
  'Reconstructing hidden background',
  'Exact-fit layer compositing',
] as const

export type Progress = { step: number; pct: number; note?: string }

type OcrWord = { text: string; conf: number; box: Box; symbols: Box[] }
type TextWord = OcrWord & { m: WordMatte }

/** Analysis resolution. Images up to this size are edited and exported pixel-for-pixel. */
const WORK_MAX = 2400
const COMPOSE_RADIUS = 3
const FONT_CANDIDATES = ['Inter', 'Montserrat', 'Poppins', 'Oswald', 'Space Grotesk', 'Playfair Display', 'Roboto Slab', 'Bebas Neue']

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

const alnumCount = (t: string) => (t.match(/[\p{L}\p{N}]/gu) ?? []).length

const overlaps = (a: Box, b: Box) => {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  return (ix * iy) / Math.min(a.w * a.h, b.w * b.h) > 0.2
}

/* ------------------------------------------------------------------ OCR */

async function runOcr(canvas: HTMLCanvasElement, onPct: (p: number) => void): Promise<OcrWord[]> {
  const side = Math.max(canvas.width, canvas.height)
  const scale = side < 1600 ? Math.min(2.5, 1600 / side) : Math.min(1, 2200 / side)
  const up = document.createElement('canvas')
  up.width = Math.round(canvas.width * scale)
  up.height = Math.round(canvas.height * scale)
  const c = up.getContext('2d')!
  c.imageSmoothingQuality = 'high'
  c.drawImage(canvas, 0, 0, up.width, up.height)
  const base = new URL(`${import.meta.env.BASE_URL}tesseract`, location.href).href
  let pass = 0
  const worker = await withTimeout(
    createWorker('eng', 1, {
      workerPath: `${base}/worker.min.js`,
      corePath: base,
      workerBlobURL: false,
      logger: (m) => {
        if (m.status === 'recognizing text') onPct(0.3 + pass * 0.35 + m.progress * 0.35)
        else if (m.status.startsWith('loading')) onPct(Math.min(0.3, m.progress * 0.3))
      },
    }),
    90000,
    'OCR engine load timed out',
  )
  const area = canvas.width * canvas.height
  const collect = (data: Awaited<ReturnType<typeof worker.recognize>>['data'], minConf: number) => {
    const words: OcrWord[] = []
    for (const block of data.blocks ?? [])
      for (const para of block.paragraphs)
        for (const line of para.lines)
          for (const w of line.words) {
            const text = w.text.trim()
            const len = text.replace(/\s/g, '').length
            const an = alnumCount(text)
            if (!len || an < Math.max(1, Math.ceil(len * 0.6))) continue
            if (w.confidence < (len === 1 ? Math.max(80, minConf) : minConf)) continue
            const box = { x: w.bbox.x0 / scale, y: w.bbox.y0 / scale, w: (w.bbox.x1 - w.bbox.x0) / scale, h: (w.bbox.y1 - w.bbox.y0) / scale }
            if (box.h < 6 || box.w < 3 || box.w * box.h > area * 0.3) continue
            const symbols = (w.symbols ?? []).map((s) => ({
              x: s.bbox.x0 / scale,
              y: s.bbox.y0 / scale,
              w: (s.bbox.x1 - s.bbox.x0) / scale,
              h: (s.bbox.y1 - s.bbox.y0) / scale,
            }))
            words.push({ text, conf: w.confidence, box, symbols })
          }
    return words
  }
  try {
    const r1 = await withTimeout(worker.recognize(up, {}, { blocks: true }), 120000, 'OCR timed out')
    const words = collect(r1.data, 50)
    // second pass in sparse-text mode recovers scattered poster text missed by page layout analysis
    pass = 1
    try {
      await worker.setParameters({ tessedit_pageseg_mode: '11' } as never)
      const r2 = await withTimeout(worker.recognize(up, {}, { blocks: true }), 120000, 'OCR timed out')
      for (const w of collect(r2.data, 70)) if (!words.some((o) => overlaps(o.box, w.box))) words.push(w)
    } catch (e) {
      console.warn('Sparse OCR pass skipped', e)
    }
    return words
  } finally {
    await worker.terminate().catch(() => null)
  }
}

/* -------------------------------------------------------- text grouping */

type Line = { words: TextWord[]; box: Box; h: number; ink: RGB }

const unionBox = (boxes: Box[]): Box => {
  const x0 = Math.min(...boxes.map((b) => b.x))
  const y0 = Math.min(...boxes.map((b) => b.y))
  const x1 = Math.max(...boxes.map((b) => b.x + b.w))
  const y1 = Math.max(...boxes.map((b) => b.y + b.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

const avgInk = (ws: TextWord[]): RGB => {
  const s = [0, 0, 0]
  for (const w of ws) for (let c = 0; c < 3; c++) s[c] += w.m.ink[c]
  return [s[0] / ws.length, s[1] / ws.length, s[2] / ws.length]
}

function groupLines(words: TextWord[]): Line[] {
  const lines: Line[] = []
  const sorted = [...words].sort((a, b) => a.box.y + a.box.h / 2 - (b.box.y + b.box.h / 2))
  for (const w of sorted) {
    let best: Line | null = null
    let bestGap = Infinity
    for (const L of lines) {
      const h = Math.max(w.box.h, L.h)
      if (h / Math.min(w.box.h, L.h) > 1.45) continue
      const ov = Math.min(w.box.y + w.box.h, L.box.y + L.box.h) - Math.max(w.box.y, L.box.y)
      if (ov / Math.min(w.box.h, L.h) < 0.5) continue
      const gap = w.box.x > L.box.x + L.box.w ? w.box.x - (L.box.x + L.box.w) : L.box.x > w.box.x + w.box.w ? L.box.x - (w.box.x + w.box.w) : 0
      if (gap > 2.2 * h) continue
      if (colorDist(...w.m.ink, ...L.ink) > 50) continue
      if (gap < bestGap) {
        bestGap = gap
        best = L
      }
    }
    if (best) {
      best.words.push(w)
      best.box = unionBox(best.words.map((x) => x.box))
      best.h = Math.max(...best.words.map((x) => x.box.h))
      best.ink = avgInk(best.words)
    } else lines.push({ words: [w], box: { ...w.box }, h: w.box.h, ink: w.m.ink })
  }
  for (const L of lines) L.words.sort((a, b) => a.box.x - b.box.x)
  return lines
}

function groupBlocks(lines: Line[]): Line[][] {
  const blocks: Line[][] = []
  const sorted = [...lines].sort((a, b) => a.box.y - b.box.y)
  for (const L of sorted) {
    const target = blocks.find((B) => {
      const P = B[B.length - 1]
      const h = Math.max(L.h, P.h)
      if (h / Math.min(L.h, P.h) > 1.35) return false
      if (colorDist(...L.ink, ...P.ink) > 50) return false
      const gap = L.box.y - (P.box.y + P.box.h)
      if (gap < -0.25 * h || gap > 0.9 * h) return false
      const left = Math.abs(L.box.x - P.box.x)
      const center = Math.abs(L.box.x + L.box.w / 2 - (P.box.x + P.box.w / 2))
      const right = Math.abs(L.box.x + L.box.w - (P.box.x + P.box.w))
      const ov = Math.min(L.box.x + L.box.w, P.box.x + P.box.w) - Math.max(L.box.x, P.box.x)
      return Math.min(left, center, right) < h || ov > 0.5 * Math.min(L.box.w, P.box.w)
    })
    if (target) target.push(L)
    else blocks.push([L])
  }
  return blocks
}

/* ------------------------------------------------------- font estimation */

let mctx: CanvasRenderingContext2D | null = null

function fitFont(text: string, inkW: number, inkH: number, strokeMean: number) {
  const ctx = (mctx ??= document.createElement('canvas').getContext('2d')!)
  const caps = text === text.toUpperCase() && /\p{Lu}/u.test(text)
  const measure = (family: string, weight: number) => {
    ctx.font = `${weight} 100px "${family}"`
    const m = ctx.measureText(text)
    return { w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent }
  }
  const weightFor = (size: number) => {
    const r = strokeMean / Math.max(1, size)
    return r < 0.095 ? 400 : r < 0.115 ? 500 : r < 0.135 ? 600 : r < 0.16 ? 700 : 800
  }
  let best = { family: 'Inter', weight: 400, size: inkH, score: Infinity, inkW100: 0 }
  for (const family of FONT_CANDIDATES) {
    if (family === 'Bebas Neue' && !caps) continue
    const probe = measure(family, 400)
    if (!probe.h || !probe.w) continue
    const weight = nearestWeight(family, weightFor((inkH / probe.h) * 100))
    const m = measure(family, weight)
    if (!m.h || !m.w) continue
    const sizeH = (inkH / m.h) * 100
    const sizeW = (inkW / m.w) * 100
    const score = Math.abs(Math.log(sizeW / sizeH)) + (family === 'Inter' ? 0 : 0.035)
    if (score < best.score) best = { family, weight, size: sizeH, score, inkW100: m.w }
  }
  const chars = Math.max(1, [...text].length - 1)
  const letterSpacing = Math.max(-best.size * 0.06, Math.min(best.size * 0.5, (inkW - (best.inkW100 * best.size) / 100) / chars))
  return { family: best.family, weight: best.weight as TextLayer['fontWeight'], size: best.size, letterSpacing }
}

/* ---------------------------------------------------------- pipeline */

function classify(seg: Segment, W: number, H: number) {
  const cx = (seg.box.x + seg.box.w / 2) / W
  const cy = (seg.box.y + seg.box.h / 2) / H
  const aspect = seg.box.w / seg.box.h
  if (seg.isPhoto) return { kind: 'photo' as const, label: 'Photo' }
  const corner = (cy < 0.2 || cy > 0.8) && (cx < 0.3 || cx > 0.7)
  if (corner && seg.areaRatio < 0.03 && aspect > 0.2 && aspect < 7) return { kind: 'logo' as const, label: 'Logo' }
  if (seg.colorStd < 12 && seg.colorCount <= 1 && seg.texture < 4) {
    if (seg.fillRatio > 0.95) return { kind: 'shape' as const, label: 'Rectangle' }
    if (seg.ellipseIoU > 0.92) return { kind: 'shape' as const, label: aspect > 0.9 && aspect < 1.1 ? 'Circle' : 'Ellipse' }
    if (seg.fillRatio > 0.8) return { kind: 'shape' as const, label: 'Rounded rectangle' }
    return { kind: 'shape' as const, label: 'Shape' }
  }
  if (seg.areaRatio < 0.012 && aspect > 0.6 && aspect < 1.65 && (seg.colorCount >= 2 || seg.saturation > 0.45))
    return { kind: 'icon' as const, label: seg.colorCount >= 2 ? 'Emoji / icon' : 'Icon' }
  if (seg.areaRatio < 0.04 && (cy < 0.2 || cy > 0.8 || cx < 0.15 || cx > 0.85) && aspect > 0.2 && aspect < 7)
    return { kind: 'logo' as const, label: 'Logo' }
  return { kind: 'graphic' as const, label: seg.colorStd > 22 ? 'Illustration' : 'Graphic' }
}

export async function analyzeImage(src: string, name: string, onProgress: (p: Progress) => void): Promise<Doc> {
  let note: string | undefined
  const report = (step: number, pct = 0) => onProgress({ step, pct, note })
  report(0)
  const fontsReady = Promise.all(
    FONT_CANDIDATES.flatMap((f) => [...new Set([400, 500, 600, 700, 800].map((w) => nearestWeight(f, w)))].map((w) => ensureFont(f, w))),
  )
  const img = await loadImage(src)
  const k = Math.min(1, WORK_MAX / Math.max(img.naturalWidth, img.naturalHeight))
  const W = Math.round(img.naturalWidth * k)
  const H = Math.round(img.naturalHeight * k)
  const work = drawableToRaster(img, W, H)
  const workCanvas = rasterToCanvas(work)
  await nextFrame()

  report(1)
  let words: OcrWord[] = []
  try {
    words = await runOcr(workCanvas, (p) => report(1, p))
  } catch (e) {
    console.warn('OCR unavailable', e)
    note = 'The text engine could not be loaded, so text stays part of the graphics. Everything else was separated.'
  }

  report(2)
  await fontsReady
  await nextFrame()
  const textWords: TextWord[] = []
  for (const [i, w] of words.entries()) {
    const m = matteWord(work, w.box, w.symbols)
    if (i % 8 === 0) {
      report(2, i / Math.max(1, words.length))
      await nextFrame()
    }
    if (!m || m.contrast < 20 || m.inkRatio < 0.05 || m.inkRatio > 0.85) continue
    // graphics misread as letters: inconsistent strokes or too many off-color pixels
    if (m.foreign > 0.35) continue
    if (m.strokeCV > 0.9 && w.conf < 85) continue
    textWords.push({ ...w, m })
  }
  const blocks = groupBlocks(groupLines(textWords))
  const textAlpha = new Float32Array(W * H)
  const textMattes: (Matte & { lines: Line[]; ink: RGB; bg: RGB })[] = []
  for (const lines of blocks) {
    const all = lines.flatMap((l) => l.words)
    const u = unionMattes(all.map((w) => w.m))
    for (let y = 0; y < u.box.h; y++)
      for (let x = 0; x < u.box.w; x++) {
        const v = u.alpha[y * u.box.w + x]
        const gi = (y + u.box.y) * W + x + u.box.x
        if (v > textAlpha[gi]) textAlpha[gi] = v
      }
    textMattes.push({ ...u, lines, ink: avgInk(all), bg: all[0].m.bg })
  }

  report(3)
  await nextFrame()
  const segments = segmentObjects(
    work,
    textAlpha,
    textWords.map((w) => ({ box: w.m.box, bg: w.m.bg })),
  )
  segments.sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)
  report(3, 1)

  report(4)
  await nextFrame()
  const mattes: Matte[] = [...segments, ...textMattes]
  const hole = holeFromMattes(W, H, mattes, COMPOSE_RADIUS)
  const plate = inpaint(work, hole)
  report(4, 1)

  report(5)
  await nextFrame()
  const composed = composeExact(work, plate, mattes, COMPOSE_RADIUS)
  const layers: Layer[] = []
  const counts: Record<string, number> = {}
  segments.forEach((seg, i) => {
    const c = composed[i]
    if (!c) return
    const { kind, label } = classify(seg, W, H)
    counts[label] = (counts[label] ?? 0) + 1
    const layer: ImageLayer = {
      id: uid(),
      type: 'image',
      kind,
      name: `${label} ${counts[label]}`,
      x: c.box.x,
      y: c.box.y,
      width: c.box.w,
      height: c.box.h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      detected: true,
      originBox: c.box,
      src: c.canvas.toDataURL('image/png'),
      flipX: false,
      adjust: { ...DEFAULT_ADJUST },
    }
    layers.push(layer)
  })
  textMattes.forEach((tm, j) => {
    const c = composed[segments.length + j]
    if (!c) return
    const widest = tm.lines.reduce((a, l) => (l.box.w > a.box.w ? l : a), tm.lines[0])
    const lineText = widest.words.map((w) => w.text).join(' ')
    const strokeMean =
      tm.lines.flatMap((l) => l.words).reduce((a, w) => a + w.m.strokeMean * w.box.w, 0) /
      Math.max(1, tm.lines.flatMap((l) => l.words).reduce((a, w) => a + w.box.w, 0))
    const font = fitFont(lineText, widest.box.w, widest.box.h, strokeMean)
    const lineHeight =
      tm.lines.length > 1 ? (tm.lines[tm.lines.length - 1].box.y - tm.lines[0].box.y) / (tm.lines.length - 1) / font.size : 1.2
    let align: TextLayer['align'] = 'left'
    if (tm.lines.length > 1) {
      const sd = (v: number[]) => {
        const m = v.reduce((a, b) => a + b, 0) / v.length
        return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length)
      }
      const L = sd(tm.lines.map((l) => l.box.x))
      const C = sd(tm.lines.map((l) => l.box.x + l.box.w / 2))
      const R = sd(tm.lines.map((l) => l.box.x + l.box.w))
      align = C <= L && C <= R ? 'center' : R < L ? 'right' : 'left'
    } else if (Math.abs(tm.box.x + tm.box.w / 2 - W / 2) < W * 0.06) align = 'center'
    const text = tm.lines.map((l) => l.words.map((w) => w.text).join(' ')).join('\n')
    layers.push({
      id: uid(),
      type: 'text',
      name: text.split('\n')[0].slice(0, 28),
      x: c.box.x,
      y: c.box.y,
      width: c.box.w,
      height: c.box.h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      detected: true,
      originBox: c.box,
      text,
      fontFamily: font.family,
      fontSize: Math.round(font.size * 10) / 10,
      fontWeight: font.weight,
      italic: false,
      underline: false,
      fill: toHex(tm.ink),
      originalFill: toHex(tm.ink),
      align,
      letterSpacing: Math.round(font.letterSpacing * 10) / 10,
      lineHeight: Math.round(Math.max(0.8, Math.min(2.2, lineHeight)) * 100) / 100,
      raster: c.canvas.toDataURL('image/png'),
    })
  })

  return {
    width: W,
    height: H,
    exportScale: 1 / k,
    name,
    layers,
    background: {
      mode: 'clean',
      color: '#ffffff',
      gradient: { from: '#6d28d9', to: '#db2777', angle: 135 },
      image: null,
      cleanSrc: rasterToCanvas(plate).toDataURL('image/png'),
      originalSrc: workCanvas.toDataURL('image/png'),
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
