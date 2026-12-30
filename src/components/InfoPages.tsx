import { ArrowLeft, BookOpen, Code2, Layers3, Shield, Sparkles } from 'lucide-react'
import Logo from './Logo'

export type InfoPageKind = 'about' | 'terms' | 'privacy'

type Props = {
  page: InfoPageKind
  onNavigate: (page: 'landing' | InfoPageKind) => void
  onStartBlank: () => void
}

export default function InfoPages({ page, onNavigate, onStartBlank }: Props) {
  return (
    <div className="min-h-screen bg-[#FAF9F7] text-zinc-900">
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <button type="button" onClick={() => onNavigate('landing')} className="flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-zinc-50">
            <Logo />
          </button>

          <nav className="hidden items-center gap-6 text-[13px] font-medium text-zinc-600 md:flex">
            <button type="button" onClick={() => onNavigate('landing')} className="hover:text-zinc-950">
              Studio
            </button>
            <button type="button" onClick={() => onNavigate('about')} className={page === 'about' ? 'font-semibold text-violet-700' : 'hover:text-zinc-950'}>
              Developer & Story
            </button>
            <button type="button" onClick={() => onNavigate('terms')} className={page === 'terms' ? 'font-semibold text-violet-700' : 'hover:text-zinc-950'}>
              Terms
            </button>
            <button type="button" onClick={() => onNavigate('privacy')} className={page === 'privacy' ? 'font-semibold text-violet-700' : 'hover:text-zinc-950'}>
              Privacy
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-[13px] font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <button
              type="button"
              onClick={onStartBlank}
              className="inline-flex h-9 items-center rounded-lg bg-violet-700 px-3.5 text-[13px] font-semibold text-white hover:bg-violet-800"
            >
              New Design
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12">
        {page === 'about' && <AboutDeveloper onNavigate={onNavigate} />}
        {page === 'terms' && <TermsOfService />}
        {page === 'privacy' && <PrivacyPolicy />}
      </main>

      <footer className="border-t border-zinc-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-8 text-[12px] text-zinc-500 sm:flex-row sm:items-center">
          <div>Strata · Magic Layer Design Studio · Built by Ahmad Ali (Ahmad Strokes) · UAF Sub-Campus Burewala</div>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => onNavigate('about')} className="hover:text-zinc-900">
              About Ahmad Strokes
            </button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-zinc-900">
              Terms of Service
            </button>
            <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-zinc-900">
              Privacy Policy
            </button>
            <a href="/sitemap.xml" className="hover:text-zinc-900">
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
    <article className="space-y-8">
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-violet-700">
          <Code2 className="h-4 w-4" />
          Developer & Origin Story
        </div>
        <h1 className="font-display mt-3 text-[34px] font-bold leading-tight tracking-tight text-zinc-950 sm:text-[42px]">
          Ahmad Ali (Ahmad Strokes)
        </h1>
        <p className="mt-2 text-[15px] font-medium text-zinc-600">
          Creator of Strata (Magic Layer Editor) · UAF Sub-Campus Burewala (University of Agriculture, Faisalabad)
        </p>
        <p className="mt-5 text-[15px] leading-relaxed text-zinc-700">
          Strata started from a practical creative problem: designers, students, and small studios constantly receive flat posters, flyers, and social
          graphics where a single typo needs fixing, a logo needs swapping, or an Urdu headline needs restyling—yet traditional image editors lock every
          pixel onto a single flat bitmap.
        </p>
        <p className="mt-4 text-[15px] leading-relaxed text-zinc-700">
          Created by Ahmad Ali—widely known online as <strong>Ahmad Strokes</strong>, studying at <strong>UAF Sub-Campus Burewala</strong> (the
          constituent Burewala-Vehari campus of the University of Agriculture, Faisalabad)—Strata bridges computer vision and approachable graphic
          design in a fast, browser-first studio.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <Sparkles className="h-5 w-5 text-violet-700" />
          <h2 className="mt-3 text-[15px] font-semibold text-zinc-900">Why Magic Layers</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-600">
            Instead of tearing photos apart or shattering sentences into dozens of fragments, Strata pairs AI scene understanding with pixel-exact alpha
            compositing and pyramid inpainting.
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <BookOpen className="h-5 w-5 text-emerald-700" />
          <h2 className="mt-3 text-[15px] font-semibold text-zinc-900">Urdu & Multilingual First</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-600">
            Built with first-class support for Urdu Nastaliq typography, Arabic scripts, and accurate right-to-left (RTL) ligature rendering alongside
            modern Latin display fonts.
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <Layers3 className="h-5 w-5 text-amber-600" />
          <h2 className="mt-3 text-[15px] font-semibold text-zinc-900">Full Design Studio</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-600">
            Evolved from an experimental repository into a complete design workspace with curved text, gradient type, custom font uploads, smart cropping,
            2×/4× upscaling, and reusable project storage.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-6">
        <div>
          <h3 className="text-[15px] font-semibold text-zinc-900">Ready to reconstruct or design a poster?</h3>
          <p className="mt-0.5 text-[13px] text-zinc-500">Upload any image or open a bilingual Urdu & English template in the studio.</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex h-10 items-center rounded-lg bg-zinc-900 px-4 text-[13px] font-semibold text-white hover:bg-zinc-800"
        >
          Open Strata Studio
        </button>
      </div>
    </article>
  )
}

