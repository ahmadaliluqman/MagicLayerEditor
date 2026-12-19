import { colorDist, luminance, median, smoothstep, type RGB } from './color'

/**
 * Client-side computer-vision primitives used by the Magic Layers engine:
 * k-means color quantization, connected-component analysis, push-pull
 * pyramid inpainting, two-color alpha matting and color unmixing.
 */

export type Raster = { data: Uint8ClampedArray; w: number; h: number }
export type Box = { x: number; y: number; w: number; h: number }

export const nextFrame = () => new Promise<void>((r) => setTimeout(r, 16))

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load image'))
    img.src = src
  })
}

export function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

export function ctx2d(c: HTMLCanvasElement) {
  return c.getContext('2d', { willReadFrequently: true })!
}

export function rasterToCanvas(r: Raster) {
  const c = makeCanvas(r.w, r.h)
  ctx2d(c).putImageData(new ImageData(new Uint8ClampedArray(r.data), r.w, r.h), 0, 0)
  return c
}

export function drawableToRaster(src: CanvasImageSource, w: number, h: number): Raster {
  const c = makeCanvas(w, h)
  const ctx = ctx2d(c)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, c.width, c.height)
  return { data: ctx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }
}

/* ---------------------------------------------------------------- masks */

export function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return mask
  // separable max filter (square structuring element)
  const tmp = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      let v = 0
      const x0 = Math.max(0, x - r)
      const x1 = Math.min(w - 1, x + r)
      for (let k = x0; k <= x1; k++) if (mask[row + k]) { v = 1; break }
      tmp[row + x] = v
    }
  }
  const out = new Uint8Array(w * h)
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let v = 0
      const y0 = Math.max(0, y - r)
      const y1 = Math.min(h - 1, y + r)
      for (let k = y0; k <= y1; k++) if (tmp[k * w + x]) { v = 1; break }
      out[y * w + x] = v
    }
  }
  return out
}

export function erode(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const inv = new Uint8Array(w * h)
  for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1
  const d = dilate(inv, w, h, r)
  for (let i = 0; i < d.length; i++) d[i] = d[i] ? 0 : 1
  return d
}

type CompStats = { area: number; minx: number; miny: number; maxx: number; maxy: number; edges: number }

/** Flood-fill connected component labelling. `same(i, j)` decides connectivity. */
function components(w: number, h: number, active: (i: number) => boolean, same: (i: number, j: number) => boolean, conn8: boolean) {
  const ids = new Int32Array(w * h).fill(-1)
  const stats: CompStats[] = []
  const stack = new Int32Array(w * h)
  const nb4 = [-1, 0, 1, 0, 0, -1, 0, 1]
  const nb8 = [-1, 0, 1, 0, 0, -1, 0, 1, -1, -1, 1, -1, -1, 1, 1, 1]
  const nb = conn8 ? nb8 : nb4
  for (let start = 0; start < w * h; start++) {
    if (ids[start] !== -1 || !active(start)) continue
    const id = stats.length
    const s: CompStats = { area: 0, minx: w, miny: h, maxx: 0, maxy: 0, edges: 0 }
    let sp = 0
    stack[sp++] = start
    ids[start] = id
    while (sp) {
      const i = stack[--sp]
      const x = i % w
      const y = (i / w) | 0
      s.area++
      if (x < s.minx) s.minx = x
      if (x > s.maxx) s.maxx = x
      if (y < s.miny) s.miny = y
      if (y > s.maxy) s.maxy = y
      for (let k = 0; k < nb.length; k += 2) {
        const nx = x + nb[k]
        const ny = y + nb[k + 1]
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const j = ny * w + nx
        if (ids[j] !== -1 || !active(j) || !same(i, j)) continue
        ids[j] = id
        stack[sp++] = j
      }
    }
    // edge flags: 1 top, 2 bottom, 4 left, 8 right
    if (s.miny === 0) s.edges |= 1
    if (s.maxy === h - 1) s.edges |= 2
    if (s.minx === 0) s.edges |= 4
    if (s.maxx === w - 1) s.edges |= 8
    stats.push(s)
  }
  return { ids, stats }
}

