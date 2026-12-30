import { ArrowLeft, BookOpen, Code2, Layers3, Shield } from 'lucide-react'
import Logo from './Logo'

export type InfoPageKind = 'about' | 'terms' | 'privacy'

type Props = {
  page: InfoPageKind
  onNavigate: (page: 'landing' | InfoPageKind) => void
  onStartBlank: () => void
}

export default function InfoPages({ page, onNavigate, onStartBlank }: Props) {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F8FA] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-8 px-6">
          <button type="button" onClick={() => onNavigate('landing')} className="rounded-md px-1 py-1 hover:bg-slate-50">
            <Logo />
          </button>

          <nav className="hidden items-center gap-6 text-[13px] font-medium text-slate-600 md:flex">
            <button type="button" onClick={() => onNavigate('landing')} className="hover:text-slate-950 whitespace-nowrap">
              Workspace
            </button>
            <button
              type="button"
              onClick={() => onNavigate('about')}
              className={page === 'about' ? 'font-semibold text-[#146ef5] whitespace-nowrap' : 'hover:text-slate-950 whitespace-nowrap'}
            >
              About Developer
            </button>
            <button
              type="button"
              onClick={() => onNavigate('terms')}
              className={page === 'terms' ? 'font-semibold text-[#146ef5] whitespace-nowrap' : 'hover:text-slate-950 whitespace-nowrap'}
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => onNavigate('privacy')}
              className={page === 'privacy' ? 'font-semibold text-[#146ef5] whitespace-nowrap' : 'hover:text-slate-950 whitespace-nowrap'}
            >
              Privacy
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <button
              type="button"
              onClick={onStartBlank}
              className="inline-flex h-8 items-center rounded-lg bg-[#146ef5] px-3.5 text-[12px] font-semibold text-white hover:bg-[#0e58cc]"
            >
              New Canvas
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        {page === 'about' && <AboutDeveloper onNavigate={onNavigate} />}
        {page === 'terms' && <TermsOfService />}
        {page === 'privacy' && <PrivacyPolicy />}
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-5 text-[12px] text-slate-500">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
          <span>Strata · Built by Ahmad Ali (Ahmad Strokes) · UAF Sub-Campus Burewala</span>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => onNavigate('about')} className="hover:text-slate-900">
              About
            </button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-slate-900">
              Terms
            </button>
            <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-slate-900">
              Privacy
            </button>
            <a href="/sitemap.xml" className="hover:text-slate-900">
              Sitemap
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}

