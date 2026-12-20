export const FONTS: { family: string; weights: number[]; category: string }[] = [
  { family: 'Inter', weights: [400, 500, 600, 700, 800], category: 'Sans' },
  { family: 'Poppins', weights: [400, 500, 600, 700, 800], category: 'Sans' },
  { family: 'Montserrat', weights: [400, 500, 600, 700, 800], category: 'Sans' },
  { family: 'Space Grotesk', weights: [400, 500, 600, 700], category: 'Sans' },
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