const bitCount = (n: number) => ((n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1) + ((n >> 3) & 1))

/* ------------------------------------------------------ k-means quantizer */

function kmeans(data: Uint8ClampedArray, n: number, K: number) {
  const sampleCount = Math.min(n, 6000)
  const samples: number[] = []
  for (let i = 0; i < sampleCount; i++) samples.push(Math.floor((i / sampleCount) * n))
  // k-means++ seeding (deterministic pseudo random)
  let seed = 1337
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const centers: RGB[] = []
  const first = samples[Math.floor(rand() * samples.length)] * 4
  centers.push([data[first], data[first + 1], data[first + 2]])
  const dmin = new Float64Array(samples.length).fill(Infinity)
  while (centers.length < K) {
    const c = centers[centers.length - 1]
    let total = 0
    for (let s = 0; s < samples.length; s++) {
      const p = samples[s] * 4
      const d = colorDist(data[p], data[p + 1], data[p + 2], c[0], c[1], c[2]) ** 2
      if (d < dmin[s]) dmin[s] = d
      total += dmin[s]
    }
    if (total === 0) break
    let t = rand() * total
    let pick = 0
    for (let s = 0; s < samples.length; s++) {
      t -= dmin[s]
      if (t <= 0) { pick = s; break }
    }
    const p = samples[pick] * 4
    centers.push([data[p], data[p + 1], data[p + 2]])
  }
  const k = centers.length
  const assign = (r: number, g: number, b: number) => {
    let best = 0
    let bd = Infinity
    for (let c = 0; c < k; c++) {
      const d = colorDist(r, g, b, centers[c][0], centers[c][1], centers[c][2])
      if (d < bd) { bd = d; best = c }
    }
    return best
  }
  for (let it = 0; it < 10; it++) {
    const acc = Array.from({ length: k }, () => [0, 0, 0, 0])
    for (const s of samples) {
      const p = s * 4
      const c = assign(data[p], data[p + 1], data[p + 2])
      acc[c][0] += data[p]
      acc[c][1] += data[p + 1]
      acc[c][2] += data[p + 2]
      acc[c][3]++
    }
    for (let c = 0; c < k; c++) if (acc[c][3]) centers[c] = [acc[c][0] / acc[c][3], acc[c][1] / acc[c][3], acc[c][2] / acc[c][3]]
  }
  // merge near-identical clusters
  const remap = centers.map((_, i) => i)
  for (let a = 0; a < k; a++)
    for (let b = a + 1; b < k; b++)
      if (remap[b] === b && colorDist(...centers[a], ...centers[b]) < 14) remap[b] = remap[a]
  const labels = new Uint8Array(n)
  for (let i = 0; i < n; i++) labels[i] = remap[assign(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])]
  return { labels, centers }
}

function modeFilter(labels: Uint8Array, w: number, h: number) {
  const out = new Uint8Array(labels.length)
  const counts = new Uint8Array(32)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      counts.fill(0)
      let best = labels[y * w + x]
      let bc = 0
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = Math.min(w - 1, Math.max(0, x + dx))
          const ny = Math.min(h - 1, Math.max(0, y + dy))
          const l = labels[ny * w + nx]
          if (++counts[l] > bc) { bc = counts[l]; best = l }
        }
      out[y * w + x] = counts[labels[y * w + x]] >= 3 ? labels[y * w + x] : best
    }
  return out
}

/* ------------------------------------------------ push-pull inpainting */

/**
 * Gortler-style push-pull pyramid interpolation. Fills every pixel with
 * weight 0 from known pixels at progressively coarser scales.
 */
