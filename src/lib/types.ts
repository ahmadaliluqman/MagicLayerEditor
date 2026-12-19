export type LayerBase = {
  id: string
  name: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  opacity: number
  visible: boolean
  locked: boolean
  /** True when the layer was extracted from the uploaded photo by the analysis engine */
  detected?: boolean
}

export type ImageAdjust = {
  hue: number
  saturation: number
  brightness: number
  /** Recolor target. null = keep original colors */
  tint: string | null
  /** When tinting, keep the original light/shadow detail */
  preserveShading: boolean
}

export type ImageLayer = LayerBase & {
  type: 'image'
  kind: 'graphic' | 'logo' | 'photo' | 'upload'
  src: string
  flipX: boolean
  adjust: ImageAdjust
}

export type TextLayer = LayerBase & {
  type: 'text'
  text: string
  fontFamily: string
  fontSize: number
  fontWeight: 400 | 500 | 600 | 700 | 800
  italic: boolean
  underline: boolean
  fill: string
  align: 'left' | 'center' | 'right'
  letterSpacing: number
  lineHeight: number
  /** Pixel-perfect cutout of the original glyphs. Shown until the text content or font is edited. */
  raster: string | null
  /** Ink color detected in the original image (raster recolors when fill differs) */
  originalFill?: string
  /** Live-text placement used once the raster is replaced by live text */
  liveX?: number
  liveY?: number
}

export type ShapeLayer = LayerBase & {
  type: 'shape'
  shape: 'rect' | 'ellipse' | 'triangle' | 'star'
  fill: string
  stroke: string
  strokeWidth: number
  cornerRadius: number
}

export type Layer = ImageLayer | TextLayer | ShapeLayer

export type Background = {
  mode: 'clean' | 'original' | 'color' | 'gradient' | 'image' | 'transparent'
  color: string
  gradient: { from: string; to: string; angle: number }
  image: string | null
  cleanSrc: string
  originalSrc: string
}

export type Doc = {
  width: number
  height: number
  /** Ratio between the original upload size and the working document size */
  exportScale: number
  name: string
  layers: Layer[]
  background: Background
}

export const DEFAULT_ADJUST: ImageAdjust = {
  hue: 0,
  saturation: 0,
  brightness: 0,
  tint: null,
  preserveShading: true,
}

export const uid = () => Math.random().toString(36).slice(2, 10)
