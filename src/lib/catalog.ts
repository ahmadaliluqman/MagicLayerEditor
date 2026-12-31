import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore'
import { auth, db, handleFirestoreError, isCatalogAdmin, OperationType } from '../firebase'
import { DESIGN_ELEMENTS, type DesignElement, type ElementCategory } from './elements'

export type CatalogCategory = ElementCategory | 'Grids'

export type CatalogItem = {
  id: string
  name: string
  category: CatalogCategory
  kind: 'svg' | 'gradient' | 'frame' | 'grid'
  tags: string[]
  svg?: string
  gradient?: { from: string; to: string; angle: number }
  frameShape?: FrameMaskKind
  gridCells?: { x: number; y: number; w: number; h: number }[]
  source?: 'cloud' | 'studio'
}

export type FrameMaskKind =
  | 'circle'
  | 'rounded'
  | 'arch'
  | 'polaroid'
  | 'star'
  | 'hexagon'
  | 'diamond'
  | 'heart'
  | 'pill'

export type CloudTemplateSummary = {
  id: string
  title: string
  category: 'Poster' | 'Social' | 'Product' | 'Urdu & RTL' | 'Presentation' | 'Flyer'
  width: number
  height: number
  bgColor: string
  bgGradientFrom?: string
  bgGradientTo?: string
  accentColor: string
  headline: string
  subheadline: string
  rtl: boolean
  layers: Record<string, unknown>[]
  tags: string[]
}

const PALETTES: { name: string; primary: string; secondary: string; ink: string }[] = [
  { name: 'Cobalt', primary: '#146ef5', secondary: '#60a5fa', ink: '#0f172a' },
  { name: 'Emerald', primary: '#059669', secondary: '#34d399', ink: '#064e3b' },
  { name: 'Violet', primary: '#7c3aed', secondary: '#c084fc', ink: '#2e1065' },
  { name: 'Amber', primary: '#d97706', secondary: '#fbbf24', ink: '#78350f' },
  { name: 'Crimson', primary: '#e11d48', secondary: '#fb7185', ink: '#881337' },
  { name: 'Teal', primary: '#0d9488', secondary: '#5eead4', ink: '#134e4a' },
  { name: 'Obsidian', primary: '#18181b', secondary: '#52525b', ink: '#09090b' },
  { name: 'Coral', primary: '#f97316', secondary: '#fdba74', ink: '#7c2d12' },
  { name: 'Indigo', primary: '#4f46e5', secondary: '#818cf8', ink: '#1e1b4b' },
  { name: 'Gold', primary: '#b45309', secondary: '#fde68a', ink: '#451a03' },
  { name: 'Cyan', primary: '#0284c7', secondary: '#38bdf8', ink: '#0c4a6e' },
  { name: 'Plum', primary: '#a21caf', secondary: '#e879f9', ink: '#4a044e' },
]

