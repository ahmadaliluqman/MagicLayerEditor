import { createWorker } from 'tesseract.js'
import { colorDist, toHex, type RGB } from './color'
import { composeExact, holeFromMattes, type Matte } from './compose'
import { ensureFont, nearestWeight } from './fonts'
import { matteWord, unionMattes, type WordMatte } from './matting'
import { matteObjectBox, segmentObjects, type Segment } from './segment'
import { detectDirection } from './text'
import { DEFAULT_ADJUST, uid, type Doc, type FontPairing, type ImageLayer, type Layer, type TextLayer } from './types'
import { drawableToRaster, inpaint, loadImage, nextFrame, rasterToCanvas, type Box, type Raster } from './vision'

export const STEPS = [
  'Preparing high-res canvas',
  'Reading multilingual text & scripts',
  'Grouping & typography matching',
  'Separating subjects & graphics',
  'Reconstructing overlapping backgrounds',
  'Exact-fit layer compositing',
] as const

export type Progress = { step: number; pct: number; note?: string }

type OcrWord = { text: string; conf: number; box: Box; symbols: Box[] }
type TextWord = OcrWord & { m: WordMatte }

type AiAnalyzeResponse = {
  background?: { type: string; primaryColor: string; secondaryColor: string; description: string }
  textBlocks?: {
    text: string
    lang: string
    dir: 'ltr' | 'rtl'
    box: number[]
    color: string
    fontStyle: 'sans' | 'serif' | 'display' | 'condensed' | 'script' | 'urdu' | 'arabic' | 'mono'
    fontWeight: number
    align: 'left' | 'center' | 'right'
    uppercase?: boolean
    curved?: boolean
    hasShadow?: boolean
    hasOutline?: boolean
  }[]
  objects?: {
    name: string
    kind: 'photo' | 'logo' | 'graphic' | 'icon' | 'shape'
    box: number[]
    overlapsBackground: boolean
    cutoutRecommended: boolean
  }[]
  fontPairings?: FontPairing[]
}

const WORK_MAX = 2400
const COMPOSE_RADIUS = 3
const FONT_CANDIDATES = [
  'Plus Jakarta Sans',
  'Montserrat',
  'Poppins',
  'Oswald',
  'Outfit',
  'Playfair Display',
  'Roboto Slab',
  'Bebas Neue',
  'Noto Nastaliq Urdu',
  'Gulzar',
  'Cairo',
  'Amiri',
]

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

function normBoxToPx(b: number[], W: number, H: number): Box | null {
  if (!Array.isArray(b) || b.length < 4) return null
  const clamped = b.map((n) => Math.max(0, Math.min(1000, Number(n) || 0)))
  const ymin = Math.min(clamped[0], clamped[2])
  const ymax = Math.max(clamped[0], clamped[2])
  const xmin = Math.min(clamped[1], clamped[3])
  const xmax = Math.max(clamped[1], clamped[3])
  const x = Math.round((xmin / 1000) * W)
  const y = Math.round((ymin / 1000) * H)
  const w = Math.max(4, Math.round(((xmax - xmin) / 1000) * W))
  const h = Math.max(4, Math.round(((ymax - ymin) / 1000) * H))
  if (x >= W || y >= H || w <= 2 || h <= 2) return null
  return { x, y, w: Math.min(W - x, w), h: Math.min(H - y, h) }
}

