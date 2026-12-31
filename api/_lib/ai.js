import { GoogleGenAI } from '@google/genai'

const DEFAULT_FONTS = [
  'Plus Jakarta Sans',
  'Montserrat',
  'Poppins',
  'Oswald',
  'Outfit',
  'Playfair Display',
  'Roboto Slab',
  'Bebas Neue',
  'Noto Nastaliq Urdu',
  'Gulzar',
  'Cairo',
  'Amiri',
]

export function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
  if (!apiKey) return null
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  })
}

export function isAiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)
}

export function parseJsonBody(rawBody) {
  if (!rawBody) return {}
  if (typeof rawBody === 'string') {
    try {
      return JSON.parse(rawBody || '{}')
    } catch {
      return {}
    }
  }
  if (typeof rawBody === 'object') return rawBody
  return {}
}

function parseDataUrl(dataUrl) {
  const m = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl)
  if (!m) return null
  return { mimeType: m[1], data: m[2] }
}

function extractInteractionText(interaction) {
  if (interaction?.output_text && interaction.output_text.trim()) return interaction.output_text
  if (Array.isArray(interaction?.steps)) {
    let joined = ''
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const c of step.content) {
          if (c?.type === 'text' && c.text) joined += c.text
        }
      }
    }
    if (joined.trim()) return joined
  }
  return undefined
}

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback
  const stripped = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim()
  try {
    return JSON.parse(stripped)
  } catch {
    const match = /([\[{][\s\S]*[\]}])/.exec(stripped)
    if (match) {
      try {
        return JSON.parse(match[1])
      } catch {
        return fallback
      }
    }
    return fallback
  }
}

function sanitizeSvg(svg) {
  const trimmed = String(svg || '').trim()
  const match = /<svg[\s\S]*<\/svg>/i.exec(trimmed)
  if (!match) return ''
  return match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/javascript:/gi, '')
}

function formatGeminiError(err, fallbackMsg) {
  const msg = err instanceof Error ? err.message : String(err || fallbackMsg)
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403') || msg.includes('401')) {
    return {
      status: 403,
      body: {
        error: 'Cloud vision authentication was rejected by the upstream service.',
        code: 'INVALID_API_KEY',
      },
    }
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      body: {
        error: 'Cloud vision service rate limit reached. Please try again in a moment.',
        code: 'RATE_LIMITED',
      },
    }
  }
  if (msg.includes('NOT_FOUND') || msg.includes('404')) {
    return {
      status: 502,
      body: {
        error: `Gemini model lookup failed (${msg}).`,
        code: 'MODEL_NOT_FOUND',
      },
    }
  }
  return { status: 500, body: { error: msg || fallbackMsg } }
}

async function runWithRetry(fn, retries = 2) {
  let lastErr
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('403') || msg.includes('401') || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
        throw err
      }
      if (i < retries) await new Promise((r) => setTimeout(r, 450 * (i + 1)))
    }
  }
  throw lastErr
}

function parseAspectRatio(targetRatio) {
  if (typeof targetRatio === 'number' && Number.isFinite(targetRatio) && targetRatio > 0) return targetRatio
  if (typeof targetRatio === 'string') {
    const parts = targetRatio.split(':').map(Number)
    if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && parts[1] > 0) {
      return parts[0] / parts[1]
    }
    const n = Number(targetRatio)
    if (Number.isFinite(n) && n > 0) return n
  }
  return 1
}

