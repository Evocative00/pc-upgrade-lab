import { useRef, useState } from 'react'
import { CompatibilityReport } from '../builder/CompatibilityReport.tsx'
import type { PartInput, PartType } from '../pc-scan/types.ts'
import { getPartTypeInfo } from '../pc/partCategories.ts'
import { getCapacityBytes } from '../pc/partDraft.ts'
import type { ComparisonMetric } from './planComparison.ts'
import { COMPAT_CLASS, COMPAT_TEXT, planReviewStatus, type PartCompat, type PlanCompatibility } from './planCompatibility.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { won } from './planPricing.ts'
import { RESOLUTION_TEXT } from './resolutionText.ts'
import { purchaseGuide } from './purchaseChecks.ts'
import { PriceLine } from './UpgradePriceLine.tsx'
import {
  KEEP, PLAN_OPTION_LABEL, ramModules, UPGRADE_PART_LABEL, type PlanItem, type PlanOverrides,
  type ScoredProduct, type UpgradePartKind, type UpgradePlan,
} from './upgradeRecommendation.ts'
import type { UpgradePlanState } from './useUpgradePlan.ts'
import { METRIC_LABEL } from './workloadRanking.ts'

type BuildProps = {
  metric?: ComparisonMetric
  parts: PartInput[]
  finalParts: PartInput[]
  compat: PlanCompatibility
  plan: UpgradePlan
  state: UpgradePlanState
  overrides: PlanOverrides
  onOverride: (kind: UpgradePartKind, value: string | null) => void
  onExclude: (productIds: string[]) => void
  onLinkParts: () => void
  onReviewPlan: () => void
}

function quantityText(part: PartInput) {
  const unit = getPartTypeInfo(part.type).capacityUnit
  const count = Number.isSafeInteger(part.quantity) && part.quantity > 0 ? `${part.quantity}개` : '수량 확인 필요'
  if (!unit) return part.quantity === 1 ? null : count
  const bytes = getCapacityBytes(part)
  if (bytes === null) return `${count} · 개당 용량 미확인`
  if (!Number.isFinite(bytes) || bytes <= 0) return `${count} · 개당 용량 확인 필요`
  const size = (bytes / unit.bytes).toLocaleString('ko-KR', { maximumFractionDigits: 2 })
  return `${size} ${unit.label} × ${count}`
}

function ratioText(item: PlanItem, product: ScoredProduct) {
  const basis = item.target.metric?.basis
  const measure = basis ? METRIC_LABEL[basis] : item.kind === 'RAM' ? '메모리 총용량' : '성능 점수'
  return product.ratio === null ? `기존 ${measure} 비교 불가` : `${measure} 약 ${product.ratio.toFixed(1)}배`
}

function PartStatus({ row }: { row: PartCompat }) {
  if (!row) return '—'
  return <span className={`plan-part-status is-${COMPAT_CLASS[row.status]}`}>{COMPAT_TEXT[row.status]}</span>
}

function PartEditor({ item, candidates, direct, original, onOverride }: {
  item: PlanItem; candidates: ScoredProduct[]; direct: boolean; original: PartInput[]; onOverride: BuildProps['onOverride']
}) {
  const picker = useRef<HTMLSelectElement>(null)
  const label = UPGRADE_PART_LABEL[item.kind]
  const multiple = original.length > 1 || original[0]?.quantity > 1
  const action = multiple ? `${item.kind} 전체 교체` : original.length || item.choice ? '제품 변경' : '제품 추가'
  const current = item.choice?.id ?? KEEP
  return <div className="plan-part-editor">
    <select ref={picker} aria-label={`${label} 변경`} value={current} onChange={event => onOverride(item.kind, event.target.value)}>
      <option hidden disabled value={current}>{action}</option>
      {item.choice && <option value={KEEP}>{original.length ? '지금 부품 유지' : '추가 취소'}</option>}
      {candidates.filter(product => product.id !== current).map(product => <option key={product.id} value={product.id}>
        {product.name} · {won(product.priceKrw)}
        {product.ratio !== null && ` · ${ratioText(item, product)}`}
        {product.meetsTarget === false ? ' · 목표 미달' : ''}
      </option>)}
    </select>
    {direct && <button type="button" className="link-button" aria-label={`${label} 추천으로 복원`}
      onClick={() => {
        picker.current?.focus({ preventScroll: true })
        onOverride(item.kind, null)
      }}>추천으로 복원</button>}
  </div>
}