export function pushPull(color: Float32Array, weight: Float32Array, w: number, h: number): Float32Array {
  type Level = { c: Float32Array; wt: Float32Array; w: number; h: number }
  const levels: Level[] = [{ c: new Float32Array(color), wt: new Float32Array(weight), w, h }]
  // normalize level 0 to premultiplied form
  const l0 = levels[0]
  for (let i = 0; i < w * h; i++) for (let ch = 0; ch < 3; ch++) l0.c[i * 3 + ch] *= l0.wt[i]
  while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
    const p = levels[levels.length - 1]
    const nw = Math.max(1, Math.ceil(p.w / 2))
    const nh = Math.max(1, Math.ceil(p.h / 2))
    const c = new Float32Array(nw * nh * 3)
    const wt = new Float32Array(nw * nh)
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++) {
        let sw = 0
        let r = 0
        let g = 0
        let b = 0
        for (let dy = 0; dy < 2; dy++)
          for (let dx = 0; dx < 2; dx++) {
            const sx = x * 2 + dx
            const sy = y * 2 + dy
            if (sx >= p.w || sy >= p.h) continue
            const j = sy * p.w + sx
            sw += p.wt[j]
            r += p.c[j * 3]
            g += p.c[j * 3 + 1]
            b += p.c[j * 3 + 2]
          }
        const i = y * nw + x
        if (sw > 0) {
          const nwt = Math.min(1, sw)
          c[i * 3] = (r / sw) * nwt
          c[i * 3 + 1] = (g / sw) * nwt
          c[i * 3 + 2] = (b / sw) * nwt
          wt[i] = nwt
        }
      }
    levels.push({ c, wt, w: nw, h: nh })
  }
  const top = levels[levels.length - 1]
  if (top.wt[0] === 0) { top.c.fill(128); top.wt.fill(1) }
  else { for (let ch = 0; ch < 3; ch++) top.c[ch] /= top.wt[0]; top.wt[0] = 1 }
  for (let li = levels.length - 2; li >= 0; li--) {
    const f = levels[li]
    const co = levels[li + 1]
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++) {
        const i = y * f.w + x
        const wv = f.wt[i]
        // bilinear sample of the (fully filled, normalized) coarse level
        const cx = Math.min(co.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5))
        const cy = Math.min(co.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5))
        const x0 = Math.floor(cx)
        const y0 = Math.floor(cy)
        const x1 = Math.min(co.w - 1, x0 + 1)
        const y1 = Math.min(co.h - 1, y0 + 1)
        const fx = cx - x0
        const fy = cy - y0
        for (let ch = 0; ch < 3; ch++) {
          const up =
            co.c[(y0 * co.w + x0) * 3 + ch] * (1 - fx) * (1 - fy) +
            co.c[(y0 * co.w + x1) * 3 + ch] * fx * (1 - fy) +
            co.c[(y1 * co.w + x0) * 3 + ch] * (1 - fx) * fy +
            co.c[(y1 * co.w + x1) * 3 + ch] * fx * fy
          f.c[i * 3 + ch] = f.c[i * 3 + ch] + (1 - wv) * up
        }
        f.wt[i] = 1
      }
  }
  return levels[0].c
}

/**
 * Reconstructs hidden background pixels: push-pull structure fill, Laplacian
 * relaxation to remove pyramid blockiness and film-grain synthesis matched
 * to the image's own noise level so patches do not look smeared.
 */
