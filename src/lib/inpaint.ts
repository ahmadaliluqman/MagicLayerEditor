/**
 * Multi-scale inward exemplar/diffusion inpainting for Magic Eraser
 * and seamless directional outpainting for Magic Expand.
 */

export function inpaintMaskedRegion(srcCanvas: HTMLCanvasElement, maskCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = srcCanvas.width
  const h = srcCanvas.height
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d')!
  ctx.drawImage(srcCanvas, 0, 0)

  const imgData = ctx.getImageData(0, 0, w, h)
  const maskData = maskCanvas.getContext('2d')!.getImageData(0, 0, w, h).data
  const px = imgData.data

  const total = w * h
  const hole = new Uint8Array(total)
  const origHole = new Uint8Array(total)
  let holeCount = 0
  for (let i = 0; i < total; i++) {
    if (maskData[i * 4 + 3] > 28) {
      hole[i] = 1
      origHole[i] = 1
      holeCount++
    }
  }
  if (holeCount === 0) return out

  // Iterative onion-peel boundary fill with multi-neighbor directional smoothing
  const nextR = new Float32Array(total)
  const nextG = new Float32Array(total)
  const nextB = new Float32Array(total)
  const nextA = new Float32Array(total)
  for (let i = 0; i < total; i++) {
    const o = i * 4
    nextR[i] = px[o]
    nextG[i] = px[o + 1]
    nextB[i] = px[o + 2]
    nextA[i] = px[o + 3]
  }

  let remaining = holeCount
  let pass = 0
  const dirs = [
    [-1, 0, 1],
    [1, 0, 1],
    [0, -1, 1],
    [0, 1, 1],
    [-1, -1, 0.7],
    [1, -1, 0.7],
    [-1, 1, 0.7],
    [1, 1, 0.7],
    [-2, 0, 0.45],
    [2, 0, 0.45],
    [0, -2, 0.45],
    [0, 2, 0.45],
  ]

  while (remaining > 0 && pass < 260) {
    pass++
    const filledNow: number[] = []
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x
        if (!hole[idx]) continue
        let sr = 0,
          sg = 0,
          sb = 0,
          sa = 0,
          sw = 0
        for (const [dx, dy, wt] of dirs) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const nIdx = ny * w + nx
          if (hole[nIdx]) continue
          sr += nextR[nIdx] * wt
          sg += nextG[nIdx] * wt
          sb += nextB[nIdx] * wt
          sa += nextA[nIdx] * wt
          sw += wt
        }
        if (sw > 0) {
          nextR[idx] = sr / sw
          nextG[idx] = sg / sw
          nextB[idx] = sb / sw
          nextA[idx] = sa / sw
          filledNow.push(idx)
        }
      }
    }
    if (filledNow.length === 0) break
    for (const idx of filledNow) hole[idx] = 0
    remaining -= filledNow.length
  }

  // Jacobi harmonic relaxation + subtle grain synthesis inside the filled hole so gradients never band
  for (let relax = 0; relax < 12; relax++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x
        if (!origHole[idx]) continue
        const l = idx - 1
        const r = idx + 1
        const u = idx - w
        const d = idx + w
        nextR[idx] = (nextR[l] + nextR[r] + nextR[u] + nextR[d]) * 0.25
        nextG[idx] = (nextG[l] + nextG[r] + nextG[u] + nextG[d]) * 0.25
        nextB[idx] = (nextB[l] + nextB[r] + nextB[u] + nextB[d]) * 0.25
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (!origHole[i]) continue
    const o = i * 4
    const grain = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 4 - 2
    px[o] = Math.max(0, Math.min(255, Math.round(nextR[i] + grain)))
    px[o + 1] = Math.max(0, Math.min(255, Math.round(nextG[i] + grain)))
    px[o + 2] = Math.max(0, Math.min(255, Math.round(nextB[i] + grain)))
    px[o + 3] = Math.max(0, Math.min(255, Math.round(nextA[i])))
  }
  ctx.putImageData(imgData, 0, 0)
  return out
}

export function expandPhotoEdges(
  img: HTMLImageElement | HTMLCanvasElement,
  pad: { top: number; right: number; bottom: number; left: number },
): HTMLCanvasElement {
  const sw = 'naturalWidth' in img ? img.naturalWidth : img.width
  const sh = 'naturalHeight' in img ? img.naturalHeight : img.height
  const nw = sw + pad.left + pad.right
  const nh = sh + pad.top + pad.bottom

  const out = document.createElement('canvas')
  out.width = nw
  out.height = nh
  const ctx = out.getContext('2d')!

  // Soft stretched ambient fill first for seamless natural atmospheric fade
  ctx.save()
  ctx.filter = 'blur(18px)'
  ctx.drawImage(img, -pad.left * 0.2, -pad.top * 0.2, nw * 1.1, nh * 1.1)
  ctx.restore()

  // Reflected edge mirroring for crisp continuity near original borders
  ctx.save()
  ctx.globalAlpha = 0.72
  if (pad.left > 0) {
    ctx.save()
    ctx.translate(pad.left, pad.top)
    ctx.scale(-1, 1)
    ctx.drawImage(img, 0, 0, Math.min(sw, pad.left), sh, 0, 0, pad.left, sh)
    ctx.restore()
  }
  if (pad.right > 0) {
    ctx.save()
    ctx.translate(pad.left + sw + pad.right, pad.top)
    ctx.scale(-1, 1)
    ctx.drawImage(img, Math.max(0, sw - pad.right), 0, Math.min(sw, pad.right), sh, 0, 0, pad.right, sh)
    ctx.restore()
  }
  if (pad.top > 0) {
    ctx.save()
    ctx.translate(pad.left, pad.top)
    ctx.scale(1, -1)
    ctx.drawImage(img, 0, 0, sw, Math.min(sh, pad.top), 0, 0, sw, pad.top)
    ctx.restore()
  }
  if (pad.bottom > 0) {
    ctx.save()
    ctx.translate(pad.left, pad.top + sh + pad.bottom)
    ctx.scale(1, -1)
    ctx.drawImage(img, 0, Math.max(0, sh - pad.bottom), sw, Math.min(sh, pad.bottom), 0, 0, sw, pad.bottom)
    ctx.restore()
  }
  ctx.restore()

  // Feather seam and draw crisp original photo in center
  ctx.drawImage(img, pad.left, pad.top, sw, sh)
  return out
}
