import type { PartInput } from '../pc-scan/types.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { PLAN_OPTION_LABEL, type PlanOption, type PlanOverrides } from './upgradeRecommendation.ts'
import type { UpgradePlanState } from './useUpgradePlan.ts'
import type { RecoveryChoices } from './useRecoveryChoices.ts'
import type { RecoveryPreview } from './recoveryPreview.ts'
import { priceLabel } from './planPresentation.ts'
import { RESOLUTION_TEXT } from './resolutionText.ts'

export type RecoveryProps = {
  parts: PartInput[]
  goal: UpgradeGoal
  state: UpgradePlanState
  excludedIds: string[]
  overrides: PlanOverrides
  onResetOverrides: () => void
  onLinkParts: () => void
  onEditGoal: (next?: UpgradeGoal) => void
  onDiagnosis: () => void
  onOptionChange: (option: PlanOption) => void
  compareMore: boolean
  onApplyRecovery: (preview: RecoveryPreview) => void
}

const workloads = { LIGHT: '가벼움', MEDIUM: '보통', HEAVY: '무거움' }

function changedSetting(before: UpgradeGoal, after: UpgradeGoal): [string, string] {
  if (before.budgetWon !== after.budgetWon) return [priceLabel(before.budgetWon), priceLabel(after.budgetWon)]
  if (before.targetFps !== after.targetFps) return [`${before.targetFps} FPS`, `${after.targetFps} FPS`]
  if (before.resolution !== after.resolution) return [RESOLUTION_TEXT[before.resolution], RESOLUTION_TEXT[after.resolution]]
  if (before.videoResolution !== after.videoResolution)
    return [`편집 ${RESOLUTION_TEXT[before.videoResolution]}`, `편집 ${RESOLUTION_TEXT[after.videoResolution]}`]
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

function ComparisonNote({ comparison }: Pick<RecoveryPreview, 'comparison'>) {
  return comparison && <small className="recovery-comparison">
    {comparison.label}
    <span>선택한 플랜 · {comparison.before} <b>→ 적용 시 · {comparison.after}</b></span>
  </small>
}

function RecoveryPair({ pair, goal, apply }: {
  pair: NonNullable<RecoveryChoices['pair']>; goal: UpgradeGoal; apply: RecoveryProps['onApplyRecovery']
}) {
  const { keep, increase } = pair
  const [from, to] = changedSetting(goal, keep.goal)
  const extra = increase.goal.budgetWon - goal.budgetWon
  return <section className="recovery-pair" aria-label="목표 조정과 예산 추가 비교">
    <div className="recovery-paths">
      <div className="recovery-path">
        <div>
          <span>현재 PC 유지</span>
          <strong>교체비 {priceLabel(keep.totalKrw)}</strong>
        </div>
        <button type="button" onClick={() => apply(keep)}>{to} 적용</button>
      </div>
      <div className="recovery-path">
        <div>
          <span>{from} 유지</span>
          <strong>예산 {priceLabel(extra)} 추가</strong>
        </div>
        <button type="button" onClick={() => apply(increase)}>{priceLabel(increase.totalKrw)}으로 다시 추천</button>
      </div>
    </div>
    <div className="recovery-foot">
      <details>
        <summary>예산 추가 시 교체 부품 {increase.products.length}종</summary>
        <ul>{increase.plan.items.map(({ kind, choice }) => choice && <li key={kind}>
          <span>{choice.name}</span><b>{priceLabel(choice.priceKrw)}</b>
        </li>)}</ul>
      </details>
      <span>두 대안 모두 조정한 조건에서 목표 충족이 예상됩니다. 교체 전 가격과 호환성을 확인하세요.</span>
    </div>
    <ComparisonNote comparison={increase.comparison} />
  </section>
}

function Suggestion({ proposal, goal, apply }: {
  proposal: RecoveryPreview; goal: UpgradeGoal; apply: RecoveryProps['onApplyRecovery']
}) {
  const [from, to] = changedSetting(goal, proposal.goal)
  const budget = proposal.kind === 'BUDGET'
  const [description, label] = proposal.kind === 'GPU' ? [proposal.product.name, '이 그래픽카드 적용']
    : budget ? ['목표 유지 · 예산 조정', `${to}으로 다시 추천`] : [`${from} → ${to}`, `${to} 적용`]
  return <div className="recovery-suggestion">
    <div>
      <strong>{description}</strong>
      <span>{proposal.totalKrw ? `예상 교체비 ${priceLabel(proposal.totalKrw)}` : '현재 구성으로 충족 예상'}
        {budget && <b className="planner-over"> · {priceLabel(proposal.goal.budgetWon - goal.budgetWon)} 부족</b>}</span>
      {proposal.products.length > (proposal.kind === 'GPU' ? 1 : 0) && <small>교체 구성 · {proposal.products.join(' + ')}</small>}
      <ComparisonNote comparison={proposal.comparison} />
    </div>
    <button type="button" className="button button--ghost" onClick={() => apply(proposal)}>{label}</button>
  </div>
}

export function RecommendationRecovery({ state, goal, onResetOverrides, onLinkParts, onEditGoal,
  onDiagnosis, onOptionChange, onApplyRecovery, choices }: RecoveryProps & { choices: RecoveryChoices }) {
  const { reset, advice, alternative, budget, remaining, pair, replacesCustom } = choices
  const action = advice?.action
  if (pair) return <RecoveryPair pair={pair} goal={goal} apply={onApplyRecovery} />
  return <>
    {reset && <div className="recovery-applied">
      <span>현재 후보에 적용할 수 없는 직접 선택이 남아 있습니다.</span>
      <button type="button" className="link-button" onClick={onResetOverrides}>추천대로 되돌리기</button>
    </div>}
    {advice && (!budget || remaining.length > 0) && <section className="planner-recovery" aria-label="추천 조건 안내">
      <div className="recovery-heading">
        <div role="status">
          <h2>{budget ? '예산을 유지하려면' : advice.title}</h2>
          <p>{alternative ? `현재 예산에서 ${PLAN_OPTION_LABEL[alternative.option]} 플랜으로 목표 충족이 예상됩니다. 교체비는 ${priceLabel(alternative.totalKrw)}입니다.`
            : !remaining.length ? advice.detail
            : remaining.every(item => item.totalKrw === 0) ? '목표를 아래와 같이 조정하면 부품을 교체하지 않아도 됩니다.'
            : '아래 조건에서 성능 목표 충족이 예상됩니다. 적용 후 가격과 호환성을 확인하세요.'}</p>
        </div>
        {alternative ? <button className="button button--primary" type="button" onClick={() => onOptionChange(alternative.option)}>
          {PLAN_OPTION_LABEL[alternative.option]} 플랜 선택</button> : !remaining.length && <>
          {action === 'PC' && <button className="button button--primary" type="button" onClick={onLinkParts}>내 PC 정보 확인</button>}
          {action === 'DIAGNOSIS' && <button className="button button--ghost" type="button" onClick={onDiagnosis}>진단 근거 보기</button>}
          {action === 'GOAL' && <button className="button button--ghost" type="button" onClick={() => onEditGoal()}>목표 다시 설정</button>}
          {action === 'RETRY' && <button className="button button--primary" type="button" onClick={state.retry}>다시 조회</button>}
        </>}
      </div>
      {replacesCustom && remaining.some(item => item.kind === 'GPU') &&
        <p>이 그래픽카드를 적용하면 추천 플랜에서 직접 고른 부품이 아래 구성으로 바뀝니다.</p>}
      {remaining.map(proposal => <Suggestion key={proposal.kind} proposal={proposal} goal={goal} apply={onApplyRecovery} />)}
    </section>}
  </>
}
