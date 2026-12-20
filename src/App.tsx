import { useRef, useState } from 'react'
import AnalyzingView from './components/AnalyzingView'
import Landing from './components/Landing'
import Editor from './editor/Editor'
import { readFileAsDataURL } from './editor/imaging'
import { analyzeImage, blankDoc, type Progress } from './lib/analyze'
import { createSamplePoster } from './lib/sample'
import type { Doc } from './lib/types'

type Phase =
  | { name: 'landing' }
  | { name: 'analyzing'; src: string; progress: Progress }
  | { name: 'editor'; doc: Doc; key: number }

const MAX_BYTES = 25 * 1024 * 1024

export default function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'landing' })
  const [error, setError] = useState<string | null>(null)
  const runId = useRef(0)

  const start = async (src: string, name: string) => {
    const id = ++runId.current
    setError(null)
    setPhase({ name: 'analyzing', src, progress: { step: 0, pct: 0 } })
    try {
      const doc = await analyzeImage(src, name, (progress) => {
        if (runId.current === id) setPhase((p) => (p.name === 'analyzing' ? { ...p, progress } : p))
      })
      if (runId.current === id) setPhase({ name: 'editor', doc, key: id })
    } catch (e) {
      console.error(e)
      if (runId.current === id) {
        setError('Something went wrong while analyzing that image. Please try another file.')
        setPhase({ name: 'landing' })
      }
    }
  }

  const onImage = async (file: File) => {
    if (!file.type.startsWith('image/')) return setError('That file is not an image. Please upload a PNG, JPG or WebP.')
    if (file.size > MAX_BYTES) return setError('That image is larger than 25 MB. Please upload a smaller file.')
    try {
      const src = await readFileAsDataURL(file)
      start(src, file.name.replace(/\.[^.]+$/, '') || 'Untitled design')
    } catch {
      setError('That image could not be read.')
    }
  }

  const onTemplate = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text())
      const doc = parsed?.doc as Doc | undefined
      if (!doc || !Array.isArray(doc.layers) || !doc.background || !doc.width) throw new Error('invalid')
      setError(null)
      setPhase({ name: 'editor', doc, key: ++runId.current })
    } catch {
      setError('That file is not a valid Strata template.')
    }
  }

  if (phase.name === 'analyzing')
    return (
      <AnalyzingView
        src={phase.src}
        progress={phase.progress}
        onCancel={() => {
          runId.current++
          setPhase({ name: 'landing' })
        }}
      />
    )
  if (phase.name === 'editor') return <Editor key={phase.key} initial={phase.doc} onExit={() => setPhase({ name: 'landing' })} />
  return (
    <Landing
      error={error}
      onImage={onImage}
      onTemplate={onTemplate}
      onSample={async () => start(await createSamplePoster(), 'Summer festival poster')}
      onBlank={() => setPhase({ name: 'editor', doc: blankDoc(), key: ++runId.current })}
    />
  )
}
