import { colorDist, median, smoothstep, type RGB } from './color'
import type { Box, Raster } from './vision'

/**
 * Text matting. A word is modelled with two colors (local backdrop B and ink T).
 * Alpha is the projection of every pixel on the B→T axis; pixels far off that
 * axis are "foreign" (graphics overlapping the word box) and are rejected, so
 * icons and illustrations next to text are never fused into a text layer.
 */

export type BgModel = { at: (x: number, y: number, out: number[]) => void; fallback: RGB }

export function ringBackground(r: Raster, x0: number, y0: number, x1: number, y1: number, ring = 4): BgModel {
  const { w: W, h: H, data } = r
  const collect = (rects: number[][]): RGB | null => {
    const rs: number[] = []
    const gs: number[] = []
    const bs: number[] = []
    for (const [xa, ya, xb, yb] of rects)
      for (let y = Math.max(0, ya); y <= Math.min(H - 1, yb); y++)
        for (let x = Math.max(0, xa); x <= Math.min(W - 1, xb); x++) {
          const p = (y * W + x) * 4
          rs.push(data[p]); gs.push(data[p + 1]); bs.push(data[p + 2])
        }
    return rs.length ? [median(rs), median(gs), median(bs)] : null
  }
  const topR = [x0 - ring, y0 - ring, x1 + ring, y0 - 1]
  const botR = [x0 - ring, y1 + 1, x1 + ring, y1 + ring]
  const leftR = [x0 - ring, y0, x0 - 1, y1]
  const rightR = [x1 + 1, y0, x1 + ring, y1]
  const p0 = (y0 * W + x0) * 4
  const fallback: RGB = collect([topR, botR, leftR, rightR]) ?? [data[p0], data[p0 + 1], data[p0 + 2]]
  // a side that disagrees with the whole ring most likely clipped a glyph or a graphic
  const fix = (c: RGB | null): RGB => (!c || colorDist(...c, ...fallback) > 60 ? fallback : c)
  const top = fix(collect([topR]))
  const bottom = fix(collect([botR]))
  const left = fix(collect([leftR]))
  const right = fix(collect([rightR]))
  const bw = Math.max(1, x1 - x0)
  const bh = Math.max(1, y1 - y0)
  return {
    fallback,
    at(x, y, out) {
      const u = Math.min(1, Math.max(0, (x - x0) / bw))
      const v = Math.min(1, Math.max(0, (y - y0) / bh))
      for (let ch = 0; ch < 3; ch++)
        out[ch] = 0.5 * (top[ch] * (1 - v) + bottom[ch] * v) + 0.5 * (left[ch] * (1 - u) + right[ch] * u)
    },
  }
}

export type WordMatte = {
  box: Box
  alpha: Float32Array
  ink: RGB
  bg: RGB
  contrast: number
  inkRatio: number
  foreign: number
  strokeMean: number
  strokeCV: number
}

export function matteWord(r: Raster, word: Box, symbols: Box[]): WordMatte | null {
  const { w: W, h: H, data } = r
  const pad = 3
  const x0 = Math.max(0, Math.floor(word.x - pad))
  const y0 = Math.max(0, Math.floor(word.y - pad))
  const x1 = Math.min(W - 1, Math.ceil(word.x + word.w + pad))
  const y1 = Math.min(H - 1, Math.ceil(word.y + word.h + pad))
  const bw = x1 - x0 + 1
  const bh = y1 - y0 + 1
  if (bw < 4 || bh < 4) return null
  const n = bw * bh

  // pixels allowed to be ink: the character boxes, slightly grown
  const allowed = new Uint8Array(n)
  const valid = symbols.filter((s) => s.w >= 1 && s.h >= 1)
  if (valid.length) {
    const grow = Math.max(1, Math.round(word.h * 0.08))
    for (const s of valid)
      for (let y = Math.max(y0, Math.floor(s.y - grow)); y <= Math.min(y1, Math.ceil(s.y + s.h + grow)); y++)
        for (let x = Math.max(x0, Math.floor(s.x - grow)); x <= Math.min(x1, Math.ceil(s.x + s.w + grow)); x++)
          allowed[(y - y0) * bw + (x - x0)] = 1
  } else allowed.fill(1)

  const bgm = ringBackground(r, x0, y0, x1, y1)
  const bg = [0, 0, 0]
  const dists = new Float32Array(n)
  const allowedD: number[] = []
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const p = ((y + y0) * W + x + x0) * 4
      bgm.at(x + x0, y + y0, bg)
      const d = colorDist(data[p], data[p + 1], data[p + 2], bg[0], bg[1], bg[2])
      dists[y * bw + x] = d
      if (allowed[y * bw + x]) allowedD.push(d)
    }
  if (!allowedD.length) return null
  allowedD.sort((a, b) => a - b)
  const p98 = allowedD[Math.floor(allowedD.length * 0.98)]
  if (p98 < 22) return null
  let cr = 0, cg = 0, cb = 0, cn = 0
  for (let i = 0; i < n; i++)
    if (allowed[i] && dists[i] >= p98 * 0.7) {
      const x = (i % bw) + x0
      const y = ((i / bw) | 0) + y0
      const p = (y * W + x) * 4
      cr += data[p]; cg += data[p + 1]; cb += data[p + 2]; cn++
    }
  const ink: RGB = [cr / cn, cg / cn, cb / cn]
  const alpha = new Float32Array(n)
  let inkSum = 0
  let allowedCount = 0
  let foreign = 0
  let nonBg = 0
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x
      if (!allowed[i]) continue
      allowedCount++
      const p = ((y + y0) * W + x + x0) * 4
      bgm.at(x + x0, y + y0, bg)
      const vx = ink[0] - bg[0], vy = ink[1] - bg[1], vz = ink[2] - bg[2]
      const len2 = vx * vx + vy * vy + vz * vz || 1
      const t = ((data[p] - bg[0]) * vx + (data[p + 1] - bg[1]) * vy + (data[p + 2] - bg[2]) * vz) / len2
      const tc = Math.min(1, Math.max(0, t))
      const residual = colorDist(data[p], data[p + 1], data[p + 2], bg[0] + tc * vx, bg[1] + tc * vy, bg[2] + tc * vz)
      const span = colorDist(ink[0], ink[1], ink[2], bg[0], bg[1], bg[2])
      const isNonBg = dists[i] > p98 * 0.3
      if (isNonBg) nonBg++
      if (residual > Math.max(28, span * 0.3)) {
        if (isNonBg) foreign++
        continue
      }
      let a = Math.min(t, smoothstep(p98 * 0.12, p98 * 0.45, dists[i]) * 1.2)
      a = smoothstep(0.1, 0.85, a)
      alpha[i] = a
      inkSum += a
    }
  const stroke = strokeStats(alpha, bw, bh)
  return {
    box: { x: x0, y: y0, w: bw, h: bh },
    alpha,
    ink,
    bg: bgm.fallback,
    contrast: colorDist(...ink, ...bgm.fallback),
    inkRatio: inkSum / Math.max(1, allowedCount),
    foreign: foreign / Math.max(1, nonBg),
    strokeMean: stroke.mean,
    strokeCV: stroke.cv,
  }
}

