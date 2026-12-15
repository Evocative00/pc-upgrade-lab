import type { PartType } from '../pc-scan/types.ts'

// 부품 이름에 붙는 작은 선 아이콘. 이름과 조작은 실제 텍스트로 제공한다.
export const partIcons: Record<PartType, string> = {
  CPU: 'M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  COOLER: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20 M12 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4 M12 10Q7 3 6 9t4 3m4 0q7-5 1-6t-3 4m0 4q5 7 6 1t-4-3m-4 0q-7 5-1 6t3-4',
  MOTHERBOARD: 'M3 3h18v18H3z M6 6h7v7H6z M17 6v7M6 17h11',
  RAM: 'M2 6h20v11h-8v-2h-4v2H2z M6 9v3m4-3v3m4-3v3m4-3v3M4 17v2m3-2v2m10-2v2m3-2v2',
  GPU: 'M2 4v16M2 6h20v11H2m5 0v2h9v-2 M11 11.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0m8 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  STORAGE: 'M2 13l4-8h12l4 8v6H2z M2 13h20M6 16h1m3 0h1',
  PSU: 'M14 2 4 14h7l-1 8 10-12h-7z',
  CASE: 'M5 2h14v20H5z M8 6h8M8 9h8m-3 7a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  MONITOR: 'M2 4h20v13H2z M12 17v4m-5 0h10',
}
