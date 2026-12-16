import { isPageNumber, isRecord } from '../../lib/pageState.ts'
import type { PartType } from '../pc-scan/types.ts'

export type SearchRequest = { keyword: string; page: number }
export const isSearchRequest = (value: unknown): value is SearchRequest | null =>
  value === null || isRecord(value) && typeof value.keyword === 'string' &&
    value.keyword.length <= 100 && isPageNumber(value.page)
export const isSearchMode = (value: unknown): value is 'product' | 'model' => value === 'product' || value === 'model'
export const isExpandedId = (value: unknown): value is string | null => value === null || typeof value === 'string'

// 결과가 없을 때 사용자가 직접 범위를 넓히는 용도다. 제품 식별이나 자동 연결에는 쓰지 않는다.
const modelTokens: Partial<Record<PartType, RegExp>> = {
  GPU: /(?<!\d)(?:\d{4}|[ab]\d{3})(?!\d)/i,
  CPU: /(?<!\d)\d{3,5}(?!\d)/,
  MOTHERBOARD: /[abhqwxz]\d{3}(?!\d)/i,
  RAM: /DDR[345](?!\d)/i,
  STORAGE: /(?<!\d)\d{3,4}(?!\d|\s*(?:GB|TB))/i,
  PSU: /(?<!\d)\d{3,4}(?!\d)/,
  COOLER: /[a-z]{2,4}\d{2,4}(?!\d)/i,
  CASE: /[a-z]{2,4}\d{2,4}(?!\d)/i,
}

export function shorterCatalogQuery(type: PartType, query: string): string | null {
  const value = query.normalize('NFKC').trim()
  const token = modelTokens[type]?.exec(value)?.[0]
  return token && token.length < value.length ? token : null
}
