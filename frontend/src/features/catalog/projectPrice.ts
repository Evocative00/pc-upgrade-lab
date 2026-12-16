import { isPriceStatus } from './catalogClient.ts'
import { comparisonAmount } from './comparisonPrices.ts'
import type { CatalogProduct } from './catalogTypes.ts'

export type ProjectPrice = {
  amountKrw: number
  source: 'OBSERVED' | 'REFERENCE' | 'PROJECT'
  moduleCount?: number
}

function validAmount(amount: number) {
  return Number.isSafeInteger(amount) && amount > 0 && amount <= 999_999_999_999
}

// 한 상품의 판매 단위 가격. 서버의 현재가 합계 정책과 별개로 마지막 관측도 비교에 쓴다.
// 출처는 부품 상세에서만 필요하며 추천의 후보 선정과 순위에는 전달하지 않는다.
export function projectPrice(product: CatalogProduct): ProjectPrice | null {
  const { currentPrice, priceStatus, referenceEstimate } = product
  const comparison = comparisonAmount(product)
  if (comparison !== null && validAmount(comparison) && isPriceStatus(priceStatus, currentPrice)) {
    return { amountKrw: comparison, source: 'PROJECT' }
  }
  if (currentPrice && validAmount(currentPrice.amountKrw) && isPriceStatus(priceStatus, currentPrice)) {
    return { amountKrw: currentPrice.amountKrw, source: 'OBSERVED' }
  }
  if (!referenceEstimate || !validAmount(referenceEstimate.amountKrw)) return null
  const { amountKrw, moduleCount } = referenceEstimate
  if (product.type !== 'RAM') return { amountKrw, source: 'REFERENCE' }
  if (moduleCount === null || !Number.isSafeInteger(moduleCount) || moduleCount < 1 || moduleCount > 64) return null
  return { amountKrw, source: 'REFERENCE', moduleCount }
}
