import { useState } from 'react'
import { PriceInsightSection } from '../catalog/PriceInsightSection.tsx'
import { PlanDialog } from './PlanDialog.tsx'
import type { PricedProduct } from './upgradeRecommendation.ts'
import './plan-price-history.css'

export function PlanPriceHistory({ product }: { product: PricedProduct }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="link-button plan-price-link" aria-haspopup="dialog"
      aria-label={`${product.name} 가격 이력`} onClick={() => setOpen(true)}>가격 이력</button>
    {open && <PlanDialog title={`${product.name} · 가격 이력`} className="plan-price-history" onClose={() => setOpen(false)}>
      <PriceInsightSection key={product.id} productId={product.id} />
    </PlanDialog>}
  </>
}
