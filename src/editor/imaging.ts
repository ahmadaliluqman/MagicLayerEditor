import { useEffect, useState } from 'react'
import { fromHex, hslToRgb, luminance, rgbToHsl } from '../lib/color'
import type { ImageAdjust } from '../lib/types'
import { loadImage } from '../lib/vision'

const imageCache = new Map<string, Promise<HTMLImageElement>>()

export function getImage(src: string) {
  let p = imageCache.get(src)
  if (!p) {
    p = loadImage(src)
    imageCache.set(src, p)
    p.catch(() => imageCache.delete(src))
  }
  return p
}

export function useImage(src: string | null | undefined) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    let alive = true
    if (!src) {
      setImg(null)
      return
    }
    getImage(src)
      .then((i) => alive && setImg(i))
      .catch(() => alive && setImg(null))
    return () => {
      alive = false
    }
  }, [src])
  return img
}

type Processed = HTMLCanvasElement | HTMLImageElement
const processed = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>()
const meanLum = new WeakMap<HTMLImageElement, number>()

export const isNeutral = (a: ImageAdjust, flipX = false, flipY = false) =>
  !a.tint && !a.hue && !a.saturation && !a.brightness && !a.contrast && !a.blur && !flipX && !flipY

/**
 * Applies recolor (luminance-preserving tint), HSL adjustments and flip to an
 * image layer. Results are memoised per source image and settings.
 */
export function processImage(img: HTMLImageElement, a: ImageAdjust, flipX = false, flipY = false): Processed {
  if (isNeutral(a, flipX, flipY)) return img
  const key = `${a.tint}|${a.preserveShading}|${a.hue}|${a.saturation}|${a.brightness}|${a.contrast ?? 0}|${a.blur ?? 0}|${flipX}|${flipY}`
  let cache = processed.get(img)
  if (!cache) {
    cache = new Map()
    processed.set(img, cache)
  }
  const hit = cache.get(key)
  if (hit) return hit
  const w = img.naturalWidth
  const h = img.naturalHeight
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.translate(flipX ? w : 0, flipY ? h : 0)
  ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1)
  const filters = [a.contrast ? `contrast(${100 + a.contrast}%)` : '', a.blur ? `blur(${a.blur}px)` : ''].filter(Boolean).join(' ')
  if (filters) ctx.filter = filters
  ctx.drawImage(img, 0, 0)
  ctx.filter = 'none'
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  const id = ctx.getImageData(0, 0, w, h)
  const d = id.data
  if (a.tint) {
    const t = fromHex(a.tint)
    let Lm = meanLum.get(img)
    if (Lm === undefined) {
      let s = 0
      let n = 0
      for (let i = 0; i < d.length; i += 4) {
        const al = d[i + 3] / 255
        s += luminance(d[i], d[i + 1], d[i + 2]) * al
        n += al
      }
      Lm = Math.max(8, n ? s / n : 128)
      meanLum.set(img, Lm)
    }
    const headroom = Math.max(0.001, 255 / Lm - 1)
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue
      if (!a.preserveShading) {
        d[i] = t[0]; d[i + 1] = t[1]; d[i + 2] = t[2]
        continue
      }
      const ratio = luminance(d[i], d[i + 1], d[i + 2]) / Lm
      for (let ch = 0; ch < 3; ch++)
        d[i + ch] = ratio <= 1 ? t[ch] * ratio : t[ch] + (255 - t[ch]) * Math.min(1, (ratio - 1) / headroom)
    }
  }
  if (a.hue || a.saturation || a.brightness) {
    const sMul = 1 + a.saturation / 100
    const b = a.brightness / 100
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue
      let [hh, ss, ll] = rgbToHsl(d[i], d[i + 1], d[i + 2])
      hh += a.hue
      ss = Math.max(0, Math.min(1, ss * sMul))
      ll = b > 0 ? ll + (1 - ll) * b : ll + ll * b
      const [r, g, bb] = hslToRgb(hh, ss, ll)
      d[i] = r; d[i + 1] = g; d[i + 2] = bb
    }
  }
  ctx.putImageData(id, 0, 0)
  if (cache.size > 24) cache.delete(cache.keys().next().value!)
  cache.set(key, c)
  return c
}

export function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

/** Extracts a small, well-separated palette from an image for color pickers. */
export async function extractPalette(src: string, count = 8): Promise<string[]> {
  const img = await getImage(src)
  const s = Math.min(1, 120 / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * s))
  c.height = Math.max(1, Math.round(img.naturalHeight * s))
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, c.width, c.height)
  const d = ctx.getImageData(0, 0, c.width, c.height).data
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
  for (let i = 0; i < d.length; i += 4) {
    const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4)
    const e = buckets.get(k) ?? { n: 0, r: 0, g: 0, b: 0 }
    e.n++; e.r += d[i]; e.g += d[i + 1]; e.b += d[i + 2]
    buckets.set(k, e)
  }
  const sorted = [...buckets.values()].sort((a, b) => b.n - a.n).map((e) => [e.r / e.n, e.g / e.n, e.b / e.n])
  const out: number[][] = []
  for (const c1 of sorted) {
    if (out.every((c2) => Math.hypot(c1[0] - c2[0], c1[1] - c2[1], c1[2] - c2[2]) > 48)) out.push(c1)
    if (out.length >= count) break
  }
  return out.map((c1) => '#' + c1.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''))
}

export function downloadURL(url: string, filename: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}