export function inpaint(r: Raster, hole: Uint8Array): Raster {
  const { w, h, data } = r
  const n = w * h
  const color = new Float32Array(n * 3)
  const weight = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    color[i * 3] = data[i * 4]
    color[i * 3 + 1] = data[i * 4 + 1]
    color[i * 3 + 2] = data[i * 4 + 2]
    weight[i] = hole[i] ? 0 : 1
  }
  const filled = pushPull(color, weight, w, h)
  const holeIdx: number[] = []
  for (let i = 0; i < n; i++) if (hole[i]) holeIdx.push(i)
  // Jacobi relaxation (harmonic fill) seeded with the pyramid result
  for (let it = 0; it < 30; it++) {
    for (const i of holeIdx) {
      const x = i % w
      const y = (i / w) | 0
      const a = x > 0 ? i - 1 : i
      const b = x < w - 1 ? i + 1 : i
      const c = y > 0 ? i - w : i
      const d = y < h - 1 ? i + w : i
      for (let ch = 0; ch < 3; ch++)
        filled[i * 3 + ch] = (filled[a * 3 + ch] + filled[b * 3 + ch] + filled[c * 3 + ch] + filled[d * 3 + ch]) / 4
    }
  }
  // estimate sensor/print noise from known pixels
  const diffs: number[] = []
  const step = Math.max(1, Math.floor(n / 5000))
  for (let i = w + 1; i < n - w - 1; i += step) {
    if (hole[i]) continue
    const l = luminance(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
    const l2 = luminance(data[(i + 1) * 4], data[(i + 1) * 4 + 1], data[(i + 1) * 4 + 2])
    diffs.push(Math.abs(l - l2))
  }
  const sigma = Math.min(10, median(diffs) * 0.9)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const out = new Uint8ClampedArray(data)
  for (const i of holeIdx) {
    const g = sigma > 0.6 ? (rnd() + rnd() + rnd() - 1.5) * sigma * 1.4 : 0
    out[i * 4] = filled[i * 3] + g
    out[i * 4 + 1] = filled[i * 3 + 1] + g
    out[i * 4 + 2] = filled[i * 3 + 2] + g
    out[i * 4 + 3] = 255
  }
  return { data: out, w, h }
}

/* --------------------------------------------------- text extraction */

export type TextMatte = {
  box: Box
  canvas: HTMLCanvasElement
  color: RGB
  inkRatio: number
  contrast: number
  bg: RGB
  holeIdx: number[]
}

/**
 * Two-color alpha matting for a text region: the local background is
 * modelled as a bilinear field from the four surrounding ring medians,
 * alpha is the projection of each pixel onto the background→ink axis.
 */
