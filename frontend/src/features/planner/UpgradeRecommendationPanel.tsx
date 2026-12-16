import { useMemo, useState } from 'react'
import { GPU_BLENDER_DATASET } from './gpuBlenderScores.ts'
import { CPU_GAMING_DATASET } from './cpuGamingScores.ts'
import { supportsFrameEstimate } from './frameEstimate.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { RESOLUTION_TEXT } from './resolutionText.ts'
import {
  PLAN_OPTION_LABEL, PLAN_OPTIONS, UPGRADE_PART_KINDS, UPGRADE_PART_LABEL,
  type PlanOption, type UpgradePartKind, type UpgradePlan, type UpgradeOptions,
} from './upgradeRecommendation.ts'
import { useComparisonCompatibility } from './useComparisonCompatibility.ts'
import { planReviewStatus, REVIEW_MESSAGE } from './planCompatibility.ts'
import { pcFacts } from './workloadEstimate.ts'
import { priceLabel } from './planPresentation.ts'
import { CandidateReviewPanel } from './CandidateReviewPanel.tsx'
import { useRecoveryChoices } from './useRecoveryChoices.ts'
import { PlanDialog } from './PlanDialog.tsx'
import { PlanIcon } from './PlanIcon.tsx'
import { PlanVerdict, PlanContext } from './PlanContext.tsx'
import { PlanPurchaseChecks } from './PlanPurchaseChecks.tsx'
import { purchaseGuide } from './purchaseChecks.ts'
import { PlanPerformanceChart } from './PlanPerformanceChart.tsx'
import type { UpgradePlanState } from './useUpgradePlan.ts'
import { AppliedRecovery, RecommendationRecovery, type RecoveryProps } from './RecommendationRecovery.tsx'
import { needsPlatformAlternative } from './platformRecommendation.ts'
import { PlatformAlternative } from './PlatformAlternative.tsx'
import { assessPerformance } from './planPerformance.ts'
import { FinalBuild, FrameChange } from './PlanBuild.tsx'
import { PlanChanges } from './PlanChanges.tsx'
import { PlanOptions } from './PlanOptions.tsx'
import { performanceAtMetric, planPreviews } from './planPreviews.ts'

export { PriceLine } from './UpgradePriceLine.tsx'

function Diagnosis({ state, goal }: { state: UpgradePlanState; goal: UpgradeGoal }) {
  const short = state.selected.filter((kind) => state.targets[kind]?.needed === true)
  const unknown = UPGRADE_PART_KINDS.filter((kind) =>
    state.targets[kind]?.applicable !== false && state.targets[kind]?.needed == null)
  const cpuLimit = state.targets.CPU?.cpuLimited
  const uncertain = state.targets.GPU?.uncertain
  const skipped = goal.purpose === 'GAME' ? goal.games.filter((game) => !supportsFrameEstimate(game)) : []
  const noProfile = goal.purpose === 'OFFICE' || (skipped.length > 0 && skipped.length === goal.games.length)
  if (noProfile) return <p className="planner-warning">
    선택한 용도의 진단 자료가 없어 예산과 부품 성능을 기준으로만 비교합니다.
  </p>
  return <div className="planner-diagnosis-line">
    <span>{state.load.status === 'satisfied' ? '진단 기준' : '현재 PC'}</span>
    {short.length > 0 && <span>부족: <strong>{short.map((kind) => UPGRADE_PART_LABEL[kind]).join(', ')}</strong></span>}
    {unknown.length > 0 && <span>확인 필요: <strong>{unknown.map((kind) => UPGRADE_PART_LABEL[kind]).join(', ')}</strong></span>}
    {!short.length && !unknown.length && !skipped.length && !uncertain?.length &&
      state.load.status !== 'satisfied' && <strong>확인한 항목은 선택한 목표를 충족합니다</strong>}
    {!!cpuLimit?.length && <span className="planner-warning">CPU 한계로 목표 FPS 미달 · {cpuLimit.join(', ')}</span>}
    {!!uncertain?.length && <span className="planner-warning">목표 FPS 경계 또는 추정 범위 밖 · {uncertain.join(', ')}</span>}
    {skipped.length > 0 && <span className="planner-warning">진단에서 제외된 게임 · {skipped.join(', ')}</span>}
    {(goal.purpose === 'CREATION' || goal.purpose === 'DEVELOPMENT') && <span>
      {[
        state.targets.RAM?.minScore && `RAM ${state.targets.RAM.minScore}GB`,
        state.targets.GPU?.minVramGiB && `VRAM ${state.targets.GPU.minVramGiB}GB`,
        state.targets.CPU?.minCores && `CPU ${state.targets.CPU.minCores}코어`,
      ].filter(Boolean).join(' · ')} 이상 기준
    </span>}
  </div>
}

