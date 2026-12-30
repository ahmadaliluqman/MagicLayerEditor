import { colorDist, luminance, rgbToHsl, smoothstep, type RGB } from './color'
import {
  bitCount,
  components,
  dilate,
  drawableToRaster,
  erode,
  kmeans,
  modeFilter,
  pushPull,
  rasterToCanvas,
  type Box,
  type Raster,
} from './vision'

/**
 * Graphic segmentation & AI-guided box matting:
 *  - Local CV fallback avoids shattering photos by solidifying textured interiors
 *  - `matteObjectBox` extracts a single AI-detected object cleanly with
 *    cohesive photo preservation OR crisp alpha cutout + text-occlusion fill
 */

export type Segment = {
  box: Box
  alpha: Float32Array
  forced: Uint8Array | null
  forcedColor: Uint8ClampedArray | null
  areaRatio: number
  colorStd: number
  meanColor: RGB
  saturation: number
  fillRatio: number
  ellipseIoU: number
  texture: number
  isPhoto: boolean
  colorCount: number
}

function fillHoles(mask: Uint8Array, w: number, h: number) {
  const outside = new Uint8Array(w * h)
  const stack: number[] = []
  const push = (i: number) => {
    if (!mask[i] && !outside[i]) {
      outside[i] = 1
      stack.push(i)
    }
  }
  for (let x = 0; x < w; x++) {
    push(x)
    push((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    push(y * w)
    push(y * w + w - 1)
  }
  while (stack.length) {
    const i = stack.pop()!
    const x = i % w
    const y = (i / w) | 0
    if (x > 0) push(i - 1)
    if (x < w - 1) push(i + 1)
    if (y > 0) push(i - w)
    if (y < h - 1) push(i + w)
  }
  for (let i = 0; i < w * h; i++) if (!outside[i]) mask[i] = 1
}

/**
 * Extracts a single AI-detected object region without breaking photos into pieces.
 * When `isPhoto` is true and `cutoutRecommended` is false, preserves the entire
 * interior intact with soft 2px anti-aliased borders and push-pull reconstruction
 * behind any overlapping text layers.
 */
export function matteObjectBox(
  r: Raster,
  box: Box,
  textAlpha: Float32Array,
  opts: { isPhoto: boolean; cutoutRecommended: boolean },
): Segment | null {
  const { w: W, h: H, data } = r
  const pad = opts.cutoutRecommended ? 4 : 1
  const fx0 = Math.max(0, Math.floor(box.x - pad))
  const fy0 = Math.max(0, Math.floor(box.y - pad))
  const fx1 = Math.min(W - 1, Math.ceil(box.x + box.w + pad))
  const fy1 = Math.min(H - 1, Math.ceil(box.y + box.h + pad))
  const bw = fx1 - fx0 + 1
  const bh = fy1 - fy0 + 1
  if (bw < 4 || bh < 4) return null

  const n = bw * bh
  const alpha = new Float32Array(n)
  const forced = new Uint8Array(n)
  let anyForced = false

  if (opts.isPhoto && !opts.cutoutRecommended) {
    // Cohesive photo / card extraction: preserve 100% of interior pixels so photos never shatter
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const edge = Math.min(x, y, bw - 1 - x, bh - 1 - y)
        const a = edge === 0 ? 0.6 : edge === 1 ? 0.9 : 1
        const i = y * bw + x
        alpha[i] = a
        const gx = fx0 + x
        const gy = fy0 + y
        if (textAlpha[gy * W + gx] > 0.05) {
          forced[i] = 1
          anyForced = true
        }
      }
    }
  } else {
    // Perimeter background color field estimation for cutout of graphics, logos, icons, shapes
    const ringCol = new Float32Array(n * 3)
    const ringWt = new Float32Array(n)
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const i = y * bw + x
        const gx = fx0 + x
        const gy = fy0 + y
        const p = (gy * W + gx) * 4
        ringCol[i * 3] = data[p]
        ringCol[i * 3 + 1] = data[p + 1]
        ringCol[i * 3 + 2] = data[p + 2]
        const onBorder = x <= 1 || y <= 1 || x >= bw - 2 || y >= bh - 2
        if (onBorder && textAlpha[gy * W + gx] < 0.04) ringWt[i] = 1
      }
    }
    const field = pushPull(ringCol, ringWt, bw, bh)
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const i = y * bw + x
        const gx = fx0 + x
        const gy = fy0 + y
        const p = (gy * W + gx) * 4
        const d = colorDist(data[p], data[p + 1], data[p + 2], field[i * 3], field[i * 3 + 1], field[i * 3 + 2])
        const insideInner = x >= pad && y >= pad && x < bw - pad && y < bh - pad
        if (!insideInner && d < 18) continue
        const a = smoothstep(10, 32, d)
        if (textAlpha[gy * W + gx] > 0.05) {
          // Check if neighbors around this text pixel belong to the object
          if (insideInner) {
            alpha[i] = 1
            forced[i] = 1
            anyForced = true
          }
        } else if (a > 0.04) {
          alpha[i] = a
        }
      }
    }
  }

  let forcedColor: Uint8ClampedArray | null = null
  if (anyForced) {
    const c = new Float32Array(n * 3)
    const wgt = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const gx = (i % bw) + fx0
      const gy = ((i / bw) | 0) + fy0
      const p = (gy * W + gx) * 4
      c[i * 3] = data[p]
      c[i * 3 + 1] = data[p + 1]
      c[i * 3 + 2] = data[p + 2]
      wgt[i] = alpha[i] > 0.5 && !forced[i] && textAlpha[gy * W + gx] < 0.02 ? 1 : 0
    }
    const filled = pushPull(c, wgt, bw, bh)
    forcedColor = new Uint8ClampedArray(n * 3)
    for (let i = 0; i < n * 3; i++) forcedColor[i] = filled[i]
  }

  let minx = bw
  let miny = bh
  let maxx = -1
  let maxy = -1
  let sr = 0
  let sg = 0
  let sb = 0
  let sa = 0
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x
      const a = alpha[i]
      if (a < 0.04) continue
      if (x < minx) minx = x
      if (y < miny) miny = y
      if (x > maxx) maxx = x
      if (y > maxy) maxy = y
      const p = ((fy0 + y) * W + fx0 + x) * 4
      sr += data[p] * a
      sg += data[p + 1] * a
      sb += data[p + 2] * a
      sa += a
    }
  }
  if (maxx < 0 || sa < 12) return null

  const cw = maxx - minx + 1
  const ch = maxy - miny + 1
  const cA = new Float32Array(cw * ch)
  const cF = anyForced ? new Uint8Array(cw * ch) : null
  const cC = anyForced ? new Uint8ClampedArray(cw * ch * 3) : null
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const si = (y + miny) * bw + x + minx
      const di = y * cw + x
      cA[di] = alpha[si]
      if (cF && cC && forcedColor) {
        cF[di] = forced[si]
        cC[di * 3] = forcedColor[si * 3]
        cC[di * 3 + 1] = forcedColor[si * 3 + 1]
        cC[di * 3 + 2] = forcedColor[si * 3 + 2]
      }
    }
  }

  return {
    box: { x: fx0 + minx, y: fy0 + miny, w: cw, h: ch },
    alpha: cA,
    forced: cF,
    forcedColor: cC,
    areaRatio: (cw * ch) / (W * H),
    colorStd: 30,
    meanColor: [sr / sa, sg / sa, sb / sa],
    saturation: 0.4,
    fillRatio: 0.85,
    ellipseIoU: 0.5,
    texture: 8,
    isPhoto: opts.isPhoto,
    colorCount: 3,
  }
}

