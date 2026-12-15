import { useMemo, type ReactNode } from 'react'
import type { PartInput } from '../pc-scan/types.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { applyPlan, PLAN_OPTION_LABEL, type PlanOption, type PlanOverrides } from './upgradeRecommendation.ts'
import { assessPerformance } from './planPerformance.ts'
import type { UpgradePlanState } from './useUpgradePlan.ts'
import { CandidateReviewPanel } from './CandidateReviewPanel.tsx'
import { recoveryAdvice } from './recoveryAdvice.ts'
import { previewRecovery, type RecoveryPreview } from './recoveryPreview.ts'
import { priceBasis } from './planPricing.ts'

export type RecoveryProps = {
  parts: PartInput[]
  goal: UpgradeGoal
  state: UpgradePlanState
  includeEstimates: boolean
  onIncludeEstimates: (enabled: boolean) => void
  excludedIds: string[]
  overrides: PlanOverrides
  onResetOverrides: () => void
  onLinkParts: () => void
  onEditGoal: () => void
  onDiagnosis: () => void
  onOptionChange: (option: PlanOption) => void
  compareMore: boolean
  onApplyRecovery: (preview: RecoveryPreview) => void
}

const won = (amount: number) => `₩${amount.toLocaleString('ko-KR')}`
const workloads = { LIGHT: '가벼움', MEDIUM: '보통', HEAVY: '무거움' }

function changedSetting(before: UpgradeGoal, after: UpgradeGoal): [string, string] {
  if (before.budgetWon !== after.budgetWon) return [won(before.budgetWon), won(after.budgetWon)]
  if (before.targetFps !== after.targetFps) return [`${before.targetFps} FPS`, `${after.targetFps} FPS`]
  if (before.resolution !== after.resolution) return [before.resolution, after.resolution]
  if (before.videoResolution !== after.videoResolution) return [`편집 ${before.videoResolution}`, `편집 ${after.videoResolution}`]
  return [`작업 규모 ${workloads[before.workload]}`, `작업 규모 ${workloads[after.workload]}`]
}

export function AppliedRecovery({ previous, goal, undo }: {
  previous: UpgradeGoal; goal: UpgradeGoal; undo: () => void
}) {
  const [from, to] = changedSetting(previous, goal)
  return <div className="recovery-applied">
    <span role="status">추천 조건 변경 · {from} → <strong>{to}</strong></span>
    <button type="button" className="link-button" onClick={undo}>이전 조건으로 복원</button>
  </div>
}

function Suggestion({ proposal, goal, apply }: {
  proposal: RecoveryPreview; goal: UpgradeGoal; apply: RecoveryProps['onApplyRecovery']
}) {
  const [from, to] = changedSetting(goal, proposal.goal)
  const budget = proposal.kind === 'BUDGET'
  const [description, label] = proposal.kind === 'GPU' ? [proposal.product.name, '이 그래픽카드 적용']
    : proposal.kind === 'ESTIMATES' ? ['예산 유지 · 참고 추정가 포함', '참고 추정가까지 비교']
      : budget ? ['목표 유지 · 예산 조정', `${to}으로 다시 추천`] : [`${from} → ${to}`, `${to} 적용`]
  return <div className="recovery-suggestion">
    <div>
      <strong>{description}</strong>
      <span>{proposal.totalKrw ? `예상 교체비 ${won(proposal.totalKrw)} · ${priceBasis(proposal.priceKinds)}` : '현재 구성으로 충족 예상'}
        {budget && <b className="planner-over"> · {won(proposal.goal.budgetWon - goal.budgetWon)} 부족</b>}</span>
      {proposal.products.length > (proposal.kind === 'GPU' ? 1 : 0) && <small>교체 구성 · {proposal.products.join(' + ')}</small>}
      {proposal.comparison && <small className="recovery-comparison">
        {proposal.comparison.label}
        <span>선택한 플랜 · {proposal.comparison.before} <b>→ 적용 시 · {proposal.comparison.after}</b></span>
      </small>}
    </div>
    <button type="button" className="button button--ghost" onClick={() => apply(proposal)}>{label}</button>
  </div>
}

