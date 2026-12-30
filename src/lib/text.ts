import { displayText, type TextLayer } from './types'

let measureCtx: CanvasRenderingContext2D | null = null
const ctx = () => (measureCtx ??= document.createElement('canvas').getContext('2d')!)

const RTL_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u0590-\u05FF]/

export function detectDirection(text: string): 'rtl' | 'ltr' {
  return RTL_RE.test(text) ? 'rtl' : 'ltr'
}

export function effectiveDir(l: Pick<TextLayer, 'dir' | 'text'>): 'rtl' | 'ltr' {
  if (l.dir === 'rtl' || l.dir === 'ltr') return l.dir
  return detectDirection(l.text)
}

export const fontStyleOf = (l: Pick<TextLayer, 'italic' | 'fontWeight'>) => `${l.italic ? 'italic ' : ''}${l.fontWeight}`

export const cssFont = (l: Pick<TextLayer, 'italic' | 'fontWeight' | 'fontSize' | 'fontFamily'>) =>
  `${fontStyleOf(l)} ${l.fontSize}px "${l.fontFamily}"`

/** Measures live text including Urdu/RTL and curved-arc bounds. */
export function measureText(l: TextLayer) {
  const c = ctx()
  c.font = cssFont(l)
  const lines = displayText(l).split(/\r?\n/)
  let width = 0
  for (const line of lines) {
    const w = c.measureText(line).width + l.letterSpacing * Math.max(0, [...line].length)
    if (w > width) width = w
  }
  const m = c.measureText('M')
  const fontAscent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent
  const fontDescent = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent
  const isUrdu = /Nastaliq|Gulzar/i.test(l.fontFamily)
  const lhPx = Math.max(l.lineHeight, isUrdu ? 1.55 : l.lineHeight) * l.fontSize
  const baseline = (fontAscent - fontDescent) / 2 + lhPx / 2
  const firstInkAscent = c.measureText(lines[0] || 'M').actualBoundingBoxAscent
  const padW = isUrdu ? 16 : 6
  const baseW = Math.ceil(width) + padW
  const baseH = Math.ceil(lines.length * lhPx) + (isUrdu ? Math.round(l.fontSize * 0.35) : 4)
  const curveAmt = Math.abs(l.curve ?? 0)
  if (curveAmt > 1) {
    const arcLift = Math.round((curveAmt / 100) * baseW * 0.36)
    return {
      width: baseW + 24,
      height: baseH + arcLift + 16,
      inkTop: baseline - firstInkAscent,
    }
  }
  return {
    width: baseW,
    height: baseH,
    inkTop: baseline - firstInkAscent,
  }
}

/** Recomputes the box of a live text layer while keeping its alignment anchor fixed. */
export function relayout(prev: TextLayer, next: TextLayer): TextLayer {
  const m = measureText(next)
  let x = next.x
  if (next.align === 'center') x = prev.x + prev.width / 2 - m.width / 2
  else if (next.align === 'right') x = prev.x + prev.width - m.width
  return { ...next, x, width: m.width, height: m.height }
}

/** Converts a raster (original pixels) text layer into live text positioned over the original ink. */
export function toLive(l: TextLayer): TextLayer {
  const m = measureText(l)
  let x = l.x + 2
  if (l.align === 'center') x = l.x + l.width / 2 - m.width / 2
  else if (l.align === 'right') x = l.x + l.width - m.width - 2
  return { ...l, raster: null, x, y: l.y + 3 - m.inkTop, width: m.width, height: m.height }
}