function hexToRgb(hex: string | undefined): RGB | null {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return null
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mapAiFont(style: string | undefined, text: string, dir: 'ltr' | 'rtl'): string {
  if (dir === 'rtl' || detectDirection(text) === 'rtl') {
    if (style === 'arabic') return 'Cairo'
    return style === 'urdu' ? 'Noto Nastaliq Urdu' : 'Gulzar'
  }
  switch (style) {
    case 'serif':
      return 'Playfair Display'
    case 'display':
      return 'Bebas Neue'
    case 'condensed':
      return 'Oswald'
    case 'script':
      return 'Pacifico'
    case 'mono':
      return 'JetBrains Mono'
    default:
      return 'Plus Jakarta Sans'
  }
}

/* ------------------------------------------------------------------ AI Vision */

async function runAiAnalyze(workCanvas: HTMLCanvasElement, W: number, H: number, hint?: string): Promise<AiAnalyzeResponse | null> {
  const maxAi = 1280
  const s = Math.min(1, maxAi / Math.max(W, H))
  const tmp = document.createElement('canvas')
  tmp.width = Math.max(1, Math.round(W * s))
  tmp.height = Math.max(1, Math.round(H * s))
  const ctx = tmp.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(workCanvas, 0, 0, tmp.width, tmp.height)
  const dataUrl = tmp.toDataURL('image/jpeg', 0.88)

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 45000)
  try {
    const res = await fetch('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: dataUrl, width: W, height: H, hint }),
      signal: ctrl.signal,
    })
    const raw = await res.text()
    let body: Record<string, unknown> = {}
    try {
      body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
    } catch {
      body = {}
    }
    if (!res.ok) {
      const fallbackMsg =
        res.status === 404
          ? 'Smart detection API endpoint (/api/ai/analyze) was not found on this host.'
          : `Smart detection server returned ${res.status}.`
      const err = new Error(typeof body.error === 'string' && body.error ? body.error : fallbackMsg)
      ;(err as Error & { code?: string }).code = typeof body.code === 'string' ? body.code : undefined
      throw err
    }
    return body as AiAnalyzeResponse
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Smart detection request timed out after 45s.')
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

/* ------------------------------------------------------------------ Fallback OCR */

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
      if (h / Math.min(w.box.h, L.h) > 1.5) continue
      const ov = Math.min(w.box.y + w.box.h, L.box.y + L.box.h) - Math.max(w.box.y, L.box.y)
      if (ov / Math.min(w.box.h, L.h) < 0.45) continue
      const gap = w.box.x > L.box.x + L.box.w ? w.box.x - (L.box.x + L.box.w) : L.box.x > w.box.x + w.box.w ? L.box.x - (w.box.x + w.box.w) : 0
      if (gap > 2.6 * h) continue
      if (colorDist(...w.m.ink, ...L.ink) > 55) continue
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
      if (h / Math.min(L.h, P.h) > 1.4) return false
      if (colorDist(...L.ink, ...P.ink) > 55) return false
      const gap = L.box.y - (P.box.y + P.box.h)
      if (gap < -0.25 * h || gap > 1.05 * h) return false
      const left = Math.abs(L.box.x - P.box.x)
      const center = Math.abs(L.box.x + L.box.w / 2 - (P.box.x + P.box.w / 2))
      const right = Math.abs(L.box.x + L.box.w - (P.box.x + P.box.w))
      const ov = Math.min(L.box.x + L.box.w, P.box.x + P.box.w) - Math.max(L.box.x, P.box.x)
      return Math.min(left, center, right) < h * 1.25 || ov > 0.45 * Math.min(L.box.w, P.box.w)
    })
    if (target) target.push(L)
    else blocks.push([L])
  }
  return blocks
}

/* ------------------------------------------------------- font estimation */

let mctx: CanvasRenderingContext2D | null = null