function TermsOfService() {
  return (
    <article className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
      <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-violet-700">
        <Shield className="h-4 w-4" />
        Legal
      </div>
      <h1 className="font-display text-[32px] font-bold tracking-tight text-zinc-950">Terms of Service</h1>
      <p className="text-[13px] text-zinc-500">Effective Date: 2026 · Strata (Magic Layer Editor)</p>

      <section className="space-y-2 text-[14px] leading-relaxed text-zinc-700">
        <h2 className="text-[16px] font-semibold text-zinc-900">1. Acceptance of Terms</h2>
        <p>
          By accessing or using Strata (Magic Layer Editor), you agree to comply with these Terms of Service. If you do not agree with these terms,
          please refrain from using the application.
        </p>
      </section>

      <section className="space-y-2 text-[14px] leading-relaxed text-zinc-700">
        <h2 className="text-[16px] font-semibold text-zinc-900">2. User Content & Ownership</h2>
        <p>
          You retain full ownership and copyright of all images, custom fonts, graphics, and exported projects you create or upload in Strata. You are
          solely responsible for ensuring that you hold the necessary rights or licenses for any uploaded artwork, photography, or typeface files.
        </p>
      </section>

      <section className="space-y-2 text-[14px] leading-relaxed text-zinc-700">
        <h2 className="text-[16px] font-semibold text-zinc-900">3. AI-Assisted Processing</h2>
        <p>
          Optional AI features (such as Magic Layer scene segmentation, multilingual OCR, smart cropping, layout suggestions, and vector generation)
          assist your editing workflow. Because automated detection can occasionally misclassify overlapping elements, Strata provides manual mask
          refinement, text merging, splitting, and re-extraction tools so you remain in full control of the final output.
        </p>
      </section>

      <section className="space-y-2 text-[14px] leading-relaxed text-zinc-700">
        <h2 className="text-[16px] font-semibold text-zinc-900">4. Acceptable Use</h2>
        <p>
          You agree not to use Strata to generate or distribute unlawful, infringing, deceptive, or harmful material, nor to attempt to disrupt or
          reverse-engineer server endpoints beyond ordinary use.
        </p>
      </section>

      <section className="space-y-2 text-[14px] leading-relaxed text-zinc-700">
        <h2 className="text-[16px] font-semibold text-zinc-900">5. Disclaimer of Warranties</h2>
        <p>
          Strata is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis. Always export backups (`.strata.json` or PNG/JPG) of
          critical commercial projects in addition to saving them in your browser library.
        </p>
      </section>
    </article>
  )
}

function PrivacyPolicy() {
  return (
    <article className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
      <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-violet-700">
        <Shield className="h-4 w-4" />
        Privacy & Data Handling
      </div>
      <h1 className="font-display text-[32px] font-bold tracking-tight text-zinc-950">Privacy Policy</h1>
      <p className="text-[13px] text-zinc-500">Effective Date: 2026 · Strata (Magic Layer Editor)</p>

      <section className="space-y-2 text-[14px] leading-relaxed text-zinc-700">
        <h2 className="text-[16px] font-semibold text-zinc-900">1. Browser-First Local Storage</h2>
        <p>
          Your saved projects, reconstructed layers, and uploaded custom fonts are stored locally inside your own browser using IndexedDB and
          localStorage. Deleting a project inside Strata or clearing site storage removes those local files immediately.
        </p>
      </section>

      <section className="space-y-2 text-[14px] leading-relaxed text-zinc-700">
        <h2 className="text-[16px] font-semibold text-zinc-900">2. Pixel Processing & AI Analysis</h2>
        <p>
          Alpha compositing, background pyramid inpainting, image upscaling (2×/4×), color grading, and canvas exports run directly inside your browser.
          When AI-assisted features are invoked (Magic Layer AI scan, smart crop, auto layout, font pairing, or vector generation), the relevant image
          frame or text prompt is sent securely to the application server endpoint solely to fulfill that request with stateless inference (`store:
          false`) and is not retained as a public gallery.
        </p>
      </section>

      <section className="space-y-2 text-[14px] leading-relaxed text-zinc-700">
        <h2 className="text-[16px] font-semibold text-zinc-900">3. Fonts & Verification Metadata</h2>
        <p>
          Web typography styles (including Urdu Nastaliq and Latin display fonts) are loaded from Google Fonts when rendered. Standard site discovery
          metadata (robots, sitemap, and search console verification) is maintained solely to keep Strata indexable on search engines.
        </p>
      </section>
    </article>
  )
}