export function FinalBuild({ parts, finalParts, compat, plan, state, overrides, onOverride, onExclude, onLinkParts, onReviewPlan, metric }: BuildProps) {
  const [showAll, setShowAll] = useState(false)
  const ready = planReviewStatus(compat, plan) === 'ready'
  // 한 종류를 통째로 바꾸는 편집기는 한 번만 그린다. 부품별 판정은 원래 인덱스와 연결한다.
  const groups = new Map<PartType, number[]>()
  finalParts.forEach((part, index) => {
    const indexes = groups.get(part.type)
    if (indexes) indexes.push(index)
    else groups.set(part.type, [index])
  })
  for (const { kind } of plan.items) {
    if (!groups.has(kind) && state.options?.candidates[kind]?.length) groups.set(kind, [])
  }
  const editable = new Set<PartType>(plan.items.filter(item => state.options?.candidates[item.kind]?.length).map(item => item.kind))
  const expandable = editable.size > 0 && groups.size > editable.size
  const compact = expandable && !showAll
  return <div className="planner-final">
    <div className="plan-build-heading">
      <h2>{compact ? '교체할 부품' : '최종 구성'} <small>{PLAN_OPTION_LABEL[plan.option]}{plan.custom && ' · 직접 수정'}</small></h2>
      <span className={plan.totalKrw > plan.budgetWon ? 'planner-over' : undefined}>
        {plan.totalKrw > 0 ? `교체 비용 ${won(plan.totalKrw)}` : '현재 구성 유지'}
        {plan.totalKrw > plan.budgetWon && ` · 예산 ${won(plan.totalKrw - plan.budgetWon)} 초과`}
      </span>
      <button type="button" className="button button--primary" onClick={onReviewPlan}>결과 보기</button>
    </div>
    <table className="plan-build-table" aria-label="최종 부품과 호환성">
      <thead><tr><th scope="col">부품</th><th scope="col">제품 및 수량</th><th scope="col">호환성</th>
        <th scope="col">교체 비용</th><th scope="col">직접 변경</th></tr></thead>
      {[...groups].map(([type, indexes]) => {
        if (compact && !editable.has(type)) return null
        const item = plan.items.find(entry => entry.kind === type)
        const candidates = item ? state.options?.candidates[item.kind] : null
        const original = parts.filter(part => part.type === type)
        const rows = indexes.length ? indexes : [null]
        return <tbody key={type}>
          {rows.map((index, position) => {
            const part = index === null ? null : finalParts[index]
            const row = index === null ? null : compat.byIndex[index]
            const choice = item?.choice && part?.catalogProductId === item.choice.id ? item.choice : null
            const quantity = choice && type === 'RAM' && !ramModules(choice.specification) ? '모듈 수·용량 미확인'
              : part && quantityText(part)
            return <tr key={position} className={row?.status === 'INCOMPATIBLE' ? 'is-bad' : choice ? 'is-replaced' : undefined}>
              {position === 0 && <th scope="rowgroup" rowSpan={rows.length}>{getPartTypeInfo(type).label}</th>}
              <td>
                <strong>{part?.displayName.trim() || (part ? '제품명 미확인' : '미입력')}</strong>
                {quantity && <span className="plan-part-quantity">{quantity}</span>}
                {ready && (choice && item ? <small>{ratioText(item, choice)}
                  {item.target.applicable === false ? ' · 별도 기준 없음'
                    : item.meets === false ? ' · 목표 미달' : item.meets === null ? ' · 목표 충족 확인 필요' : ''}</small>
                  : position === 0 && item?.note && <small>{item.note}</small>)}
                {choice && type === 'RAM' && original.length > 0 &&
                  <small>기존 모듈 전체 교체 · {original.map(quantityText).join(' + ')}</small>}
              </td>
              <td><PartStatus row={row} /></td>
              <td className="plan-part-price">{choice ? <PriceLine product={choice} /> : part ? '유지' : '—'}</td>
              {position === 0 && <td rowSpan={rows.length}>
                {item && !!candidates?.length && <PartEditor item={item} candidates={candidates} original={original}
                  direct={overrides[item.kind] !== undefined} onOverride={onOverride} />}
              </td>}
            </tr>
          })}
        </tbody>
      })}
    </table>
    <div className="plan-adjust-note">
      <span>제품을 선택하면 이 플랜에 바로 반영됩니다.</span>
      {expandable && <button type="button" className="link-button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
        {showAll ? '교체할 부품만 보기' : '전체 구성 보기'}</button>}
    </div>
    {ready && metric && <div className="plan-adjust-impact">
      <span>{metric.label}</span>
      <strong>{metric.before} → {metric.after}</strong>
    </div>}
    <div className="plan-checks" role="region" aria-label="최종 구성 호환성">
      <CompatibilityReport guide={purchaseGuide(compat.guide, plan)} onLinkParts={onLinkParts}>
        {compat.badReplacedIds.length > 0 && <button type="button" className="button button--primary"
          onClick={() => onExclude(compat.badReplacedIds)}>다른 제품으로 다시 추천</button>}
      </CompatibilityReport>
    </div>
  </div>
}

const FRAME_TARGET = { MEETS: '목표 충족', BORDERLINE: '목표 경계', BELOW: '목표 미달' }

export function FrameChange({ metrics, goal }: {
  metrics: ComparisonMetric[]; goal: UpgradeGoal
}) {
  if (!metrics.length) return null
  return <details className="planner-details planner-frame-change">
    <summary>게임별 예상 프레임 전체 보기 · {RESOLUTION_TEXT[goal.resolution]} {goal.targetFps} FPS 목표</summary>
    <table aria-label="게임별 화질에 따른 예상 프레임">
      <thead><tr><th scope="col">게임 · 해상도 · 화질</th><th scope="col">현재 PC</th><th scope="col">최종 구성</th>
        <th scope="col">{goal.targetFps} FPS 기준</th></tr></thead>
      <tbody>{metrics.map(({ key, label, detail, before, after, verdict, afterFrame }) =>
        <tr key={key}>
          <th scope="row">{label}{detail && <small>{detail}</small>}</th>
          <td>{before}</td>
          <td>{after}
            {afterFrame?.cpuLimited ? <small>CPU 한계 반영</small>
              : afterFrame?.cpuNote && afterFrame.status !== 'UNKNOWN' && <small>{afterFrame.cpuNote}</small>}
          </td>
          <td className={verdict ? `is-${verdict.toLowerCase()}` : undefined}>
            {verdict ? FRAME_TARGET[verdict] : '판정 보류'}
            {afterFrame?.status === 'UNKNOWN' && <small>{afterFrame.reason}</small>}
          </td>
        </tr>)}</tbody>
    </table>
  </details>
}
