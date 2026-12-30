import { isAiConfigured } from './_lib/ai.js'

export default function handler(_req, res) {
  try {
    res.status(200).json({ ok: true, aiConfigured: isAiConfigured() })
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Health check failed' })
  }
}
