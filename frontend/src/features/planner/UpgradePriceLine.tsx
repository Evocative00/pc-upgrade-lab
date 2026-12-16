import type { PricedProduct } from './upgradeRecommendation.ts'
import { won } from './planPricing.ts'

export function PriceLine({ product }: { product: PricedProduct }) {
  return <span className="planner-price-line"><strong>{won(product.priceKrw)}</strong></span>
}
