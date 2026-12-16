import { partIcons } from '../pc/partIcons.ts'

const paths = {
  ...partIcons,
  game: 'M8 5h8c3 0 4 3 5 8 1 5 0 7-2 6l-4-4H9l-4 4c-2 1-3-1-2-6 1-5 2-8 5-8ZM6 10h4m-2-2v4m7-1h.1m2-2h.1',
  work: 'M3 5h18v14H3z M7 5v14m10-14v14M3 9h4m-4 6h4M17 9h4m-4 6h4',
  swap: 'M3 8h17l-4-4M21 16H4l4 4',
  compare: 'M4 5h6v14H4zM14 5h6v14h-6z',
  tune: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z',
  undo: 'M9 4 3 10l6 6M3 10h12a6 6 0 0 1 0 12',
}
export function PlanIcon({ name, size = 17 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}
