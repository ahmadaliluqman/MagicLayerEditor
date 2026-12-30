import { GoogleGenAI } from '@google/genai'
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = parseInt(process.env.PORT || '3000', 10)
const isProd = process.env.NODE_ENV === 'production'

const getAiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return null
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  })
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const m = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl)
  if (!m) return null
  return { mimeType: m[1], data: m[2] }
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback
  const trimmed = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim()
  try {
    return JSON.parse(trimmed) as T
  } catch {
    return fallback
  }
}

function sanitizeSvg(svg: string): string {
  const trimmed = svg.trim()
  const match = /<svg[\s\S]*<\/svg>/i.exec(trimmed)
  if (!match) return ''
  return match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/javascript:/gi, '')
}

async function runWithRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('403') || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) throw err
      if (i < retries) await new Promise((r) => setTimeout(r, 450 * (i + 1)))
    }
  }
  throw lastErr
}

const app = express()
app.use(express.json({ limit: '30mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) })
})

app.post('/api/ai/analyze', async (req, res) => {
  const ai = getAiClient()
  if (!ai) {
    return res.status(503).json({ error: 'Gemini AI key is not configured on the server.', code: 'NO_API_KEY' })
  }
  const { image, width, height, hint } = req.body as {
    image?: string
    width?: number
    height?: number
    hint?: string
  }
  if (!image || typeof image !== 'string') {
    return res.status(400).json({ error: 'Image payload is required.' })
  }
  const parsed = parseDataUrl(image)
  if (!parsed) {
    return res.status(400).json({ error: 'Image must be a base64 data URL.' })
  }

  try {
    const prompt = [
      `Analyze this ${width ?? ''}x${height ?? ''} graphic design, poster, flyer, or photo for layer-by-layer decomposition.`,
      'Return precise bounding boxes in normalized 0..1000 coordinates [ymin, xmin, ymax, xmax].',
      'CRITICAL RULES:',
      '1. Group coherent headlines, multi-line titles, slogans, and paragraphs into unified textBlocks instead of splitting single words or letters into tiny pieces. Only separate text blocks when they have clearly different font sizes, colors, positions, or roles.',
      '2. Accurately read ALL languages including English, Urdu (Nastaliq/Naskh), Arabic, Hindi, Spanish, French, etc. Preserve exact Unicode spelling and set dir="rtl" for Urdu/Arabic/Persian/Hebrew text.',
      '3. Identify visual objects (photos, portraits, products, logos, icons, illustrations, decorative shapes, buttons/badges) as cohesive whole objects in `objects` so photos are NEVER shredded into fragments.',
      '4. Do NOT put pure background sky/wall/gradient inside `objects`. If an object sits in front of a textured/overlapping background, set overlapsBackground=true.',
      hint ? `Additional user instruction: ${hint}` : '',
    ]
      .filter(Boolean)
      .join('\n')

    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: [
          { type: 'image', mime_type: parsed.mimeType, data: parsed.data },
          { type: 'text', text: prompt },
        ],
        system_instruction:
          'You are an expert graphic design vision decomposition engine. Return strict JSON matching the schema with accurate 0..1000 normalized bounding boxes.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              background: {
                type: 'object',
                properties: {
                  type: { type: 'string', enum: ['solid', 'gradient', 'photo', 'textured'] },
                  primaryColor: { type: 'string' },
                  secondaryColor: { type: 'string' },
                  description: { type: 'string' },
                },
                required: ['type', 'primaryColor', 'secondaryColor', 'description'],
              },
              textBlocks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    text: { type: 'string' },
                    lang: { type: 'string' },
                    dir: { type: 'string', enum: ['ltr', 'rtl'] },
                    box: { type: 'array', items: { type: 'number' } },
                    color: { type: 'string' },
                    fontStyle: { type: 'string', enum: ['sans', 'serif', 'display', 'condensed', 'script', 'urdu', 'arabic', 'mono'] },
                    fontWeight: { type: 'integer' },
                    align: { type: 'string', enum: ['left', 'center', 'right'] },
                    uppercase: { type: 'boolean' },
                    curved: { type: 'boolean' },
                    hasShadow: { type: 'boolean' },
                    hasOutline: { type: 'boolean' },
                  },
                  required: ['text', 'lang', 'dir', 'box', 'color', 'fontStyle', 'fontWeight', 'align'],
                },
              },
              objects: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    kind: { type: 'string', enum: ['photo', 'logo', 'graphic', 'icon', 'shape'] },
                    box: { type: 'array', items: { type: 'number' } },
                    overlapsBackground: { type: 'boolean' },
                    cutoutRecommended: { type: 'boolean' },
                  },
                  required: ['name', 'kind', 'box', 'overlapsBackground', 'cutoutRecommended'],
                },
              },
              fontPairings: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    headingFont: { type: 'string' },
                    bodyFont: { type: 'string' },
                    mood: { type: 'string' },
                  },
                  required: ['headingFont', 'bodyFont', 'mood'],
                },
              },
            },
            required: ['background', 'textBlocks', 'objects', 'fontPairings'],
          },
        },
      }),
    )

    const result = safeJsonParse(interaction.output_text, null)
    if (!result) return res.status(502).json({ error: 'AI returned an unexpected format.' })
    res.json(result)
  } catch (err) {
    console.error('AI analyze error:', err)
    const msg = err instanceof Error ? err.message : 'AI analysis failed.'
    res.status(500).json({ error: msg })
  }
})

