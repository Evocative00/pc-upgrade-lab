export function PcMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="5.5" y="2.5" width="17" height="22" rx="2.5" />
      <path d="M8.5 24.5V26m11-1.5V26m-10-19h4" />
      <circle cx="18.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="14" cy="15.5" r="5" />
      <path d="m14 15.5 3.5-3.5" />
      <circle cx="14" cy="15.5" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}