export async function handleAnalyze(payload) {
  const ai = getAiClient()
  if (!ai) {
    return {
      status: 503,
      body: {
        error: 'Cloud vision service is not active on this server; running local layer separation.',
        code: 'NO_API_KEY',
      },
    }
  }

  const { image, width, height, hint } = payload || {}
  if (!image || typeof image !== 'string') {
    return { status: 400, body: { error: 'Image payload is required.' } }
  }
  const parsed = parseDataUrl(image)
  if (!parsed) {
    return { status: 400, body: { error: 'Image must be a base64 data URL.' } }
  }

  try {
    const prompt = [
      `Analyze this ${width ?? ''}x${height ?? ''} graphic design, poster, flyer, or photo for layer-by-layer decomposition.`,
      'Return precise normalized 0..1000 bounding boxes as [ymin, xmin, ymax, xmax] (with ymin < ymax and xmin < xmax).',
      'CRITICAL RULES:',
      '1. Group coherent headlines, multi-line titles, slogans, and paragraphs into unified textBlocks instead of splitting single words or letters into tiny pieces. Only separate text blocks when they have clearly different font sizes, colors, positions, or roles.',
      '2. Accurately read ALL languages including English, Urdu (Nastaliq/Naskh), Arabic, Hindi, Spanish, French, etc. Preserve exact Unicode spelling and set dir="rtl" for Urdu/Arabic/Persian/Hebrew text.',
      '3. Return accurate hex ink color (#RRGGBB) for each text block.',
      '4. Identify foreground visual objects (photos, portraits, products, logos, icons, illustrations, decorative badges/shapes) as cohesive whole objects in `objects` so photos are NEVER shredded into fragments.',
      '5. Do NOT put pure background sky/wall/gradient inside `objects`. If an object sits in front of a textured/overlapping background, set overlapsBackground=true.',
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
        generation_config: { thinking_level: 'low' },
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

    const result = safeJsonParse(extractInteractionText(interaction), null)
    if (!result) return { status: 502, body: { error: 'Gemini returned an unexpected format.' } }
    return { status: 200, body: result }
  } catch (err) {
    console.error('Gemini analyze error:', err)
    return formatGeminiError(err, 'Image analysis failed.')
  }
}

export async function handleLayout(payload) {
  const ai = getAiClient()
  if (!ai) {
    return { status: 503, body: { error: 'Auto Arrange cloud service is currently unavailable on this server.', code: 'NO_API_KEY' } }
  }

  const { width, height, layers } = payload || {}
  if (!width || !height || !Array.isArray(layers)) {
    return { status: 400, body: { error: 'Invalid canvas payload.' } }
  }

  try {
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Design canvas is ${width}x${height}px. Layers:\n${JSON.stringify(layers.slice(0, 24))}\nGenerate 3 distinct, balanced pro layout rearrangements (e.g., Editorial Centered, Asymmetric Split, Bold Poster Grid) keeping all layer IDs inside canvas bounds with clean padding (>= 5% margin) and zero text clipping.`,
        generation_config: { thinking_level: 'low' },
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
                    name: { type: 'string' },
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
                  required: ['name', 'rationale', 'placements'],
                },
              },
            },
            required: ['suggestions'],
          },
        },
      }),
    )
    const parsed = safeJsonParse(extractInteractionText(interaction), { suggestions: [] })
    const suggestions = (parsed.suggestions ?? []).map((s) => ({
      name: s.name || s.title || 'Balanced Layout',
      title: s.name || s.title || 'Balanced Layout',
      rationale: s.rationale,
      placements: s.placements ?? [],
    }))
    return { status: 200, body: { suggestions } }
  } catch (err) {
    console.error('Gemini layout error:', err)
    return formatGeminiError(err, 'Layout suggestion failed.')
  }
}

export async function handleFonts(payload) {
  const ai = getAiClient()
  if (!ai) {
    return { status: 503, body: { error: 'Smart font matching is currently unavailable on this server.', code: 'NO_API_KEY' } }
  }

  const { text, sampleText, mood, availableFonts } = payload || {}
  const fontList = Array.isArray(availableFonts) && availableFonts.length > 0 ? availableFonts : DEFAULT_FONTS
  const sample = String(text || sampleText || 'Design Poster').trim()

  try {
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Text sample: "${sample}". Mood: ${mood ?? 'modern editorial'}. Choose the best 4 font pairings strictly from this list: ${fontList.join(', ')}. Include Urdu/Arabic pairings if Urdu/Arabic script is present.`,
        generation_config: { thinking_level: 'minimal' },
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
                    headingFont: { type: 'string' },
                    bodyFont: { type: 'string' },
                    mood: { type: 'string' },
                  },
                  required: ['headingFont', 'bodyFont', 'mood'],
                },
              },
            },
            required: ['pairings'],
          },
        },
      }),
    )
    const parsed = safeJsonParse(extractInteractionText(interaction), { pairings: [] })
    const pairings = (parsed.pairings ?? []).map((p) => ({
      headingFont: p.headingFont || p.heading || 'Playfair Display',
      bodyFont: p.bodyFont || p.body || 'Plus Jakarta Sans',
      mood: p.mood || p.note || 'Editorial balance',
    }))
    return { status: 200, body: { pairings } }
  } catch (err) {
    console.error('Gemini fonts error:', err)
    return formatGeminiError(err, 'Font suggestion failed.')
  }
}

