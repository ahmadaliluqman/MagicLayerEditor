import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  handleAnalyze,
  handleFonts,
  handleGenerateElement,
  handleLayout,
  handleMagicDesign,
  handleMagicEdit,
  handleMagicMedia,
  handleMagicSwitch,
  handleMagicWrite,
  handleSmartCrop,
  isAiConfigured,
} from './api/_lib/ai.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = parseInt(process.env.PORT || '3000', 10)
const isProd = process.env.NODE_ENV === 'production'

const app = express()
app.use(express.json({ limit: '30mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiConfigured: isAiConfigured() })
})

app.post('/api/ai/analyze', async (req, res) => {
  const out = await handleAnalyze(req.body ?? {})
  res.status(out.status).json(out.body)
})

app.post('/api/ai/layout', async (req, res) => {
  const out = await handleLayout(req.body ?? {})
  res.status(out.status).json(out.body)
})

app.post('/api/ai/fonts', async (req, res) => {
  const out = await handleFonts(req.body ?? {})
  res.status(out.status).json(out.body)
})

app.post('/api/ai/smart-crop', async (req, res) => {
  const out = await handleSmartCrop(req.body ?? {})
  res.status(out.status).json(out.body)
})

app.post('/api/ai/generate-element', async (req, res) => {
  const out = await handleGenerateElement(req.body ?? {})
  res.status(out.status).json(out.body)
})

app.post('/api/ai/magic-write', async (req, res) => {
  const out = await handleMagicWrite(req.body ?? {})
  res.status(out.status).json(out.body)
})

app.post('/api/ai/magic-switch', async (req, res) => {
  const out = await handleMagicSwitch(req.body ?? {})
  res.status(out.status).json(out.body)
})

app.post('/api/ai/magic-design', async (req, res) => {
  const out = await handleMagicDesign(req.body ?? {})
  res.status(out.status).json(out.body)
})

app.post('/api/ai/magic-media', async (req, res) => {
  const out = await handleMagicMedia(req.body ?? {})
  res.status(out.status).json(out.body)
})

app.post('/api/ai/magic-edit', async (req, res) => {
  const out = await handleMagicEdit(req.body ?? {})
  res.status(out.status).json(out.body)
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
