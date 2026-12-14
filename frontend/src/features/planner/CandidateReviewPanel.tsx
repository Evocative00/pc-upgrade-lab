import { PRICE_LABEL } from './planPricing.ts'
import { noCandidateReason, reviewDetails } from './candidateReview.ts'
import type { UpgradePlanState } from './useUpgradePlan.ts'
import { UPGRADE_PART_LABEL, type UpgradePartKind } from './upgradeRecommendation.ts'

const won = (price: number) => `₩${price.toLocaleString('ko-KR')}`

type Props = {
  state: UpgradePlanState
  hasEstimatePreview: boolean
  direct: boolean
  includeEstimates: boolean
  onIncludeEstimates: (enabled: boolean) => void
}

export function CandidateReviewPanel({ state, includeEstimates, onIncludeEstimates, hasEstimatePreview, direct }: Props) {
  const { options, plan, selected } = state
  if (!options || !plan || !selected.length) return null
  const held = selected.reduce((sum, kind) => sum + (options.reviews[kind]?.estimatesHeld ?? 0), 0)
  const summary = (kind: UpgradePartKind) => {
    const review = options.reviews[kind]
    if (!review) return null
    const cheapest = options.candidates[kind]?.[0]
    const details = reviewDetails(review)
    return <div key={kind} className="planner-review-row">
      <strong>{UPGRADE_PART_LABEL[kind]}</strong>
      <div>
        {cheapest ? <span>교체 후보 {review.kept}개 · 예산 내 {review.withinBudget}개 · {PRICE_LABEL[cheapest.priceKind]} {won(cheapest.priceKrw)}부터
          {cheapest.priceKrw > plan.budgetWon && <b className="planner-over"> · {won(cheapest.priceKrw - plan.budgetWon)} 부족</b>}
        </span> : <span>{noCandidateReason(kind, review)}</span>}
        <small>조회 {review.total}개{details && ` · ${details}`}</small>
      </div>
    </div>
  }
  const blocked = selected.some((kind) => !options.reviews[kind]?.withinBudget)
  const rows = selected.map(summary)
  return <div className="planner-review">
    {blocked ? <div aria-label="부품별 후보 검토">{rows}</div>
      : <details className="planner-details">
        <summary>부품별 후보와 제외 사유</summary>{rows}
      </details>}
    {!hasEstimatePreview && (includeEstimates || held > 0) && <div className="planner-price-scope">
      <span>{includeEstimates ? '참고 추정가까지 비교 중 · 판매 여부와 실제 가격을 확인해 주세요.'
        : `판매가가 관측된 종류는 참고 추정가 상품 ${held}개를 비교에서 제외했습니다.`}
        {direct && ' 직접 변경을 되돌리면 비교 범위를 바꿀 수 있습니다.'}</span>
      <button className="button button--ghost" type="button" disabled={direct}
        onClick={() => onIncludeEstimates(!includeEstimates)}>
        {includeEstimates ? '관측가 우선으로 복원' : '참고 추정가까지 비교'}</button>
    </div>}
    {plan.items.some((item) => item.choice && item.target.needed && item.meets !== true) &&
      <p className="planner-warning">교체 후에도 목표에 미달하거나 확인이 필요한 부품이 있습니다. 최종 구성에서 해당 부품을 확인하세요.</p>}
  </div>
}
