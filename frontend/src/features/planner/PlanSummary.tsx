import { useId, useState, type ReactNode, type RefObject } from 'react'
import type { PricedProduct } from './upgradeRecommendation.ts'
import { compatibilityAssessment, type PlanCompatibility } from './planCompatibility.ts'
import type { PlanPerformance } from './planPerformance.ts'
import { PRICE_LABEL, priceBasis, priceBreakdown } from './planPricing.ts'

type Props = {
  label: string
  costLabel: string
  products: PricedProduct[]
  totalKrw: number
  budgetWon: number
  performance: PlanPerformance
  compat: PlanCompatibility
  children?: ReactNode
  impact?: ReactNode
  game?: boolean
  summaryRef?: RefObject<HTMLElement | null>
  changes?: ReactNode
  onRetry?: () => void
  onReview?: () => void
}

const won = (amount: number) => `₩${amount.toLocaleString('ko-KR')}`

/** 세 가지 판단을 분리한다. 대표 지표는 선택한 목표 전체의 판정을 대신하지 않는다. */
export function PlanSummary({ label, costLabel, products, totalKrw, budgetWon, performance, compat, children, impact, game, changes,
  onRetry, onReview, summaryRef }: Props) {
  const compatibility = compatibilityAssessment(compat)
  const over = totalKrw - budgetWon
  const [open, setOpen] = useState(false)
  const breakdownId = useId()
  const groups = priceBreakdown(products)
  const recheck = groups.filter(({ kind }) => kind !== 'CURRENT')
  const current = recheck.length === 0
  const blocked = compatibility.tone === 'danger'
  const summary = recheck.length > 1
    ? `구매가 재확인 ${recheck.reduce((sum, group) => sum + group.count, 0)}개 · ${won(recheck.reduce((sum, group) => sum + group.amount, 0))}`
    : priceBasis(recheck.map(({ kind }) => kind)) + ' · 구매가 확인'
  const verdict = blocked && performance.tone === 'good' ? '부품 변경 후 재평가 필요' : performance.title
  const goal = <>
    <span>전체 목표</span>
    <strong className={`plan-verdict is-${blocked ? 'danger' : performance.tone}`}>{verdict}</strong>
  </>
  return <section className="planner-plan-summary" aria-label={label} tabIndex={summaryRef ? -1 : undefined} ref={summaryRef}>
    <span className="visually-hidden" role="status" aria-atomic="true">
      {costLabel} {products.length ? won(totalKrw) : '교체 없음'} · {verdict}
    </span>
    <div>
      <span>{costLabel}</span>
      <strong>{products.length ? won(totalKrw) : '교체 없음'}</strong>
      {products.length > 0 && <small className={over > 0 ? 'planner-over' : undefined}>
        {current && '현재가 기준 · '}{over > 0 ? `예산 ${won(over)} 초과` : `예산 잔액 ${won(budgetWon - totalKrw)}`}
      </small>}
      {!current && <button type="button" className="plan-price-toggle" aria-expanded={open}
        aria-controls={breakdownId} onClick={() => setOpen(!open)}>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span> {summary}
      </button>}
    </div>
    <div>
      {!blocked && impact}
      {game && impact && !blocked && performance.tone === 'good'
        ? <details className="plan-goal-detail">
          <summary className="plan-goal">{goal}</summary>
          <small>{performance.detail}</small>
        </details>
        : <>
          <div className="plan-goal">{goal}</div>
          {performance.detail && (!blocked || performance.tone !== 'good') &&
            <small>{blocked && '계산상 성능 · '}{performance.detail}</small>}
        </>}
      {children}
    </div>
    <div>
      <span>호환성</span>
      <strong className={`plan-verdict is-${compatibility.tone}`}>{compatibility.title}</strong>
      {(onReview || blocked || compatibility.tone === 'caution') && <small>{compatibility.detail}</small>}
      {compat.state.status === 'error' && onRetry
        ? <button type="button" className="link-button" onClick={onRetry}>호환성 다시 검사</button>
        : onReview && compat.state.status !== 'loading' && compatibility.tone !== 'good' &&
          <button type="button" className="link-button" onClick={onReview}>
            {blocked ? '맞지 않는 부품 보기' : compatibility.tone === 'caution' ? '확인할 항목 보기' : '호환성 자세히 보기'}
          </button>}
    </div>
    {!current && <aside className="plan-price-basis" id={breakdownId} hidden={!open} aria-label="가격 근거별 합계">
      <ul>{groups.map(({ kind, count, amount }) =>
        <li key={kind}>{PRICE_LABEL[kind]} {count}개 <b>{won(amount)}</b></li>)}</ul>
      <small>{groups.some((p) => p.kind === 'PAST') && '지난 판매가는 관측 후 7일 이상 지났습니다. '}
        {groups.some((p) => p.kind === 'ESTIMATE') && '참고 추정가는 판매 중인 상품의 가격과 다를 수 있습니다. '}
        구매 전 판매가를 다시 확인하세요.</small>
    </aside>}
    {changes}
  </section>
}