export function matteText(r: Raster, box: Box): TextMatte | null {
  const { w: W, h: H, data } = r
  const pad = 3
  const x0 = Math.max(0, Math.floor(box.x - pad))
  const y0 = Math.max(0, Math.floor(box.y - pad))
  const x1 = Math.min(W - 1, Math.ceil(box.x + box.w + pad))
  const y1 = Math.min(H - 1, Math.ceil(box.y + box.h + pad))
  const bw = x1 - x0 + 1
  const bh = y1 - y0 + 1
  if (bw < 4 || bh < 4) return null
  const ring = 4
  const sideMedian = (xa: number, ya: number, xb: number, yb: number): RGB => {
    const rs: number[] = []
    const gs: number[] = []
    const bs: number[] = []
    for (let y = Math.max(0, ya); y <= Math.min(H - 1, yb); y++)
      for (let x = Math.max(0, xa); x <= Math.min(W - 1, xb); x++) {
        const p = (y * W + x) * 4
        rs.push(data[p]); gs.push(data[p + 1]); bs.push(data[p + 2])
      }
    return rs.length ? [median(rs), median(gs), median(bs)] : [NaN, NaN, NaN]
  }
  const sideMedian2 = (rects: number[][]): RGB => {
    const rs: number[] = []
    const gs: number[] = []
    const bs: number[] = []
    for (const [xa, ya, xb, yb] of rects)
      for (let y = Math.max(0, ya); y <= Math.min(H - 1, yb); y++)
        for (let x = Math.max(0, xa); x <= Math.min(W - 1, xb); x++) {
          const p = (y * W + x) * 4
          rs.push(data[p]); gs.push(data[p + 1]); bs.push(data[p + 2])
        }
    if (!rs.length) {
      const p = (y0 * W + x0) * 4
      return [data[p], data[p + 1], data[p + 2]]
    }
    return [median(rs), median(gs), median(bs)]
  }
  let top = sideMedian(x0, y0 - ring, x1, y0 - 1)
  let bottom = sideMedian(x0, y1 + 1, x1, y1 + ring)
  let left = sideMedian(x0 - ring, y0, x0 - 1, y1)
  let right = sideMedian(x1 + 1, y0, x1 + ring, y1)
  // global ring median, weighted by pixel count (long top/bottom bands dominate)
  const fallback = sideMedian2([
    [x0 - ring, y0 - ring, x1 + ring, y0 - 1],
    [x0 - ring, y1 + 1, x1 + ring, y1 + ring],
    [x0 - ring, y0, x0 - 1, y1],
    [x1 + 1, y0, x1 + ring, y1],
  ])
  // sides that disagree strongly with the global ring (e.g. a ring that clipped a glyph) are discarded
  const fix = (c: RGB): RGB => (Number.isNaN(c[0]) || colorDist(...c, ...fallback) > 60 ? fallback : c)
  top = fix(top); bottom = fix(bottom); left = fix(left); right = fix(right)
  const bgAt = (x: number, y: number, out: number[]) => {
    const u = (x - x0) / Math.max(1, bw - 1)
    const v = (y - y0) / Math.max(1, bh - 1)
    for (let ch = 0; ch < 3; ch++)
      out[ch] = 0.5 * (top[ch] * (1 - v) + bottom[ch] * v) + 0.5 * (left[ch] * (1 - u) + right[ch] * u)
  }
  const bg = [0, 0, 0]
  const dists = new Float32Array(bw * bh)
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const p = ((y + y0) * W + x + x0) * 4
      bgAt(x + x0, y + y0, bg)
      dists[y * bw + x] = colorDist(data[p], data[p + 1], data[p + 2], bg[0], bg[1], bg[2])
    }
  const sorted = Array.from(dists).sort((a, b) => a - b)
  const p98 = sorted[Math.floor(sorted.length * 0.98)]
  if (p98 < 22) return null
  // ink color = mean of the most distinct pixels
  let cr = 0, cg = 0, cb = 0, cn = 0
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++)
      if (dists[y * bw + x] >= p98 * 0.7) {
        const p = ((y + y0) * W + x + x0) * 4
        cr += data[p]; cg += data[p + 1]; cb += data[p + 2]; cn++
      }
  const ink: RGB = [cr / cn, cg / cn, cb / cn]
  const canvas = makeCanvas(bw, bh)
  const ctx = ctx2d(canvas)
  const img = ctx.createImageData(bw, bh)
  let inkSum = 0
  const holeIdx: number[] = []
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const p = ((y + y0) * W + x + x0) * 4
      bgAt(x + x0, y + y0, bg)
      const vx = ink[0] - bg[0], vy = ink[1] - bg[1], vz = ink[2] - bg[2]
      const len2 = vx * vx + vy * vy + vz * vz || 1
      let a = ((data[p] - bg[0]) * vx + (data[p + 1] - bg[1]) * vy + (data[p + 2] - bg[2]) * vz) / len2
      // gate by color distance so background texture does not leak into the matte
      a = Math.min(a, smoothstep(p98 * 0.12, p98 * 0.45, dists[y * bw + x]) * 1.2)
      a = smoothstep(0.1, 0.85, a)
      const o = (y * bw + x) * 4
      if (a > 0.3) {
        // un-mix the background from semi-transparent edge pixels
        for (let ch = 0; ch < 3; ch++) img.data[o + ch] = bg[ch] + (data[p + ch] - bg[ch]) / a
      } else {
        img.data[o] = ink[0]; img.data[o + 1] = ink[1]; img.data[o + 2] = ink[2]
      }
      img.data[o + 3] = a * 255
      inkSum += a
      if (a > 0.04) holeIdx.push((y + y0) * W + x + x0)
    }
  ctx.putImageData(img, 0, 0)
  const inkRatio = inkSum / (bw * bh)
  return {
    box: { x: x0, y: y0, w: bw, h: bh },
    canvas,
    color: ink,
    inkRatio,
    contrast: colorDist(...ink, ...fallback),
    bg: fallback,
    holeIdx,
  }
}

