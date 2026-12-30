import { handleGenerateElement, parseJsonBody } from '../_lib/ai.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  try {
    const out = await handleGenerateElement(parseJsonBody(req.body))
    res.status(out.status).json(out.body)
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Vector generation failed.' })
  }
}
