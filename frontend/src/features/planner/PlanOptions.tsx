import { useId, type KeyboardEvent } from 'react'
import { PLAN_OPTION_LABEL, PLAN_OPTIONS, type PlanOption } from './upgradeRecommendation.ts'
import type { ComparisonMetric } from './planComparison.ts'
import { planReviewStatus, type PlanCompatibility } from './planCompatibility.ts'
import { purchaseGuide } from './purchaseChecks.ts'
import { comparisonGroups } from './useComparisonCompatibility.ts'
import { PlanMetricPicker } from './PlanPerformanceChart.tsx'
import { performanceAtMetric, type PlanPreview, type PlanPreviews } from './planPreviews.ts'
import { priceLabel } from './planPresentation.ts'
import './plan-options.css'

const OPTION_HINT: Record<PlanOption, string> = {
  VALUE: '가격 대비 성능', BALANCED: '예산 안 최고 성능', BEST: '예산의 1.5배까지',
}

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

function partsLabel({ plan, performance }: PlanPreview, cheapestFixKrw: number | null) {
  const products = plan.items.flatMap(item => item.choice ? [item.choice.name] : [])
  if (products.length) return products.join(' + ')
  if (plan.custom) return '직접 선택한 구성'
  if (plan.items.some(item => item.target.needed === true)) {
    return cheapestFixKrw == null ? '목표를 충족하는 상품 미확인' : `부족한 부품 한 종류 교체 · ${priceLabel(cheapestFixKrw)}부터`
  }
  return performance.tone === 'good' ? '바꿀 필요 없음' : '목표 충족 확인 필요'
}

// 선택 즉시 모달이 닫히므로 방향키는 초점만 옮기고 Enter·Space·클릭으로 확정한다.
function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
  const buttons = event.currentTarget.closest('tr')?.querySelectorAll('button')
  if (!buttons) return
  const index = Array.from(buttons).indexOf(event.currentTarget)
  const count = buttons.length
  const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (index + 1) % count
    : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (index + count - 1) % count
      : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : null
  if (next === null) return
  event.preventDefault()
  buttons[next].focus()
}

type Props = {
  previews: PlanPreviews
  metric?: ComparisonMetric
  onMetric: (key: string) => void
  option: PlanOption
  onOptionChange: (value: PlanOption) => void
  targetFps: number
  compatibility: Record<PlanOption, PlanCompatibility>
  cheapestFixKrw: number | null
}