type RecommendationProps = RecoveryProps & {
  pcName?: string
  previousGoal?: UpgradeGoal
  onUndoRecovery: () => void
  onCompareMore: (enabled: boolean) => void
  option: PlanOption
  // value가 null이면 직접 바꾼 내용을 지운다.
  onOverride: (kind: UpgradePartKind, value: string | null) => void
  excludedCount: number
  onResetExcluded: () => void
  // 호환되지 않는 교체 제품을 빼고 다시 추천 / 내 PC에서 카탈로그 연결
  onExclude: (productIds: string[]) => void
}

export function UpgradeRecommendationPanel(props: RecommendationProps) {
  const { state, goal, excludedCount, onResetExcluded } = props
  const { load, plan, options } = state
  const [metricKey, setMetricKey] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const hasCandidates = state.selected.some((kind) => options?.candidates[kind]?.length)
  const showAlternative = load.status === 'ready' && options && needsPlatformAlternative(props.parts, goal, options)
  const maintained = load.status === 'satisfied' ? assessPerformance(props.parts, goal) : null
  return <section className="planner-plan-card" aria-label="추천 플랜">
    <PlanContext {...props} />
    {props.previousGoal && <AppliedRecovery previous={props.previousGoal} goal={goal} undo={props.onUndoRecovery} />}
    {maintained && <div className="plan-result" role="status">
      <PlanVerdict goal={goal} changed={[]} custom={false} performance={maintained} />
      <PlanChanges parts={props.parts}>
        <button type="button" className="plan-main-action" onClick={() => props.onCompareMore(true)}>
          <PlanIcon name="compare" />추가 성능 향상 비교</button>
        <button type="button" onClick={props.onDiagnosis}>진단 근거 보기</button>
      </PlanChanges>
      <div className="plan-explanation">
        <strong>{maintained.tone === 'good' ? '확인한 기준은 현재 구성으로 충족합니다' : maintained.title}</strong>
        <p>{maintained.detail}</p>
        {goal.purpose !== 'GAME' && <Diagnosis state={state} goal={goal} />}
      </div>
    </div>}
    {props.compareMore && Object.values(state.targets).every((target) => target.applicable === false || target.needed === false) &&
    <div className="planner-compare-more">
      <span>{state.selected.includes('GPU') ? 'CPU와 그래픽카드의 추가 성능 향상을 비교하고 있습니다.'
        : 'CPU 교체로 예상 컴파일 시간이 얼마나 줄어드는지 비교하고 있습니다.'}</span>
      <button type="button" className="link-button" onClick={() => props.onCompareMore(false)}>현재 구성 유지</button>
    </div>}
    {excludedCount > 0 && <div className="plan-excluded">호환되지 않는 제품 {excludedCount}개 제외
      <button type="button" className="link-button" onClick={onResetExcluded}>초기화</button></div>}
    {load.status === 'loading' && <p className="planner-card muted" role="status">제품과 가격을 불러오는 중…</p>}
    {load.status === 'error' && <div className="planner-card planner-empty" role="alert">
      <h2>제품 목록을 불러오지 못했습니다</h2>
      <p className="error">{load.message}</p>
      <button type="button" className="button button--primary" onClick={state.retry}>다시 불러오기</button>
    </div>}
    {load.status === 'ready' && !hasCandidates && <NoCandidates {...props} board={!!showAlternative} />}
    {load.status === 'ready' && hasCandidates && plan && options && <PlanResults key={attempt} {...props} plan={plan} options={options}
      board={!!showAlternative} metricKey={metricKey} onMetric={setMetricKey}
      onRetryCompatibility={() => setAttempt((value) => value + 1)} />}
    {showAlternative &&
      <PlatformAlternative emphasize={!hasCandidates} parts={props.parts} goal={goal} products={load.products} selected={state.selected}
        excludedIds={props.excludedIds} onLinkParts={props.onLinkParts} />}
  </section>
}

function NoCandidates(props: RecommendationProps & { board: boolean }) {
  const choices = useRecoveryChoices(props, props.board)
  return <>
    <h1 className="plan-conclusion">현재 조건에 맞는 교체 후보가 없어요</h1>
    <RecommendationRecovery {...props} choices={choices} />
    <Diagnosis state={props.state} goal={props.goal} />
    <CandidateReviewPanel state={props.state} />
  </>
}

