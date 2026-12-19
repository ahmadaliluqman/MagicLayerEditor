import type { TextLayer } from './types'

let measureCtx: CanvasRenderingContext2D | null = null
const ctx = () => (measureCtx ??= document.createElement('canvas').getContext('2d')!)

export const fontStyleOf = (l: Pick<TextLayer, 'italic' | 'fontWeight'>) => `${l.italic ? 'italic ' : ''}${l.fontWeight}`

export const cssFont = (l: Pick<TextLayer, 'italic' | 'fontWeight' | 'fontSize' | 'fontFamily'>) =>
  `${fontStyleOf(l)} ${l.fontSize}px "${l.fontFamily}"`

/** Measures live text the same way Konva lays it out (alphabetic baseline mode). */
export function measureText(l: TextLayer) {
  const c = ctx()
  c.font = cssFont(l)
  const lines = l.text.split(/\r?\n/)
  let width = 0
  for (const line of lines) {
    const w = c.measureText(line).width + l.letterSpacing * Math.max(0, [...line].length)
    if (w > width) width = w
  }
  const m = c.measureText('M')
  const fontAscent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent
  const fontDescent = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent
  const lhPx = l.lineHeight * l.fontSize
  const baseline = (fontAscent - fontDescent) / 2 + lhPx / 2
  const firstInkAscent = c.measureText(lines[0] || 'M').actualBoundingBoxAscent
  return {
    width: Math.ceil(width) + 2,
    height: Math.ceil(lines.length * lhPx),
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
  // raster boxes carry a 3px matte margin around the ink
  let x = l.x + 2
  if (l.align === 'center') x = l.x + l.width / 2 - m.width / 2
  else if (l.align === 'right') x = l.x + l.width - m.width - 2
  return { ...l, raster: null, x, y: l.y + 3 - m.inkTop, width: m.width, height: m.height }
}

/** Fits a font size so `text` rendered in the given font spans `targetWidth` pixels. */
export function fitFontSize(text: string, family: string, weight: number, targetWidth: number) {
  const c = ctx()
  c.font = `${weight} 100px "${family}"`
  const w = c.measureText(text).width
  return w > 0 ? (targetWidth / w) * 100 : 0
}
