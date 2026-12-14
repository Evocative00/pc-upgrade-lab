import type { PricedProduct } from './upgradeRecommendation.ts'

type PriceKind = PricedProduct['priceKind']
export const PRICE_LABEL: Record<PriceKind, string> = {
  CURRENT: '현재가', STALE: '48시간 경과 판매가', PAST: '지난 판매가', ESTIMATE: '참고 추정가',
}
const ORDER: PriceKind[] = ['CURRENT', 'STALE', 'PAST', 'ESTIMATE']

const ESTIMATE_LABEL: Record<NonNullable<PricedProduct['estimateBasis']>, string> = {
  HISTORICAL_RETAIL: '과거 판매가', MODEL_RETAIL_REFERENCE: '동일 모델 판매가',
  LAUNCH_PRICE: '출시가', SIMILAR_PART_ESTIMATE: '유사 제품 가격',
}

export function priceBasis(kinds: readonly PriceKind[]) {
  if (!kinds.length) return '교체 없음'
  const labels = ORDER.filter((kind) => kind !== 'CURRENT' && kinds.includes(kind)).map((kind) => PRICE_LABEL[kind])
  return labels.length ? labels.join('·') + ' 포함' : '현재가 기준'
}

// 가격 신선도는 서버가 정한다. 시간대 변환은 관측일 표시에만 쓴다.
const koreanDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function priceEvidence(product: PricedProduct): string {
  if (product.priceKind === 'ESTIMATE') {
    const basis = product.estimateBasis && ESTIMATE_LABEL[product.estimateBasis]
    return [basis, product.estimateDate].filter(Boolean).join(' · ')
  }
  const date = product.observedAt && new Date(product.observedAt)
  if (!date || !Number.isFinite(date.getTime())) return '관측일 미상'
  return koreanDate.format(date) + ' 관측'
}

export function priceBreakdown(products: readonly PricedProduct[]) {
  return ORDER.flatMap((kind) => {
    const items = products.filter((p) => p.priceKind === kind)
    return items.length ? [{ kind, count: items.length, amount: items.reduce((sum, p) => sum + p.priceKrw, 0) }] : []
  })
}