export async function handleSmartCrop(payload) {
  const ai = getAiClient()
  if (!ai) {
    return { status: 503, body: { error: 'Focal crop cloud service is currently unavailable on this server.', code: 'NO_API_KEY' } }
  }

  const { image, targetRatio } = payload || {}
  if (!image || typeof image !== 'string') return { status: 400, body: { error: 'Image is required.' } }
  const parsed = parseDataUrl(image)
  if (!parsed) return { status: 400, body: { error: 'Invalid image format.' } }
  const ratioNum = parseAspectRatio(targetRatio)

  try {
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: [
          { type: 'image', mime_type: parsed.mimeType, data: parsed.data },
          {
            type: 'text',
            text: `Identify the main subject / focal area of this image in normalized 0..1000 coordinates [ymin, xmin, ymax, xmax] so we can crop it to aspect ratio ${ratioNum.toFixed(2)}.`,
          },
        ],
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              focalBox: { type: 'array', items: { type: 'number' } },
              label: { type: 'string' },
            },
            required: ['focalBox', 'label'],
          },
        },
      }),
    )
    const result = safeJsonParse(extractInteractionText(interaction), { focalBox: [120, 120, 880, 880], label: 'Subject' })
    const box = result.focalBox ?? result.subjectBox ?? [120, 120, 880, 880]
    return { status: 200, body: { focalBox: box, subjectBox: box, label: result.label || 'Subject' } }
  } catch (err) {
    console.error('Gemini smart-crop error:', err)
    return formatGeminiError(err, 'Focal crop failed.')
  }
}

