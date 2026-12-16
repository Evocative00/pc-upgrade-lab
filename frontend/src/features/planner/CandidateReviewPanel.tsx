import { won } from './planPricing.ts'
import { noCandidateReason, reviewDetails } from './candidateReview.ts'
import type { UpgradePlanState } from './useUpgradePlan.ts'
import { UPGRADE_PART_LABEL, type UpgradePartKind } from './upgradeRecommendation.ts'

export function CandidateReviewPanel({ state }: { state: UpgradePlanState }) {
  const { options, plan, selected } = state
  if (!options || !plan || !selected.length) return null
  const summary = (kind: UpgradePartKind) => {
    const review = options.reviews[kind]
    if (!review) return null
    const cheapest = options.candidates[kind]?.[0]
    const details = reviewDetails(review)
    return <div key={kind} className="planner-review-row">
      <strong>{UPGRADE_PART_LABEL[kind]}</strong>
      <div>
        {cheapest ? <span>교체 후보 {review.kept}개 · 예산 내 {review.withinBudget}개 · {won(cheapest.priceKrw)}부터
          {cheapest.priceKrw > plan.budgetWon && <b className="planner-over"> · {won(cheapest.priceKrw - plan.budgetWon)} 부족</b>}
        </span> : <span>{noCandidateReason(kind, review)}</span>}
        <small>조회 {review.total}개{details && ` · ${details}`}</small>
      </div>
    </div>
  }
  return <div className="planner-review">
    <div aria-label="부품별 후보 검토">{selected.map(summary)}</div>
    {plan.items.some((item) => item.choice && item.target.needed && item.meets !== true) &&
      <p className="planner-warning">교체 후에도 목표에 미달하거나 확인이 필요한 부품이 있습니다. 구성 조정에서 해당 부품을 확인하세요.</p>}
  </div>
}
