import { useId, useState } from 'react'
import { CompatibilityReport } from '../builder/CompatibilityReport.tsx'
import type { PlanCompatibility } from './planCompatibility.ts'
import { purchaseGuide, purchasePreview } from './purchaseChecks.ts'
import type { UpgradePlan } from './upgradeRecommendation.ts'
import './plan-purchase-checks.css'

type Props = {
  compat: PlanCompatibility
  plan: UpgradePlan
  onRetry: () => void
  onExclude: (ids: string[]) => void
  onLinkParts: () => void
}

export function PlanPurchaseChecks({ compat, plan, onRetry, onExclude, onLinkParts }: Props) {
  const [expanded, setExpanded] = useState(false)
  const reportId = useId()
  const guide = purchaseGuide(compat.guide, plan)
  const conflict = guide.conflicts[0]
  const { title, hint, link } = purchasePreview(guide)
  const report = <CompatibilityReport guide={guide} onRetry={onRetry} onLinkParts={onLinkParts} />

  return <section aria-label="구매 전 확인" className="plan-purchase-checks">
    {guide.status !== 'done' || !guide.checks.length ? report : <>
      <button type="button" className="plan-purchase-toggle" aria-expanded={expanded} aria-controls={reportId}
        onClick={() => setExpanded(open => !open)}>
        <span className={`plan-purchase-state is-${guide.summary.tone}`}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2 4 5v6c0 5 3.8 8.8 8 11 4.2-2.2 8-6 8-11V5Z" />
            {guide.summary.tone === 'good' ? <path d="m8.5 12 2.3 2.3 4.7-5" /> : <path d="M12 7.5v5m0 3h.01" />}
          </svg>
          {title}
        </span>
        {!conflict && <span className="plan-purchase-hint">{hint}</span>}
        <span className="plan-purchase-link">{expanded ? '접기' : link}</span>
      </button>
      {conflict && <div className="plan-purchase-conflict">
        {!expanded && <p>{conflict.message}</p>}
        {compat.badReplacedIds.length > 0
          ? <button type="button" className="button button--primary" onClick={() => onExclude(compat.badReplacedIds)}>
            다른 제품으로 다시 추천
          </button>
          : <button type="button" className="link-button" onClick={onLinkParts}>내 PC에서 부품 다시 확인</button>}
      </div>}
      <div id={reportId} hidden={!expanded}>{expanded && report}</div>
    </>}
  </section>
}