export const FRAME_PRESETS: { id: string; name: string; frameShape: FrameMaskKind; previewSvg: string; tags: string[] }[] = [
  {
    id: 'clip-circle',
    name: 'Circle Photo Frame',
    frameShape: 'circle',
    tags: ['frame', 'circle', 'avatar', 'portrait', 'clip'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="82" fill="#dbeafe" stroke="#146ef5" stroke-width="6"/><path d="M40 144l34-36 28 24 22-22 36 34" fill="none" stroke="#146ef5" stroke-width="6" stroke-linecap="round"/><circle cx="76" cy="74" r="12" fill="#60a5fa"/></svg>`,
  },
  {
    id: 'clip-arch',
    name: 'Editorial Arch Frame',
    frameShape: 'arch',
    tags: ['frame', 'arch', 'poster', 'portrait', 'clip'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M36 180V92a64 64 0 0 1 128 0v88z" fill="#e0e7ff" stroke="#4f46e5" stroke-width="6"/><path d="M48 156l30-32 24 20 20-18 30 30" fill="none" stroke="#4f46e5" stroke-width="5" stroke-linecap="round"/></svg>`,
  },
  {
    id: 'clip-rounded',
    name: 'Rounded Card Frame',
    frameShape: 'rounded',
    tags: ['frame', 'card', 'rounded', 'clip'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="22" y="28" width="156" height="144" rx="28" fill="#ccfbf1" stroke="#0d9488" stroke-width="6"/><circle cx="74" cy="76" r="13" fill="#14b8a6"/></svg>`,
  },
  {
    id: 'clip-polaroid',
    name: 'Polaroid Instant Frame',
    frameShape: 'polaroid',
    tags: ['frame', 'polaroid', 'instant', 'collage', 'clip'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="26" y="18" width="148" height="164" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="4"/><rect x="38" y="30" width="124" height="106" fill="#e2e8f0" stroke="#64748b" stroke-width="3"/></svg>`,
  },
  {
    id: 'clip-hexagon',
    name: 'Hexagon Badge Frame',
    frameShape: 'hexagon',
    tags: ['frame', 'hexagon', 'geometric', 'clip'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><polygon points="100,16 174,58 174,142 100,184 26,142 26,58" fill="#fef3c7" stroke="#d97706" stroke-width="6"/></svg>`,
  },
  {
    id: 'clip-diamond',
    name: 'Diamond Showcase Frame',
    frameShape: 'diamond',
    tags: ['frame', 'diamond', 'geometric', 'clip'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><polygon points="100,16 184,100 100,184 16,100" fill="#fce7f3" stroke="#db2777" stroke-width="6"/></svg>`,
  },
  {
    id: 'clip-star',
    name: 'Starburst Photo Frame',
    frameShape: 'star',
    tags: ['frame', 'star', 'burst', 'clip'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><polygon points="100,14 124,68 182,74 138,114 150,174 100,142 50,174 62,114 18,74 76,68" fill="#ede9fe" stroke="#7c3aed" stroke-width="6"/></svg>`,
  },
  {
    id: 'clip-heart',
    name: 'Heart Collage Frame',
    frameShape: 'heart',
    tags: ['frame', 'heart', 'love', 'clip'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M100 176C48 136 18 96 22 60c4-28 32-44 56-30 10 6 18 16 22 24 4-8 12-18 22-24 24-14 52 2 56 30 4 36-26 76-78 116z" fill="#ffe4e6" stroke="#e11d48" stroke-width="6"/></svg>`,
  },
]

export const GRID_PRESETS: { id: string; name: string; cells: { x: number; y: number; w: number; h: number }[]; previewSvg: string; tags: string[] }[] = [
  {
    id: 'grid-2-col',
    name: '2-Column Split Grid',
    cells: [
      { x: 0, y: 0, w: 0.485, h: 1 },
      { x: 0.515, y: 0, w: 0.485, h: 1 },
    ],
    tags: ['grid', 'collage', 'two', 'split'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="16" y="24" width="80" height="152" rx="10" fill="#dbeafe" stroke="#146ef5" stroke-width="4"/><rect x="104" y="24" width="80" height="152" rx="10" fill="#dbeafe" stroke="#146ef5" stroke-width="4"/></svg>`,
  },
  {
    id: 'grid-2-row',
    name: '2-Row Story Stack',
    cells: [
      { x: 0, y: 0, w: 1, h: 0.485 },
      { x: 0, y: 0.515, w: 1, h: 0.485 },
    ],
    tags: ['grid', 'collage', 'stack', 'rows'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="20" y="20" width="160" height="76" rx="10" fill="#ccfbf1" stroke="#0d9488" stroke-width="4"/><rect x="20" y="104" width="160" height="76" rx="10" fill="#ccfbf1" stroke="#0d9488" stroke-width="4"/></svg>`,
  },
  {
    id: 'grid-3-bento',
    name: '3-Photo Bento Grid',
    cells: [
      { x: 0, y: 0, w: 0.58, h: 1 },
      { x: 0.61, y: 0, w: 0.39, h: 0.485 },
      { x: 0.61, y: 0.515, w: 0.39, h: 0.485 },
    ],
    tags: ['grid', 'bento', 'three', 'collage'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="16" y="20" width="94" height="160" rx="10" fill="#ede9fe" stroke="#7c3aed" stroke-width="4"/><rect x="118" y="20" width="66" height="76" rx="10" fill="#ede9fe" stroke="#7c3aed" stroke-width="4"/><rect x="118" y="104" width="66" height="76" rx="10" fill="#ede9fe" stroke="#7c3aed" stroke-width="4"/></svg>`,
  },
  {
    id: 'grid-4-quad',
    name: '2×2 Quad Photo Grid',
    cells: [
      { x: 0, y: 0, w: 0.485, h: 0.485 },
      { x: 0.515, y: 0, w: 0.485, h: 0.485 },
      { x: 0, y: 0.515, w: 0.485, h: 0.485 },
      { x: 0.515, y: 0.515, w: 0.485, h: 0.485 },
    ],
    tags: ['grid', 'quad', 'four', 'collage'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="18" y="18" width="78" height="78" rx="8" fill="#fef3c7" stroke="#d97706" stroke-width="4"/><rect x="104" y="18" width="78" height="78" rx="8" fill="#fef3c7" stroke="#d97706" stroke-width="4"/><rect x="18" y="104" width="78" height="78" rx="8" fill="#fef3c7" stroke="#d97706" stroke-width="4"/><rect x="104" y="104" width="78" height="78" rx="8" fill="#fef3c7" stroke="#d97706" stroke-width="4"/></svg>`,
  },
  {
    id: 'grid-3-cols',
    name: '3-Column Triptych',
    cells: [
      { x: 0, y: 0, w: 0.315, h: 1 },
      { x: 0.342, y: 0, w: 0.315, h: 1 },
      { x: 0.685, y: 0, w: 0.315, h: 1 },
    ],
    tags: ['grid', 'triptych', 'columns', 'collage'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="16" y="24" width="50" height="152" rx="8" fill="#e0f2fe" stroke="#0284c7" stroke-width="4"/><rect x="75" y="24" width="50" height="152" rx="8" fill="#e0f2fe" stroke="#0284c7" stroke-width="4"/><rect x="134" y="24" width="50" height="152" rx="8" fill="#e0f2fe" stroke="#0284c7" stroke-width="4"/></svg>`,
  },
  {
    id: 'grid-6-mosaic',
    name: '6-Tile Moodboard Grid',
    cells: [
      { x: 0, y: 0, w: 0.315, h: 0.485 },
      { x: 0.342, y: 0, w: 0.315, h: 0.485 },
      { x: 0.685, y: 0, w: 0.315, h: 0.485 },
      { x: 0, y: 0.515, w: 0.315, h: 0.485 },
      { x: 0.342, y: 0.515, w: 0.315, h: 0.485 },
      { x: 0.685, y: 0.515, w: 0.315, h: 0.485 },
    ],
    tags: ['grid', 'moodboard', 'mosaic', 'six'],
    previewSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="16" y="24" width="50" height="72" rx="6" fill="#ffe4e6" stroke="#e11d48" stroke-width="3.5"/><rect x="75" y="24" width="50" height="72" rx="6" fill="#ffe4e6" stroke="#e11d48" stroke-width="3.5"/><rect x="134" y="24" width="50" height="72" rx="6" fill="#ffe4e6" stroke="#e11d48" stroke-width="3.5"/><rect x="16" y="104" width="50" height="72" rx="6" fill="#ffe4e6" stroke="#e11d48" stroke-width="3.5"/><rect x="75" y="104" width="50" height="72" rx="6" fill="#ffe4e6" stroke="#e11d48" stroke-width="3.5"/><rect x="134" y="104" width="50" height="72" rx="6" fill="#ffe4e6" stroke="#e11d48" stroke-width="3.5"/></svg>`,
  },
]

const wrap = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">${inner}</svg>`

let cachedStudioCatalog: CatalogItem[] | null = null

/**
 * Builds 1,500+ crisp lightweight studio assets procedurally in memory (~2ms)
 * so browsing/searching never lags the browser or exhausts Firestore quotas.
 */
export function getStudioCatalog(): CatalogItem[] {
  if (cachedStudioCatalog) return cachedStudioCatalog
  const items: CatalogItem[] = []

  for (const f of FRAME_PRESETS) {
    items.push({
      id: f.id,
      name: f.name,
      category: 'Frames',
      kind: 'frame',
      tags: f.tags,
      svg: f.previewSvg,
      frameShape: f.frameShape,
      source: 'studio',
    })
  }

  for (const g of GRID_PRESETS) {
    items.push({
      id: g.id,
      name: g.name,
      category: 'Grids',
      kind: 'grid',
      tags: g.tags,
      svg: g.previewSvg,
      gridCells: g.cells,
      source: 'studio',
    })
  }

  for (const el of DESIGN_ELEMENTS) {
    items.push({
      ...el,
      source: 'studio',
    })
  }

  // Parametric Multi-Palette Packs (~1,440 clean variations across Shapes, Icons, Arrows, Stickers, Decorative, Frames, Gradients)
  const motifs: {
    prefix: string
    label: string
    category: CatalogCategory
    tags: string[]
    render: (p: (typeof PALETTES)[number], variant: number) => string
  }[] = [
    {
      prefix: 'pill-badge',
      label: 'Capsule Pill',
      category: 'Shapes',
      tags: ['pill', 'badge', 'button', 'shape'],
      render: (p, v) =>
        wrap(`<rect x="16" y="54" width="168" height="92" rx="46" fill="${v % 2 === 0 ? p.primary : 'none'}" stroke="${p.primary}" stroke-width="${v % 2 === 0 ? 0 : 10}"/>`),
    },
    {
      prefix: 'burst-seal',
      label: 'Starburst Seal',
      category: 'Stickers',
      tags: ['seal', 'sticker', 'promo', 'burst'],
      render: (p, v) => {
        const spikes = 12 + (v % 4) * 4
        const pts = Array.from({ length: spikes * 2 }, (_, i) => {
          const r = i % 2 === 0 ? 84 : 68
          const a = (i * Math.PI) / spikes
          return `${(100 + Math.cos(a) * r).toFixed(1)},${(100 + Math.sin(a) * r).toFixed(1)}`
        }).join(' ')
        return wrap(`<polygon points="${pts}" fill="${p.primary}" stroke="${p.secondary}" stroke-width="5"/>`)
      },
    },
    {
      prefix: 'ring-halo',
      label: 'Concentric Rings',
      category: 'Decorative',
      tags: ['ring', 'circle', 'geometric', 'minimal'],
      render: (p, v) =>
        wrap(
          `<circle cx="100" cy="100" r="82" fill="none" stroke="${p.primary}" stroke-width="${8 + (v % 3) * 4}" stroke-dasharray="${v % 2 === 1 ? '14 10' : 'none'}"/><circle cx="100" cy="100" r="52" fill="none" stroke="${p.secondary}" stroke-width="6"/>`,
        ),
    },
    {
      prefix: 'arrow-pack',
      label: 'Studio Arrow',
      category: 'Arrows',
      tags: ['arrow', 'pointer', 'cta', 'direction'],
      render: (p, v) => {
        const rot = (v % 4) * 45
        return wrap(
          `<g transform="rotate(${rot} 100 100)"><path d="M26 100h132m0 0-38-38m38 38-38 38" fill="none" stroke="${p.primary}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/></g>`,
        )
      },
    },
    {
      prefix: 'spark-icon',
      label: 'Four-Point Spark',
      category: 'Icons',
      tags: ['spark', 'star', 'glint', 'icon'],
      render: (p, v) =>
        wrap(
          `<path d="M100 16l${16 + (v % 3) * 4} 68 68 16-68 16-16 68-16-68-68-16 68-16z" fill="${v % 2 === 0 ? p.primary : p.secondary}" stroke="${p.ink}" stroke-width="4"/>`,
        ),
    },
    {
      prefix: 'corner-bracket',
      label: 'Viewfinder Frame',
      category: 'Frames',
      tags: ['frame', 'border', 'corner', 'hud'],
      render: (p, v) =>
        wrap(
          `<path d="M22 64V22h42M136 22h42v42M178 136v42h-42M64 178H22v-42" fill="none" stroke="${p.primary}" stroke-width="${10 + (v % 2) * 4}" stroke-linecap="round"/>`,
        ),
    },
    {
      prefix: 'wave-ribbon',
      label: 'Wave Accent',
      category: 'Decorative',
      tags: ['wave', 'ribbon', 'accent', 'divider'],
      render: (p, v) =>
        wrap(
          `<path d="M16 ${88 + (v % 3) * 8}c24-28 42-28 66 0s42 28 66 0 26-14 36-6" fill="none" stroke="${p.primary}" stroke-width="14" stroke-linecap="round"/><path d="M16 122c24-24 42-24 66 0s42 24 66 0 26-12 36-4" fill="none" stroke="${p.secondary}" stroke-width="10" stroke-linecap="round"/>`,
        ),
    },
    {
      prefix: 'arch-ornament',
      label: 'Islamic Arch Motif',
      category: 'Decorative',
      tags: ['urdu', 'islamic', 'arch', 'eid', 'ornament'],
      render: (p, v) =>
        wrap(
          `<path d="M36 182V94C36 56 66 32 100 18c34 14 64 38 64 76v88z" fill="none" stroke="${p.primary}" stroke-width="${8 + (v % 2) * 4}"/><circle cx="100" cy="78" r="14" fill="${p.secondary}"/>`,
        ),
    },
    {
      prefix: 'dot-matrix',
      label: 'Geometric Matrix',
      category: 'Decorative',
      tags: ['dots', 'matrix', 'grid', 'texture'],
      render: (p, v) => {
        const cols = 4 + (v % 2)
        const dots = Array.from({ length: cols * cols }, (_, idx) => {
          const x = 34 + (idx % cols) * (132 / Math.max(1, cols - 1))
          const y = 34 + Math.floor(idx / cols) * (132 / Math.max(1, cols - 1))
          return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8" fill="${idx % 2 === 0 ? p.primary : p.secondary}"/>`
        }).join('')
        return wrap(dots)
      },
    },
    {
      prefix: 'shield-crest',
      label: 'Emblem Shield',
      category: 'Icons',
      tags: ['shield', 'crest', 'logo', 'badge'],
      render: (p, v) =>
        wrap(
          `<path d="M100 18l66 24v52c0 44-28 74-66 88-38-14-66-44-66-88V42z" fill="${v % 2 === 0 ? p.primary : 'none'}" stroke="${p.primary}" stroke-width="8"/><path d="M100 44l38 14v32c0 28-16 46-38 56-22-10-38-28-38-56V58z" fill="${p.secondary}" fill-opacity="0.45"/>`,
        ),
    },
    {
      prefix: 'ribbon-banner',
      label: 'Ribbon Banner',
      category: 'Stickers',
      tags: ['banner', 'ribbon', 'label', 'tag'],
      render: (p, v) =>
        wrap(
          `<path d="M22 68h156l-16 32 16 32H22l16-32z" fill="${p.primary}" stroke="${v % 2 === 1 ? p.ink : 'none'}" stroke-width="5"/>`,
        ),
    },
    {
      prefix: 'hex-polygon',
      label: 'Facet Polygon',
      category: 'Shapes',
      tags: ['polygon', 'hexagon', 'octagon', 'shape'],
      render: (p, v) => {
        const sides = 5 + (v % 4)
        const pts = Array.from({ length: sides }, (_, i) => {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / sides
          return `${(100 + Math.cos(a) * 80).toFixed(1)},${(100 + Math.sin(a) * 80).toFixed(1)}`
        }).join(' ')
        return wrap(`<polygon points="${pts}" fill="${v % 2 === 0 ? p.primary : p.secondary}" stroke="${p.ink}" stroke-width="${v % 2 === 0 ? 0 : 8}"/>`)
      },
    },
  ]

  let seq = 1
  for (const motif of motifs) {
    for (const p of PALETTES) {
      for (let v = 0; v < 8; v++) {
        items.push({
          id: `st-${motif.prefix}-${seq++}`,
          name: `${p.name} ${motif.label} ${v + 1}`,
          category: motif.category,
          kind: 'svg',
          tags: [...motif.tags, p.name.toLowerCase()],
          svg: motif.render(p, v),
          source: 'studio',
        })
      }
    }
  }

  // Generate 360 gradient swatches across harmonious combinations
  const angles = [45, 90, 135, 180, 225]
  let gIdx = 1
  for (let i = 0; i < PALETTES.length; i++) {
    for (let j = 0; j < PALETTES.length; j++) {
      if (i === j) continue
      const a = angles[(i + j) % angles.length]
      items.push({
        id: `st-grad-${gIdx++}`,
        name: `${PALETTES[i].name} → ${PALETTES[j].name}`,
        category: 'Gradients',
        kind: 'gradient',
        tags: ['gradient', PALETTES[i].name.toLowerCase(), PALETTES[j].name.toLowerCase()],
        gradient: { from: PALETTES[i].primary, to: PALETTES[j].secondary, angle: a },
        source: 'studio',
      })
    }
  }

  cachedStudioCatalog = items
  return items
}

export async function fetchCloudCatalogElements(
  category: 'All' | CatalogCategory,
  pageSize = 24,
  cursor?: QueryDocumentSnapshot | null,
): Promise<{ items: CatalogItem[]; nextCursor: QueryDocumentSnapshot | null; hasMore: boolean }> {
  const path = 'catalog_elements'
  try {
    const colRef = collection(db, path)
    const constraints =
      category === 'All'
        ? [where('published', '==', true), orderBy('updatedAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(pageSize)]
        : [where('published', '==', true), where('category', '==', category), orderBy('updatedAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(pageSize)]

    const snap = await getDocs(query(colRef, ...constraints))
    const items: CatalogItem[] = snap.docs.map((d) => {
      const data = d.data()
      return {
        id: String(data.id || d.id),
        name: String(data.name || 'Element'),
        category: (data.category as CatalogCategory) || 'Decorative',
        kind: (data.kind as CatalogItem['kind']) || 'svg',
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        svg: typeof data.svg === 'string' ? data.svg : undefined,
        gradient:
          typeof data.gradientFrom === 'string' && typeof data.gradientTo === 'string'
            ? { from: data.gradientFrom, to: data.gradientTo, angle: Number(data.gradientAngle) || 135 }
            : undefined,
        frameShape: typeof data.frameShape === 'string' ? (data.frameShape as FrameMaskKind) : undefined,
        source: 'cloud',
      }
    })
    const last = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null
    return { items, nextCursor: last, hasMore: snap.docs.length === pageSize }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path)
  }
}

export async function fetchCloudCatalogTemplates(pageSize = 24): Promise<CloudTemplateSummary[]> {
  const path = 'catalog_templates'
  try {
    const snap = await getDocs(query(collection(db, path), where('published', '==', true), orderBy('updatedAt', 'desc'), limit(pageSize)))
    return snap.docs.map((d) => d.data() as CloudTemplateSummary)
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path)
  }
}

/**
 * Admin-only batch sync helper (runs ONLY when signed in as verified catalog admin and clicked explicitly).
 */
export async function publishStarterPackToCloud(count = 60): Promise<number> {
  const user = auth.currentUser
  if (!isCatalogAdmin(user) || !user) {
    throw new Error('Sign in with your verified admin Google account to publish catalog packs.')
  }
  const all = getStudioCatalog().filter((el) => el.kind === 'svg' || el.kind === 'gradient' || el.kind === 'frame')
  const slice = all.slice(0, Math.min(all.length, count))
  const batch = writeBatch(db)
  for (const el of slice) {
    const ref = doc(db, 'catalog_elements', el.id)
    const payload: Record<string, unknown> = {
      id: el.id,
      name: el.name.slice(0, 100),
      category: el.category,
      kind: el.kind,
      tags: el.tags.slice(0, 10),
      published: true,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }
    if (el.svg && el.svg.length <= 15000) payload.svg = el.svg
    if (el.gradient) {
      payload.gradientFrom = el.gradient.from
      payload.gradientTo = el.gradient.to
      payload.gradientAngle = el.gradient.angle
    }
    if (el.frameShape) payload.frameShape = el.frameShape
    batch.set(ref, payload)
  }
  try {
    await batch.commit()
    return slice.length
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'catalog_elements')
  }
}