app.post('/api/ai/layout', async (req, res) => {
  const ai = getAiClient()
  if (!ai) return res.status(503).json({ error: 'Gemini AI key is not configured.', code: 'NO_API_KEY' })
  const { width, height, layers } = req.body as {
    width?: number
    height?: number
    layers?: { id: string; type: string; name: string; x: number; y: number; width: number; height: number; text?: string }[]
  }
  if (!width || !height || !Array.isArray(layers)) return res.status(400).json({ error: 'Invalid canvas payload.' })

  try {
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Design canvas is ${width}x${height}px. Layers:\n${JSON.stringify(layers.slice(0, 24))}\nGenerate 3 distinct, balanced Canva-grade auto-layout rearrangements (e.g., Editorial Centered, Asymmetric Split, Bold Poster Grid) keeping all layer IDs inside canvas bounds with clean padding (>= 5% margin) and zero text clipping.`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              suggestions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    rationale: { type: 'string' },
                    placements: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          id: { type: 'string' },
                          x: { type: 'number' },
                          y: { type: 'number' },
                          width: { type: 'number' },
                          height: { type: 'number' },
                          align: { type: 'string', enum: ['left', 'center', 'right'] },
                        },
                        required: ['id', 'x', 'y', 'width', 'height'],
                      },
                    },
                  },
                  required: ['title', 'rationale', 'placements'],
                },
              },
            },
            required: ['suggestions'],
          },
        },
      }),
    )
    const parsed = safeJsonParse(interaction.output_text, { suggestions: [] })
    res.json(parsed)
  } catch (err) {
    console.error('AI layout error:', err)
    res.status(500).json({ error: err instanceof Error ? err.message : 'Layout suggestion failed.' })
  }
})

app.post('/api/ai/fonts', async (req, res) => {
  const ai = getAiClient()
  if (!ai) return res.status(503).json({ error: 'Gemini AI key is not configured.', code: 'NO_API_KEY' })
  const { text, mood, availableFonts } = req.body as { text?: string; mood?: string; availableFonts?: string[] }
  try {
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Text sample: "${text ?? 'Design Poster'}". Mood: ${mood ?? 'modern editorial'}. Choose the best 4 font pairings strictly from this list: ${(availableFonts ?? []).join(', ')}. Include Urdu/Arabic pairings if Urdu/Arabic script is present.`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              pairings: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    heading: { type: 'string' },
                    body: { type: 'string' },
                    note: { type: 'string' },
                  },
                  required: ['name', 'heading', 'body', 'note'],
                },
              },
            },
            required: ['pairings'],
          },
        },
      }),
    )
    res.json(safeJsonParse(interaction.output_text, { pairings: [] }))
  } catch (err) {
    console.error('AI fonts error:', err)
    res.status(500).json({ error: err instanceof Error ? err.message : 'Font suggestion failed.' })
  }
})

