import { colorDist, luminance, median, smoothstep, type RGB } from './color'

/**
 * Client-side computer-vision primitives used by the Magic Layers engine:
 * k-means color quantization, connected-component analysis, push-pull
 * pyramid inpainting, smart background removal, and progressive upscaling.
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
  const tmp = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      let v = 0
      const x0 = Math.max(0, x - r)
      const x1 = Math.min(w - 1, x + r)
      for (let k = x0; k <= x1; k++)
        if (mask[row + k]) {
          v = 1
          break
        }
      tmp[row + x] = v
    }
  }
  const out = new Uint8Array(w * h)
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let v = 0
      const y0 = Math.max(0, y - r)
      const y1 = Math.min(h - 1, y + r)
      for (let k = y0; k <= y1; k++)
        if (tmp[k * w + x]) {
          v = 1
          break
        }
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

export type CompStats = { area: number; minx: number; miny: number; maxx: number; maxy: number; edges: number }

/** Flood-fill connected component labelling. `same(i, j)` decides connectivity. */
export function components(
  w: number,
  h: number,
  active: (i: number) => boolean,
  same: (i: number, j: number) => boolean,
  conn8: boolean,
) {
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
    if (s.miny === 0) s.edges |= 1
    if (s.maxy === h - 1) s.edges |= 2
    if (s.minx === 0) s.edges |= 4
    if (s.maxx === w - 1) s.edges |= 8
    stats.push(s)
  }
  return { ids, stats }
}

export const bitCount = (n: number) => ((n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1) + ((n >> 3) & 1))

/* ------------------------------------------------------ k-means quantizer */

export function kmeans(data: Uint8ClampedArray, n: number, K: number) {
  const sampleCount = Math.min(n, 6000)
  const samples: number[] = []
  for (let i = 0; i < sampleCount; i++) samples.push(Math.floor((i / sampleCount) * n))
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
      if (t <= 0) {
        pick = s
        break
      }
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
      if (d < bd) {
        bd = d
        best = c
      }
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
    for (let c = 0; c < k; c++)
      if (acc[c][3]) centers[c] = [acc[c][0] / acc[c][3], acc[c][1] / acc[c][3], acc[c][2] / acc[c][3]]
  }
  const remap = centers.map((_, i) => i)
  for (let a = 0; a < k; a++)
    for (let b = a + 1; b < k; b++)
      if (remap[b] === b && colorDist(...centers[a], ...centers[b]) < 14) remap[b] = remap[a]
  const labels = new Uint8Array(n)
  for (let i = 0; i < n; i++) labels[i] = remap[assign(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])]
  return { labels, centers }
}

export function modeFilter(labels: Uint8Array, w: number, h: number) {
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
          if (++counts[l] > bc) {
            bc = counts[l]
            best = l
          }
        }
      out[y * w + x] = counts[labels[y * w + x]] >= 3 ? labels[y * w + x] : best
    }
  return out
}

/* ------------------------------------------------ push-pull inpainting */