export async function handleGenerateElement(payload) {
  const ai = getAiClient()
  if (!ai) {
    return { status: 503, body: { error: 'Vector & color-grade service is currently unavailable on this server.', code: 'NO_API_KEY' } }
  }

  const { prompt, mode, palette, image } = payload || {}
  if (!prompt || typeof prompt !== 'string') return { status: 400, body: { error: 'Prompt is required.' } }

  try {
    if (mode === 'restyle') {
      const parsedImg = typeof image === 'string' ? parseDataUrl(image) : null
      const textPrompt = `The user wants to apply a color grade / visual look to an image layer: "${prompt}". Provide exact numeric color grading parameters: hue (-180..180), saturation (-100..100), brightness (-100..100), contrast (-100..100), blur (0..10), optional tint hex (#RRGGBB or empty string), and preserveShading (boolean).`
      const input = parsedImg
        ? [
            { type: 'image', mime_type: parsedImg.mimeType, data: parsedImg.data },
            { type: 'text', text: textPrompt },
          ]
        : textPrompt

      const interaction = await runWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          input,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                styleName: { type: 'string' },
                hue: { type: 'number' },
                saturation: { type: 'number' },
                brightness: { type: 'number' },
                contrast: { type: 'number' },
                blur: { type: 'number' },
                tint: { type: 'string' },
                preserveShading: { type: 'boolean' },
              },
              required: ['styleName', 'hue', 'saturation', 'brightness', 'contrast', 'blur', 'preserveShading'],
            },
          },
        }),
      )
      const data = safeJsonParse(extractInteractionText(interaction), {})
      const tint = typeof data.tint === 'string' && /^#[0-9a-f]{6}$/i.test(data.tint) ? data.tint : null
      return {
        status: 200,
        body: {
          styleName: data.styleName || 'Color Grade',
          adjust: {
            hue: Number(data.hue) || 0,
            saturation: Number(data.saturation) || 0,
            brightness: Number(data.brightness) || 0,
            contrast: Number(data.contrast) || 0,
            blur: Math.max(0, Number(data.blur) || 0),
            tint,
            preserveShading: data.preserveShading !== false,
          },
        },
      }
    }

    const paletteText = Array.isArray(palette) && palette.length ? `Use harmonious colors inspired by: ${palette.join(', ')}.` : ''
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Create a high-craft, clean, standalone SVG graphic (viewBox="0 0 512 512", width="512", height="512") for: "${prompt}". Style mode: ${mode ?? 'illustration'}. ${paletteText} Return valid JSON with name and clean SVG markup (gradients, paths, shapes, crisp typography if badge/sticker, NO external image URLs, NO scripts).`,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              svg: { type: 'string' },
            },
            required: ['name', 'svg'],
          },
        },
      }),
    )
    const parsed = safeJsonParse(extractInteractionText(interaction), {})
    const cleanSvg = sanitizeSvg(parsed.svg ?? '')
    if (!cleanSvg) return { status: 502, body: { error: 'Generated vector graphic was empty.' } }
    const label = parsed.name || parsed.title || 'Vector Graphic'
    return { status: 200, body: { name: label, title: label, svg: cleanSvg } }
  } catch (err) {
    console.error('Gemini generate-element error:', err)
    return formatGeminiError(err, 'Vector generation failed.')
  }
}

export async function handleMagicWrite(payload) {
  const ai = getAiClient()
  if (!ai) {
    return { status: 503, body: { error: 'Copywriting assistant is currently offline.', code: 'NO_API_KEY' } }
  }

  const { topic, format, tone, language, currentText, action } = payload || {}
  if (!topic && !currentText) {
    return { status: 400, body: { error: 'Provide a topic or select text to rewrite.' } }
  }

  try {
    const prompt = [
      action === 'rewrite' && currentText
        ? `Rewrite this existing copy: "${currentText}".`
        : `Write fresh graphic design copy for topic: "${topic}".`,
      `Format: ${format || 'Poster headline & subheadline'}.`,
      `Tone: ${tone || 'Modern & confident'}.`,
      `Language: ${language || 'English'}. If Urdu or Arabic, return authentic natural script (dir="rtl").`,
      'Return 4 distinct options (headline + supporting line + short CTA/caption).',
    ].join('\n')

    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              dir: { type: 'string', enum: ['ltr', 'rtl'] },
              options: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    headline: { type: 'string' },
                    body: { type: 'string' },
                    caption: { type: 'string' },
                  },
                  required: ['label', 'headline', 'body', 'caption'],
                },
              },
            },
            required: ['dir', 'options'],
          },
        },
      }),
    )

    const parsed = safeJsonParse(extractInteractionText(interaction), { dir: 'ltr', options: [] })
    return { status: 200, body: parsed }
  } catch (err) {
    console.error('Magic Write error:', err)
    return formatGeminiError(err, 'Copy generation failed.')
  }
}

export async function handleMagicSwitch(payload) {
  const ai = getAiClient()
  if (!ai) {
    return { status: 503, body: { error: 'Magic Switch service is offline.', code: 'NO_API_KEY' } }
  }

  const { width, height, targetWidth, targetHeight, targetLanguage, layers } = payload || {}
  if (!targetWidth || !targetHeight || !Array.isArray(layers)) {
    return { status: 400, body: { error: 'Target dimensions and layers are required.' } }
  }

  try {
    const prompt = [
      `Reflow and adapt this design from ${width}x${height}px to ${targetWidth}x${targetHeight}px.`,
      targetLanguage && targetLanguage !== 'keep'
        ? `ALSO translate every text layer cleanly into ${targetLanguage} (use dir="rtl" for Urdu, Arabic, Persian, Hebrew; dir="ltr" otherwise).`
        : 'Keep text content in its current language.',
      `Layers:\n${JSON.stringify(layers.slice(0, 28))}`,
      'Maintain balanced hierarchy, generous margins (>=5% padding), and zero overlap.',
    ].join('\n')

    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              updates: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    x: { type: 'number' },
                    y: { type: 'number' },
                    width: { type: 'number' },
                    height: { type: 'number' },
                    fontSize: { type: 'number' },
                    text: { type: 'string' },
                    dir: { type: 'string', enum: ['ltr', 'rtl'] },
                  },
                  required: ['id', 'x', 'y', 'width', 'height'],
                },
              },
            },
            required: ['summary', 'updates'],
          },
        },
      }),
    )
    const parsed = safeJsonParse(extractInteractionText(interaction), { summary: 'Adapted layout', updates: [] })
    return { status: 200, body: parsed }
  } catch (err) {
    console.error('Magic Switch error:', err)
    return formatGeminiError(err, 'Format switch failed.')
  }
}

export async function handleMagicDesign(payload) {
  const ai = getAiClient()
  if (!ai) {
    return { status: 503, body: { error: 'Cora Design Assistant is offline.', code: 'NO_API_KEY' } }
  }

  const { prompt, width, height, image } = payload || {}
  if (!prompt || typeof prompt !== 'string') {
    return { status: 400, body: { error: 'Describe the design you want Cora to create.' } }
  }

  const W = Number(width) || 1080
  const H = Number(height) || 1350
  const parsedImg = typeof image === 'string' ? parseDataUrl(image) : null

  try {
    const instr = [
      `You are Cora, Strata's graphic design architect. Create a complete editable multi-layer poster/card/slide blueprint (${W}x${H}px) for: "${prompt}".`,
      parsedImg ? 'The user attached a photo — reserve an imageFrame layer for it (and coordinate palette colors with the photo).' : '',
      'Include decorative vector shapes (cards, pills, badges, lines), crisp typography hierarchy (headline, kicker, subheading, CTA/footer), and balanced contrast.',
      'If the prompt is in Urdu or requests Urdu/Arabic text, include authentic Urdu text with dir="rtl" and fontStyle="urdu".',
    ]
      .filter(Boolean)
      .join('\n')

    const input = parsedImg
      ? [
          { type: 'image', mime_type: parsedImg.mimeType, data: parsedImg.data },
          { type: 'text', text: instr },
        ]
      : instr

    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              designName: { type: 'string' },
              background: {
                type: 'object',
                properties: {
                  mode: { type: 'string', enum: ['color', 'gradient'] },
                  from: { type: 'string' },
                  to: { type: 'string' },
                  angle: { type: 'number' },
                },
                required: ['mode', 'from', 'to', 'angle'],
              },
              layers: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['shape', 'text', 'imageFrame'] },
                    name: { type: 'string' },
                    xPct: { type: 'number' },
                    yPct: { type: 'number' },
                    wPct: { type: 'number' },
                    hPct: { type: 'number' },
                    shape: { type: 'string', enum: ['rect', 'ellipse', 'pill', 'badge', 'star', 'line'] },
                    fill: { type: 'string' },
                    opacity: { type: 'number' },
                    cornerRadius: { type: 'number' },
                    text: { type: 'string' },
                    fontStyle: { type: 'string', enum: ['sans', 'serif', 'display', 'urdu', 'arabic'] },
                    fontWeight: { type: 'integer' },
                    fontSizePct: { type: 'number' },
                    align: { type: 'string', enum: ['left', 'center', 'right'] },
                    dir: { type: 'string', enum: ['ltr', 'rtl'] },
                    frame: { type: 'string', enum: ['rounded', 'circle', 'arch', 'polaroid'] },
                  },
                  required: ['type', 'name', 'xPct', 'yPct', 'wPct', 'hPct'],
                },
              },
            },
            required: ['reply', 'designName', 'background', 'layers'],
          },
        },
      }),
    )

    const parsed = safeJsonParse(extractInteractionText(interaction), null)
    if (!parsed) return { status: 502, body: { error: 'Cora returned an invalid layout response.' } }
    return { status: 200, body: { ...parsed, width: W, height: H } }
  } catch (err) {
    console.error('Magic Design / Cora error:', err)
    return formatGeminiError(err, 'Design generation failed.')
  }
}

