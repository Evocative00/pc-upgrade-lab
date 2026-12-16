// 저장된 기기와 내 PC 메뉴에 쓰는 모니터·본체 아이콘.
export function PcMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="2" y="5" width="12" height="11" rx="1.5" />
      <path d="M8 16v3.5M5 19.5h6" />
      <rect x="17" y="4" width="5" height="16" rx="1" />
      <path d="M19.5 7.5h0" />
    </svg>
  )
}
