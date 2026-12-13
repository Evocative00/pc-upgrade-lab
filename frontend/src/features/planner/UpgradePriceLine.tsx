import type { PricedProduct } from './upgradeRecommendation.ts'
import { PRICE_LABEL, priceEvidence } from './planPricing.ts'

const won = (amount: number) => `₩${amount.toLocaleString('ko-KR')}`

export function PriceLine({ product }: { product: PricedProduct }) {
  const evidence = priceEvidence(product)
  const observed = product.priceKind !== 'ESTIMATE'
  return <span className="planner-price-line">
    <strong>{won(product.priceKrw)}</strong>
    <small>{PRICE_LABEL[product.priceKind]}{evidence && ` · ${evidence}`}
      {observed && (product.priceUrl || product.priceSource) && <> · {product.priceUrl
        ? <a href={product.priceUrl} target="_blank" rel="noreferrer">{product.priceSource ?? '판매처'}</a>
        : product.priceSource}</>}</small>
  </span>
}