export function PlanOptions({ previews, metric, onMetric, option, onOptionChange, targetFps, compatibility, cheapestFixKrw }: Props) {
  const id = useId()
  const selected = previews[option]
  const columns = comparisonGroups(previews).map(members => {
    const owner = members[0]
    const preview = previews[members.includes(option) ? option : owner]
    const review = planReviewStatus(compatibility[owner], preview.plan)
    const measure = review === 'ready' ? preview.metrics.find(row => row.key === metric?.key) : undefined
    return {
      owner, members, preview, measure, review,
      summary: purchaseGuide(compatibility[owner].guide, preview.plan).summary,
      performance: performanceAtMetric(preview.performance, measure),
      changes: preview.plan.items.filter(item => item.choice).length,
    }
  })
  const combined = columns.find(column => column.members.length > 1)
  const upper = columns.map(({ measure }) => measure?.afterFrame?.high ?? 0)
  const limit = Math.ceil(Math.max(targetFps, ...upper) * 1.05 / 10) * 10

  return <div className="plan-options">
    <div className="plan-options-context">
      {metric && <label className="plan-criterion">비교 기준
        <PlanMetricPicker metric={metric} metrics={selected.metrics} onMetric={onMetric} label="플랜 비교 기준" />
      </label>}
      <span>{metric?.game && `목표 ${targetFps} FPS · `}예산 {priceLabel(selected.plan.budgetWon)}</span>
    </div>
    <table aria-label="플랜별 비용과 성능 비교">
      <thead><tr>
        <th scope="col">플랜</th>
        {columns.map(({ owner, members, preview, changes, review }) => <th scope="col" key={owner} id={`${id}-plan-${owner}`}>
          <strong className={members.includes(option) ? 'is-current' : undefined}>
            {members.map(member => PLAN_OPTION_LABEL[member]).join(' · ')}
          </strong>
          <span>{review !== 'ready' && !changes ? '현재 부품 조합' : partsLabel(preview, cheapestFixKrw)}</span>
        </th>)}
      </tr></thead>
      <tbody>
        <tr>
          <th scope="row">교체 비용</th>
          {columns.map(({ owner, preview: { plan }, changes }) => {
            const over = plan.totalKrw - plan.budgetWon
            const difference = plan.totalKrw - selected.plan.totalKrw
            return <td key={owner} id={`${id}-cost-${owner}`}>
              <strong>{changes ? priceLabel(plan.totalKrw) : '현재 구성 유지'}</strong>
              {changes > 0 && <small className={over > 0 ? 'is-danger' : undefined}>
                {over > 0 ? `${priceLabel(over)} 초과` : over < 0 ? `${priceLabel(-over)} 남음` : '예산과 같음'}
                {difference !== 0 && selected.plan.totalKrw > 0 &&
                  ` · 선택 대비 ${difference > 0 ? '+' : '−'}${priceLabel(Math.abs(difference))}`}
              </small>}
            </td>
          })}
        </tr>
        <tr>
          <th scope="row">{metric ? '예상 성능' : '교체 범위'}</th>
          {columns.map(({ owner, review, performance, measure, changes }) =>
            <td key={owner} id={`${id}-result-${owner}`}>
              {review === 'blocked' ? <><strong>판정 보류</strong><small className="is-danger">비호환 · 부품 변경 필요</small></>
                : review !== 'ready' ? <strong>{review === 'checking' ? '검사 후 표시' : '판정 보류'}</strong>
                : <>
                  <strong>{measure?.after ?? (changes ? `부품 ${changes}종` : '현재 구성')}</strong>
                  {measure && <FrameRange metric={measure} limit={limit} target={targetFps} />}
                  <small className={`is-${performance.tone}`}>{performance.title}</small>
                </>}
            </td>)}
        </tr>
        <tr>
          <th scope="row">호환성</th>
          {columns.map(({ owner, summary }) => <td key={owner} id={`${id}-compat-${owner}`} aria-live="polite">
            <strong className={`is-${summary.tone}`}>{summary.title}</strong>
            <small>{summary.detail}</small>
          </td>)}
        </tr>
      </tbody>
      <tfoot><tr>
        <th scope="row">플랜 선택</th>
        {columns.map(({ owner, members }) => <td key={owner}>
          <div className="plan-option-actions">
            {members.map(member => <button key={member} type="button" className="button button--ghost"
              aria-label={`${PLAN_OPTION_LABEL[member]} 플랜 선택`} aria-pressed={member === option}
              aria-describedby={`${id}-plan-${owner} ${id}-cost-${owner} ${id}-result-${owner} ${id}-compat-${owner}`}
              onClick={() => onOptionChange(member)} onKeyDown={moveFocus}>
              <span>{PLAN_OPTION_LABEL[member]} 플랜 {member === option ? '선택 중' : '선택'}</span>
              <small>{previews[member].plan.custom ? '직접 수정' : OPTION_HINT[member]}</small>
            </button>)}
          </div>
        </td>)}
      </tr></tfoot>
    </table>
    {combined && <p>{combined.members.map(member => PLAN_OPTION_LABEL[member]).join(' · ')} 플랜은 교체 부품이 같아 한 열로 묶었어요.</p>}
    {PLAN_OPTIONS.some(key => previews[key].plan.custom) && <p>직접 수정한 부품은 플랜별로 유지되며 조건을 바꾸면 초기화돼요.</p>}
  </div>
}
