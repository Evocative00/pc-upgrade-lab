import { useId, type KeyboardEvent } from 'react'
import { PLAN_OPTION_LABEL, PLAN_OPTIONS, type PlanOption } from './upgradeRecommendation.ts'
import type { ComparisonMetric } from './planComparison.ts'
import { performanceAtMetric, type PlanPreviews } from './planPreviews.ts'
import { priceBasis } from './planPricing.ts'

const OPTION_HINT: Record<PlanOption, string> = {
  VALUE: '가격 대비 성능', BALANCED: '예산 안 최고 성능', BEST: '예산의 1.5배까지',
}
const SAME_AS: Record<PlanOption, string> = {
  VALUE: '가성비와 같은 구성', BALANCED: '추천과 같은 구성', BEST: '최고 성능과 같은 구성',
}
const won = (amount: number) => `₩${amount.toLocaleString('ko-KR')}`

function FrameRange({ metric, limit, target }: { metric: ComparisonMetric; limit: number; target: number }) {
  const frame = metric.afterFrame
  // 추정이 한쪽으로 열려 있으면 막대 길이를 임의로 만들지 않는다.
  if (!frame || frame.low === null || frame.high === null) return null
  const percent = (value: number) => `${100 * value / limit}%`
  return <span className="plan-fps-axis" aria-hidden="true">
    <span style={{ left: percent(frame.low), width: percent(frame.high - frame.low) }} />
    <i style={{ left: percent(target) }} />
  </span>
}

type Props = {
  previews: PlanPreviews
  metric?: ComparisonMetric
  onMetric: (key: string) => void
  option: PlanOption
  onOptionChange: (value: PlanOption) => void
  targetFps: number
  blocked: boolean
  cheapestFixKrw: number | null
}

export function PlanOptions({ previews, metric, onMetric, option, onOptionChange, targetFps, blocked, cheapestFixKrw }: Props) {
  const description = useId()
  const selected = previews[option]
  const same = PLAN_OPTIONS.every(key => previews[key].key === selected.key)
  const custom = PLAN_OPTIONS.some(key => previews[key].plan.custom)
  const rows = PLAN_OPTIONS.map(value => {
    const preview = previews[value]
    const incompatible = blocked && preview.key === selected.key
    const products = preview.plan.items.flatMap(item => item.choice ? [item.choice] : [])
    const basis = priceBasis(products.map(product => product.priceKind))
    return { ...preview, incompatible, products, basis, measure: incompatible ? undefined : preview.metrics.find(row => row.key === metric?.key) }
  })
  const prices = new Set(rows.filter(row => row.products.length).map(row => row.basis))
  const sharedBasis = prices.size === 1 ? [...prices][0] : null
  const upper = rows.map(row => row.measure?.afterFrame?.high ?? 0)
  const limit = Math.ceil(Math.max(targetFps, ...upper) * 1.05 / 10) * 10
  const hasRange = rows.some(({ measure }) => measure?.afterFrame?.low != null && measure.afterFrame.high !== null)

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = PLAN_OPTIONS.length
    const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (index + 1) % count
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (index + count - 1) % count
        : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : null
    if (next === null) return
    event.preventDefault()
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus()
    onOptionChange(PLAN_OPTIONS[next])
  }
  return <section className="planner-compare" aria-label="플랜 비교">
    <div className="planner-compare-title">
      <h2>플랜 비교</h2>
      <span>{custom ? '플랜별 수정 유지 · 조건 변경 시 초기화'
        : same ? '세 가지 안의 교체 부품이 같습니다' : '선택한 플랜만 호환성 검사'}
        {sharedBasis && ` · ${sharedBasis}`}</span>
      {metric && <label className="plan-criterion">
        비교 기준
        {selected.metrics.length > 1
          ? <select value={metric.key} aria-label="플랜 비교 기준" onChange={event => onMetric(event.target.value)}>
            {selected.metrics.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
          : <b>{metric.label}</b>}
      </label>}
    </div>
    {metric && <span className="visually-hidden" id={description}>비교 기준 {metric.label}</span>}
    <div className="planner-option-labels" aria-hidden="true">
      <span>플랜</span><span>교체 비용</span>
      <span>{metric ? '예상 성능' : '교체 범위'}{hasRange && <span className="plan-axis-key">목표 {targetFps} FPS</span>}</span>
      <span>전체 목표</span><span>교체 부품</span>
    </div>
    <div className="planner-options" role="radiogroup" aria-label="추천 안" aria-describedby={metric ? description : undefined}>
      {rows.map(({ plan, key, performance, incompatible, products, basis, measure }, index) => {
        const value = plan.option
        const equivalent = value === option ? undefined : selected.key === key ? option
          : PLAN_OPTIONS.slice(0, index).find(other => previews[other].key === key)
        const over = plan.totalKrw - plan.budgetWon
        const difference = plan.totalKrw - selected.plan.totalKrw
        return <button key={value} type="button" role="radio" aria-checked={option === value} tabIndex={option === value ? 0 : -1}
          className="planner-option" onClick={() => onOptionChange(value)} onKeyDown={event => navigate(event, index)}>
          <span className="planner-option-head">
            <strong>{PLAN_OPTION_LABEL[value]}</strong>
            <small>{plan.custom ? '직접 수정' : OPTION_HINT[value]}</small>
          </span>
          <span className="planner-option-price">{products.length ? won(plan.totalKrw) : '현재 구성 유지'}
            {over > 0 ? <small className="planner-option-over">{won(over)} 초과</small>
              : difference !== 0 && products.length > 0 && selected.plan.totalKrw > 0 &&
                <small>선택 대비 {difference > 0 ? '+' : '−'}{won(Math.abs(difference))}</small>}
          </span>
          <span className="planner-option-result">
            <strong>{incompatible ? '판정 보류' : measure?.after ?? (products.length ? `부품 ${products.length}종` : '현재 구성')}</strong>
            {measure && <FrameRange metric={measure} limit={limit} target={targetFps} />}
          </span>
          {incompatible ? <span className="plan-verdict is-danger">비호환 · 부품 변경 필요</span>
            : <span className={`plan-verdict is-${performance.tone}`}>
              {performanceAtMetric(performance, measure).title}
            </span>}
          <span className="planner-option-parts">
            <span>{equivalent ? SAME_AS[equivalent] : products.length ? products.map(product => product.name).join(' + ')
              : plan.custom ? '직접 선택한 구성' : plan.items.some(item => item.target.needed === true)
                ? cheapestFixKrw == null ? '목표를 충족하는 상품 미확인' : `부족한 부품 한 종류 교체 · ${won(cheapestFixKrw)}부터`
                : performance.tone === 'good' ? '바꿀 필요 없음' : '목표 충족 확인 필요'}</span>
            {!sharedBasis && products.length > 0 && <small>{basis}</small>}
          </span>
        </button>
      })}
    </div>
  </section>
}