function fitFont(text: string, inkW: number, inkH: number, strokeMean: number, preferredFamily?: string) {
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
  const candidates = preferredFamily ? [preferredFamily, ...FONT_CANDIDATES.filter((f) => f !== preferredFamily)] : FONT_CANDIDATES
  let best = { family: preferredFamily || 'Plus Jakarta Sans', weight: 400, size: inkH, score: Infinity, inkW100: 0 }
  for (const family of candidates) {
    if (family === 'Bebas Neue' && !caps) continue
    const probe = measure(family, 400)
    if (!probe.h || !probe.w) continue
    const weight = nearestWeight(family, weightFor((inkH / probe.h) * 100))
    const m = measure(family, weight)
    if (!m.h || !m.w) continue
    const sizeH = (inkH / m.h) * 100
    const sizeW = (inkW / m.w) * 100
    const bias = family === preferredFamily ? -0.06 : family === 'Plus Jakarta Sans' ? 0 : 0.035
    const score = Math.abs(Math.log(sizeW / sizeH)) + bias
    if (score < best.score) best = { family, weight, size: sizeH, score, inkW100: m.w }
  }
  const chars = Math.max(1, [...text].length - 1)
  const letterSpacing = Math.max(-best.size * 0.05, Math.min(best.size * 0.4, (inkW - (best.inkW100 * best.size) / 100) / chars))
  return { family: best.family, weight: best.weight as TextLayer['fontWeight'], size: best.size, letterSpacing }
}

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

/* ---------------------------------------------------------- main pipeline */

export async function analyzeImage(
  src: string,
  name: string,
  onProgress: (p: Progress) => void,
  opts?: { hint?: string; preferLocal?: boolean },
): Promise<Doc> {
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

  report(1, 0.1)
  let aiResult: AiAnalyzeResponse | null = null
  let aiError: string | undefined
  if (!opts?.preferLocal) {
    try {
      aiResult = await runAiAnalyze(workCanvas, W, H, opts?.hint)
      report(1, 1)
      if (!aiResult || ((aiResult.textBlocks?.length ?? 0) === 0 && (aiResult.objects?.length ?? 0) === 0)) {
        aiError = 'Smart vision returned no layers for this image; used local separation instead.'
      }
    } catch (e) {
      console.warn('Cloud vision unavailable, using local CV fallback:', e)
      const code = (e as Error & { code?: string })?.code
      const msg =
        code === 'NO_API_KEY'
          ? 'Local layer separation active (cloud vision service offline on this server).'
          : e instanceof Error
            ? e.message
            : 'Using local layer separation.'
      aiError = msg
      note = msg
    }
  }

  await fontsReady

  if (aiResult && ((aiResult.textBlocks?.length ?? 0) > 0 || (aiResult.objects?.length ?? 0) > 0)) {
    return buildDocFromAi(work, workCanvas, W, H, k, name, aiResult, report, note)
  }

  // Fallback local CV pipeline
  report(1, 0.2)
  let words: OcrWord[] = []
  try {
    words = await runOcr(workCanvas, (p) => report(1, p))
  } catch (e) {
    console.warn('OCR unavailable', e)
    note = note ?? 'The local text engine could not be loaded, so text stays inside graphics.'
  }

  report(2)
  await nextFrame()
  const textWords: TextWord[] = []
  for (const [i, w] of words.entries()) {
    const m = matteWord(work, w.box, w.symbols)
    if (i % 8 === 0) {
      report(2, i / Math.max(1, words.length))
      await nextFrame()
    }
    if (!m || m.contrast < 20 || m.inkRatio < 0.05 || m.inkRatio > 0.85) continue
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
    layers.push({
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
    })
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
      dir: detectDirection(text),
      letterSpacing: Math.round(font.letterSpacing * 10) / 10,
      lineHeight: Math.round(Math.max(0.8, Math.min(2.2, lineHeight)) * 100) / 100,
      raster: c.canvas.toDataURL('image/png'),
    })
  })

  return {
    id: uid(),
    updatedAt: Date.now(),
    width: W,
    height: H,
    exportScale: 1 / k,
    name,
    layers,
    aiInsights: { aiUsed: false, aiError },
    background: {
      mode: 'clean',
      color: '#ffffff',
      gradient: { from: '#146ef5', to: '#0ea5e9', angle: 135 },
      image: null,
      cleanSrc: rasterToCanvas(plate).toDataURL('image/png'),
      originalSrc: workCanvas.toDataURL('image/png'),
    },
  }
}

