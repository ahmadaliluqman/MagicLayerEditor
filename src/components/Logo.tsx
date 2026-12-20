export default function Logo() {
  return (
    <span className="flex items-center gap-2">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2 22 7l-10 5L2 7l10-5Z" fill="#7c3aed" />
        <path d="m2 12 10 5 10-5" fill="none" stroke="#a78bfa" strokeWidth="2" strokeLinejoin="round" />
        <path d="m2 17 10 5 10-5" fill="none" stroke="#18181b" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight text-zinc-900">Strata</span>
    </span>
  )
}