export function pushPull(color: Float32Array, weight: Float32Array, w: number, h: number): Float32Array {
  type Level = { c: Float32Array; wt: Float32Array; w: number; h: number }
  const levels: Level[] = [{ c: new Float32Array(color), wt: new Float32Array(weight), w, h }]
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
  if (top.wt[0] === 0) {
    top.c.fill(128)
    top.wt.fill(1)
  } else {
    for (let ch = 0; ch < 3; ch++) top.c[ch] /= top.wt[0]
    top.wt[0] = 1
  }
  for (let li = levels.length - 2; li >= 0; li--) {
    const f = levels[li]
    const co = levels[li + 1]
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++) {
        const i = y * f.w + x
        const wv = f.wt[i]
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
 * to the image's own noise level.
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
  let holeCount = 0
  for (let i = 0; i < n; i++) if (hole[i]) holeCount++
  const holeIdx = new Int32Array(holeCount)
  for (let i = 0, k = 0; i < n; i++) if (hole[i]) holeIdx[k++] = i
  for (let it = 0; it < 36; it++) {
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

/* ---------------------------------------------------- smart cutout */

/**
 * Removes backdrop from a graphic, logo, or photo subject using border-seeded
 * color-field estimation + connected flood fill + soft alpha feathering.
 * Optionally protects an AI-identified subject box center.
 */
export function removeFlatBackground(
  src: CanvasImageSource,
  w: number,
  h: number,
  tolerance = 32,
  subjectBox?: Box,
): HTMLCanvasElement {
  const r = drawableToRaster(src, w, h)
  const { data } = r
  const W = r.w
  const H = r.h

  // Sample border ring colors to handle gradients as well as flat colors
  const ringPts: { x: number; y: number; rgb: RGB }[] = []
  const stepX = Math.max(1, Math.floor(W / 24))
  const stepY = Math.max(1, Math.floor(H / 24))
  for (let x = 0; x < W; x += stepX) {
    const p1 = x * 4
    const p2 = ((H - 1) * W + x) * 4
    ringPts.push({ x, y: 0, rgb: [data[p1], data[p1 + 1], data[p1 + 2]] })
    ringPts.push({ x, y: H - 1, rgb: [data[p2], data[p2 + 1], data[p2 + 2]] })
  }
  for (let y = 0; y < H; y += stepY) {
    const p1 = y * W * 4
    const p2 = (y * W + W - 1) * 4
    ringPts.push({ x: 0, y, rgb: [data[p1], data[p1 + 1], data[p1 + 2]] })
    ringPts.push({ x: W - 1, y, rgb: [data[p2], data[p2 + 1], data[p2 + 2]] })
  }

  const ref: RGB = [0, 1, 2].map((c) => median(ringPts.map((pt) => pt.rgb[c]))) as RGB
  const isProtected = (i: number) => {
    if (!subjectBox) return false
    const x = i % W
    const y = (i / W) | 0
    const padX = subjectBox.w * 0.2
    const padY = subjectBox.h * 0.2
    return (
      x > subjectBox.x + padX &&
      x < subjectBox.x + subjectBox.w - padX &&
      y > subjectBox.y + padY &&
      y < subjectBox.y + subjectBox.h - padY
    )
  }

  const reach = components(
    W,
    H,
    (i) =>
      data[i * 4 + 3] > 0 &&
      !isProtected(i) &&
      colorDist(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], ref[0], ref[1], ref[2]) < tolerance,
    (i, j) =>
      colorDist(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[j * 4], data[j * 4 + 1], data[j * 4 + 2]) < tolerance * 0.65,
    false,
  )
  for (let i = 0; i < W * H; i++) {
    const id = reach.ids[i]
    if (id < 0 || !reach.stats[id].edges) continue
    const d = colorDist(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], ref[0], ref[1], ref[2])
    data[i * 4 + 3] = Math.min(data[i * 4 + 3], smoothstep(tolerance * 0.38, tolerance, d) * 255)
  }
  return rasterToCanvas(r)
}

/* ---------------------------------------------------- progressive upscaler */

/**
 * Multi-step progressive bicubic upscaling + unsharp-mask clarity filter.
 * Produces crisp 2x or 4x textures locally with zero network failure risk.
 */
export function upscaleCanvas(src: CanvasImageSource, srcW: number, srcH: number, factor: 2 | 4 = 2): HTMLCanvasElement {
  const maxDim = 3600
  const targetW = Math.min(maxDim, Math.round(srcW * factor))
  const targetH = Math.min(maxDim, Math.round(srcH * factor))

  let cur = makeCanvas(srcW, srcH)
  ctx2d(cur).drawImage(src, 0, 0, srcW, srcH)

  while (cur.width < targetW || cur.height < targetH) {
    const nw = Math.min(targetW, Math.round(cur.width * 1.5))
    const nh = Math.min(targetH, Math.round(cur.height * 1.5))
    const next = makeCanvas(nw, nh)
    const c = ctx2d(next)
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = 'high'
    c.drawImage(cur, 0, 0, nw, nh)
    cur = next
    if (nw === targetW && nh === targetH) break
  }

  // Subtle unsharp-mask pass (amount 0.38) to crisp up edges after upscaling
  const ctx = ctx2d(cur)
  const w = cur.width
  const h = cur.height
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const srcCopy = new Uint8ClampedArray(d)
  const amount = 0.38
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4
      if (srcCopy[i + 3] < 8) continue
      for (let ch = 0; ch < 3; ch++) {
        const blur =
          (srcCopy[i - 4 + ch] +
            srcCopy[i + 4 + ch] +
            srcCopy[i - w * 4 + ch] +
            srcCopy[i + w * 4 + ch]) *
          0.25
        const sharp = srcCopy[i + ch] + amount * (srcCopy[i + ch] - blur)
        d[i + ch] = Math.max(0, Math.min(255, Math.round(sharp)))
      }
    }
  }
  ctx.putImageData(img, 0, 0)
  return cur
}