async function buildDocFromAi(
  work: Raster,
  workCanvas: HTMLCanvasElement,
  W: number,
  H: number,
  k: number,
  name: string,
  ai: AiAnalyzeResponse,
  report: (step: number, pct?: number) => void,
  note?: string,
): Promise<Doc> {
  report(2, 0.2)
  await nextFrame()
  const textAlpha = new Float32Array(W * H)
  type AiTextEntry = {
    matte: Matte
    ink: RGB
    tb: NonNullable<AiAnalyzeResponse['textBlocks']>[number]
    box: Box
    strokeMean: number
  }
  const textEntries: AiTextEntry[] = []

  const textBlocks = ai.textBlocks ?? []
  for (const [idx, tb] of textBlocks.entries()) {
    const box = normBoxToPx(tb.box, W, H)
    if (!box || !tb.text.trim()) continue
    const wm = matteWord(work, box, [])
    const hintInk = hexToRgb(tb.color)
    let matte: Matte
    if (wm && wm.inkRatio >= 0.008) {
      matte = { box: wm.box, alpha: wm.alpha }
    } else if (hintInk) {
      const alpha = new Float32Array(box.w * box.h)
      for (let y = 0; y < box.h; y++) {
        for (let x = 0; x < box.w; x++) {
          const p = ((box.y + y) * W + (box.x + x)) * 4
          const d = colorDist(work.data[p], work.data[p + 1], work.data[p + 2], hintInk[0], hintInk[1], hintInk[2])
          if (d < 55) alpha[y * box.w + x] = Math.max(0, Math.min(1, (55 - d) / 35))
        }
      }
      matte = { box, alpha }
    } else {
      matte = { box, alpha: new Float32Array(box.w * box.h) }
    }
    for (let y = 0; y < matte.box.h; y++)
      for (let x = 0; x < matte.box.w; x++) {
        const v = matte.alpha[y * matte.box.w + x]
        const gi = (y + matte.box.y) * W + x + matte.box.x
        if (v > textAlpha[gi]) textAlpha[gi] = v
      }
    textEntries.push({
      matte,
      ink: wm?.ink ?? hintInk ?? [24, 24, 27],
      tb,
      box,
      strokeMean: wm?.strokeMean ?? Math.max(2, box.h * 0.08),
    })
    report(2, (idx + 1) / Math.max(1, textBlocks.length))
  }

  report(3, 0.1)
  await nextFrame()
  const objectSegments: { seg: Segment; meta: NonNullable<AiAnalyzeResponse['objects']>[number] }[] = []
  const objects = ai.objects ?? []
  for (const [idx, obj] of objects.entries()) {
    const box = normBoxToPx(obj.box, W, H)
    if (!box) continue
    const seg = matteObjectBox(work, box, textAlpha, {
      isPhoto: obj.kind === 'photo',
      cutoutRecommended: obj.cutoutRecommended,
    })
    if (seg) objectSegments.push({ seg, meta: obj })
    report(3, (idx + 1) / Math.max(1, objects.length))
  }
  // Larger objects sit behind smaller ones
  objectSegments.sort((a, b) => b.seg.box.w * b.seg.box.h - a.seg.box.w * a.seg.box.h)

  report(4, 0.3)
  await nextFrame()
  const mattes: Matte[] = [...objectSegments.map((o) => o.seg), ...textEntries.map((t) => t.matte)]
  const hole = holeFromMattes(W, H, mattes, COMPOSE_RADIUS)
  const plate = inpaint(work, hole)
  report(4, 1)

  report(5, 0.3)
  await nextFrame()
  const composed = composeExact(work, plate, mattes, COMPOSE_RADIUS)
  const layers: Layer[] = []

  objectSegments.forEach((o, i) => {
    const c = composed[i]
    if (!c) return
    const layer: ImageLayer = {
      id: uid(),
      type: 'image',
      kind: o.meta.kind,
      name: o.meta.name || `${o.meta.kind} ${i + 1}`,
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

  for (let j = 0; j < textEntries.length; j++) {
    const entry = textEntries[j]
    const c = composed[objectSegments.length + j]
    if (!c) continue
    const { tb, box, strokeMean, ink } = entry
    const dir = tb.dir === 'rtl' || detectDirection(tb.text) === 'rtl' ? 'rtl' : 'ltr'
    const preferred = mapAiFont(tb.fontStyle, tb.text, dir)
    await ensureFont(preferred, nearestWeight(preferred, tb.fontWeight || 700))
    const lines = tb.text.split(/\r?\n/)
    const widestLine = lines.reduce((a, b) => (b.length > a.length ? b : a), lines[0] || '')
    const approxLineH = box.h / Math.max(1, lines.length * 1.18)
    const font = fitFont(widestLine, box.w, approxLineH, strokeMean, preferred)
    const hexColor = /^#[0-9a-f]{6}$/i.test(tb.color) ? tb.color : toHex(ink)
    layers.push({
      id: uid(),
      type: 'text',
      name: lines[0].slice(0, 28) || 'Text',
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
      text: tb.text,
      fontFamily: font.family,
      fontSize: Math.round(font.size * 10) / 10,
      fontWeight: nearestWeight(font.family, tb.fontWeight || font.weight) as TextLayer['fontWeight'],
      italic: false,
      underline: false,
      uppercase: !!tb.uppercase,
      fill: hexColor,
      originalFill: toHex(ink),
      align: tb.align || (dir === 'rtl' ? 'right' : 'left'),
      dir,
      lang: tb.lang,
      curve: tb.curved ? 25 : 0,
      letterSpacing: dir === 'rtl' ? 0 : Math.round(font.letterSpacing * 10) / 10,
      lineHeight: dir === 'rtl' ? 1.55 : 1.2,
      shadow: tb.hasShadow ? { enabled: true, color: '#000000', blur: 14, x: 0, y: 6, opacity: 0.35 } : undefined,
      stroke: tb.hasOutline ? '#000000' : undefined,
      strokeWidth: tb.hasOutline ? 2 : 0,
      raster: c.canvas.toDataURL('image/png'),
    })
  }

  return {
    id: uid(),
    updatedAt: Date.now(),
    width: W,
    height: H,
    exportScale: 1 / k,
    name,
    layers,
    aiInsights: {
      aiUsed: true,
      backgroundDesc: ai.background?.description,
      fontPairings: ai.fontPairings ?? [],
    },
    background: {
      mode: 'clean',
      color: ai.background?.primaryColor || '#ffffff',
      gradient: {
        from: ai.background?.primaryColor || '#146ef5',
        to: ai.background?.secondaryColor || '#0ea5e9',
        angle: 135,
      },
      image: null,
      cleanSrc: rasterToCanvas(plate).toDataURL('image/png'),
      originalSrc: workCanvas.toDataURL('image/png'),
    },
  }
}

/** Re-extracts an accurate pixel layer from a user-adjusted box on the original photo. */
export async function reextractLayerFromOriginal(
  originalSrc: string,
  box: Box,
  kind: ImageLayer['kind'],
  cutout: boolean,
): Promise<string> {
  const img = await loadImage(originalSrc)
  const r = drawableToRaster(img, img.naturalWidth, img.naturalHeight)
  const emptyText = new Float32Array(r.w * r.h)
  const seg = matteObjectBox(r, box, emptyText, { isPhoto: kind === 'photo' && !cutout, cutoutRecommended: cutout })
  if (!seg) {
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(box.w))
    c.height = Math.max(1, Math.round(box.h))
    c.getContext('2d')!.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height)
    return c.toDataURL('image/png')
  }
  const c = document.createElement('canvas')
  c.width = seg.box.w
  c.height = seg.box.h
  const ctx = c.getContext('2d')!
  const out = ctx.createImageData(seg.box.w, seg.box.h)
  for (let y = 0; y < seg.box.h; y++) {
    for (let x = 0; x < seg.box.w; x++) {
      const si = y * seg.box.w + x
      const p = ((seg.box.y + y) * r.w + seg.box.x + x) * 4
      const o = si * 4
      out.data[o] = r.data[p]
      out.data[o + 1] = r.data[p + 1]
      out.data[o + 2] = r.data[p + 2]
      out.data[o + 3] = Math.round(seg.alpha[si] * 255)
    }
  }
  ctx.putImageData(out, 0, 0)
  return c.toDataURL('image/png')
}

export function blankDoc(width = 1080, height = 1350, name = 'Untitled design'): Doc {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  const url = c.toDataURL('image/png')
  const bg = {
    mode: 'color' as const,
    color: '#ffffff',
    gradient: { from: '#6d28d9', to: '#db2777', angle: 135 },
    image: null,
    cleanSrc: url,
    originalSrc: url,
  }
  const pageId = uid()
  return {
    id: uid(),
    updatedAt: Date.now(),
    width,
    height,
    exportScale: 1,
    name,
    layers: [],
    background: bg,
    activePageIndex: 0,
    pages: [{ id: pageId, name: 'Page 1', width, height, exportScale: 1, layers: [], background: bg }],
  }
}

/**
 * Opens an uploaded image directly on a matching canvas without forcing layer separation.
 * Users can later use Magic Grab, Grab Text, Background Remover, or Re-analyze anytime.
 */
export async function directPhotoDoc(src: string, name = 'Photo Design'): Promise<Doc> {
  const img = await loadImage(src)
  const k = Math.min(1, WORK_MAX / Math.max(img.naturalWidth, img.naturalHeight))
  const W = Math.max(100, Math.round(img.naturalWidth * k))
  const H = Math.max(100, Math.round(img.naturalHeight * k))
  const work = drawableToRaster(img, W, H)
  const workCanvas = rasterToCanvas(work)
  const workUrl = workCanvas.toDataURL('image/png')
  const photoLayer: ImageLayer = {
    id: uid(),
    type: 'image',
    kind: 'photo',
    name: name.slice(0, 32) || 'Photo',
    src: workUrl,
    pristineSrc: workUrl,
    x: 0,
    y: 0,
    width: W,
    height: H,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    flipX: false,
    adjust: { ...DEFAULT_ADJUST },
  }
  const bg = {
    mode: 'color' as const,
    color: '#ffffff',
    gradient: { from: '#146ef5', to: '#0ea5e9', angle: 135 },
    image: null,
    cleanSrc: workUrl,
    originalSrc: workUrl,
  }
  const pageId = uid()
  return {
    id: uid(),
    updatedAt: Date.now(),
    width: W,
    height: H,
    exportScale: 1 / k,
    name,
    layers: [photoLayer],
    background: bg,
    activePageIndex: 0,
    pages: [{ id: pageId, name: 'Page 1', width: W, height: H, exportScale: 1 / k, layers: [photoLayer], background: bg }],
  }
}

/**
 * Magic Grab & Grab Text: extracts subject cutouts or editable text blocks from any flat image layer.
 */
export async function grabFromPhoto(
  layer: ImageLayer,
  mode: 'subject' | 'text',
): Promise<{ layers: Layer[]; updatedBackgroundSrc?: string }> {
  const analyzed = await analyzeImage(layer.src, layer.name, () => {})
  const sx = layer.width / Math.max(1, analyzed.width)
  const sy = layer.height / Math.max(1, analyzed.height)
  const mapped: Layer[] = analyzed.layers
    .filter((l) => (mode === 'text' ? l.type === 'text' : l.type === 'image'))
    .map((l) => {
      const base = {
        ...l,
        id: uid(),
        x: layer.x + l.x * sx,
        y: layer.y + l.y * sy,
        width: Math.max(12, l.width * sx),
        height: Math.max(12, l.height * sy),
      }
      if (base.type === 'text') {
        return { ...base, fontSize: Math.max(8, Math.round(base.fontSize * sy * 10) / 10) }
      }
      return base
    })
  return {
    layers: mapped,
    updatedBackgroundSrc: analyzed.background.cleanSrc,
  }
}