export async function handleMagicMedia(payload) {
  const ai = getAiClient()
  if (!ai) {
    return { status: 503, body: { error: 'Magic Media studio is offline.', code: 'NO_API_KEY' } }
  }

  const { prompt, kind, palette } = payload || {}
  if (!prompt || typeof prompt !== 'string') {
    return { status: 400, body: { error: 'Describe what you want to generate.' } }
  }

  try {
    if (kind === 'motion') {
      const interaction = await runWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: `Choreograph a 4-second animated motion-graphic scene for: "${prompt}". Choose complementary dark or vibrant gradient colors (bgFrom, bgTo) and 5-8 animated visual items (circles, rects, stars, waves, optional short bold title text) positioned in 0..100 percentages.`,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                bgFrom: { type: 'string' },
                bgTo: { type: 'string' },
                durationSec: { type: 'number' },
                items: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      kind: { type: 'string', enum: ['circle', 'rect', 'star', 'wave', 'text'] },
                      x: { type: 'number' },
                      y: { type: 'number' },
                      size: { type: 'number' },
                      color: { type: 'string' },
                      text: { type: 'string' },
                      anim: { type: 'string', enum: ['float', 'pulse', 'orbit', 'slide'] },
                      speed: { type: 'number' },
                    },
                    required: ['kind', 'x', 'y', 'size', 'color', 'anim', 'speed'],
                  },
                },
              },
              required: ['title', 'bgFrom', 'bgTo', 'durationSec', 'items'],
            },
          },
        }),
      )
      const spec = safeJsonParse(extractInteractionText(interaction), null)
      if (!spec || !Array.isArray(spec.items)) return { status: 502, body: { error: 'Could not compose motion clip.' } }
      return { status: 200, body: { kind: 'motion', spec } }
    }

    const paletteHint = Array.isArray(palette) && palette.length ? `Use colors harmonious with ${palette.join(', ')}.` : ''
    const stickerNote =
      kind === 'sticker'
        ? 'Wrap artwork with a crisp thick white die-cut sticker outline on a transparent background.'
        : 'Create rich layered flat/gradient editorial vector illustration artwork with transparent background.'

    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Design a detailed, high-craft studio SVG graphic (viewBox="0 0 512 512", width="512", height="512") for: "${prompt}". ${stickerNote} ${paletteHint} Return JSON with title and clean SVG (NO scripts, NO external URLs).`,
        generation_config: { thinking_level: 'low' },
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
    const parsed = safeJsonParse(extractInteractionText(interaction), {})
    const cleanSvg = sanitizeSvg(parsed.svg ?? '')
    if (!cleanSvg) return { status: 502, body: { error: 'Could not generate artwork.' } }
    return { status: 200, body: { kind: kind || 'illustration', title: parsed.title || prompt.slice(0, 28), svg: cleanSvg } }
  } catch (err) {
    console.error('Magic Media error:', err)
    return formatGeminiError(err, 'Media generation failed.')
  }
}

export async function handleMagicEdit(payload) {
  const ai = getAiClient()
  if (!ai) {
    return { status: 503, body: { error: 'Magic Edit assistant is offline.', code: 'NO_API_KEY' } }
  }

  const { prompt, image, regionBox } = payload || {}
  if (!prompt || typeof prompt !== 'string') {
    return { status: 400, body: { error: 'Describe what object or detail to add or replace.' } }
  }

  const parsedImg = typeof image === 'string' ? parseDataUrl(image) : null
  try {
    const textInstr = `The user brushed a region (${JSON.stringify(regionBox || {})}) on a photo and wants to add/replace it with: "${prompt}". Generate a crisp, color-matched SVG element (viewBox="0 0 400 400", width="400", height="400") that integrates naturally with the lighting and palette of the image.`
    const input = parsedImg
      ? [
          { type: 'image', mime_type: parsedImg.mimeType, data: parsedImg.data },
          { type: 'text', text: textInstr },
        ]
      : textInstr

    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input,
        generation_config: { thinking_level: 'low' },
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
    const parsed = safeJsonParse(extractInteractionText(interaction), {})
    const cleanSvg = sanitizeSvg(parsed.svg ?? '')
    if (!cleanSvg) return { status: 502, body: { error: 'Could not generate edit graphic.' } }
    return { status: 200, body: { title: parsed.title || prompt.slice(0, 24), svg: cleanSvg } }
  } catch (err) {
    console.error('Magic Edit error:', err)
    return formatGeminiError(err, 'Magic Edit failed.')
  }
}