/**
 * Stroke-width statistics (after Epshtein et al., Stroke Width Transform).
 * Uses a 3-4 chamfer distance transform; ridge values give half stroke widths.
 * Real glyphs have a low coefficient of variation; textured graphics do not.
 */
export function strokeStats(alpha: Float32Array, w: number, h: number) {
  const INF = 1e9
  const d = new Float32Array(w * h)
  for (let i = 0; i < d.length; i++) d[i] = alpha[i] > 0.5 ? INF : 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (!d[i]) continue
      let v = d[i]
      if (x > 0) v = Math.min(v, d[i - 1] + 3)
      if (y > 0) v = Math.min(v, d[i - w] + 3)
      if (x > 0 && y > 0) v = Math.min(v, d[i - w - 1] + 4)
      if (x < w - 1 && y > 0) v = Math.min(v, d[i - w + 1] + 4)
      if (x === 0 || y === 0) v = Math.min(v, 3)
      d[i] = v
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x
      if (!d[i]) continue
      let v = d[i]
      if (x < w - 1) v = Math.min(v, d[i + 1] + 3)
      if (y < h - 1) v = Math.min(v, d[i + w] + 3)
      if (x < w - 1 && y < h - 1) v = Math.min(v, d[i + w + 1] + 4)
      if (x > 0 && y < h - 1) v = Math.min(v, d[i + w - 1] + 4)
      if (x === w - 1 || y === h - 1) v = Math.min(v, 3)
      d[i] = v
    }
  const widths: number[] = []
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const v = d[i]
      if (!v) continue
      if (v >= d[i - 1] && v >= d[i + 1] && v >= d[i - w] && v >= d[i + w] && v >= d[i - w - 1] && v >= d[i - w + 1] && v >= d[i + w - 1] && v >= d[i + w + 1])
        widths.push((2 * v) / 3)
    }
  if (widths.length < 5) return { mean: 0, cv: 1 }
  const mean = widths.reduce((a, b) => a + b, 0) / widths.length
  const sd = Math.sqrt(widths.reduce((a, b) => a + (b - mean) ** 2, 0) / widths.length)
  return { mean, cv: sd / Math.max(1e-6, mean) }
}

/** Union (max) of several mattes into a single box. */
export function unionMattes(items: { box: Box; alpha: Float32Array }[]): { box: Box; alpha: Float32Array } {
  const x0 = Math.min(...items.map((m) => m.box.x))
  const y0 = Math.min(...items.map((m) => m.box.y))
  const x1 = Math.max(...items.map((m) => m.box.x + m.box.w))
  const y1 = Math.max(...items.map((m) => m.box.y + m.box.h))
  const w = x1 - x0
  const h = y1 - y0
  const alpha = new Float32Array(w * h)
  for (const m of items)
    for (let y = 0; y < m.box.h; y++)
      for (let x = 0; x < m.box.w; x++) {
        const v = m.alpha[y * m.box.w + x]
        const j = (y + m.box.y - y0) * w + (x + m.box.x - x0)
        if (v > alpha[j]) alpha[j] = v
      }
  return { box: { x: x0, y: y0, w, h }, alpha }
}
