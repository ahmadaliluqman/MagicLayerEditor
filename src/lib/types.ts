export type Box = { x: number; y: number; w: number; h: number }

export type Shadow = { enabled: boolean; color: string; blur: number; x: number; y: number; opacity: number }

export const BLEND_MODES = ['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-burn', 'color-dodge', 'difference'] as const
export type Blend = (typeof BLEND_MODES)[number]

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
  /** Area of the original image this layer was cut from (enables the Restore brush) */
  originBox?: Box
  shadow?: Shadow
  blend?: Blend
}

export type ImageAdjust = {
  hue: number
  saturation: number
  brightness: number
  contrast?: number
  blur?: number
  /** Recolor target. null = keep original colors */
  tint: string | null
  /** When tinting, keep the original light/shadow detail */
  preserveShading: boolean
}

export type Crop = { t: number; r: number; b: number; l: number }

export type ImageLayer = LayerBase & {
  type: 'image'
  kind: 'graphic' | 'logo' | 'photo' | 'icon' | 'shape' | 'upload'
  src: string
  /** Untouched source of an uploaded image (Restore brush) */
  pristineSrc?: string
  flipX: boolean
  flipY?: boolean
  cornerRadius?: number
  crop?: Crop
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
  uppercase?: boolean
  fill: string
  stroke?: string
  strokeWidth?: number
  align: 'left' | 'center' | 'right'
  letterSpacing: number
  lineHeight: number
  /** Pixel-perfect cutout of the original glyphs. Shown until the text content or font is edited. */
  raster: string | null
  /** Ink color detected in the original image (raster recolors when fill differs) */
  originalFill?: string
}

export type ShapeLayer = LayerBase & {
  type: 'shape'
  shape: 'rect' | 'ellipse' | 'triangle' | 'star' | 'line'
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
  contrast: 0,
  blur: 0,
  tint: null,
  preserveShading: true,
}

export const DEFAULT_SHADOW: Shadow = { enabled: false, color: '#000000', blur: 24, x: 0, y: 12, opacity: 0.35 }

export const uid = () => Math.random().toString(36).slice(2, 10)

export const displayText = (l: TextLayer) => (l.uppercase ? l.text.toUpperCase() : l.text)