/* ------------------------------------------- graphic object segmentation */

export type Segment = {
  box: Box
  canvas: HTMLCanvasElement
  areaRatio: number
  colorStd: number
  meanColor: RGB
}

export function segmentObjects(r: Raster, texts: { box: Box; bg: RGB }[], textHole: Uint8Array, hole: Uint8Array): Segment[] {
  const { w: W, h: H, data } = r
  const s = Math.min(1, 320 / Math.max(W, H))
  const lowCanvas = rasterToCanvas(r)
  const low = drawableToRaster(lowCanvas, W * s, H * s)
  const lw = low.w
  const lh = low.h
  const n = lw * lh
  const { labels: rawLabels } = kmeans(low.data, n, 9)
  const labels = modeFilter(rawLabels, lw, lh)
  const regions = components(lw, lh, () => true, (i, j) => labels[i] === labels[j], false)
  const isBg = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const st = regions.stats[regions.ids[i]]
    const frac = st.area / n
    const edges = bitCount(st.edges)
    const onlyBottom = st.edges === 2
    const bg = frac >= 0.25 || (edges >= 2 && frac >= 0.01) || (edges === 1 && !onlyBottom && frac >= 0.03)
    isBg[i] = bg ? 1 : 0
  }
  // text regions: the area under a text block belongs to an object only when the
  // text's local backdrop differs from the global background (e.g. a button)
  const textLow = new Int16Array(n).fill(-1)
  texts.forEach((t, ti) => {
    const b = t.box
    for (let y = Math.floor(b.y * s); y <= Math.ceil((b.y + b.h) * s); y++)
      for (let x = Math.floor(b.x * s); x <= Math.ceil((b.x + b.w) * s); x++)
        if (x >= 0 && y >= 0 && x < lw && y < lh) textLow[y * lw + x] = ti
  })
  // smooth background field from background-labelled pixels
  const col = new Float32Array(n * 3)
  const wt = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    col[i * 3] = low.data[i * 4]
    col[i * 3 + 1] = low.data[i * 4 + 1]
    col[i * 3 + 2] = low.data[i * 4 + 2]
    wt[i] = isBg[i] && textLow[i] < 0 ? 1 : 0
  }
  const bgField = pushPull(col, wt, lw, lh)
  const fg = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    if (textLow[i] >= 0) {
      const tb = texts[textLow[i]].bg
      if (colorDist(tb[0], tb[1], tb[2], bgField[i * 3], bgField[i * 3 + 1], bgField[i * 3 + 2]) > 22) fg[i] = 1
      continue
    }
    if (isBg[i]) continue
    const d = colorDist(low.data[i * 4], low.data[i * 4 + 1], low.data[i * 4 + 2], bgField[i * 3], bgField[i * 3 + 1], bgField[i * 3 + 2])
    if (d > 20) fg[i] = 1
  }
  const fgOpen = fg
  const fgD = dilate(fgOpen, lw, lh, 1)
  const blobs = components(lw, lh, (i) => fgD[i] === 1, () => true, true)
  const minArea = n * 0.0006
  type Group = { members: number[]; minx: number; miny: number; maxx: number; maxy: number; area: number }
  let groups: Group[] = blobs.stats
    .map((st, id) => ({ members: [id], minx: st.minx, miny: st.miny, maxx: st.maxx, maxy: st.maxy, area: st.area }))
    .filter((g) => g.area >= minArea)
  // proximity grouping: assemble small fragments (logo marks, icons) into one component
  const gap = Math.max(2, Math.round(Math.max(lw, lh) * 0.012))
  let merged = true
  while (merged) {
    merged = false
    outer: for (let a = 0; a < groups.length; a++)
      for (let b = a + 1; b < groups.length; b++) {
        const A = groups[a]
        const B = groups[b]
        if (A.area > n * 0.03 && B.area > n * 0.03) continue
        if (A.minx - gap > B.maxx || B.minx - gap > A.maxx || A.miny - gap > B.maxy || B.miny - gap > A.maxy) continue
        groups[a] = {
          members: [...A.members, ...B.members],
          minx: Math.min(A.minx, B.minx),
          miny: Math.min(A.miny, B.miny),
          maxx: Math.max(A.maxx, B.maxx),
          maxy: Math.max(A.maxy, B.maxy),
          area: A.area + B.area,
        }
        groups.splice(b, 1)
        merged = true
        break outer
      }
  }
  groups = groups.filter((g) => g.area <= n * 0.65).sort((a, b) => b.area - a.area).slice(0, 30)

  const segments: Segment[] = []
  for (const g of groups) {
    const memberSet = new Set(g.members)
    const gw = g.maxx - g.minx + 1
    const gh = g.maxy - g.miny + 1
    // local low-res mask with a 2px margin
    const m = 2
    const mw = gw + m * 2
    const mh = gh + m * 2
    const mask = new Uint8Array(mw * mh)
    for (let y = g.miny; y <= g.maxy; y++)
      for (let x = g.minx; x <= g.maxx; x++) {
        const i = y * lw + x
        if (memberSet.has(blobs.ids[i]) && fgOpen[i]) mask[(y - g.miny + m) * mw + (x - g.minx + m)] = 1
      }
    const band = dilate(mask, mw, mh, 1)
    const core = erode(mask, mw, mh, 1)
    const fx0 = Math.max(0, Math.floor((g.minx - m) / s))
    const fy0 = Math.max(0, Math.floor((g.miny - m) / s))
    const fx1 = Math.min(W - 1, Math.ceil((g.maxx + m + 1) / s))
    const fy1 = Math.min(H - 1, Math.ceil((g.maxy + m + 1) / s))
    const bw = fx1 - fx0 + 1
    const bh = fy1 - fy0 + 1
    const alpha = new Float32Array(bw * bh)
    let tminx = bw, tminy = bh, tmaxx = -1, tmaxy = -1
    let sr = 0, sg = 0, sb = 0, sa = 0, sq = 0
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        const gx = x + fx0
        const gy = y + fy0
        const lx = Math.floor((gx + 0.5) * s) - g.minx + m
        const ly = Math.floor((gy + 0.5) * s) - g.miny + m
        if (lx < 0 || ly < 0 || lx >= mw || ly >= mh) continue
        const mi = ly * mw + lx
        if (!band[mi]) continue
        const p = (gy * W + gx) * 4
        let a: number
        if (core[mi]) a = 1
        else {
          const bx = Math.min(lw - 1, Math.max(0, Math.floor(gx * s)))
          const by = Math.min(lh - 1, Math.max(0, Math.floor(gy * s)))
          const bi = (by * lw + bx) * 3
          a = smoothstep(10, 36, colorDist(data[p], data[p + 1], data[p + 2], bgField[bi], bgField[bi + 1], bgField[bi + 2]))
        }
        if (a < 0.03) continue
        alpha[y * bw + x] = a
        if (x < tminx) tminx = x
        if (y < tminy) tminy = y
        if (x > tmaxx) tmaxx = x
        if (y > tmaxy) tmaxy = y
        const lum = luminance(data[p], data[p + 1], data[p + 2])
        sr += data[p] * a; sg += data[p + 1] * a; sb += data[p + 2] * a; sa += a; sq += lum * lum * a
      }
    if (tmaxx < 0 || sa < 30) continue
    const cw = tmaxx - tminx + 1
    const ch = tmaxy - tminy + 1
    const canvas = makeCanvas(cw, ch)
    const ctx = ctx2d(canvas)
    const img = ctx.createImageData(cw, ch)
    let underText = 0
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        const a = alpha[(y + tminy) * bw + x + tminx]
        if (!a) continue
        const gx = x + tminx + fx0
        const gy = y + tminy + fy0
        const p = (gy * W + gx) * 4
        const o = (y * cw + x) * 4
        if (textHole[gy * W + gx]) underText++
        if (a < 1 && a > 0.15) {
          const bx = Math.min(lw - 1, Math.floor(gx * s))
          const by = Math.min(lh - 1, Math.floor(gy * s))
          const bi = (by * lw + bx) * 3
          for (let c = 0; c < 3; c++) img.data[o + c] = bgField[bi + c] + (data[p + c] - bgField[bi + c]) / a
        } else {
          img.data[o] = data[p]; img.data[o + 1] = data[p + 1]; img.data[o + 2] = data[p + 2]
        }
        img.data[o + 3] = a * 255
        hole[gy * W + gx] = 1
      }
    if (underText) {
      // rebuild the object surface hidden beneath its text from the object's own pixels
      const cc = new Float32Array(cw * ch * 3)
      const cwt = new Float32Array(cw * ch)
      for (let i = 0; i < cw * ch; i++) {
        const gx = (i % cw) + tminx + fx0
        const gy = ((i / cw) | 0) + tminy + fy0
        const known = img.data[i * 4 + 3] > 0 && !textHole[gy * W + gx]
        cwt[i] = known ? 1 : 0
        cc[i * 3] = img.data[i * 4]; cc[i * 3 + 1] = img.data[i * 4 + 1]; cc[i * 3 + 2] = img.data[i * 4 + 2]
      }
      const filled = pushPull(cc, cwt, cw, ch)
      for (let i = 0; i < cw * ch; i++) {
        if (cwt[i] || !img.data[i * 4 + 3]) continue
        img.data[i * 4] = filled[i * 3]; img.data[i * 4 + 1] = filled[i * 3 + 1]; img.data[i * 4 + 2] = filled[i * 3 + 2]
        img.data[i * 4 + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
    const meanColor: RGB = [sr / sa, sg / sa, sb / sa]
    const meanLum = luminance(...meanColor)
    segments.push({
      box: { x: fx0 + tminx, y: fy0 + tminy, w: cw, h: ch },
      canvas,
      areaRatio: sa / (W * H),
      colorStd: Math.sqrt(Math.max(0, sq / sa - meanLum * meanLum)),
      meanColor,
    })
  }
  return segments
}

/* ---------------------------------------------------- smart cutout */

/** Removes a flat backdrop from an uploaded logo/image by flood-filling from the borders. */
export function removeFlatBackground(src: CanvasImageSource, w: number, h: number, tolerance = 28): HTMLCanvasElement {
  const r = drawableToRaster(src, w, h)
  const { data } = r
  const corners = [0, r.w - 1, (r.h - 1) * r.w, r.h * r.w - 1].map((i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]])
  const ref = [0, 1, 2].map((c) => median(corners.map((k) => k[c])))
  const reach = components(
    r.w,
    r.h,
    (i) => data[i * 4 + 3] > 0 && colorDist(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], ref[0], ref[1], ref[2]) < tolerance,
    () => true,
    false,
  )
  for (let i = 0; i < r.w * r.h; i++) {
    const id = reach.ids[i]
    if (id < 0 || !reach.stats[id].edges) continue
    const d = colorDist(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], ref[0], ref[1], ref[2])
    data[i * 4 + 3] = Math.min(data[i * 4 + 3], smoothstep(tolerance * 0.4, tolerance, d) * 255)
  }
  return rasterToCanvas(r)
}
