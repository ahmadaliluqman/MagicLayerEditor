export type Box = { x: number; y: number; w: number; h: number }

export type Shadow = { enabled: boolean; color: string; blur: number; x: number; y: number; opacity: number }

export const BLEND_MODES = [
  'source-over',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-burn',
  'color-dodge',
  'difference',
] as const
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
  /** Area of the original image this layer was cut from (enables the Restore brush & Re-extract) */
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

export type FrameMask =
  | 'none'
  | 'circle'
  | 'rounded'
  | 'arch'
  | 'polaroid'
  | 'star'
  | 'hexagon'
  | 'diamond'
  | 'heart'
  | 'pill'

export type ImageLayer = LayerBase & {
  type: 'image'
  kind: 'graphic' | 'logo' | 'photo' | 'icon' | 'shape' | 'upload'
  src: string
  /** Untouched source of an uploaded image (Restore brush) */
  pristineSrc?: string
  flipX: boolean
  flipY?: boolean
  cornerRadius?: number
  frame?: FrameMask
  isPlaceholder?: boolean
  crop?: Crop
  adjust: ImageAdjust
}

export type TextGradient = {
  from: string
  to: string
  angle: number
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
  fillMode?: 'solid' | 'gradient'
  gradient?: TextGradient
  stroke?: string
  strokeWidth?: number
  align: 'left' | 'center' | 'right'
  dir?: 'ltr' | 'rtl' | 'auto'
  lang?: string
  curve?: number
  letterSpacing: number
  lineHeight: number
  /** Pixel-perfect cutout of the original glyphs. Shown until the text content or font is edited. */
  raster: string | null
  /** Ink color detected in the original image (raster recolors when fill differs) */
  originalFill?: string
}

export type ShapeKind =
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'star'
  | 'line'
  | 'polygon'
  | 'diamond'
  | 'pill'
  | 'heart'
  | 'arrow'
  | 'bubble'
  | 'badge'

export type ShapeLayer = LayerBase & {
  type: 'shape'
  shape: ShapeKind
  fill: string
  gradient?: TextGradient | null
  stroke: string
  strokeWidth: number
  cornerRadius: number
}

export type MotionSceneItem = {
  kind: 'circle' | 'rect' | 'star' | 'wave' | 'text'
  x: number
  y: number
  size: number
  color: string
  text?: string
  anim: 'float' | 'pulse' | 'orbit' | 'slide'
  speed: number
}

export type MotionSceneSpec = {
  title: string
  bgFrom: string
  bgTo: string
  durationSec: number
  items: MotionSceneItem[]
}

export type VideoLayer = LayerBase & {
  type: 'video'
  src?: string
  posterSrc: string
  motionSpec?: MotionSceneSpec
  playing?: boolean
  loop?: boolean
  muted?: boolean
}

export type Layer = ImageLayer | TextLayer | ShapeLayer | VideoLayer

export type Background = {
  mode: 'clean' | 'original' | 'color' | 'gradient' | 'image' | 'transparent'
  color: string
  gradient: { from: string; to: string; angle: number }
  image: string | null
  cleanSrc: string
  originalSrc: string
}

export type FontPairing = {
  headingFont: string
  bodyFont: string
  mood: string
}

export type DocPage = {
  id: string
  name: string
  width: number
  height: number
  exportScale: number
  layers: Layer[]
  background: Background
}

export type Doc = {
  id?: string
  updatedAt?: number
  width: number
  height: number
  /** Ratio between the original upload size and the working document size */
  exportScale: number
  name: string
  layers: Layer[]
  background: Background
  pages?: DocPage[]
  activePageIndex?: number
  aiInsights?: {
    aiUsed: boolean
    aiError?: string
    backgroundDesc?: string
    fontPairings?: FontPairing[]
  }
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

export function ensureDocPages(doc: Doc): Doc {
  const existingPages = doc.pages && doc.pages.length > 0 ? doc.pages : null
  const idx = Math.max(0, Math.min((existingPages?.length ?? 1) - 1, doc.activePageIndex ?? 0))
  if (!existingPages) {
    return {
      ...doc,
      activePageIndex: 0,
      pages: [
        {
          id: uid(),
          name: 'Page 1',
          width: doc.width,
          height: doc.height,
          exportScale: doc.exportScale,
          layers: doc.layers,
          background: doc.background,
        },
      ],
    }
  }
  const pages = existingPages.map((pg, i) =>
    i === idx
      ? {
          ...pg,
          width: doc.width,
          height: doc.height,
          exportScale: doc.exportScale,
          layers: doc.layers,
          background: doc.background,
        }
      : pg,
  )
  return { ...doc, pages, activePageIndex: idx }
}

export function switchDocPage(doc: Doc, nextIndex: number): Doc {
  const normalized = ensureDocPages(doc)
  const pages = normalized.pages!
  const targetIdx = Math.max(0, Math.min(pages.length - 1, nextIndex))
  const target = pages[targetIdx]
  return {
    ...normalized,
    activePageIndex: targetIdx,
    width: target.width,
    height: target.height,
    exportScale: target.exportScale,
    layers: target.layers,
    background: target.background,
  }
}
