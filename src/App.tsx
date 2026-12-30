import { useEffect, useRef, useState } from 'react'
import AnalyzingView from './components/AnalyzingView'
import InfoPages, { type InfoPageKind } from './components/InfoPages'
import Landing from './components/Landing'
import Editor from './editor/Editor'
import { readFileAsDataURL } from './editor/imaging'
import { analyzeImage, blankDoc, type Progress } from './lib/analyze'
import { hydrateCustomFonts } from './lib/fonts'
import { createSamplePoster, createUrduSamplePoster } from './lib/sample'
import type { Doc } from './lib/types'

type Phase =
  | { name: 'landing' }
  | { name: 'info'; page: InfoPageKind }
  | { name: 'analyzing'; src: string; progress: Progress }
  | { name: 'editor'; doc: Doc; key: number }

const MAX_BYTES = 25 * 1024 * 1024

function initialPhase(): Phase {
  const page = new URLSearchParams(window.location.search).get('page')
  if (page === 'about' || page === 'terms' || page === 'privacy') {
    return { name: 'info', page }
  }
  return { name: 'landing' }
}

export default function App() {
  const [phase, setPhase] = useState<Phase>(initialPhase)
  const [error, setError] = useState<string | null>(null)
  const runId = useRef(0)

  useEffect(() => {
    hydrateCustomFonts().catch(() => {})
    const onPop = () => {
      const page = new URLSearchParams(window.location.search).get('page')
      if (page === 'about' || page === 'terms' || page === 'privacy') setPhase({ name: 'info', page })
      else setPhase((cur) => (cur.name === 'info' ? { name: 'landing' } : cur))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = (target: 'landing' | InfoPageKind) => {
    const url = target === 'landing' ? window.location.pathname : `${window.location.pathname}?page=${target}`
    window.history.pushState({}, '', url)
    window.scrollTo({ top: 0, behavior: 'smooth' })
    setPhase(target === 'landing' ? { name: 'landing' } : { name: 'info', page: target })
  }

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

  const onTemplateFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text())
      const doc = parsed?.doc as Doc | undefined
      if (!doc || !Array.isArray(doc.layers) || !doc.background || !doc.width) throw new Error('invalid')
      setError(null)
      setPhase({ name: 'editor', doc, key: ++runId.current })
    } catch {
      setError('That file is not a valid Strata project (.strata.json).')
    }
  }

  const openBlank = (w = 1080, h = 1350, name = 'Untitled design') => {
    setError(null)
    setPhase({ name: 'editor', doc: blankDoc(w, h, name), key: ++runId.current })
  }

  if (phase.name === 'analyzing') {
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
  }

  if (phase.name === 'editor') {
    return <Editor key={phase.key} initial={phase.doc} onExit={() => setPhase({ name: 'landing' })} />
  }

  if (phase.name === 'info') {
    return <InfoPages page={phase.page} onNavigate={navigate} onStartBlank={() => openBlank()} />
  }

  return (
    <Landing
      error={error}
      onImage={onImage}
      onTemplateFile={onTemplateFile}
      onSample={async () => start(await createSamplePoster(), 'Summer festival poster')}
      onUrduSample={async () => start(await createUrduSamplePoster(), 'Urdu & English Cultural Poster')}
      onBlank={openBlank}
      onOpenDoc={(doc) => setPhase({ name: 'editor', doc, key: ++runId.current })}
      onNavigate={(p) => navigate(p)}
    />
  )
}