function AboutDeveloper({ onNavigate }: { onNavigate: (p: 'landing' | InfoPageKind) => void }) {
  return (
    <article className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-7">
        <div className="flex items-center gap-2 text-[12px] font-semibold text-[#146ef5]">
          <Code2 className="h-4 w-4" />
          Developer & Story
        </div>
        <h1 className="font-display mt-2.5 text-[30px] font-bold tracking-tight text-slate-950 sm:text-[36px]">
          Ahmad Ali (Ahmad Strokes)
        </h1>
        <p className="mt-1.5 text-[14px] font-medium text-slate-600">
          Creator of Strata · UAF Sub-Campus Burewala (University of Agriculture, Faisalabad)
        </p>
        <p className="mt-5 text-[14px] leading-relaxed text-slate-700">
          Strata began with a practical creative problem: students, designers, and small studios regularly receive flat posters, flyers, and social
          graphics where a date needs updating, a subject needs repositioning, or an Urdu headline needs adjustments—yet flat bitmaps trap every element
          on a single locked image.
        </p>
        <p className="mt-3.5 text-[14px] leading-relaxed text-slate-700">
          Developed by Ahmad Ali (known online as <strong>Ahmad Strokes</strong>) at <strong>UAF Sub-Campus Burewala</strong> (the constituent
          Burewala-Vehari campus of the University of Agriculture, Faisalabad), Strata brings together precision layer separation, background
          reconstruction, and approachable browser-based layout tools in one unified studio.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <Layers3 className="h-5 w-5 text-[#146ef5]" />
          <h2 className="mt-3 text-[14px] font-semibold text-slate-900">Intact Layer Extraction</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
            Preserves photography as cohesive layers while lifting text blocks and rebuilding hidden background regions cleanly.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <BookOpen className="h-5 w-5 text-emerald-700" />
          <h2 className="mt-3 text-[14px] font-semibold text-slate-900">Urdu & RTL Typography</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
            Native right-to-left rendering for Noto Nastaliq Urdu, Gulzar, and Arabic scripts alongside Latin display typefaces and custom font uploads.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <Shield className="h-5 w-5 text-slate-700" />
          <h2 className="mt-3 text-[14px] font-semibold text-slate-900">Complete Editing Control</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
            Includes curved text, gradient fills, focal cropping, 2×/4× upscaling, mask refinement, and local reusable project storage.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-5">
        <div>
          <h3 className="text-[14px] font-semibold text-slate-900">Open the Strata workspace</h3>
          <p className="mt-0.5 text-[12px] text-slate-500">Upload a poster to split layers or launch a blank canvas.</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex h-9 items-center rounded-lg bg-[#146ef5] px-4 text-[12px] font-semibold text-white hover:bg-[#0e58cc]"
        >
          Go to Workspace
        </button>
      </div>
    </article>
  )
}

function TermsOfService() {
  return (
    <article className="space-y-5 rounded-xl border border-slate-200 bg-white p-7">
      <h1 className="font-display text-[28px] font-bold tracking-tight text-slate-950">Terms of Service</h1>
      <p className="text-[12px] text-slate-500">Effective Date: 2026 · Strata</p>

      <section className="space-y-1.5 text-[14px] leading-relaxed text-slate-700">
        <h2 className="text-[15px] font-semibold text-slate-900">1. Acceptance of Terms</h2>
        <p>By using Strata, you agree to these Terms of Service. If you do not agree, please discontinue use of the application.</p>
      </section>

      <section className="space-y-1.5 text-[14px] leading-relaxed text-slate-700">
        <h2 className="text-[15px] font-semibold text-slate-900">2. Content & Ownership</h2>
        <p>
          You retain full ownership of all artwork, images, custom font files, and exported designs created or uploaded in Strata. You are responsible
          for ensuring you hold rights to any third-party media or fonts you import.
        </p>
      </section>

      <section className="space-y-1.5 text-[14px] leading-relaxed text-slate-700">
        <h2 className="text-[15px] font-semibold text-slate-900">3. Automated Analysis & Manual Adjustments</h2>
        <p>
          Automated layer detection assists with separating text, subjects, and backgrounds. Manual tools (mask refinement, merging, splitting, and
          re-extraction) are provided so you can adjust any detection directly.
        </p>
      </section>

      <section className="space-y-1.5 text-[14px] leading-relaxed text-slate-700">
        <h2 className="text-[15px] font-semibold text-slate-900">4. Backups & Warranty</h2>
        <p>
          Strata is provided on an &ldquo;as is&rdquo; basis. Always export `.strata.json` or PNG/JPG backups for important designs in addition to
          saving them in browser storage.
        </p>
      </section>
    </article>
  )
}

function PrivacyPolicy() {
  return (
    <article className="space-y-5 rounded-xl border border-slate-200 bg-white p-7">
      <h1 className="font-display text-[28px] font-bold tracking-tight text-slate-950">Privacy Policy</h1>
      <p className="text-[12px] text-slate-500">Effective Date: 2026 · Strata</p>

      <section className="space-y-1.5 text-[14px] leading-relaxed text-slate-700">
        <h2 className="text-[15px] font-semibold text-slate-900">1. Local Browser Storage</h2>
        <p>
          Saved designs, layer data, and custom fonts stay stored locally inside your browser (IndexedDB and localStorage). Deleting a project removes
          it immediately from your device.
        </p>
      </section>

      <section className="space-y-1.5 text-[14px] leading-relaxed text-slate-700">
        <h2 className="text-[15px] font-semibold text-slate-900">2. Image & Layout Processing</h2>
        <p>
          Compositing, inpainting, upscaling, and exports execute in your browser. When server-assisted layout, crop, or layer recognition endpoints
          are called, requests run statelessly (`store: false`) solely to return the current editing result and are not published.
        </p>
      </section>

      <section className="space-y-1.5 text-[14px] leading-relaxed text-slate-700">
        <h2 className="text-[15px] font-semibold text-slate-900">3. Discovery & Verification</h2>
        <p>Standard sitemap, robots, and search console verification metadata is maintained strictly for site indexing.</p>
      </section>
    </article>
  )
}
