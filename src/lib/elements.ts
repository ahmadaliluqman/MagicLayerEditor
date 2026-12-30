export type ElementCategory = 'Shapes' | 'Icons' | 'Arrows' | 'Frames' | 'Stickers' | 'Decorative' | 'Gradients'

export type DesignElement = {
  id: string
  name: string
  category: ElementCategory
  tags: string[]
  kind: 'svg' | 'gradient'
  svg?: string
  gradient?: { from: string; to: string; angle: number }
}

const wrapSvg = (inner: string, viewBox = '0 0 200 200') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="200" height="200">${inner}</svg>`

export const svgToDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

export const ELEMENT_CATEGORIES: ElementCategory[] = ['Shapes', 'Icons', 'Arrows', 'Frames', 'Stickers', 'Decorative', 'Gradients']

export const DESIGN_ELEMENTS: DesignElement[] = [
  // Arrows
  {
    id: 'arrow-right',
    name: 'Bold Right Arrow',
    category: 'Arrows',
    tags: ['arrow', 'direction', 'next', 'pointer'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M24 100h134m0 0-42-42m42 42-42 42" fill="none" stroke="#18181b" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>`),
  },
  {
    id: 'arrow-curved',
    name: 'Curved Callout Arrow',
    category: 'Arrows',
    tags: ['arrow', 'curved', 'handwritten', 'callout'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M32 156C36 82 88 46 164 56m0 0-32-24m32 24-26 30" fill="none" stroke="#7c3aed" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`),
  },
  {
    id: 'arrow-double',
    name: 'Double Arrow',
    category: 'Arrows',
    tags: ['arrow', 'bidirectional', 'sync'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M34 100h132M66 68l-32 32 32 32M134 68l32 32-32 32" fill="none" stroke="#18181b" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`),
  },
  {
    id: 'arrow-chevron',
    name: 'Triple Chevron',
    category: 'Arrows',
    tags: ['chevron', 'arrow', 'fast', 'forward'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M36 52l44 48-44 48M86 52l44 48-44 48M136 52l44 48-44 48" fill="none" stroke="#f97316" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`),
  },
  {
    id: 'arrow-dashed',
    name: 'Dashed Loop Arrow',
    category: 'Arrows',
    tags: ['dashed', 'arrow', 'loop', 'journey'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M26 144c44-84 96-84 142-22" fill="none" stroke="#0f172a" stroke-width="10" stroke-dasharray="14 14" stroke-linecap="round"/><path d="M138 122l32 2-6-30" fill="none" stroke="#0f172a" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`),
  },

  // Icons
  {
    id: 'icon-sparkle',
    name: 'Sparkle Star',
    category: 'Icons',
    tags: ['sparkle', 'star', 'magic', 'ai'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M100 18l18 64 64 18-64 18-18 64-18-64-64-18 64-18z" fill="#7c3aed"/>`),
  },
  {
    id: 'icon-crown',
    name: 'Royal Crown',
    category: 'Icons',
    tags: ['crown', 'king', 'premium', 'vip'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M28 152h144l10-80-46 34-36-58-36 58-46-34z" fill="#f59e0b" stroke="#78350f" stroke-width="8" stroke-linejoin="round"/><rect x="34" y="156" width="132" height="16" rx="8" fill="#78350f"/>`),
  },
  {
    id: 'icon-bolt',
    name: 'Lightning Bolt',
    category: 'Icons',
    tags: ['bolt', 'energy', 'flash', 'fast'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M116 16L42 112h54l-14 72 76-96h-54z" fill="#eab308"/>`),
  },
  {
    id: 'icon-location',
    name: 'Location Pin',
    category: 'Icons',
    tags: ['map', 'pin', 'location', 'place'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M100 20c-35 0-62 27-62 62 0 46 62 98 62 98s62-52 62-98c0-35-27-62-62-62z" fill="#ef4444"/><circle cx="100" cy="82" r="22" fill="#ffffff"/>`),
  },
  {
    id: 'icon-check',
    name: 'Verified Seal',
    category: 'Icons',
    tags: ['verified', 'check', 'badge', 'trust'],
    kind: 'svg',
    svg: wrapSvg(`<circle cx="100" cy="100" r="78" fill="#10b981"/><path d="M62 102l26 26 50-54" fill="none" stroke="#ffffff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>`),
  },
  {
    id: 'icon-crescent',
    name: 'Crescent & Star',
    category: 'Icons',
    tags: ['moon', 'eid', 'ramadan', 'urdu', 'islamic', 'night'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M126 30a72 72 0 1 0 44 128 58 58 0 1 1-44-128z" fill="#f59e0b"/><path d="M148 58l8 22 22 8-22 8-8 22-8-22-22-8 22-8z" fill="#f59e0b"/>`),
  },
  {
    id: 'icon-globe',
    name: 'Globe Web',
    category: 'Icons',
    tags: ['globe', 'web', 'world', 'international'],
    kind: 'svg',
    svg: wrapSvg(`<circle cx="100" cy="100" r="76" fill="none" stroke="#0f172a" stroke-width="12"/><ellipse cx="100" cy="100" rx="34" ry="76" fill="none" stroke="#0f172a" stroke-width="10"/><path d="M24 100h152M38 62h124M38 138h124" fill="none" stroke="#0f172a" stroke-width="10"/>`),
  },
  {
    id: 'icon-camera',
    name: 'Studio Camera',
    category: 'Icons',
    tags: ['camera', 'photo', 'studio'],
    kind: 'svg',
    svg: wrapSvg(`<rect x="22" y="54" width="156" height="108" rx="22" fill="#18181b"/><path d="M68 54l12-20h40l12 20z" fill="#18181b"/><circle cx="100" cy="108" r="32" fill="#ffffff"/><circle cx="100" cy="108" r="18" fill="#7c3aed"/>`),
  },

  // Frames
  {
    id: 'frame-polaroid',
    name: 'Polaroid Frame',
    category: 'Frames',
    tags: ['frame', 'polaroid', 'photo', 'border'],
    kind: 'svg',
    svg: wrapSvg(`<rect x="16" y="12" width="168" height="176" rx="6" fill="#ffffff" stroke="#d4d4d8" stroke-width="4"/><rect x="30" y="26" width="140" height="118" fill="#e4e4e7"/>`, '0 0 200 200'),
  },
  {
    id: 'frame-arch',
    name: 'Editorial Arch Frame',
    category: 'Frames',
    tags: ['arch', 'frame', 'editorial', 'border'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M28 184V96a72 72 0 0 1 144 0v88z" fill="none" stroke="#18181b" stroke-width="10"/>`),
  },
  {
    id: 'frame-stamp',
    name: 'Postage Stamp Border',
    category: 'Frames',
    tags: ['stamp', 'postage', 'vintage', 'frame'],
    kind: 'svg',
    svg: wrapSvg(`<rect x="20" y="20" width="160" height="160" fill="none" stroke="#18181b" stroke-width="12" stroke-dasharray="10 10"/><rect x="34" y="34" width="132" height="132" fill="none" stroke="#18181b" stroke-width="3"/>`),
  },
  {
    id: 'frame-double',
    name: 'Gold Certificate Frame',
    category: 'Frames',
    tags: ['certificate', 'gold', 'border', 'islamic', 'luxury'],
    kind: 'svg',
    svg: wrapSvg(`<rect x="14" y="14" width="172" height="172" fill="none" stroke="#b45309" stroke-width="6"/><rect x="26" y="26" width="148" height="148" fill="none" stroke="#d97706" stroke-width="2"/><circle cx="26" cy="26" r="8" fill="#b45309"/><circle cx="174" cy="26" r="8" fill="#b45309"/><circle cx="26" cy="174" r="8" fill="#b45309"/><circle cx="174" cy="174" r="8" fill="#b45309"/>`),
  },

  // Stickers
  {
    id: 'sticker-new',
    name: 'NEW Burst Sticker',
    category: 'Stickers',
    tags: ['new', 'sale', 'sticker', 'badge'],
    kind: 'svg',
    svg: wrapSvg(`<polygon points="100,12 120,40 152,24 152,58 186,62 168,92 190,118 158,132 164,166 130,160 112,190 88,164 54,180 56,144 22,140 42,110 18,84 52,70 46,36 80,44" fill="#ef4444"/><text x="100" y="114" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="800" font-size="42" fill="#ffffff">NEW</text>`),
  },
  {
    id: 'sticker-sale',
    name: '50% OFF Tag',
    category: 'Stickers',
    tags: ['sale', 'discount', 'offer', 'sticker'],
    kind: 'svg',
    svg: wrapSvg(`<rect x="16" y="52" width="168" height="96" rx="18" fill="#f97316"/><text x="100" y="102" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="800" font-size="38" fill="#ffffff">50% OFF</text><text x="100" y="130" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="700" font-size="18" fill="#fff7ed">LIMITED OFFER</text>`),
  },
  {
    id: 'sticker-tape',
    name: 'Washi Tape Strip',
    category: 'Stickers',
    tags: ['tape', 'scrapbook', 'collage', 'sticker'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M18 76l164-12-8 72-164 12z" fill="#fde68a" fill-opacity="0.88" stroke="#f59e0b" stroke-width="2"/>`, '0 0 200 200'),
  },
  {
    id: 'sticker-ribbon',
    name: 'Award Ribbon',
    category: 'Stickers',
    tags: ['ribbon', 'award', 'best', 'sticker'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M72 122l-16 66 44-22 44 22-16-66" fill="#7c3aed"/><circle cx="100" cy="82" r="56" fill="#8b5cf6" stroke="#ffffff" stroke-width="6"/><text x="100" y="92" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="800" font-size="26" fill="#ffffff">TOP</text>`),
  },

  // Decorative
  {
    id: 'dec-dots',
    name: 'Halftone Dot Grid',
    category: 'Decorative',
    tags: ['dots', 'grid', 'pattern', 'bauhaus', 'decorative'],
    kind: 'svg',
    svg: wrapSvg(
      Array.from({ length: 25 }, (_, idx) => {
        const cx = 32 + (idx % 5) * 34
        const cy = 32 + Math.floor(idx / 5) * 34
        return `<circle cx="${cx}" cy="${cy}" r="7" fill="#7c3aed"/>`
      }).join(''),
    ),
  },
  {
    id: 'dec-squiggle',
    name: 'Memphis Wave',
    category: 'Decorative',
    tags: ['wave', 'squiggle', 'memphis', 'decorative'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M16 100c20-32 36-32 56 0s36 32 56 0 36-32 56 0" fill="none" stroke="#ec4899" stroke-width="16" stroke-linecap="round"/>`),
  },
  {
    id: 'dec-sunburst',
    name: 'Sunburst Rays',
    category: 'Decorative',
    tags: ['sunburst', 'rays', 'radial', 'decorative'],
    kind: 'svg',
    svg: wrapSvg(
      Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30 * Math.PI) / 180
        const x1 = 100 + Math.cos(a) * 32
        const y1 = 100 + Math.sin(a) * 32
        const x2 = 100 + Math.cos(a) * 86
        const y2 = 100 + Math.sin(a) * 86
        return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f59e0b" stroke-width="10" stroke-linecap="round"/>`
      }).join('') + `<circle cx="100" cy="100" r="20" fill="#f59e0b"/>`,
    ),
  },
  {
    id: 'dec-leaf',
    name: 'Botanical Sprig',
    category: 'Decorative',
    tags: ['leaf', 'botanical', 'plant', 'organic'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M100 180V34" stroke="#15803d" stroke-width="8" stroke-linecap="round"/><path d="M100 130C62 126 42 96 52 72c28 2 48 24 48 58zM100 100c38-4 58-34 48-58-28 2-48 24-48 58zM100 72C72 68 58 46 66 26c20 2 34 18 34 46z" fill="#22c55e"/>`),
  },
  {
    id: 'dec-flourish',
    name: 'Calligraphic Divider',
    category: 'Decorative',
    tags: ['divider', 'urdu', 'arabic', 'flourish', 'ornament'],
    kind: 'svg',
    svg: wrapSvg(`<path d="M16 100h60c12 0 18-16 24-16s12 16 24 16h60" fill="none" stroke="#18181b" stroke-width="6" stroke-linecap="round"/><circle cx="100" cy="100" r="10" fill="#7c3aed"/>`),
  },

  // Gradients
  { id: 'grad-aurora', name: 'Violet Aurora', category: 'Gradients', tags: ['purple', 'pink', 'gradient'], kind: 'gradient', gradient: { from: '#6d28d9', to: '#db2777', angle: 135 } },
  { id: 'grad-obsidian', name: 'Midnight Slate', category: 'Gradients', tags: ['dark', 'navy', 'slate', 'gradient'], kind: 'gradient', gradient: { from: '#0f172a', to: '#312e81', angle: 145 } },
  { id: 'grad-sunset', name: 'Amber Sunset', category: 'Gradients', tags: ['orange', 'gold', 'warm', 'gradient'], kind: 'gradient', gradient: { from: '#f97316', to: '#facc15', angle: 120 } },
  { id: 'grad-emerald', name: 'Emerald Oasis', category: 'Gradients', tags: ['green', 'teal', 'gradient'], kind: 'gradient', gradient: { from: '#059669', to: '#0ea5e9', angle: 135 } },
  { id: 'grad-ivory', name: 'Warm Sand', category: 'Gradients', tags: ['cream', 'beige', 'minimal', 'gradient'], kind: 'gradient', gradient: { from: '#fafaf9', to: '#e7e5e4', angle: 180 } },
  { id: 'grad-crimson', name: 'Crimson Studio', category: 'Gradients', tags: ['red', 'rose', 'bold', 'gradient'], kind: 'gradient', gradient: { from: '#be123c', to: '#fb7185', angle: 135 } },
]