export function segmentObjects(r: Raster, textAlpha: Float32Array, texts: { box: Box; bg: RGB }[]): Segment[] {
  const { w: W, h: H, data } = r
  const s = Math.min(1, 360 / Math.max(W, H))
  const low = drawableToRaster(rasterToCanvas(r), W * s, H * s)
  const lw = low.w
  const lh = low.h
  const n = lw * lh
  const lowIndex = (x: number, y: number) => Math.min(lh - 1, Math.floor(y * s)) * lw + Math.min(lw - 1, Math.floor(x * s))

  const tCount = new Float32Array(n)
  const tTotal = new Float32Array(n)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const li = lowIndex(x, y)
      tTotal[li]++
      if (textAlpha[y * W + x] > 0.3) tCount[li]++
    }
  const tFrac = new Float32Array(n)
  for (let i = 0; i < n; i++) tFrac[i] = tTotal[i] ? tCount[i] / tTotal[i] : 0
  const textIdx = new Int16Array(n).fill(-1)
  texts.forEach((t, ti) => {
    const b = t.box
    for (let y = Math.floor(b.y * s); y <= Math.min(lh - 1, Math.ceil((b.y + b.h) * s)); y++)
      for (let x = Math.floor(b.x * s); x <= Math.min(lw - 1, Math.ceil((b.x + b.w) * s)); x++)
        if (x >= 0 && y >= 0 && tFrac[y * lw + x] > 0) textIdx[y * lw + x] = ti
  })

  const { labels: raw } = kmeans(low.data, n, 10)
  const labels = modeFilter(raw, lw, lh)
  const regions = components(lw, lh, () => true, (i, j) => labels[i] === labels[j], false)
  const isBg = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const st = regions.stats[regions.ids[i]]
    const frac = st.area / n
    const edges = bitCount(st.edges)
    const onlyBottom = st.edges === 2
    isBg[i] = frac >= 0.25 || (edges >= 2 && frac >= 0.01) || (edges === 1 && !onlyBottom && frac >= 0.03) ? 1 : 0
  }
  const col = new Float32Array(n * 3)
  const wt = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    col[i * 3] = low.data[i * 4]
    col[i * 3 + 1] = low.data[i * 4 + 1]
    col[i * 3 + 2] = low.data[i * 4 + 2]
    wt[i] = isBg[i] && tFrac[i] === 0 ? 1 : 0
  }
  const field = pushPull(col, wt, lw, lh)
  const fieldAt = (fx: number, fy: number, out: number[]) => {
    const cx = Math.min(lw - 1, Math.max(0, fx * s - 0.5))
    const cy = Math.min(lh - 1, Math.max(0, fy * s - 0.5))
    const xa = Math.floor(cx)
    const ya = Math.floor(cy)
    const xb = Math.min(lw - 1, xa + 1)
    const yb = Math.min(lh - 1, ya + 1)
    const u = cx - xa
    const v = cy - ya
    for (let c = 0; c < 3; c++)
      out[c] =
        field[(ya * lw + xa) * 3 + c] * (1 - u) * (1 - v) +
        field[(ya * lw + xb) * 3 + c] * u * (1 - v) +
        field[(yb * lw + xa) * 3 + c] * (1 - u) * v +
        field[(yb * lw + xb) * 3 + c] * u * v
  }

  const fg = new Uint8Array(n)
  const underText = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    if (tFrac[i] > 0.25) {
      const ti = textIdx[i]
      if (ti >= 0) {
        const tb = texts[ti].bg
        if (colorDist(tb[0], tb[1], tb[2], field[i * 3], field[i * 3 + 1], field[i * 3 + 2]) > 22) {
          fg[i] = 1
          underText[i] = 1
        }
      }
      continue
    }
    if (isBg[i]) continue
    if (colorDist(low.data[i * 4], low.data[i * 4 + 1], low.data[i * 4 + 2], field[i * 3], field[i * 3 + 1], field[i * 3 + 2]) > 20) fg[i] = 1
  }
  const textMaskLow = new Uint8Array(n)
  for (let i = 0; i < n; i++) textMaskLow[i] = tFrac[i] > 0 ? 1 : 0
  const nearText = dilate(textMaskLow, lw, lh, 1)

  const fgD = dilate(fg, lw, lh, 1)
  const blobs = components(lw, lh, (i) => fgD[i] === 1, () => true, true)
  const minArea = n * 0.0007
  type Group = { members: number[]; minx: number; miny: number; maxx: number; maxy: number; area: number }
  let groups: Group[] = blobs.stats
    .map((st, id) => ({ members: [id], minx: st.minx, miny: st.miny, maxx: st.maxx, maxy: st.maxy, area: st.area }))
    .filter((g) => g.area >= minArea * 0.5)
  const gap = Math.max(2, Math.round(Math.max(lw, lh) * 0.012))
  let merged = true
  while (merged) {
    merged = false
    outer: for (let a = 0; a < groups.length; a++)
      for (let b = a + 1; b < groups.length; b++) {
        const A = groups[a]
        const B = groups[b]
        if (A.area > n * 0.02 || B.area > n * 0.02) continue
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
  groups = groups.filter((g) => g.area >= minArea && g.area <= n * 0.72).sort((a, b) => b.area - a.area).slice(0, 32)

  const out: Segment[] = []
  const tmp = [0, 0, 0]
  for (const g of groups) {
    const memberSet = new Set(g.members)
    const m = 2
    const gw = g.maxx - g.minx + 1 + m * 2
    const gh = g.maxy - g.miny + 1 + m * 2
    const mask = new Uint8Array(gw * gh)
    const under = new Uint8Array(gw * gh)
    let count = 0
    let nonText = 0
    let near = 0
    let lumS = 0
    let lumQ = 0
    let satS = 0
    let tex = 0
    let inN = 0
    let inS = 0
    let inQ = 0
    let inT = 0
    const hueBins = new Map<number, number>()
    for (let y = g.miny; y <= g.maxy; y++)
      for (let x = g.minx; x <= g.maxx; x++) {
        const i = y * lw + x
        if (!memberSet.has(blobs.ids[i]) || !fg[i]) continue
        const k = (y - g.miny + m) * gw + (x - g.minx + m)
        mask[k] = 1
        count++
        if (underText[i]) {
          under[k] = 1
          continue
        }
        nonText++
        if (nearText[i]) near++
        const p = i * 4
        const L = luminance(low.data[p], low.data[p + 1], low.data[p + 2])
        lumS += L
        lumQ += L * L
        const [hh, ss, ll] = rgbToHsl(low.data[p], low.data[p + 1], low.data[p + 2])
        satS += ss
        if (ss > 0.25 && ll > 0.15 && ll < 0.85) {
          const bin = Math.floor(hh / 30)
          hueBins.set(bin, (hueBins.get(bin) ?? 0) + 1)
        }
        let dT = 0
        if (x + 1 < lw) {
          const q = p + 4
          dT = Math.abs(L - luminance(low.data[q], low.data[q + 1], low.data[q + 2]))
          tex += dT
        }
        if (x > 0 && y > 0 && x < lw - 1 && y < lh - 1 && fg[i - 1] && fg[i + 1] && fg[i - lw] && fg[i + lw] && !nearText[i]) {
          inN++
          inS += L
          inQ += L * L
          inT += dT
        }
      }
    if (nonText < minArea) continue
    if (count < n * 0.005 && near / nonText > 0.8) continue
    const useIn = inN >= nonText * 0.3
    const sN = useIn ? inN : nonText
    const meanL = (useIn ? inS : lumS) / sN
    const colorStd = Math.sqrt(Math.max(0, (useIn ? inQ : lumQ) / sN - meanL * meanL))
    const texture = (useIn ? inT : tex) / sN
    const colorCount = [...hueBins.values()].filter((v) => v > nonText * 0.08).length
    const bbw = g.maxx - g.minx + 1
    const bbh = g.maxy - g.miny + 1
    const fillRatio = count / (bbw * bbh)
    let inter = 0
    let ell = 0
    for (let y = 0; y < bbh; y++)
      for (let x = 0; x < bbw; x++) {
        const ex = (x + 0.5 - bbw / 2) / (bbw / 2)
        const ey = (y + 0.5 - bbh / 2) / (bbh / 2)
        const inE = ex * ex + ey * ey <= 1
        const inM = mask[(y + m) * gw + (x + m)] === 1
        if (inE) ell++
        if (inE && inM) inter++
      }
    const ellipseIoU = inter / Math.max(1, ell + count - inter)
    const areaRatio = count / n
    // Lowered threshold so natural photos never get shredded internally
    const isPhoto = areaRatio >= 0.01 && colorStd > 20 && texture > 4.2
    if (isPhoto || fillRatio > 0.45) fillHoles(mask, gw, gh)
    const band = dilate(mask, gw, gh, 1)
    const core = erode(mask, gw, gh, 1)

    const fx0 = Math.max(0, Math.floor((g.minx - m) / s))
    const fy0 = Math.max(0, Math.floor((g.miny - m) / s))
    const fx1 = Math.min(W - 1, Math.ceil((g.maxx + m + 1) / s))
    const fy1 = Math.min(H - 1, Math.ceil((g.maxy + m + 1) / s))
    const bw = fx1 - fx0 + 1
    const bh = fy1 - fy0 + 1
    const alpha = new Float32Array(bw * bh)
    const forced = new Uint8Array(bw * bh)
    let anyForced = false
    let tminx = bw
    let tminy = bh
    let tmaxx = -1
    let tmaxy = -1
    let sr = 0
    let sg = 0
    let sb = 0
    let sa = 0
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        const gx = x + fx0
        const gy = y + fy0
        const lx = Math.floor((gx + 0.5) * s) - g.minx + m
        const ly = Math.floor((gy + 0.5) * s) - g.miny + m
        if (lx < 0 || ly < 0 || lx >= gw || ly >= gh) continue
        const mi = ly * gw + lx
        if (!band[mi]) continue
        const p = (gy * W + gx) * 4
        let a: number
        if (mask[mi] && textAlpha[gy * W + gx] > 0.04 && (under[mi] || core[mi])) {
          a = 1
          forced[y * bw + x] = 1
          anyForced = true
        } else if (isPhoto && core[mi]) a = 1
        else {
          fieldAt(gx, gy, tmp)
          a = smoothstep(10, 36, colorDist(data[p], data[p + 1], data[p + 2], tmp[0], tmp[1], tmp[2]))
        }
        if (a < 0.03) continue
        alpha[y * bw + x] = a
        if (x < tminx) tminx = x
        if (y < tminy) tminy = y
        if (x > tmaxx) tmaxx = x
        if (y > tmaxy) tmaxy = y
        if (!forced[y * bw + x]) {
          sr += data[p] * a
          sg += data[p + 1] * a
          sb += data[p + 2] * a
          sa += a
        }
      }
    if (tmaxx < 0 || sa < 20) continue

    let forcedColor: Uint8ClampedArray | null = null
    if (anyForced) {
      const c = new Float32Array(bw * bh * 3)
      const wgt = new Float32Array(bw * bh)
      for (let i = 0; i < bw * bh; i++) {
        const gx = (i % bw) + fx0
        const gy = ((i / bw) | 0) + fy0
        const p = (gy * W + gx) * 4
        c[i * 3] = data[p]
        c[i * 3 + 1] = data[p + 1]
        c[i * 3 + 2] = data[p + 2]
        wgt[i] = alpha[i] > 0.6 && !forced[i] && textAlpha[gy * W + gx] < 0.02 ? 1 : 0
      }
      const filled = pushPull(c, wgt, bw, bh)
      forcedColor = new Uint8ClampedArray(bw * bh * 3)
      for (let i = 0; i < bw * bh * 3; i++) forcedColor[i] = filled[i]
    }
    const cw = tmaxx - tminx + 1
    const ch = tmaxy - tminy + 1
    const cA = new Float32Array(cw * ch)
    const cF = anyForced ? new Uint8Array(cw * ch) : null
    const cC = anyForced ? new Uint8ClampedArray(cw * ch * 3) : null
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        const si = (y + tminy) * bw + x + tminx
        const di = y * cw + x
        cA[di] = alpha[si]
        if (cF && cC && forcedColor) {
          cF[di] = forced[si]
          cC[di * 3] = forcedColor[si * 3]
          cC[di * 3 + 1] = forcedColor[si * 3 + 1]
          cC[di * 3 + 2] = forcedColor[si * 3 + 2]
        }
      }
    out.push({
      box: { x: fx0 + tminx, y: fy0 + tminy, w: cw, h: ch },
      alpha: cA,
      forced: cF,
      forcedColor: cC,
      areaRatio,
      colorStd,
      meanColor: [sr / sa, sg / sa, sb / sa],
      saturation: satS / nonText,
      fillRatio,
      ellipseIoU,
      texture,
      isPhoto,
      colorCount,
    })
  }
  return out
}