function RankingMethod({ goal }: { goal: UpgradeGoal }) {
  if (goal.purpose === 'GAME') return <>
    <p>각 한도에서 선택한 게임의 사양과 목표 FPS를 함께 확인합니다. 모두 충족할 것으로 예상되는 구성이 있으면 그중에서
      가성비는 비용 대비 성능 향상 폭을, 추천과 최고 성능은 성능 향상 폭을 비교합니다. 최고 성능은 예산의 1.5배까지 검토합니다.</p>
    <p>목표를 모두 채우기 어려우면 확인된 부족 항목을 가장 많이 해결하는 구성을 먼저 보여 줍니다.</p>
    <p>CPU 게임 점수에는 실측 외 단일 스레드·클럭·구조로 환산한 팀 추정이 포함됩니다.</p>
    <a href={CPU_GAMING_DATASET.sourceUrl} target="_blank" rel="noreferrer">CPU 게임 점수 기준 자료</a>
  </>
  if (goal.purpose === 'OFFICE') return <p>CPU는 렌더 점수, GPU는 게임 상대 점수로 비교합니다. 사무 프로그램의 속도는 따로 추정하지 않습니다.</p>
  return <>
    <p>같은 수의 부족 항목을 해결하면 추천은 예산 안에서, 최고 성능은 예산의 1.5배 안에서 개선 폭이 가장 큰 구성을 고릅니다.
      가성비는 예산 안에서 비용 대비 개선 폭을 비교합니다. 메모리 용량은 필요한 만큼만 반영합니다.</p>
    {goal.programs.length > 1 && <p>프로그램별 개선율에 같은 비중을 둡니다. 비교 기준을 바꿔도 추천 순서는 같습니다.</p>}
    {goal.programs.includes('Blender') && <p>Blender는 <a href={GPU_BLENDER_DATASET.sourceUrl} target="_blank" rel="noreferrer">Blender Open Data</a>의
      렌더 점수로 비교합니다. CPU와 GPU를 함께 검토할 때는 더 빠른 장치 한 대를 기준으로 합니다.</p>}
    {goal.programs.includes('Premiere Pro') && <p>Premiere Pro는 {RESOLUTION_TEXT[goal.videoResolution]} 영상의 H.264 내보내기 시간 추정식을 사용합니다.</p>}
    {goal.programs.includes('DaVinci Resolve') && <p>DaVinci Resolve는 CPU 렌더 점수와 GPU 상대 점수의 개선율을 같은 비중으로 반영합니다.</p>}
    {goal.purpose === 'DEVELOPMENT' && <p>CPU는 리눅스 커널 컴파일 예상 시간으로 비교합니다. 그래픽카드는 VRAM이 부족할 때만 검토합니다.</p>}
    <p>표시한 배율은 부품별 지표의 변화입니다. 실제 작업 시간은 프로젝트와 설정에 따라 달라집니다.</p>
  </>
}

