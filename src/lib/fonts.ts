export type FontCategory = 'Sans' | 'Display' | 'Condensed' | 'Serif' | 'Slab' | 'Script' | 'Urdu & Arabic' | 'Mono' | 'Custom'

export type FontDef = {
  family: string
  weights: number[]
  category: FontCategory
  rtl?: boolean
  custom?: boolean
}

export const BUILTIN_FONTS: FontDef[] = [
  { family: 'Plus Jakarta Sans', weights: [400, 500, 600, 700, 800], category: 'Sans' },
  { family: 'Outfit', weights: [400, 500, 600, 700, 800], category: 'Sans' },
  { family: 'DM Sans', weights: [400, 500, 700], category: 'Sans' },
  { family: 'Poppins', weights: [400, 500, 600, 700, 800], category: 'Sans' },
  { family: 'Montserrat', weights: [400, 500, 600, 700, 800], category: 'Sans' },
  { family: 'Raleway', weights: [400, 500, 600, 700, 800], category: 'Sans' },
  { family: 'Oswald', weights: [400, 500, 600, 700], category: 'Condensed' },
  { family: 'Bebas Neue', weights: [400], category: 'Display' },
  { family: 'Archivo Black', weights: [400], category: 'Display' },
  { family: 'Playfair Display', weights: [400, 500, 600, 700, 800], category: 'Serif' },
  { family: 'DM Serif Display', weights: [400], category: 'Serif' },
  { family: 'Lora', weights: [400, 500, 600, 700], category: 'Serif' },
  { family: 'Roboto Slab', weights: [400, 500, 600, 700, 800], category: 'Slab' },
  { family: 'Lobster', weights: [400], category: 'Script' },
  { family: 'Pacifico', weights: [400], category: 'Script' },
  { family: 'JetBrains Mono', weights: [400, 500, 600], category: 'Mono' },
  { family: 'Noto Nastaliq Urdu', weights: [400, 500, 600, 700], category: 'Urdu & Arabic', rtl: true },
  { family: 'Gulzar', weights: [400], category: 'Urdu & Arabic', rtl: true },
  { family: 'Noto Naskh Arabic', weights: [400, 500, 600, 700], category: 'Urdu & Arabic', rtl: true },
  { family: 'Amiri', weights: [400, 700], category: 'Urdu & Arabic', rtl: true },
  { family: 'Cairo', weights: [400, 500, 600, 700, 800], category: 'Urdu & Arabic', rtl: true },
  { family: 'Tajawal', weights: [400, 500, 700, 800], category: 'Urdu & Arabic', rtl: true },
]

export let FONTS: FontDef[] = [...BUILTIN_FONTS]

export const CURATED_PAIRINGS: { name: string; heading: string; body: string; note: string; rtl?: boolean }[] = [
  { name: 'Editorial Atelier', heading: 'Playfair Display', body: 'Plus Jakarta Sans', note: 'High-contrast serif display paired with clean modern sans' },
  { name: 'Bold Poster', heading: 'Bebas Neue', body: 'DM Sans', note: 'Tall condensed impact headline with legible geometric body' },
  { name: 'Tech & Studio', heading: 'Outfit', body: 'JetBrains Mono', note: 'Architectural neo-grotesque paired with crisp monospace' },
  { name: 'Urdu Nastaliq Classic', heading: 'Noto Nastaliq Urdu', body: 'Gulzar', note: 'Authentic traditional Nastaliq calligraphy for Urdu headlines', rtl: true },
  { name: 'Modern Arabic & Urdu', heading: 'Cairo', body: 'Tajawal', note: 'Geometric Kufi-inspired display with clean modern RTL body', rtl: true },
  { name: 'Bilingual Poster', heading: 'Amiri', body: 'Plus Jakarta Sans', note: 'Classical Naskh elegance balanced with modern Latin sans', rtl: true },
]

export function nearestWeight(family: string, weight: number) {
  const f = FONTS.find((x) => x.family === family)
  if (!f) return weight
  return f.weights.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a), f.weights[0])
}

export async function ensureFont(family: string, weight: number, italic = false) {
  try {
    await document.fonts.load(`${italic ? 'italic ' : ''}${weight} 32px "${family}"`)
  } catch {
    /* font loading is best-effort */
  }
}

/* ----------------------------------------------------- custom font uploader */

const CUSTOM_FONTS_KEY = 'strata.customFonts.v1'

export type StoredCustomFont = {
  family: string
  dataUrl: string
}

export function getStoredCustomFonts(): StoredCustomFont[] {
  try {
    const raw = localStorage.getItem(CUSTOM_FONTS_KEY)
    return raw ? (JSON.parse(raw) as StoredCustomFont[]) : []
  } catch {
    return []
  }
}

export async function registerCustomFont(family: string, dataUrl: string): Promise<FontDef> {
  const cleanName = family.replace(/["']/g, '').trim() || 'Custom Font'
  const face = new FontFace(cleanName, `url("${dataUrl}")`)
  const loaded = await face.load()
  document.fonts.add(loaded)
  const existing = FONTS.find((f) => f.family === cleanName)
  const def: FontDef = existing ?? { family: cleanName, weights: [400, 700], category: 'Custom', custom: true }
  if (!existing) FONTS = [...FONTS, def]
  const stored = getStoredCustomFonts().filter((f) => f.family !== cleanName)
  stored.push({ family: cleanName, dataUrl })
  try {
    localStorage.setItem(CUSTOM_FONTS_KEY, JSON.stringify(stored))
  } catch {
    /* ignore storage quota if oversized */
  }
  return def
}

export async function hydrateCustomFonts() {
  const list = getStoredCustomFonts()
  for (const f of list) {
    try {
      const face = new FontFace(f.family, `url("${f.dataUrl}")`)
      const loaded = await face.load()
      document.fonts.add(loaded)
      if (!FONTS.some((x) => x.family === f.family)) {
        FONTS = [...FONTS, { family: f.family, weights: [400, 700], category: 'Custom', custom: true }]
      }
    } catch {
      /* ignore corrupted font */
    }
  }
}