app.post('/api/ai/smart-crop', async (req, res) => {
  const ai = getAiClient()
  if (!ai) return res.status(503).json({ error: 'Gemini AI key is not configured.', code: 'NO_API_KEY' })
  const { image, targetRatio } = req.body as { image?: string; targetRatio?: number }
  if (!image) return res.status(400).json({ error: 'Image is required.' })
  const parsed = parseDataUrl(image)
  if (!parsed) return res.status(400).json({ error: 'Invalid image format.' })

  try {
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: [
          { type: 'image', mime_type: parsed.mimeType, data: parsed.data },
          {
            type: 'text',
            text: `Identify the main subject / focal area of this image in normalized 0..1000 coordinates [ymin, xmin, ymax, xmax] so we can smart-crop it to aspect ratio ${(targetRatio ?? 1).toFixed(2)}.`,
          },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              subjectBox: { type: 'array', items: { type: 'number' } },
              label: { type: 'string' },
            },
            required: ['subjectBox', 'label'],
          },
        },
      }),
    )
    res.json(safeJsonParse(interaction.output_text, { subjectBox: [100, 100, 900, 900], label: 'Subject' }))
  } catch (err) {
    console.error('AI smart-crop error:', err)
    res.status(500).json({ error: err instanceof Error ? err.message : 'Smart crop failed.' })
  }
})

app.post('/api/ai/generate-element', async (req, res) => {
  const ai = getAiClient()
  if (!ai) return res.status(503).json({ error: 'Gemini AI key is not configured.', code: 'NO_API_KEY' })
  const { prompt, mode, palette, image } = req.body as {
    prompt?: string
    mode?: 'sticker' | 'illustration' | 'backdrop' | 'restyle'
    palette?: string[]
    image?: string
  }
  if (!prompt) return res.status(400).json({ error: 'Prompt is required.' })

  try {
    if (mode === 'restyle' && image) {
      const parsed = parseDataUrl(image)
      if (!parsed) return res.status(400).json({ error: 'Invalid image format.' })
      const interaction = await runWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: [
            { type: 'image', mime_type: parsed.mimeType, data: parsed.data },
            {
              type: 'text',
              text: `The user wants to apply an artistic generative edit/restyle to this image layer: "${prompt}". Provide exact color grading, tinting, contrast, saturation, hue, brightness, blur, and optional vector overlay parameters.`,
            },
          ],
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                hue: { type: 'number' },
                saturation: { type: 'number' },
                brightness: { type: 'number' },
                contrast: { type: 'number' },
                blur: { type: 'number' },
                tint: { type: 'string' },
                preserveShading: { type: 'boolean' },
                overlaySvg: { type: 'string' },
              },
              required: ['title', 'hue', 'saturation', 'brightness', 'contrast', 'blur', 'preserveShading'],
            },
          },
        }),
      )
      const data = safeJsonParse<Record<string, unknown>>(interaction.output_text, {})
      if (typeof data.overlaySvg === 'string') data.overlaySvg = sanitizeSvg(data.overlaySvg)
      return res.json(data)
    }

    const paletteText = palette?.length ? `Use harmonious colors inspired by: ${palette.join(', ')}.` : ''
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Create a high-craft, clean, production-grade standalone SVG graphic (viewBox="0 0 512 512", width="512", height="512") for: "${prompt}". Style mode: ${mode ?? 'illustration'}. ${paletteText} Return valid JSON with title and clean SVG markup (gradients, paths, shapes, crisp typography if badge/sticker, NO external image URLs, NO scripts).`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              svg: { type: 'string' },
            },
            required: ['title', 'svg'],
          },
        },
      }),
    )
    const parsed = safeJsonParse<{ title?: string; svg?: string }>(interaction.output_text, {})
    const cleanSvg = sanitizeSvg(parsed.svg ?? '')
    if (!cleanSvg) return res.status(502).json({ error: 'Generated graphic was empty.' })
    res.json({ title: parsed.title || 'AI Graphic', svg: cleanSvg })
  } catch (err) {
    console.error('AI generate-element error:', err)
    res.status(500).json({ error: err instanceof Error ? err.message : 'Generation failed.' })
  }
})

async function start() {
  if (isProd) {
    const distDir = path.join(__dirname, 'dist')
    app.use(express.static(distDir))
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  } else {
    const { createServer } = await import('vite')
    const vite = await createServer({
      server: { middlewareMode: true, host: '0.0.0.0' },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Strata server listening on http://0.0.0.0:${PORT}`)
  })
}

start().catch((err) => {
  console.error('Failed to start server:', err)
  process.exit(1)
})
