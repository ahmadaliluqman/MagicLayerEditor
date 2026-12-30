import { handleGenerateElement } from '../../server/ai'

export default async function handler(
  req: { method?: string; body?: Record<string, unknown> },
  res: { status: (c: number) => { json: (b: unknown) => void } },
) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const out = await handleGenerateElement(req.body ?? {})
  res.status(out.status).json(out.body)
}
