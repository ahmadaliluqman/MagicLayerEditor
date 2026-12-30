import { DEFAULT_ADJUST, uid, type Doc } from './types'
import { ensureFont } from './fonts'
import editorialPortraitUrl from '../assets/images/template_editorial_portrait_1798642285509.jpg'
import productBottleUrl from '../assets/images/template_product_bottle_1798642286040.jpg'
import archTravelUrl from '../assets/images/template_arch_travel_1798642286031.jpg'

/** Renders a demo English poster so the Magic Layers engine can be tried without an upload. */
export async function createSamplePoster(): Promise<string> {
  await Promise.all([
    document.fonts.load('800 120px "Montserrat"').catch(() => null),
    document.fonts.load('500 40px "Montserrat"').catch(() => null),
    document.fonts.load('400 40px "Playfair Display"').catch(() => null),
  ])
  const W = 1080
  const H = 1350
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#0f172a')
  g.addColorStop(1, '#1e1b4b')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  const sun = ctx.createRadialGradient(540, 640, 40, 540, 640, 260)
  sun.addColorStop(0, '#fdba74')
  sun.addColorStop(1, '#f97316')
  ctx.fillStyle = sun
  ctx.beginPath()
  ctx.arc(540, 640, 250, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#0b1120'
  ctx.beginPath()
  ctx.moveTo(180, 900)
  ctx.lineTo(420, 600)
  ctx.lineTo(560, 760)
  ctx.lineTo(700, 560)
  ctx.lineTo(900, 900)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#a78bfa'
  ctx.beginPath()
  ctx.arc(130, 120, 34, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(142, 108, 16, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#e2e8f0'
  ctx.font = '700 34px "Montserrat"'
  ctx.textBaseline = 'middle'
  ctx.fillText('NOVA', 182, 122)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#f8fafc'
  ctx.font = '800 128px "Montserrat"'
  ctx.fillText('SUMMER', W / 2, 300)
  ctx.fillStyle = '#fb923c'
  ctx.fillText('FESTIVAL', W / 2, 430)

  ctx.fillStyle = '#cbd5e1'
  ctx.font = 'italic 400 44px "Playfair Display"'
  ctx.fillText('Music, art and long evenings', W / 2, 1010)

  ctx.fillStyle = '#f97316'
  ctx.beginPath()
  ctx.roundRect(350, 1090, 380, 96, 48)
  ctx.fill()
  ctx.fillStyle = '#0f172a'
  ctx.font = '700 40px "Montserrat"'
  ctx.fillText('GET TICKETS', W / 2, 1152)

  ctx.fillStyle = '#94a3b8'
  ctx.font = '500 30px "Montserrat"'
  ctx.fillText('AUGUST 14 - 16  ·  SANTA MONICA', W / 2, 1270)
  return c.toDataURL('image/png')
}

/** Renders a multilingual Urdu + English sample poster for testing RTL Magic Layer AI. */
export async function createUrduSamplePoster(): Promise<string> {
  await Promise.all([
    ensureFont('Noto Nastaliq Urdu', 700),
    ensureFont('Plus Jakarta Sans', 700),
    ensureFont('Gulzar', 400),
  ])
  const W = 1080
  const H = 1350
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#064e3b')
  g.addColorStop(1, '#022c22')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  // Crescent emblem
  ctx.fillStyle = '#fbbf24'
  ctx.beginPath()
  ctx.arc(540, 290, 110, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#054433'
  ctx.beginPath()
  ctx.arc(572, 265, 92, 0, Math.PI * 2)
  ctx.fill()

  ctx.textAlign = 'center'
  ctx.direction = 'rtl'
  ctx.fillStyle = '#fef3c7'
  ctx.font = '700 92px "Noto Nastaliq Urdu"'
  ctx.fillText('ادبی و ثقافتی مشاعرہ', W / 2, 560)

  ctx.fillStyle = '#a7f3d0'
  ctx.font = '400 46px "Gulzar"'
  ctx.fillText('بوریوالہ آرٹس اینڈ کلچرل فورم', W / 2, 710)

  ctx.direction = 'ltr'
  ctx.fillStyle = '#fbbf24'
  ctx.font = '800 42px "Plus Jakarta Sans"'
  ctx.fillText('ANNUAL POETRY & DESIGN EVENING', W / 2, 890)

  ctx.fillStyle = '#fbbf24'
  ctx.beginPath()
  ctx.roundRect(310, 1020, 460, 96, 48)
  ctx.fill()
  ctx.fillStyle = '#022c22'
  ctx.font = '700 36px "Plus Jakarta Sans"'
  ctx.fillText('RESERVE YOUR SEAT', W / 2, 1080)

  ctx.fillStyle = '#d1fae5'
  ctx.font = '500 28px "Plus Jakarta Sans"'
  ctx.fillText('OCTOBER 24  ·  MAIN AUDITORIUM', W / 2, 1240)
  return c.toDataURL('image/png')
}

export type StudioTemplate = {
  id: string
  title: string
  category: 'Social' | 'Poster' | 'Product' | 'Urdu & RTL'
  width: number
  height: number
  imageUrl?: string
  buildDoc: () => Promise<Doc>
}

export const STUDIO_TEMPLATES: StudioTemplate[] = [
  {
    id: 'tpl-editorial-botanical',
    title: 'Editorial Botanical Poster',
    category: 'Poster',
    width: 1080,
    height: 1350,
    imageUrl: editorialPortraitUrl,
    async buildDoc() {
      const id = uid()
      return {
        id,
        updatedAt: Date.now(),
        width: 1080,
        height: 1350,
        exportScale: 1,
        name: 'Editorial Botanical Poster',
        background: {
          mode: 'color',
          color: '#f5f2eb',
          gradient: { from: '#f5f2eb', to: '#e7e2d8', angle: 180 },
          image: null,
          cleanSrc: '',
          originalSrc: '',
        },
        layers: [
          {
            id: uid(),
            type: 'image',
            kind: 'photo',
            name: 'Botanical Studio Photo',
            src: editorialPortraitUrl,
            pristineSrc: editorialPortraitUrl,
            x: 110,
            y: 250,
            width: 860,
            height: 820,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            flipX: false,
            cornerRadius: 16,
            adjust: { ...DEFAULT_ADJUST },
          },
          {
            id: uid(),
            type: 'text',
            name: 'ATELIER AUTUMN',
            x: 110,
            y: 80,
            width: 860,
            height: 110,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            text: 'ATELIER AUTUMN',
            fontFamily: 'Playfair Display',
            fontSize: 82,
            fontWeight: 700,
            italic: false,
            underline: false,
            fill: '#18181b',
            align: 'center',
            letterSpacing: 3,
            lineHeight: 1.15,
            raster: null,
          },
          {
            id: uid(),
            type: 'text',
            name: 'Exhibition Subtitle',
            x: 140,
            y: 1120,
            width: 800,
            height: 120,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            text: 'FORM, SHADOW & BOTANICAL PRINT\nGALLERY ROOM 04 · OPEN DAILY',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 28,
            fontWeight: 600,
            italic: false,
            underline: false,
            fill: '#52525b',
            align: 'center',
            letterSpacing: 2,
            lineHeight: 1.5,
            raster: null,
          },
        ],
      }
    },
  },
  {
    id: 'tpl-product-aura',
    title: 'Luxury Product Launch',
    category: 'Product',
    width: 1080,
    height: 1080,
    imageUrl: productBottleUrl,
    async buildDoc() {
      return {
        id: uid(),
        updatedAt: Date.now(),
        width: 1080,
        height: 1080,
        exportScale: 1,
        name: 'Luxury Product Launch',
        background: {
          mode: 'gradient',
          color: '#e7e5e4',
          gradient: { from: '#f5f5f4', to: '#d6d3d1', angle: 160 },
          image: null,
          cleanSrc: '',
          originalSrc: '',
        },
        layers: [
          {
            id: uid(),
            type: 'image',
            kind: 'photo',
            name: 'Product Photography',
            src: productBottleUrl,
            pristineSrc: productBottleUrl,
            x: 140,
            y: 220,
            width: 800,
            height: 760,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            flipX: false,
            cornerRadius: 24,
            adjust: { ...DEFAULT_ADJUST },
          },
          {
            id: uid(),
            type: 'text',
            name: 'NEW COLLECTION',
            x: 140,
            y: 68,
            width: 800,
            height: 120,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            text: 'BOTANICAL SERUM',
            fontFamily: 'Outfit',
            fontSize: 64,
            fontWeight: 700,
            italic: false,
            underline: false,
            fill: '#1c1917',
            fillMode: 'gradient',
            gradient: { from: '#1c1917', to: '#78350f', angle: 90 },
            align: 'center',
            letterSpacing: 4,
            lineHeight: 1.15,
            raster: null,
          },
        ],
      }
    },
  },
  {
    id: 'tpl-arch-travel',
    title: 'Architectural Travel Card',
    category: 'Social',
    width: 1280,
    height: 720,
    imageUrl: archTravelUrl,
    async buildDoc() {
      return {
        id: uid(),
        updatedAt: Date.now(),
        width: 1280,
        height: 720,
        exportScale: 1,
        name: 'Architectural Travel Card',
        background: {
          mode: 'image',
          color: '#0f172a',
          gradient: { from: '#0f172a', to: '#1e3a8a', angle: 135 },
          image: archTravelUrl,
          cleanSrc: '',
          originalSrc: '',
        },
        layers: [
          {
            id: uid(),
            type: 'shape',
            shape: 'rect',
            name: 'Scrim Card',
            x: 72,
            y: 180,
            width: 580,
            height: 360,
            rotation: 0,
            opacity: 0.88,
            visible: true,
            locked: false,
            fill: '#0f172a',
            stroke: '#fbbf24',
            strokeWidth: 2,
            cornerRadius: 20,
          },
          {
            id: uid(),
            type: 'text',
            name: 'GOLDEN HORIZONS',
            x: 112,
            y: 230,
            width: 500,
            height: 150,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            text: 'GOLDEN\nHORIZONS',
            fontFamily: 'Bebas Neue',
            fontSize: 82,
            fontWeight: 400,
            italic: false,
            underline: false,
            fill: '#ffffff',
            align: 'left',
            letterSpacing: 3,
            lineHeight: 0.98,
            raster: null,
          },
          {
            id: uid(),
            type: 'text',
            name: 'Travel Journal',
            x: 112,
            y: 420,
            width: 480,
            height: 70,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            text: 'ARCHITECTURE & LIGHT · ISSUE 12',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 22,
            fontWeight: 600,
            italic: false,
            underline: false,
            fill: '#fbbf24',
            align: 'left',
            letterSpacing: 2,
            lineHeight: 1.3,
            raster: null,
          },
        ],
      }
    },
  },
  {
    id: 'tpl-urdu-calligraphy',
    title: 'Urdu Poetry & Event (RTL)',
    category: 'Urdu & RTL',
    width: 1080,
    height: 1350,
    async buildDoc() {
      await ensureFont('Noto Nastaliq Urdu', 700)
      await ensureFont('Gulzar', 400)
      return {
        id: uid(),
        updatedAt: Date.now(),
        width: 1080,
        height: 1350,
        exportScale: 1,
        name: 'Urdu Poetry Poster',
        background: {
          mode: 'gradient',
          color: '#064e3b',
          gradient: { from: '#064e3b', to: '#022c22', angle: 145 },
          image: null,
          cleanSrc: '',
          originalSrc: '',
        },
        layers: [
          {
            id: uid(),
            type: 'shape',
            shape: 'badge',
            name: 'Decorative Crest',
            x: 420,
            y: 130,
            width: 240,
            height: 240,
            rotation: 0,
            opacity: 0.22,
            visible: true,
            locked: false,
            fill: '#fbbf24',
            stroke: '#fde68a',
            strokeWidth: 4,
            cornerRadius: 0,
          },
          {
            id: uid(),
            type: 'text',
            name: 'اردو عنوان',
            x: 100,
            y: 410,
            width: 880,
            height: 220,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            text: 'خوبصورت اردو ڈیزائن',
            fontFamily: 'Noto Nastaliq Urdu',
            fontSize: 84,
            fontWeight: 700,
            italic: false,
            underline: false,
            fill: '#fef3c7',
            align: 'center',
            dir: 'rtl',
            lang: 'ur',
            letterSpacing: 0,
            lineHeight: 1.75,
            shadow: { enabled: true, color: '#000000', blur: 20, x: 0, y: 10, opacity: 0.4 },
            raster: null,
          },
          {
            id: uid(),
            type: 'text',
            name: 'Urdu Subtitle',
            x: 140,
            y: 690,
            width: 800,
            height: 150,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            text: 'نستعلیق خطاطی اور جدید گرافکس کے ساتھ',
            fontFamily: 'Gulzar',
            fontSize: 44,
            fontWeight: 400,
            italic: false,
            underline: false,
            fill: '#a7f3d0',
            align: 'center',
            dir: 'rtl',
            lang: 'ur',
            letterSpacing: 0,
            lineHeight: 1.6,
            raster: null,
          },
          {
            id: uid(),
            type: 'text',
            name: 'Curved English Tag',
            x: 190,
            y: 920,
            width: 700,
            height: 180,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            text: 'STRATA DESIGN STUDIO',
            fontFamily: 'Outfit',
            fontSize: 38,
            fontWeight: 700,
            italic: false,
            underline: false,
            fill: '#fbbf24',
            align: 'center',
            curve: 30,
            letterSpacing: 4,
            lineHeight: 1.2,
            raster: null,
          },
        ],
      }
    },
  },
]