export function RecommendationRecovery({ state, parts, goal, includeEstimates, onIncludeEstimates, excludedIds,
  overrides, onResetOverrides, onLinkParts, onEditGoal, onDiagnosis, onOptionChange, compareMore, onApplyRecovery, board,
  blocked = false, children }: RecoveryProps & { board: boolean; blocked?: boolean; children?: ReactNode }) {
  const { plan, options, selected, targets, load } = state
  const direct = Object.keys(overrides).length > 0
  const hasCandidates = selected.some(kind => options?.candidates[kind]?.length)
  const advice = !blocked && plan && options && !direct
    ? recoveryAdvice(targets, options, plan, goal, board, compareMore) : null
  // 기존 플랜에 예산 안에서 통과하는 조합이 있으면 조건을 바꾸지 않아도 된다.
  const displayed = state.displayedPlans ?? options?.plans
  const alternative = useMemo(() => advice?.preview && displayed && plan
    ? [displayed.BALANCED, displayed.VALUE, displayed.BEST].find(other =>
      other.option !== plan.option && other.totalKrw <= goal.budgetWon && other.totalKrw > 0 &&
      assessPerformance(applyPlan(parts, other), goal).tone === 'good')
    : undefined, [advice?.preview, displayed, plan, parts, goal])
  const canPreview = !!advice?.preview && !alternative
  const previews = useMemo(() => canPreview && options && plan && load.status === 'ready'
    ? previewRecovery({ parts, goal, products: load.products, selected, options, selectedPlan: plan, includeEstimates, excludedIds })
    : [], [canPreview, options, plan, load, parts, goal, selected, includeEstimates, excludedIds])
  if (!plan || !options || load.status !== 'ready') return null
  const action = advice?.action
  const reset = direct && (!hasCandidates || !plan.custom)
  return <>
    {reset && <div className="recovery-applied">
      <span>현재 후보에 적용할 수 없는 직접 선택이 남아 있습니다.</span>
      <button type="button" className="link-button" onClick={onResetOverrides}>추천대로 되돌리기</button>
    </div>}
    {advice && <section className="planner-recovery" aria-label="추천 조건 안내">
      <div className="recovery-heading">
        <div role="status">
          <h2>{advice.title}</h2>
          <p>{alternative ? `현재 예산에서 ${PLAN_OPTION_LABEL[alternative.option]} 플랜으로 목표 충족이 예상됩니다. 교체비는 ${won(alternative.totalKrw)}입니다.`
            : !previews.length ? advice.detail
            : previews.every(item => item.totalKrw === 0) ? '목표를 아래와 같이 조정하면 부품을 교체하지 않아도 됩니다.'
            : '아래 조건에서 성능 목표 충족이 예상됩니다. 적용 후 가격과 호환성을 확인하세요.'}</p>
        </div>
        {alternative ? <button className="button button--primary" type="button" onClick={() => onOptionChange(alternative.option)}>
          {PLAN_OPTION_LABEL[alternative.option]} 플랜 선택</button> : !previews.length && <>
          {action === 'PC' && <button className="button button--primary" type="button" onClick={onLinkParts}>내 PC 정보 확인</button>}
          {action === 'DIAGNOSIS' && <button className="button button--ghost" type="button" onClick={onDiagnosis}>진단 근거 보기</button>}
          {action === 'GOAL' && <button className="button button--ghost" type="button" onClick={onEditGoal}>목표 다시 설정</button>}
          {action === 'RETRY' && <button className="button button--primary" type="button" onClick={state.retry}>다시 조회</button>}
        </>}
      </div>
      {displayed?.BALANCED.custom && previews.some(item => item.kind === 'GPU') &&
        <p>이 그래픽카드를 적용하면 추천 플랜에서 직접 고른 부품이 아래 구성으로 바뀝니다.</p>}
      {previews.map(proposal => <Suggestion key={proposal.kind} proposal={proposal} goal={goal} apply={onApplyRecovery} />)}
    </section>}
    {children}
    <CandidateReviewPanel state={state} includeEstimates={includeEstimates} onIncludeEstimates={onIncludeEstimates}
      hasEstimatePreview={previews.some(item => item.kind === 'ESTIMATES')} direct={direct} />
  </>
}