function PlanResults(props: RecommendationProps & {
  plan: UpgradePlan; options: UpgradeOptions; board: boolean; onRetryCompatibility: () => void
  metricKey?: string; onMetric: (key: string) => void
}) {
  const { parts, goal, state, plan, option, options, onOptionChange, overrides, onOverride, onResetOverrides,
    onExclude, onLinkParts, onRetryCompatibility, metricKey, onMetric } = props
  const [dialog, setDialog] = useState<'compare' | 'adjust' | null>(null)
  const displayed = state.displayedPlans ?? options.plans
  const { previews, initial } = useMemo(() => planPreviews(parts, goal, options.plans.BALANCED, displayed),
    [parts, goal, options.plans, displayed])
  const { finalParts, performance, metrics } = previews[option]
  const metric = metrics.find(row => row.key === metricKey) ?? metrics.find(row => row.key === initial?.key)
  const assessment = performanceAtMetric(performance, metric)
  const changed = plan.items.flatMap(item => item.choice ? [item.kind] : [])
  const compatibility = useComparisonCompatibility(previews, option, dialog === 'compare')
  const compat = compatibility[option]
  const review = planReviewStatus(compat, plan)
  const blocked = review === 'blocked'
  const ready = review === 'ready'
  const conflict = blocked ? purchaseGuide(compat.guide, plan).conflicts[0]?.checks[0]?.code ?? 'UNKNOWN' : undefined
  const ramGoal = state.targets.RAM?.minScore
  const ram = ramGoal ? pcFacts(finalParts).ramGiB : null
  const hasChanges = PLAN_OPTIONS.some(key => displayed[key].items.some(item => item.choice) || options.plans[key].items.some(item => item.choice))
  const choices = useRecoveryChoices(props, props.board, !ready)
  const { budget } = choices
  const recovery = <RecommendationRecovery {...props} choices={choices} />
  const shown = budget?.plan ?? plan
  const notices = [...new Map(shown.items.flatMap(item => item.choice?.attributions ?? [])
    .map(entry => [entry.url, entry])).values()]
  const canReturn = option !== 'BALANCED' && previews.BALANCED.key !== previews[option].key
  const close = () => setDialog(null)
  function exclude(ids: string[]) {
    close()
    onExclude(ids)
  }

  return <>
    <section className="plan-result" aria-label="선택한 플랜 요약">
      {review === 'ready' || review === 'blocked' ? <PlanVerdict goal={goal} changed={changed} performance={assessment} custom={plan.custom}
        metric={metric} conflict={conflict} extraBudget={budget && budget.totalKrw - goal.budgetWon}
        ramShortage={ramGoal && ram !== null ? ramGoal - ram : undefined} />
        : <h1 className="plan-conclusion" aria-live="polite" aria-atomic="true">{REVIEW_MESSAGE[review]}</h1>}
      <PlanChanges parts={parts} plan={shown} blocked={blocked} onReset={onResetOverrides}
        originalBudget={budget && goal.budgetWon}>
        {budget && <button type="button" className="plan-main-action" onClick={() => props.onApplyRecovery(budget)}>
          {priceLabel(budget.totalKrw)}으로 다시 추천</button>}
        {blocked && canReturn && <button type="button" className="plan-main-action" onClick={() => onOptionChange('BALANCED')}>
          <PlanIcon name="undo" />추천안으로 돌아가기</button>}
        {hasChanges && <button type="button" aria-haspopup="dialog" onClick={() => setDialog('compare')}
          className={!budget && !(blocked && canReturn) ? 'plan-main-action' : undefined}>
          <PlanIcon name="compare" />플랜 비교</button>}
        <button type="button" aria-haspopup="dialog" onClick={() => setDialog('adjust')}>
          <PlanIcon name="tune" />구성 조정</button>
      </PlanChanges>
      {choices.pair && recovery}
      {budget ? <div className="plan-explanation">
        <strong><span aria-label="선택한 플랜">{PLAN_OPTION_LABEL[option]}</span> 플랜 · 현재 예산에서는 교체 없음</strong>
        {metric && <span>{metric.label} · 현재 {metric.before}</span>}
        <p>예산을 조정하면 위 구성으로 성능 목표를 충족할 것으로 예상합니다. 적용 후 호환성을 확인하세요.</p>
        {budget.comparison && <p>{budget.comparison.label} · {budget.comparison.before} → {budget.comparison.after}</p>}
      </div> : <>
        {ready && (changed.length ? <PlanPerformanceChart metric={metric} metrics={metrics} onMetric={onMetric}
          scope={choices.pair ? `${changed.map(kind => UPGRADE_PART_LABEL[kind]).join('·')}만 교체` : undefined}
          performance={assessment} targetFps={goal.targetFps} /> : <div className="plan-explanation">
          <strong>{assessment.title}</strong>{metric && <span>{metric.label} · 현재 {metric.before}</span>}
          <p>{assessment.detail}</p>
          {!plan.custom && plan.items.some(item => item.target.needed || item.target.reviewForFps) && <p>{plan.reason}</p>}
        </div>)}
        {blocked && <span className="visually-hidden">부품 변경 후 재평가 필요</span>}
        <PlanPurchaseChecks compat={compat} plan={plan} onRetry={onRetryCompatibility} onExclude={exclude} onLinkParts={onLinkParts} />
      </>}
    </section>
    {!choices.pair && recovery}
    <details className="plan-sources">
      <summary>추천 근거와 상세 내역</summary>
      <CandidateReviewPanel state={state} />
      {goal.purpose === 'GAME' && changed.length > 0 && ready && <FrameChange metrics={metrics} goal={goal} />}
      <details className="planner-details"><summary>계산 기준·주의</summary>
        {ready && <Diagnosis state={state} goal={goal} />}
        <p>교체 비용은 새로 선택한 부품의 비교용 가격을 합산한 금액으로 실제 구매 금액과 다를 수 있습니다.
          기본 추천은 현재 메인보드를 유지하며 CPU 소켓과 메모리 규격을 확인합니다. 성능은 추정치입니다.</p>
        <RankingMethod goal={goal} />
        {notices.map(entry => <p key={entry.url}>{entry.notice}{' '}
          <a href={entry.url} target="_blank" rel="noreferrer">{entry.name}</a>{' · '}
          <a href={entry.licenseUrl} target="_blank" rel="noreferrer">{entry.license}</a></p>)}
      </details>
    </details>
    {dialog === 'compare' && <PlanDialog title="플랜 비교" onClose={close}>
      <PlanOptions previews={previews} metric={metric} onMetric={onMetric} option={option}
        onOptionChange={next => { close(); onOptionChange(next) }} targetFps={goal.targetFps}
        compatibility={compatibility} cheapestFixKrw={options.cheapestFixKrw} />
    </PlanDialog>}
    {dialog === 'adjust' && <PlanDialog title="구성 조정" className="plan-adjust" onClose={close}>
      <FinalBuild parts={parts} finalParts={finalParts} compat={compat} plan={plan} state={state} overrides={overrides} metric={metric}
        onOverride={onOverride} onExclude={exclude} onLinkParts={onLinkParts} onReviewPlan={close} />
    </PlanDialog>}
  </>
}
