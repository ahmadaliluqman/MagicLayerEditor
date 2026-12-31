import { Layers, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import AnalyzingView from './components/AnalyzingView'
import InfoPages, { type InfoPageKind } from './components/InfoPages'
import Landing from './components/Landing'
import Editor from './editor/Editor'
import { readFileAsDataURL } from './editor/imaging'
import { analyzeImage, blankDoc, directPhotoDoc, type Progress } from './lib/analyze'
import { hydrateCustomFonts } from './lib/fonts'
import { createSamplePoster, createUrduSamplePoster } from './lib/sample'
import { ensureDocPages, type Doc } from './lib/types'

type Phase =
  | { name: 'landing' }
  | { name: 'info'; page: InfoPageKind }
  | { name: 'analyzing'; src: string; progress: Progress }
  | { name: 'editor'; doc: Doc; key: number }

type PendingPhoto = { src: string; name: string }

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
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhoto | null>(null)
  const [openingDirect, setOpeningDirect] = useState(false)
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

  const startSeparated = async (src: string, name: string) => {
    const id = ++runId.current
    setPendingPhoto(null)
    setError(null)
    setPhase({ name: 'analyzing', src, progress: { step: 0, pct: 0 } })
    try {
      const doc = ensureDocPages(
        await analyzeImage(src, name, (progress) => {
          if (runId.current === id) setPhase((p) => (p.name === 'analyzing' ? { ...p, progress } : p))
        }),
      )
      if (runId.current === id) setPhase({ name: 'editor', doc, key: id })
    } catch (e) {
      console.error(e)
      if (runId.current === id) {
        setError('Something went wrong while separating that image. Please try another file.')
        setPhase({ name: 'landing' })
      }
    }
  }

  const startDirect = async (src: string, name: string) => {
    const id = ++runId.current
    setOpeningDirect(true)
    setError(null)
    try {
      const doc = ensureDocPages(await directPhotoDoc(src, name))
      setPendingPhoto(null)
      if (runId.current === id) setPhase({ name: 'editor', doc, key: id })
    } catch (e) {
      console.error(e)
      setError('That image could not be opened on the canvas.')
    } finally {
      setOpeningDirect(false)
    }
  }

  const onImage = async (file: File, forceSplit = false) => {
    if (!file.type.startsWith('image/')) return setError('That file is not an image. Please upload a PNG, JPG or WebP.')
    if (file.size > MAX_BYTES) return setError('That image is larger than 25 MB. Please upload a smaller file.')
    try {
      const src = await readFileAsDataURL(file)
      const name = file.name.replace(/\.[^.]+$/, '') || 'Untitled design'
      if (forceSplit) startSeparated(src, name)
      else setPendingPhoto({ src, name })
    } catch {
      setError('That image could not be read.')
    }
  }

  const onTemplateFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text())
      const rawDoc = parsed?.doc as Doc | undefined
      if (!rawDoc || !Array.isArray(rawDoc.layers) || !rawDoc.background || !rawDoc.width) throw new Error('invalid')
      setError(null)
      setPhase({ name: 'editor', doc: ensureDocPages(rawDoc), key: ++runId.current })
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
    return <Editor key={phase.key} initial={ensureDocPages(phase.doc)} onExit={() => setPhase({ name: 'landing' })} />
  }

  if (phase.name === 'info') {
    return <InfoPages page={phase.page} onNavigate={navigate} onStartBlank={() => openBlank()} />
  }

  return (
    <>
      <Landing
        error={error}
        onImage={onImage}
        onTemplateFile={onTemplateFile}
        onSample={async () => startSeparated(await createSamplePoster(), 'Summer festival poster')}
        onUrduSample={async () => startSeparated(await createUrduSamplePoster(), 'Urdu & English Cultural Poster')}
        onBlank={openBlank}
        onOpenDoc={(doc) => setPhase({ name: 'editor', doc: ensureDocPages(doc), key: ++runId.current })}
        onNavigate={(p) => navigate(p)}
      />

      {pendingPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">How would you like to open this image?</h2>
                <p className="text-[12px] text-slate-500">Layer separation is optional — you can grab subjects or text anytime inside the editor.</p>
              </div>
              <button
                type="button"
                onClick={() => setPendingPhoto(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Cancel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5">
              <div className="mb-4 flex h-44 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2">
                <img src={pendingPhoto.src} alt={pendingPhoto.name} className="max-h-full max-w-full rounded object-contain" />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={openingDirect}
                  onClick={() => startDirect(pendingPhoto.src, pendingPhoto.name)}
                  className="flex flex-col items-start rounded-xl border-2 border-[#146ef5] bg-blue-50/40 p-3.5 text-left transition-colors hover:bg-blue-50"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#146ef5] text-white">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div className="mt-2.5 text-[13px] font-semibold text-slate-900">Edit as Canvas Photo</div>
                  <div className="mt-0.5 text-[11px] leading-snug text-slate-600">
                    Opens instantly intact. Add text, frames, remove background, erase blemishes, or grab objects on demand.
                  </div>
                </button>

                <button
                  type="button"
                  disabled={openingDirect}
                  onClick={() => startSeparated(pendingPhoto.src, pendingPhoto.name)}
                  className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-indigo-300 hover:bg-indigo-50/30"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                    <Layers className="h-4 w-4" />
                  </span>
                  <div className="mt-2.5 text-[13px] font-semibold text-slate-900">Separate Magic Layers</div>
                  <div className="mt-0.5 text-[11px] leading-snug text-slate-600">
                    Automatically extract text blocks, logos, objects, and reconstruct the background underneath.
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
