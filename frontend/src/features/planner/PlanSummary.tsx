import type { PricedProduct } from './upgradeRecommendation.ts'
import { compatibilityAssessment, type PlanCompatibility } from './planCompatibility.ts'
import type { PlanPerformance } from './planPerformance.ts'
import { won } from './planPricing.ts'

type Props = {
  label: string
  costLabel: string
  products: PricedProduct[]
  totalKrw: number
  budgetWon: number
  performance: PlanPerformance
  compat: PlanCompatibility
}

/** 메인보드 교체 대안의 비용, 사양과 호환성 요약. */
export function PlanSummary({ label, costLabel, products, totalKrw, budgetWon, performance, compat }: Props) {
  const compatibility = compatibilityAssessment(compat)
  const over = totalKrw - budgetWon
  const blocked = compatibility.tone === 'danger'
  const verdict = blocked && performance.tone === 'good' ? '부품 변경 후 재평가 필요' : performance.title
  const goal = <>
    <span>전체 목표</span>
    <strong className={`plan-verdict is-${blocked ? 'danger' : performance.tone}`}>{verdict}</strong>
  </>
  return <section className="planner-plan-summary" aria-label={label}>
    <span className="visually-hidden" role="status" aria-atomic="true">
      {costLabel} {products.length ? won(totalKrw) : '교체 없음'} · {verdict}
    </span>
    <div>
      <span>{costLabel}</span>
      <strong>{products.length ? won(totalKrw) : '교체 없음'}</strong>
      {products.length > 0 && <small className={over > 0 ? 'planner-over' : undefined}>
        {over > 0 ? `예산 ${won(over)} 초과` : `예산 잔액 ${won(budgetWon - totalKrw)}`}
      </small>}
    </div>
    <div>
      <div className="plan-goal">{goal}</div>
      {performance.detail && (!blocked || performance.tone !== 'good') &&
        <small>{blocked && '계산상 성능 · '}{performance.detail}</small>}
    </div>
    <div>
      <span>호환성</span>
      <strong className={`plan-verdict is-${compatibility.tone}`}>{compatibility.title}</strong>
      {(blocked || compatibility.tone === 'caution') && <small>{compatibility.detail}</small>}
    </div>
  </section>
}
