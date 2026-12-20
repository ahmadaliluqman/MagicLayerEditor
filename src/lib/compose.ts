import { dilate, makeCanvas, ctx2d, type Box, type Raster } from './vision'

/**
 * Exact-reconstruction layer compositing.
 *
 * Layers are processed bottom→top over the inpainted plate. For every pixel in
 * a layer's support we compute the smallest alpha that can reproduce the
 * original pixel O from the current composite C, raise the estimated matte to
 * at least that value and solve F = C + (O − C) / a. The stack therefore
 * recomposes to the original image (within ±2 levels), while each layer still
 * carries background-free colors so it can be moved, recolored or removed.
 */

export type Matte = {
  box: Box
  alpha: Float32Array
  forced?: Uint8Array | null
  forcedColor?: Uint8ClampedArray | null
}

export type Composed = { box: Box; canvas: HTMLCanvasElement } | null

const expand = (b: Box, r: number, W: number, H: number): Box => {
  const x0 = Math.max(0, b.x - r)
  const y0 = Math.max(0, b.y - r)
  const x1 = Math.min(W, b.x + b.w + r)
  const y1 = Math.min(H, b.y + b.h + r)
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

function support(m: Matte, W: number, H: number, radius: number) {
  const ex = expand(m.box, radius, W, H)
  const mask = new Uint8Array(ex.w * ex.h)
  for (let y = 0; y < m.box.h; y++)
    for (let x = 0; x < m.box.w; x++)
      if (m.alpha[y * m.box.w + x] > 0.02) mask[(y + m.box.y - ex.y) * ex.w + (x + m.box.x - ex.x)] = 1
  return { ex, mask: dilate(mask, ex.w, ex.h, radius) }
}

/** Union of all layer supports — the region the background must be rebuilt in. */
export function holeFromMattes(W: number, H: number, mattes: Matte[], radius: number) {
  const hole = new Uint8Array(W * H)
  for (const m of mattes) {
    const { ex, mask } = support(m, W, H, radius)
    for (let y = 0; y < ex.h; y++)
      for (let x = 0; x < ex.w; x++) if (mask[y * ex.w + x]) hole[(y + ex.y) * W + x + ex.x] = 1
  }
  return hole
}

export function composeExact(O: Raster, plate: Raster, mattes: Matte[], radius: number, tol = 2): Composed[] {
  const { w: W, h: H } = O
  const od = O.data
  const C = new Uint8ClampedArray(plate.data)
  return mattes.map((m) => {
    const { ex, mask } = support(m, W, H, radius)
    const out = new Uint8ClampedArray(ex.w * ex.h * 4)
    let minx = ex.w, miny = ex.h, maxx = -1, maxy = -1
    for (let y = 0; y < ex.h; y++)
      for (let x = 0; x < ex.w; x++) {
        const li = y * ex.w + x
        if (!mask[li]) continue
        const gx = x + ex.x
        const gy = y + ex.y
        const gi = (gy * W + gx) * 4
        const mx = gx - m.box.x
        const my = gy - m.box.y
        const inside = mx >= 0 && my >= 0 && mx < m.box.w && my < m.box.h
        const mi = inside ? my * m.box.w + mx : -1
        let a = inside ? m.alpha[mi] : 0
        const o = li * 4
        if (inside && m.forced && m.forced[mi] && m.forcedColor) {
          a = 1
          out[o] = m.forcedColor[mi * 3]
          out[o + 1] = m.forcedColor[mi * 3 + 1]
          out[o + 2] = m.forcedColor[mi * 3 + 2]
        } else {
          let amin = 0
          for (let c = 0; c < 3; c++) {
            const ov = od[gi + c]
            const cv = C[gi + c]
            if (ov > cv + tol) amin = Math.max(amin, (ov - tol - cv) / (255 - cv))
            else if (ov < cv - tol) amin = Math.max(amin, (cv - ov - tol) / cv)
          }
          a = Math.max(a, amin)
          if (a < 1 / 255) continue
          a = Math.min(1, Math.ceil(a * 255) / 255)
          for (let c = 0; c < 3; c++) out[o + c] = C[gi + c] + (od[gi + c] - C[gi + c]) / a
        }
        out[o + 3] = Math.round(a * 255)
        const aa = out[o + 3] / 255
        for (let c = 0; c < 3; c++) C[gi + c] = out[o + c] * aa + C[gi + c] * (1 - aa)
        if (x < minx) minx = x
        if (y < miny) miny = y
        if (x > maxx) maxx = x
        if (y > maxy) maxy = y
      }
    if (maxx < 0) return null
    const cw = maxx - minx + 1
    const ch = maxy - miny + 1
    const canvas = makeCanvas(cw, ch)
    const ctx = ctx2d(canvas)
    const img = ctx.createImageData(cw, ch)
    for (let y = 0; y < ch; y++) img.data.set(out.subarray(((y + miny) * ex.w + minx) * 4, ((y + miny) * ex.w + minx + cw) * 4), y * cw * 4)
    ctx.putImageData(img, 0, 0)
    return { box: { x: ex.x + minx, y: ex.y + miny, w: cw, h: ch }, canvas }
  })
}

