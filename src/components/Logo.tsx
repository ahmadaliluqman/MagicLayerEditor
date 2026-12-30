export default function Logo() {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap shrink-0">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2 22 7l-10 5L2 7l10-5Z" fill="#146ef5" />
        <path d="m2 12 10 5 10-5" fill="none" stroke="#60a5fa" strokeWidth="2" strokeLinejoin="round" />
        <path d="m2 17 10 5 10-5" fill="none" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <span className="font-display text-[16px] font-bold tracking-tight text-slate-950">Strata</span>
    </span>
  )
}
